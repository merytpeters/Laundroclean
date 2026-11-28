import { CurrencyTypeValue } from "./laundroservices";

export type PromoType = "PERCENTAGE" | "FIXED_AMOUNT"
export type PromoTypeDisplayValue = "percentage" | "fixed amount"

export type PromoDetail = {
    id: string;
    code: string;
    description?: string;
    timesUsed?: number;
    expiresAt: string;
    type: PromoType;
    value: number;
    currency?: CurrencyTypeValue;
    serviceId?: string;
    createdAt?: string;
    updatedAt?: string;
    deletedAt?: string;
    startsAt?: string;
    usageLimit?: number;
    perUserLimit?: number;
    isActive: boolean;
}

export type PromoCodePayload = {
    code: string;
    description?: string;
    serviceId?: string;
    expiresAt: string;
    type: PromoType;
    value: number;
    currency?: CurrencyTypeValue;
    startsAt?: string;
    usageLimit?: number;
    perUserLimit?: number;
    isActive: true;
}

export type PromoCodeFormValues =
    Omit<PromoCodePayload, "startsAt" | "expiresAt"> & {
        startsAt: string;
        startTime: string;
        expiresAt: string;
        expiryTime: string;
    };

export type UpdatePromoCodePayload = {
    code?: string;
    description?: string;
    expiresAt?: string;
    type?: PromoType;
    value: number;
    currency?: CurrencyTypeValue;
    startsAt?: string;
    usageLimit?: number;
    perUserLimit?: number;
    isActive: boolean;
}

export type UpdatePromoCodeFormValues =
    Omit<UpdatePromoCodePayload, "startsAt" | "expiresAt"> & {
        startsAt: string;
        startTime: string;
        expiresAt: string;
        expiryTime: string;
    };

{/*export interface PromoCodeResponse {
    data: PromoDetail[];
    pagination: {
        page: number;
        limit: number;
       total: number;
    }
}*/}

export const PromoTypeDropDownOptions = [
    {value: "", label: "select promo type"},
    {value: "PERCENTAGE", label: "%"},
    {value: "FIXED_AMOUNT", label: "fixed amount"}
]

export function mappedPromoType(promoType: PromoType): PromoTypeDisplayValue {
    switch(promoType) {
        case "PERCENTAGE":
            return "percentage"
        case "FIXED_AMOUNT":
            return "fixed amount"
        default:
            throw new Error(`Unknown delivery type: ${promoType}`)
    }
}