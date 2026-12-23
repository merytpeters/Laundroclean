"use client";

import { useMemo, useState } from "react";
import {
    useActivateDropOffPoint,
    useCreateDropOffPoint,
    useDeactivateDropOffPoint,
    useDropoffPoints,
    useUpdateDropOffPoint,
} from "src/hooks/locations/useDropoffPoints";
import { isValidPoint } from "src/utils/locationUtils";
import type { DropoffPointDto } from "src/types/location/location.dto";
import LocationMap from "./LocationMap";
import styles from "./AllServices.module.css";
import Button from "../Button/Button";
import { Client, CompanyUser } from "src/types/users/user";
import { DropOffPointPayload } from "src/types/location/location";
import ErrorState, { LoadingState } from "../ErrorState/ErrorState";
import { Can } from "src/components/ui/Modals/CompanyUser/Permissions/CanHavePermission";
import { PERMISSIONS } from "src/types/roles/permissions";
import { useAuth } from "src/context/AuthContext";

export type CloseProps = {
    onClose: () => void;
    usertype?: CompanyUser | Client;
};

type DropoffFormState = { name: string; address: string };
const emptyForm: DropoffFormState = { name: "", address: "" };

export default function DropOffLocation({ onClose, usertype }: CloseProps) {
    const { authUser } = useAuth();
    const effectiveUser = authUser ?? usertype;
    const isCompanyUser = effectiveUser?.type === "COMPANYUSER";
    const { data, isLoading, error } = useDropoffPoints({ params: isCompanyUser ? {} : { isActive: true } });
    const createMutation = useCreateDropOffPoint();
    const updateMutation = useUpdateDropOffPoint();
    const deactivateMutation = useDeactivateDropOffPoint();
    const activateMutation = useActivateDropOffPoint();

    const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingPoint, setEditingPoint] = useState<DropoffPointDto | null>(null);
    const [formData, setFormData] = useState<DropoffFormState>(emptyForm);

    const dropoffPoints = useMemo(() => {
        const raw = data?.data;
        return Array.isArray(raw) ? raw : [];
    }, [data]);

    const selectedPoint = dropoffPoints.find((p) => p.id === selectedPointId) ?? null;
    const fallbackPoint = dropoffPoints.find((p) => p.isActive && isValidPoint(p)) ?? dropoffPoints[0] ?? null;
    const activePoint = selectedPoint ?? fallbackPoint;
    const validPoint = isValidPoint(activePoint) ? activePoint : null;

    const resetForm = () => {
        setFormData(emptyForm);
        setIsFormOpen(false);
        setEditingPoint(null);
    };

    const openCreate = () => {
        setEditingPoint(null);
        setFormData(emptyForm);
        setIsFormOpen(true);
    };

    const openEdit = (point: DropoffPointDto) => {
        setEditingPoint(point);
        setFormData({ name: point.name ?? "", address: point.address ?? "" });
        setIsFormOpen(true);
    };

    const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const payload: DropOffPointPayload = { name: formData.name.trim(), address: formData.address.trim() };
        if (!payload.name || !payload.address) return;

        if (editingPoint) {
            updateMutation.mutate({ id: editingPoint.id, payload }, { onSuccess: () => resetForm() });
            return;
        }
        createMutation.mutate({ payload }, { onSuccess: () => resetForm() });
    };

    const handleToggleStatus = (point: DropoffPointDto) => {
        const nextAction = point.isActive ? "deactivate" : "reactivate";
        if (!window.confirm(`Are you sure you want to ${nextAction} "${point.name}"? Existing bookings will keep their historical reference.`)) return;
        if (point.isActive) deactivateMutation.mutate(point.id);
        else activateMutation.mutate(point.id);
    };

    if (isLoading) return <LoadingState message="Loading drop-off locations..." />;
    if (error) return <ErrorState message={`Error loading drop-off locations: ${error.message}`} />;

    return (
        <div className={styles.locationContainer}>
            <div className={styles.mapHeader}>
                <h4>Drop-Off Locations</h4>
                {isCompanyUser && !isFormOpen && (
                    <Can
                        permission={PERMISSIONS.DROPOFF.CREATE}
                        fallback={<span className={styles.metaText}>No permission to create drop-off points.</span>}
                    >
                        <Button
                            text={dropoffPoints.length === 0 ? "Create First Drop off point" : "Create Drop off point"}
                            onClick={openCreate}
                            className={styles.addservicebtn}
                        />
                    </Can>
                )}
            </div>

            {isCompanyUser && dropoffPoints.length === 0 && !isFormOpen && (
                <div className={styles.emptyStateRow}>
                    <p>No drop-off points found.</p>
                    <Can
                        permission={PERMISSIONS.DROPOFF.CREATE}
                        fallback={<span className={styles.metaText}>Ask an admin to grant dropoff:create.</span>}
                    >
                        <Button text="Create first drop-off point" onClick={openCreate} className={styles.addservicebtn} />
                    </Can>
                </div>
            )}

            {isFormOpen && isCompanyUser && (
                <form onSubmit={handleSubmit} className={styles.locationForm}>
                    <p className={styles.newdropoffHeader}>{editingPoint ? `Edit ${editingPoint.name}` : (dropoffPoints.length === 0 ? "Add Your First Drop off location" : "Add a New Drop off Location")}</p>
                    <legend><b>{editingPoint ? "Update this drop-off point. Existing bookings keep their saved reference." : "Create a new drop off point where clients can drop their laundry."}</b></legend>
                    <div className={styles.formgroup}>
                        <div className={styles.formitem}>
                            <label htmlFor="dropoff-name">Drop off location name</label>
                            <input id="dropoff-name" type="text" value={formData.name} onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))} required minLength={2} />
                        </div>
                        <div className={styles.formitem}>
                            <label htmlFor="dropoff-address">Address</label>
                            <input id="dropoff-address" type="text" value={formData.address} onChange={(e) => setFormData((p) => ({ ...p, address: e.target.value }))} required minLength={8} />
                        </div>
                    </div>
                    <div className={styles.actionbuttons}>
                        <Button type="button" text="Cancel" onClick={resetForm} className={styles.cancelbutton} />
                        <Can permission={editingPoint ? PERMISSIONS.DROPOFF.UPDATE : PERMISSIONS.DROPOFF.CREATE}>
                            <Button text={editingPoint ? "Save Changes" : "Save"} type="submit" className={styles.savebtn} disabled={createMutation.isPending || updateMutation.isPending} />
                        </Can>
                    </div>
                </form>
            )}

            <div className={styles.mapWrapper}>
                {validPoint ? (
                    <LocationMap marker={{ lat: validPoint.lat, lng: validPoint.lng, address: validPoint.address }} height="500px" />
                ) : (
                    <div className={styles.noMapContainer}>
                        <p>No mappable drop-off location found. Select a point or add coordinates via a valid address.</p>
                        {isCompanyUser && !isFormOpen && dropoffPoints.length === 0 && (
                            <Can permission={PERMISSIONS.DROPOFF.CREATE}>
                                <Button text="Create first drop-off point" onClick={openCreate} className={styles.addservicebtn} />
                            </Can>
                        )}
                    </div>
                )}
                <button className={styles.mapCloseButton} onClick={onClose}>✕ Close</button>
            </div>

            <div className={styles.dropoffPointsList}>
                <h4>Drop-Off Points ({dropoffPoints.length})</h4>
                {dropoffPoints.length === 0 ? (
                    <div className={styles.emptyContainer}>No drop-off locations found.</div>
                ) : (
                    <ul>
                        {dropoffPoints.map((point) => (
                            <li
                                key={point.id}
                                onClick={() => setSelectedPointId(point.id)}
                                className={`${styles.listItem} ${selectedPointId === point.id ? styles.selectedItem : ""}`}
                                style={{ cursor: "pointer" }}
                            >
                                <div className={styles.listItemMain}>
                                    <strong>{point.name}</strong>
                                    <div className={styles.pointDetails}>{point.address}</div>
                                    <span className={styles.metaText}>{point.lat != null && point.lng != null ? `Coords: ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : "Coordinates unavailable"}</span>
                                </div>
                                <div className={styles.listItemActions}>
                                    {isCompanyUser && (
                                        <Can permission={PERMISSIONS.DROPOFF.UPDATE}>
                                            <button type="button" className={styles.iconButton} onClick={(e) => { e.stopPropagation(); openEdit(point); }} aria-label={`Edit ${point.name}`}>Edit</button>
                                        </Can>
                                    )}
                                    {isCompanyUser && (
                                        point.isActive ? (
                                            <Can permission={PERMISSIONS.DROPOFF.DELETE}>
                                                <button type="button" className={styles.iconButtonDanger} onClick={(e) => { e.stopPropagation(); handleToggleStatus(point); }} aria-label={`Deactivate ${point.name}`} disabled={deactivateMutation.isPending}>Deactivate</button>
                                            </Can>
                                        ) : (
                                            <Can permission={PERMISSIONS.DROPOFF.ACTIVATE}>
                                                <button type="button" className={styles.iconButton} onClick={(e) => { e.stopPropagation(); handleToggleStatus(point); }} aria-label={`Reactivate ${point.name}`} disabled={activateMutation.isPending}>Reactivate</button>
                                            </Can>
                                        )
                                    )}
                                    {point.isActive ? <span className={styles.activeBadge}>Active</span> : <span className={styles.inactiveBadge}>Inactive</span>}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}
