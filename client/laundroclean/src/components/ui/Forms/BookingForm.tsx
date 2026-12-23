import React, { useState, useContext, useEffect, useMemo } from 'react';
import styles from './BookingForm.module.css';
import Button from '../Button/Button';
import { mapDeliveryType } from '../../../types/booking/bookingStatus';
import { CompanyUserMenuContext } from 'src/components/layouts/CompanyUser/context/CompanyUserMenuContext';
import { useCreateBooking, useGetBookingSettings } from 'src/hooks/booking/useBooking';
import { useCreateCalendarRow } from 'src/hooks/calendar/useCalendar';
import { useForm } from 'react-hook-form';
import { BookingFormValues } from 'src/types/booking/booking';
import { ProfileResponse, User } from 'src/types/users/user';
import { ServicesDto } from 'src/types/laundrocleanServices/laundrocleanservices.dto';
import { mapCurrencySymbol } from 'src/types/laundrocleanServices/laundroservices';
import { useGetUsers } from 'src/hooks/companyUser/useUser/useUser';
import { useDebounce } from 'src/hooks/debounceHook';
import { UserProfileDto } from 'src/types/users/user.dto';
import { CalendarRowPayload } from 'src/types/calendar/calendar';
import { getMinPickupDate, toUTCISOString } from 'src/utils/globalTimezone';
import { toast } from 'sonner';
import { DropoffPointsDto } from 'src/types/location/location.dto';
import { ResolveServiceAreaResponse } from 'src/types/location/location';
import { useResolveServiceArea } from 'src/hooks/locations/useServiceAreas';


interface PaymentButtonProps {
    onClose?: () => void;
    onPayLater?: () => void;
    className?: string;
    href?: string;
}
function PaymentButton(props: PaymentButtonProps) {
    const context = useContext(CompanyUserMenuContext) as React.ContextType<typeof CompanyUserMenuContext> | undefined;
    const contextUser = context?.user;
    const setActiveMenu = context?.setActiveMenu;

    const userType = contextUser?.type ?? 'CLIENT';
    const href = props.href

    return (
        <div className={`${props.className ?? ''}`}>
            <div className={styles.paymentbuttoncontainer}>
                {userType === "COMPANYUSER" ? (
                    <Button text='Proceed to payment' className={styles.paynowOrlater}
                        onClick={() => setActiveMenu?.("payment")}
                    ></Button>
                ) : (
                    <Button text='Proceed to payment' className={styles.paynowOrlater}
                        href={href}
                    ></Button>
                )}

                <Button text='Pay Later' className={styles.paynowOrlater} onClick={() => { props.onPayLater?.(); props.onClose?.(); }}></Button>
            </div>
        </div>
    );
}

export interface BookingFormProps {
    staffAssignedSlot?: React.ReactNode;
    actions?: React.ReactNode;
    showStaffAssignedSlot?: boolean;
    services?: ServicesDto | null;
    dropOffPoints?: DropoffPointsDto | null;
    user?: {
        authUser: User | null;
        authProfile: ProfileResponse | null;
    };
    staffOptions?: UserProfileDto[] | null;
    deliveryOptions?: { value: string; label: string }[];
}

export default function BookingForm({
    staffAssignedSlot,
    actions,
    showStaffAssignedSlot = false,
    services,
    dropOffPoints,
    user,
    staffOptions,
    deliveryOptions,
}: BookingFormProps) {
    const companyContext = useContext(CompanyUserMenuContext) as React.ContextType<typeof CompanyUserMenuContext> | undefined;
    const [open, setOpen] = useState(false);
    const [selectedAddressId, setSelectedAddressId] = useState<
        "line1" | "line2" | "new" | ""
    >("");


    const [bookingAmount, setBookingAmount] = useState<
        number | string | null
    >(null);
    const [bookingIdState, setBookingIdState] = useState<string | number | undefined>(undefined);
    const [serviceAreaQuote, setServiceAreaQuote] = useState<ResolveServiceAreaResponse | null>(null);
    const [bookingBreakdown, setBookingBreakdown] = useState<{
        totalAmount: number;
        deliveryFee: number;
        discountAmount: number;
        finalAmount: number;
        pickupTripType?: "SINGLE_TRIP" | "ROUND_TRIP";
    } | null>(null);
    const bookingref = (
        user?.authUser?.type === "CLIENT"
            ? `/user/payment?bookingId=${bookingIdState}`
            : `?bookingId=${bookingIdState}`
    )

    const deliveryOpts =
        deliveryOptions ??
        (() => {
            const vals = ["PICK_UP", "DROP_OFF"];

            return vals.map((value) => {
                try {
                    return {
                        value,
                        label: mapDeliveryType(value),
                    };
                } catch {
                    return {
                        value,
                        label: value
                            .replace(/_/g, " ")
                            .toLowerCase(),
                    };
                }
            });
        })();

    const formData = useForm<BookingFormValues>({
        defaultValues: {
            email: user?.authUser?.email ?? "",
            address: {
                firstName: user?.authUser?.firstName ?? "",
                lastName: user?.authUser?.lastName ?? "",
                phoneNumber:
                    user?.authProfile?.phoneNumber ?? "",
                addressLine1: "",
                addressLine2: "",
                city: "",
                state: "",
                postalCode: "",
            },
            serviceId: "",
            deliveryType: undefined,
            promoCode: "",
            additionalNotes: "",
            scheduledDate: "",
            scheduledTime: "12:00",
            pickupDate: "",
            pickupTime: "12:00",
            date: "",
            time: "12:00",
            dropOffPointId: "",
        },
    });

    /*
     * --------------------------------------------------
     * EMAIL SEARCH
     * --------------------------------------------------
     */

    const email = formData.watch("email");
    const debouncedEmail = useDebounce(email, 500);

    const searchTerm = debouncedEmail.trim();
    const queryParams = searchTerm ? { search: searchTerm } : undefined;

    const { data: usersData } = useGetUsers(
        {},
        queryParams,
        { enabled: Boolean(searchTerm) }
    );

    const searchedUser = usersData?.data?.[0];

    /*
     * --------------------------------------------------
     * SELECTED SERVICE
     * --------------------------------------------------
     */

    const selectedServiceId = formData.watch("serviceId");

    const selectedService = services?.find(
        (service) =>
            String(service.id) === selectedServiceId
    );

    const selectedDeliveryType = formData.watch("deliveryType");
    const watchedAddressLine1 = formData.watch("address.addressLine1");
    const watchedAddressLine2 = formData.watch("address.addressLine2");
    const bookingAddress = [watchedAddressLine1, watchedAddressLine2]
        .filter(Boolean)
        .join(", ");
    const debouncedBookingAddress = useDebounce(bookingAddress, 500);
    const { mutate: resolveServiceArea } = useResolveServiceArea();

    // Backend-authoritative coverage check: the same service-area bounds and
    // fee configuration used when the booking is created.
    useEffect(() => {
        if (!debouncedBookingAddress || !selectedDeliveryType) {
            setServiceAreaQuote(null);
            return;
        }

        let cancelled = false;
        resolveServiceArea(
            {
                address: debouncedBookingAddress,
                deliveryType: selectedDeliveryType,
            },
            {
                onSuccess: (res) => {
                    if (!cancelled) setServiceAreaQuote(res?.data ?? null);
                },
            }
        );

        return () => {
            cancelled = true;
        };
    }, [debouncedBookingAddress, selectedDeliveryType, resolveServiceArea]);

    /*
     * --------------------------------------------------
     * POPULATE USER INFORMATION
     * --------------------------------------------------
     */

    useEffect(() => {
        if (!searchedUser && !user?.authUser) {
            return;
        }

        formData.setValue(
            "address.firstName",
            searchedUser?.user?.firstName ??
            user?.authUser?.firstName ??
            ""
        );

        formData.setValue(
            "address.lastName",
            searchedUser?.user?.lastName ??
            user?.authUser?.lastName ??
            ""
        );

        formData.setValue(
            "address.phoneNumber",
            searchedUser?.phoneNumber ??
            user?.authProfile?.phoneNumber ??
            ""
        );
    }, [
        searchedUser,
        user?.authUser,
        user?.authProfile,
        formData,
    ]);

    /*
     * --------------------------------------------------
     * POPULATE EMAIL FOR LOGGED-IN USER
     * --------------------------------------------------
     */

    useEffect(() => {
        if (
            user?.authUser?.email &&
            !formData.getValues("email")
        ) {
            formData.setValue(
                "email",
                user.authUser.email
            );
        }
    }, [
        user?.authUser?.email,
        formData,
    ]);


    useEffect(() => {
        if (selectedDeliveryType === "DROP_OFF") {
            toast.message("Check for nearest drop off location");
        }
    }, [selectedDeliveryType]);

    /*
     * --------------------------------------------------
     * SAVED ADDRESS
     * --------------------------------------------------
     */

    const addressLine1 =
        user?.authProfile?.addressLine1 ??
        searchedUser?.addressLine1 ??
        "";

    const addressLine2 =
        user?.authProfile?.addressLine2 ??
        searchedUser?.addressLine2 ??
        "";

    const hasSavedAddress =
        Boolean(addressLine1) ||
        Boolean(addressLine2);

    /*
     * --------------------------------------------------
     * ADDRESS SELECT
     * --------------------------------------------------
     *
     * Important:
     * Selecting line1 puts the value in addressLine1.
     * Selecting line2 puts the value in addressLine2.
     *
     * The other line is cleared so that selecting line2
     * does NOT accidentally send line1 as well.
     */

    const handleAddressChange = (
        e: React.ChangeEvent<HTMLSelectElement>
    ) => {
        const value = e.target.value as
            | "line1"
            | "line2"
            | "new"
            | "";

        setSelectedAddressId(value);

        if (value === "line1") {
            formData.setValue(
                "address.addressLine1",
                addressLine1
            );

            formData.setValue(
                "address.addressLine2",
                ""
            );
        } else if (value === "line2") {
            formData.setValue(
                "address.addressLine1",
                ""
            );

            formData.setValue(
                "address.addressLine2",
                addressLine2
            );
        } else if (value === "new") {
            formData.setValue(
                "address.addressLine1",
                ""
            );

            formData.setValue(
                "address.addressLine2",
                ""
            );
        } else {
            formData.setValue(
                "address.addressLine1",
                ""
            );

            formData.setValue(
                "address.addressLine2",
                ""
            );
        }
    };

    /*
     * --------------------------------------------------
     * CURRENCY
     * --------------------------------------------------
     */

    const currency =
        selectedService?.prices?.[0]?.currency;

    const currencySymbol = currency
        ? mapCurrencySymbol(currency)
        : "";

    /*
     * --------------------------------------------------
     * CREATE BOOKING
     * --------------------------------------------------
     */

    const createCalendarRowMutation = useCreateCalendarRow()

    const selectedAssignedToId = formData.watch("assignedToId");

    const createBookingMutation =
        useCreateBooking();

    const handleCreateBooking = async (
        values: BookingFormValues
    ) => {

        let assignedToId = values.assignedToId || undefined;
        if (values.assignedToId) {
            const calendarPayload: CalendarRowPayload = {
                userId: values.assignedToId,
                date: toUTCISOString(
                    values.date,
                    values.time
                ),
            };

            try {
                const calendarResponse =
                    await createCalendarRowMutation.mutateAsync({
                        payload: calendarPayload,
                    });

                assignedToId =
                    calendarResponse?.data?.userId ??
                    values.assignedToId;

            } catch {
                return;
            }
        }

        const payload = {
            ...values,
            assignedToId,

            scheduledDate: toUTCISOString(
                values.scheduledDate,
                values.scheduledTime
            ),

            pickupTime:
                values.deliveryType === "PICK_UP"
                    ? toUTCISOString(
                        values.pickupDate,
                        values.pickupTime
                    )
                    : undefined,
        };
        createBookingMutation.mutate(
            {
                payload
            },
            {
                onSuccess: (response) => {
                    const data = response?.data;
                    const finalAmount = data?.finalAmount;
                    const bookingId = response.data?.id;

                    setBookingBreakdown({
                        totalAmount: Number(data?.totalAmount ?? 0),
                        deliveryFee: Number(data?.deliveryFee ?? 0),
                        discountAmount: Number(data?.discountAmount ?? 0),
                        finalAmount: Number(finalAmount ?? 0),
                        pickupTripType: data?.pickupTripType,
                    });

                    // store booking info in company menu context so PaymentModal can pick it up
                    try {
                        companyContext?.setBookingInfo?.({ bookingId });
                    } catch {
                        // ignore
                    }

                    // store locally so client flow can navigate with booking info
                    try {
                        setBookingIdState(bookingId);
                    } catch {
                        // ignore
                    }

                    if (
                        finalAmount !== undefined &&
                        finalAmount !== null
                    ) {
                        const amountToPay =
                            `${currencySymbol} ${finalAmount}`;

                        setBookingAmount(
                            amountToPay
                        );

                        setOpen(true);
                    }
                },
            }
        );
    };

    const { data: bookingSettings } = useGetBookingSettings();

    const minScheduledDeliveryDate = useMemo(() => {
        if (!bookingSettings?.data) return "";

        return getMinPickupDate(
            bookingSettings.data.minPickupDays
        );
    }, [bookingSettings]);

    // this need to be debugged.
    const handleFormDataReset = async () => {
        return formData.resetDefaultValues
    }


    return (
        <form
            className={styles.form}
            onSubmit={formData.handleSubmit(
                handleCreateBooking
            )}
        >
            {/* -----------------------------------------
                EMAIL / USER INFORMATION
            ----------------------------------------- */}

            <section
                className={
                    styles.emailaddresssection
                }
            >
                <div
                    className={`${styles.field} ${styles.fullWidthField}`}
                >
                    <label htmlFor="email">
                        email
                    </label>

                    <input
                        id="email"
                        type="email"
                        {...formData.register(
                            "email"
                        )}
                    />
                </div>

                <div
                    className={styles.field}
                >
                    <label htmlFor="firstName">
                        first Name
                    </label>

                    <input
                        id="firstName"
                        type="text"
                        {...formData.register(
                            "address.firstName"
                        )}
                    />
                </div>

                <div
                    className={styles.field}
                >
                    <label htmlFor="lastName">
                        last Name
                    </label>

                    <input
                        id="lastName"
                        type="text"
                        {...formData.register(
                            "address.lastName"
                        )}
                    />
                </div>

                {/* -----------------------------------------
                    ADDRESS
                ----------------------------------------- */}

                <div
                    className={`${styles.field} ${styles.fullWidthField}`}
                >
                    <label htmlFor="address_select">
                        address
                    </label>

                    {hasSavedAddress ? (
                        <>
                            <select
                                id="address_select"
                                value={
                                    selectedAddressId
                                }
                                onChange={
                                    handleAddressChange
                                }
                            >
                                <option value="">
                                    Use default / select
                                    address
                                </option>

                                {addressLine1 && (
                                    <option value="line1">
                                        {addressLine1}
                                    </option>
                                )}

                                {addressLine2 && (
                                    <option value="line2">
                                        {addressLine2}
                                    </option>
                                )}

                                <option value="new">
                                    Add new address
                                </option>
                            </select>

                            {selectedAddressId ===
                                "new" && (
                                    <div
                                        className={
                                            styles.newaddress
                                        }
                                    >
                                        <div
                                            className={
                                                styles.field
                                            }
                                        >
                                            <label htmlFor="new_address_line1">
                                                address line 1
                                            </label>

                                            <input
                                                id="new_address_line1"
                                                type="text"
                                                {...formData.register(
                                                    "address.addressLine1"
                                                )}
                                            />
                                        </div>

                                        <div
                                            className={
                                                styles.field
                                            }
                                        >
                                            <label htmlFor="new_address_line2">
                                                address line 2
                                            </label>

                                            <input
                                                id="new_address_line2"
                                                type="text"
                                                {...formData.register(
                                                    "address.addressLine2"
                                                )}
                                            />
                                        </div>

                                        <div
                                            className={
                                                styles.field
                                            }
                                        >
                                            <label htmlFor="new_address_city">
                                                City
                                            </label>

                                            <input
                                                id="new_address_city"
                                                type="text"
                                                {...formData.register(
                                                    "address.city"
                                                )}
                                            />
                                        </div>

                                        <div
                                            className={
                                                styles.field
                                            }
                                        >
                                            <label htmlFor="new_address_state">
                                                state
                                            </label>

                                            <input
                                                id="new_address_state"
                                                type="text"
                                                {...formData.register(
                                                    "address.state"
                                                )}
                                            />
                                        </div>

                                        <div
                                            className={
                                                styles.field
                                            }
                                        >
                                            <label htmlFor="new_address_postcode">
                                                postcode
                                            </label>

                                            <input
                                                id="new_address_postcode"
                                                type="text"
                                                {...formData.register(
                                                    "address.postalCode"
                                                )}
                                            />
                                        </div>
                                    </div>
                                )}
                        </>
                    ) : (
                        <div
                            className={
                                styles.newaddress
                            }
                        >
                            <div
                                className={
                                    styles.field
                                }
                            >
                                <label htmlFor="address_line1">
                                    address line 1
                                </label>

                                <input
                                    id="address_line1"
                                    type="text"
                                    {...formData.register(
                                        "address.addressLine1"
                                    )}
                                />
                            </div>

                            <div
                                className={
                                    styles.field
                                }
                            >
                                <label htmlFor="address_line2">
                                    address line 2
                                </label>

                                <input
                                    id="address_line2"
                                    type="text"
                                    {...formData.register(
                                        "address.addressLine2"
                                    )}
                                />
                            </div>

                            <div
                                className={
                                    styles.field
                                }
                            >
                                <label htmlFor="address_city">
                                    city
                                </label>

                                <input
                                    id="address_city"
                                    type="text"
                                    {...formData.register(
                                        "address.city"
                                    )}
                                />
                            </div>

                            <div
                                className={
                                    styles.field
                                }
                            >
                                <label htmlFor="address_state">
                                    state
                                </label>

                                <input
                                    id="address_state"
                                    type="text"
                                    {...formData.register(
                                        "address.state"
                                    )}
                                />
                            </div>

                            <div
                                className={
                                    styles.field
                                }
                            >
                                <label htmlFor="address_postcode">
                                    postcode
                                </label>

                                <input
                                    id="address_postcode"
                                    type="text"
                                    {...formData.register(
                                        "address.postalCode"
                                    )}
                                />
                            </div>
                        </div>
                    )}
                </div>
            </section>

            {/* -----------------------------------------
                SERVICE + PROMO
            ----------------------------------------- */}

            <section
                className={
                    styles.servicepromosection
                }
            >
                <div
                    className={styles.field}
                >
                    <label htmlFor="serviceId">
                        services
                    </label>

                    <select
                        id="serviceId"
                        {...formData.register(
                            "serviceId"
                        )}
                    >
                        <option value="">
                            select service
                        </option>

                        {services?.map(
                            (service) => (
                                <option
                                    key={service.id}
                                    value={service.id}
                                >
                                    {service.name}
                                </option>
                            )
                        )}
                    </select>
                </div>

                <div
                    className={styles.field}
                >
                    <label htmlFor="promoCode">
                        promo codes
                    </label>

                    <select
                        id="promoCode"
                        {...formData.register(
                            "promoCode"
                        )}
                    >
                        <option value="">
                            select promo code
                        </option>

                        {selectedService?.promoCodes?.filter(
                            (promoCode) => promoCode.isActive)?.map(
                                (promoCode) => (
                                    <option
                                        key={
                                            promoCode.id
                                        }
                                        value={
                                            promoCode.code
                                        }
                                    >
                                        {promoCode.code}
                                    </option>
                                )
                            )}
                    </select>
                </div>
            </section>

            {/* -----------------------------------------
                ITEM INFORMATION
            ----------------------------------------- */}

            <section
                className={
                    styles.iteminformationsection
                }
            >
                {selectedService?.prices?.[0]
                    ?.pricingType ===
                    "PER_ITEM" && (
                        <div
                            className={
                                styles.field
                            }
                        >
                            <label htmlFor="itemCount">
                                number of items
                            </label>

                            <input
                                id="itemCount"
                                type="number"
                                min="1"
                                {...formData.register(
                                    "itemCount",
                                    {
                                        valueAsNumber:
                                            true,
                                    }
                                )}
                            />
                        </div>
                    )}

                {selectedService?.prices?.[0]
                    ?.pricingType ===
                    "PER_KG" && (
                        <div
                            className={
                                styles.field
                            }
                        >
                            <label htmlFor="weight">
                                weight (kg)
                            </label>

                            <input
                                id="weight"
                                type="number"
                                step="0.01"
                                {...formData.register(
                                    "weight",
                                    {
                                        valueAsNumber:
                                            true,
                                    }
                                )}
                            />
                        </div>
                    )}

                {selectedService?.prices?.[0]
                    ?.pricingType ===
                    "FLAT_RATE" && (
                        <div
                            className={
                                styles.field
                            }
                        >
                            <label htmlFor="flat_rate">
                                flat rate
                            </label>

                            <input
                                id="flat_rate"
                                type="text"
                                placeholder={`${currencySymbol} ${selectedService.prices?.[0]?.amount ?? ""}`}
                                disabled
                            />
                        </div>
                    )}
            </section>

            {/* -----------------------------------------
                DELIVERY
            ----------------------------------------- */}

            <section
                className={
                    styles.deliveryinfosection
                }
            >
                <div
                    className={`${styles.field} ${styles.fullWidthField}`}
                >
                    <label htmlFor="deliveryType">
                        delivery type
                    </label>

                    <select
                        id="deliveryType"
                        defaultValue=""
                        {...formData.register(
                            "deliveryType"
                        )}
                    >
                        <option value="">
                            Select delivery type
                        </option>

                        {deliveryOpts.map(
                            (opt) => (
                                <option
                                    key={opt.value}
                                    value={opt.value}
                                >
                                    {opt.label}
                                </option>
                            )
                        )}
                    </select>
                </div>

                {bookingAddress && selectedDeliveryType && (
                    <div className={styles.fullWidthField}>
                        {serviceAreaQuote ? (
                            <p className={serviceAreaQuote.isCovered ? styles.coverageNote : styles.coverageWarning}>
                                {serviceAreaQuote.isCovered
                                    ? `Address is within ${serviceAreaQuote.serviceArea?.name ?? "a service area"}.`
                                    : "This address is outside an active service area. Choose a drop-off point instead."}
                                {selectedDeliveryType === "PICK_UP" && serviceAreaQuote.deliveryFee > 0 && (
                                    <span>
                                        {" "}Pickup delivery fee: {currencySymbol} {serviceAreaQuote.deliveryFee.toLocaleString()}
                                        {serviceAreaQuote.pickupTripType === "ROUND_TRIP" ? " (round trip)" : " (single trip)"}
                                    </span>
                                )}
                                {selectedDeliveryType === "DROP_OFF" && (
                                    <span> Drop-off bookings have no delivery fee.</span>
                                )}
                            </p>
                        ) : (
                            <p className={styles.coverageNote}>Checking service area for this address...</p>
                        )}
                    </div>
                )}

                {bookingBreakdown && (
                    <div className={styles.fullWidthField}>
                        <div className={styles.feeBreakdown}>
                            <div className={styles.breakdownRow}>
                                <span>Service subtotal</span>
                                <span>{currencySymbol} {bookingBreakdown.totalAmount.toLocaleString()}</span>
                            </div>
                            <div className={styles.breakdownRow}>
                                <span>Delivery fee{bookingBreakdown.pickupTripType === "ROUND_TRIP" ? " (round trip)" : ""}</span>
                                <span>{currencySymbol} {bookingBreakdown.deliveryFee.toLocaleString()}</span>
                            </div>
                            {bookingBreakdown.discountAmount > 0 && (
                                <div className={styles.breakdownRow}>
                                    <span>Discount</span>
                                    <span>- {currencySymbol} {bookingBreakdown.discountAmount.toLocaleString()}</span>
                                </div>
                            )}
                            <div className={`${styles.breakdownRow} ${styles.breakdownTotal}`}>
                                <span>Total to pay</span>
                                <span>{currencySymbol} {bookingBreakdown.finalAmount.toLocaleString()}</span>
                            </div>
                        </div>
                    </div>
                )}

                {selectedDeliveryType === "PICK_UP" && (
                    <div
                        className={styles.field}
                    >
                        <label htmlFor="pickupDate">
                            pickup Date
                        </label>
                        <input
                            id="pickupDate"
                            type="date"
                            {...formData.register("pickupDate")}
                        />
                        <label htmlFor="pickupTime">
                            pickup Time
                        </label>

                        <input
                            id="pickupTime"
                            type="time"
                            {...formData.register(
                                "pickupTime"
                            )}
                        />
                    </div>
                )}

                <div
                    className={styles.field}
                >
                    <label htmlFor="scheduledDate">
                        scheduled delivery Date
                    </label>

                    <input
                        id="scheduledDate"
                        type="date"
                        min={minScheduledDeliveryDate}
                        disabled={!bookingSettings?.data}
                        {...formData.register("scheduledDate", {
                            validate: (value) => {
                                if (!value || !bookingSettings?.data) return true;

                                return (
                                    value >= minScheduledDeliveryDate ||
                                    `Delivery date must be at least ${bookingSettings.data.minPickupDays} days from today`
                                );
                            },
                        })}
                    />
                    <label htmlFor="scheduledTime">
                        scheduled delivery Time
                    </label>

                    <input
                        id="scheduledTime"
                        type="time"
                        {...formData.register(
                            "scheduledTime"
                        )}
                    />
                </div>

                {selectedDeliveryType === "DROP_OFF" && (
                    <div
                        className={styles.field}
                    >
                        <label htmlFor="dropOffPointId">
                            drop off locations
                        </label>

                        <select
                            id="dropOffPointId"
                            {...formData.register(
                                "dropOffPointId"
                            )}
                        >
                            <option value="">
                                select drop off location
                            </option>

                            {dropOffPoints?.map(
                                (dropOffPoint) => (
                                    <option
                                        key={dropOffPoint.id}
                                        value={dropOffPoint.id}
                                    >
                                        {dropOffPoint.name}
                                    </option>
                                )
                            )}
                        </select>
                    </div>
                )}
            </section>

            {/* -----------------------------------------
                STAFF
            ----------------------------------------- */}

            {showStaffAssignedSlot && (
                <section
                    className={
                        styles.staffassignedslot
                    }
                >
                    {staffAssignedSlot ?? (
                        <>
                            <div
                                className={`${styles.field} ${styles.fullWidthField}`}
                            >
                                <label htmlFor="assignedToId">
                                    assign staff
                                </label>

                                <select
                                    id="assignedToId"
                                    {...formData.register(
                                        "assignedToId"
                                    )}
                                >
                                    <option value="">
                                        Unassigned
                                    </option>

                                    {staffOptions?.map(
                                        (staff) => (
                                            <option
                                                key={
                                                    staff.user.id
                                                }
                                                value={
                                                    staff.user.id
                                                }
                                            >
                                                {
                                                    staff
                                                        .user
                                                        .firstName
                                                }{" "}
                                                {
                                                    staff
                                                        .user
                                                        .lastName
                                                }
                                            </option>
                                        )
                                    )}
                                </select>
                            </div>

                            <div
                                className={`${styles.field} ${styles.fullWidthField}`}
                            >
                                {selectedAssignedToId && (
                                    <>
                                        <label htmlFor="date">
                                            assigned date
                                        </label>
                                        <input
                                            type="date"
                                            {...formData.register("date")}
                                        />

                                        <label htmlFor="time">
                                            assigned time
                                        </label>
                                        <input
                                            type="time"
                                            {...formData.register("time")}
                                        />
                                    </>
                                )}
                            </div>
                        </>
                    )}
                </section>
            )}

            {/* -----------------------------------------
                NOTES
            ----------------------------------------- */}

            <section
                className={
                    styles.specialnotesection
                }
            >
                <label htmlFor="additionalNotes">
                    Additional notes
                </label>

                <textarea
                    id="additionalNotes"
                    rows={4}
                    {...formData.register(
                        "additionalNotes"
                    )}
                />
            </section>

            {/* -----------------------------------------
                ACTIONS
            ----------------------------------------- */}

            <div
                className={styles.formactions}
            >
                {actions ?? (
                    <div
                        className={
                            styles.bookButtonContainer
                        }
                    >
                        <Button
                            text={
                                createBookingMutation.isPending
                                    ? "Booking..."
                                    : "Book"
                            }
                            type="submit"
                            className={
                                styles.bookButton
                            }
                            disabled={
                                createBookingMutation.isPending
                            }
                        />

                        {open && (
                            <span
                                className={
                                    styles.paymentdetailsnaction
                                }
                            >
                                <span
                                    className={
                                        styles.amountdisplay
                                    }
                                >
                                    {bookingAmount ??
                                        "Amount unavailable"}
                                </span>

                                <PaymentButton
                                    onClose={() => setOpen(false)}
                                    onPayLater={handleFormDataReset}
                                    className={styles.paymentbuttonoverlay}
                                    href={
                                        bookingIdState
                                            ? bookingref
                                            : undefined
                                    }
                                />
                            </span>
                        )}
                    </div>
                )}
            </div>
        </form>
    );
}

