"use client";

import { useMemo, useState } from "react";
import {
    useActivateServiceArea,
    useCreateServiceArea,
    useDeactivateServiceArea,
    useServiceAreas,
    useUpdateServiceArea,
} from "src/hooks/locations/useServiceAreas";
import { isValidArea, getCenter, getRadius } from "src/utils/locationUtils";
import { DeliveryTripType, ServiceAreaPayload, ServiceAreaResponse, UpdateServiceAreaPayload } from "src/types/location/location";
import LocationMap from "./LocationMap";
import styles from "./AllServices.module.css";
import { CloseProps } from "./DropOffLocation";
import Button from "../Button/Button";
import ErrorState, { LoadingState } from "../ErrorState/ErrorState";
import { Can } from "src/components/ui/Modals/CompanyUser/Permissions/CanHavePermission";
import { PERMISSIONS } from "src/types/roles/permissions";
import { useAuth } from "src/context/AuthContext";

type AreaFormState = {
    name: string;
    latMin: string;
    latMax: string;
    lngMin: string;
    lngMax: string;
    pickupDeliveryFee: string;
    pickupTripType: DeliveryTripType;
};

const emptyForm: AreaFormState = {
    name: "",
    latMin: "",
    latMax: "",
    lngMin: "",
    lngMax: "",
    pickupDeliveryFee: "",
    pickupTripType: "SINGLE_TRIP",
};

const toNumberOrUndefined = (value: string) => {
    if (value.trim() === "") return undefined;
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
};

const formatFee = (value?: number | string) =>
    value === undefined || value === null ? "Not set" : Number(value).toLocaleString();

export default function ServiceAreaLocation({ onClose, usertype }: CloseProps) {
    const { authUser } = useAuth();
    // Prefer the live auth user (has role/permissions) over the page prop.
    const effectiveUser = authUser ?? usertype;
    const isCompanyUser = effectiveUser?.type === "COMPANYUSER";
    const { data, isLoading, error } = useServiceAreas({ params: isCompanyUser ? {} : { isActive: true } });
    const createMutation = useCreateServiceArea();
    const updateMutation = useUpdateServiceArea();
    const deactivateMutation = useDeactivateServiceArea();
    const activateMutation = useActivateServiceArea();

    const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
    const [isCreating, setIsCreating] = useState(false);
    const [editingArea, setEditingArea] = useState<ServiceAreaResponse | null>(null);
    const [form, setForm] = useState<AreaFormState>(emptyForm);

    const areas = useMemo(() => {
        const raw = data?.data;
        return Array.isArray(raw) ? raw : [];
    }, [data]);

    const selectedArea = areas.find((a) => a.id === selectedAreaId) ?? null;
    const fallbackArea = areas.find(isValidArea) ?? areas[0] ?? null;
    const activeArea = selectedArea ?? fallbackArea;
    const center = activeArea ? getCenter(activeArea) : null;
    const radius = activeArea ? getRadius(activeArea) : 0;

    const resetForm = () => {
        setForm(emptyForm);
        setIsCreating(false);
        setEditingArea(null);
    };

    const openCreate = () => {
        setEditingArea(null);
        setSelectedAreaId(null);
        setForm(emptyForm);
        setIsCreating(true);
    };

    const openEdit = (area: ServiceAreaResponse) => {
        setIsCreating(false);
        setEditingArea(area);
        setSelectedAreaId(area.id);
        setForm({
            name: area.name ?? "",
            latMin: area.latMin?.toString() ?? "",
            latMax: area.latMax?.toString() ?? "",
            lngMin: area.lngMin?.toString() ?? "",
            lngMax: area.lngMax?.toString() ?? "",
            pickupDeliveryFee: area.pickupDeliveryFee?.toString() ?? "",
            pickupTripType: area.pickupTripType ?? "SINGLE_TRIP",
        });
    };

    const buildPayload = (): ServiceAreaPayload | UpdateServiceAreaPayload => {
        const payload: ServiceAreaPayload = { name: form.name.trim() };
        const latMin = toNumberOrUndefined(form.latMin);
        const latMax = toNumberOrUndefined(form.latMax);
        const lngMin = toNumberOrUndefined(form.lngMin);
        const lngMax = toNumberOrUndefined(form.lngMax);
        if (latMin !== undefined) payload.latMin = latMin;
        if (latMax !== undefined) payload.latMax = latMax;
        if (lngMin !== undefined) payload.lngMin = lngMin;
        if (lngMax !== undefined) payload.lngMax = lngMax;

        const pickupFee = toNumberOrUndefined(form.pickupDeliveryFee);
        if (pickupFee !== undefined && pickupFee >= 0) payload.pickupDeliveryFee = pickupFee;
        payload.pickupTripType = form.pickupTripType;
        return payload;
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const payload = buildPayload();
        if (!payload.name) return;

        if (editingArea) {
            updateMutation.mutate({ id: editingArea.id, payload }, { onSuccess: () => resetForm() });
            return;
        }
        createMutation.mutate({ payload: payload as ServiceAreaPayload }, { onSuccess: () => resetForm() });
    };

    const handleToggleStatus = (area: ServiceAreaResponse) => {
        const nextAction = area.isActive ? "deactivate" : "reactivate";
        if (!window.confirm(`Are you sure you want to ${nextAction} "${area.name}"?`)) return;
        if (area.isActive) deactivateMutation.mutate(area.id);
        else activateMutation.mutate(area.id);
    };

    if (isLoading) return <LoadingState message="Loading service areas..." />;
    if (error) return <ErrorState message={`Error loading service areas: ${error.message}`} />;

    return (
        <div className={styles.locationContainer}>
            <div className={styles.mapHeader}>
                <h4>Service Area Locations</h4>
                {isCompanyUser && (
                    <Can
                        permission={PERMISSIONS.SERVICEAREA.CREATE}
                        fallback={<span className={styles.metaText}>No permission to create service areas.</span>}
                    >
                        <Button onClick={openCreate} text="+ Create Service Area" className={styles.createServicareabtn} />
                    </Can>
                )}
            </div>

            {isCompanyUser && areas.length === 0 && !isCreating && !editingArea && (
                <div className={styles.emptyStateRow}>
                    <p>No service areas found.</p>
                    <Can
                        permission={PERMISSIONS.SERVICEAREA.CREATE}
                        fallback={<span className={styles.metaText}>Ask an admin to grant servicearea:create.</span>}
                    >
                        <Button onClick={openCreate} text="Create first service area" className={styles.createServicareabtn} />
                    </Can>
                </div>
            )}

            <div className={styles.mapWrapper}>
                <LocationMap
                    circle={center ? { lat: center.lat, lng: center.lng, radius } : undefined}
                    bounds={activeArea && isValidArea(activeArea) ? {
                        minLat: activeArea.latMin,
                        maxLat: activeArea.latMax,
                        minLng: activeArea.lngMin,
                        maxLng: activeArea.lngMax,
                    } : undefined}
                    height="500px"
                    drawMode={isCreating}
                    onAreaCreated={(bounds) => {
                        setForm((prev) => ({
                            ...prev,
                            latMin: String(bounds.minLat),
                            latMax: String(bounds.maxLat),
                            lngMin: String(bounds.minLng),
                            lngMax: String(bounds.maxLng),
                        }));
                    }}
                />
                <button className={styles.mapCloseButton} onClick={onClose}>✕ Close</button>
            </div>

            {(isCreating || editingArea) && isCompanyUser && (
                <form className={styles.modal} onSubmit={handleSubmit}>
                    <h3>{editingArea ? `Edit Service Area` : "New Service Area"}</h3>
                    <input
                        placeholder="Service area name"
                        value={form.name}
                        onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                        required
                        minLength={2}
                    />
                    <div className={styles.boundsGrid}>
                        <label>Lat Min<input type="number" step="any" value={form.latMin} onChange={(e) => setForm((p) => ({ ...p, latMin: e.target.value }))} /></label>
                        <label>Lat Max<input type="number" step="any" value={form.latMax} onChange={(e) => setForm((p) => ({ ...p, latMax: e.target.value }))} /></label>
                        <label>Lng Min<input type="number" step="any" value={form.lngMin} onChange={(e) => setForm((p) => ({ ...p, lngMin: e.target.value }))} /></label>
                        <label>Lng Max<input type="number" step="any" value={form.lngMax} onChange={(e) => setForm((p) => ({ ...p, lngMax: e.target.value }))} /></label>
                    </div>
                    <p className={styles.helperText}>Leave bounds empty to geocode from the area name. Provide all four bounds to use exact coordinates.</p>
                    <div className={styles.boundsGrid}>
                        <label>Pickup delivery fee
                            <input type="number" step="0.01" min="0" value={form.pickupDeliveryFee} onChange={(e) => setForm((p) => ({ ...p, pickupDeliveryFee: e.target.value }))} />
                        </label>
                        <label>Fee covers
                            <select value={form.pickupTripType} onChange={(e) => setForm((p) => ({ ...p, pickupTripType: e.target.value as DeliveryTripType }))}>
                                <option value="SINGLE_TRIP">Single trip (one leg)</option>
                                <option value="ROUND_TRIP">Round trip (pickup + return)</option>
                            </select>
                        </label>
                    </div>
                    <p className={styles.helperText}>The amount above is charged as-is for pickup bookings. It is snapshotted into each booking and recorded as a separate DELIVERY expense when payment succeeds. Drop-off bookings have no delivery fee.</p>
                    <div className={styles.actionRow}>
                        <Button type="button" text="Cancel" onClick={resetForm} className={styles.cancelbutton} />
                        <Can permission={editingArea ? PERMISSIONS.SERVICEAREA.UPDATE : PERMISSIONS.SERVICEAREA.CREATE}>
                            <Button type="submit" text={editingArea ? "Save Changes" : "Create Area"} className={styles.savebtn} disabled={createMutation.isPending || updateMutation.isPending} />
                        </Can>
                    </div>
                </form>
            )}

            <div className={styles.serviceAreasList}>
                <h4>Service Areas ({areas.length})</h4>
                {areas.length === 0 ? (
                    <div className={styles.emptyContainer}>No service areas found.</div>
                ) : (
                    <ul>
                        {areas.map((area) => (
                            <li
                                key={area.id}
                                onClick={() => setSelectedAreaId(area.id)}
                                className={`${styles.listItem} ${selectedAreaId === area.id ? styles.selectedItem : ""}`}
                                style={{ cursor: "pointer" }}
                            >
                                <div className={styles.listItemMain}>
                                    <strong>{area.name}</strong>
                                    <span className={styles.metaText}>
                                        {isValidArea(area)
                                            ? `Bounds: ${area.latMin.toFixed(4)}, ${area.lngMin.toFixed(4)} → ${area.latMax.toFixed(4)}, ${area.lngMax.toFixed(4)}`
                                            : "No boundary coordinates yet"}
                                    </span>
                                    <span className={styles.metaText}>
                                        Pickup delivery fee: {formatFee(area.pickupDeliveryFee)} ({area.pickupTripType === "ROUND_TRIP" ? "round trip" : "single trip"})
                                    </span>
                                </div>
                                <div className={styles.listItemActions}>
                                    {isCompanyUser && (
                                        <Can permission={PERMISSIONS.SERVICEAREA.UPDATE}>
                                            <button type="button" className={styles.iconButton} onClick={(e) => { e.stopPropagation(); openEdit(area); }} aria-label={`Edit ${area.name}`}>Edit</button>
                                        </Can>
                                    )}
                                    {isCompanyUser && (
                                        area.isActive ? (
                                            <Can permission={PERMISSIONS.SERVICEAREA.DELETE}>
                                                <button type="button" className={styles.iconButtonDanger} onClick={(e) => { e.stopPropagation(); handleToggleStatus(area); }} aria-label={`Deactivate ${area.name}`} disabled={deactivateMutation.isPending}>Deactivate</button>
                                            </Can>
                                        ) : (
                                            <Can permission={PERMISSIONS.SERVICEAREA.ACTIVATE}>
                                                <button type="button" className={styles.iconButton} onClick={(e) => { e.stopPropagation(); handleToggleStatus(area); }} aria-label={`Reactivate ${area.name}`} disabled={activateMutation.isPending}>Reactivate</button>
                                            </Can>
                                        )
                                    )}
                                    {area.isActive ? <span className={styles.activeBadge}>Active</span> : <span className={styles.inactiveBadge}>Inactive</span>}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}
