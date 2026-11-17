
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";

import type {
    DateSelectArg,
    EventInput,
    EventClickArg,
    EventChangeArg,
} from "@fullcalendar/core";

import { useEffect, useMemo, useState } from "react";
import styles from "./CalendarModal.module.css";

import { useAuth } from "src/context/AuthContext";

import {
    useCreateCalendarRow,
    useCalendarRows,
    useCreateTimeSlot,
    useUpdateTimeSlot,
    useDeleteTimeSlot,
    useDeleteCalendarRow,
    useUpdateCalendarRow,
} from "src/hooks/calendar/useCalendar";

import { useGetUsers } from "src/hooks/companyUser/useUser/useUser";

import type {
    CalendarRowWithTimeSlotsDto,
} from "src/types/calendar/calendar.dto";

// Compare calendar dates using local date values
const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

// Convert Date to datetime-local input format
const toLocalDateTimeInput = (date: Date) => {
    const pad = (value: number) => String(value).padStart(2, "0");

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

// Convert Date to date input format
const toLocalDateInput = (date: Date) => {
    const pad = (value: number) => String(value).padStart(2, "0");

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

type EditingSlot = {
    id: string;
    calendarRowId: string;
    startTime: string;
    endTime: string;
    maxBookings: number;
    notes?: string;
};

type EditingCalendarRow = {
    id: string;
    date: string;
};

export default function CalendarModal() {
    const { authUser } = useAuth();

    const isAdmin =
        authUser?.type === "COMPANYUSER" &&
        authUser.uiRole === "ADMIN";

    const [selectedUserId, setSelectedUserId] = useState<string>(
        authUser?.id ?? ""
    );

    const [editingSlot, setEditingSlot] =
        useState<EditingSlot | null>(null);

    const [editingCalendarRow, setEditingCalendarRow] =
        useState<EditingCalendarRow | null>(null);

    useEffect(() => {
        if (authUser?.id) {
            setSelectedUserId(
                (previousValue) => previousValue || authUser.id
            );
        }
    }, [authUser?.id]);

    // Fetch staff users for admin calendar filtering
    const { data: usersData } = useGetUsers(
        { type: "COMPANYUSER" },
        { type: "COMPANYUSER" },
        { enabled: isAdmin }
    );

    // Calendar mutations
    const createCalendarRowMutation = useCreateCalendarRow();
    const createTimeSlotMutation = useCreateTimeSlot();

    const updateCalendarRowMutation = useUpdateCalendarRow();
    const deleteCalendarRowMutation = useDeleteCalendarRow();

    const updateTimeSlotMutation = useUpdateTimeSlot();
    const deleteTimeSlotMutation = useDeleteTimeSlot();

    // Calendar query parameters
    const calendarParams = useMemo(
        () => ({
            userId: selectedUserId || authUser?.id,
        }),
        [selectedUserId, authUser?.id]
    );

    const {
        data: calendarRowsData,
        isFetching,
    } = useCalendarRows({
        params: calendarParams,
        enabled: Boolean(authUser?.type === "COMPANYUSER"),
    });

    // Normalize calendar response
    const calendarRows = useMemo<CalendarRowWithTimeSlotsDto[]>(() => {
        if (!calendarRowsData) return [];

        return Array.isArray(calendarRowsData)
            ? calendarRowsData
            : [calendarRowsData];
    }, [calendarRowsData]);

    // Convert calendar rows and timeslots into FullCalendar events
    const events = useMemo<EventInput[]>(() => {
        const eventItems: EventInput[] = [];

        for (const row of calendarRows) {
            const rowDate = new Date(row.date);

            // Always render the parent calendar row.
            // This allows editing the calendar date even when
            // the row already contains timeslots.
            eventItems.push({
                id: `calendar-${row.id}`,
                title: `Scheduled (${row.timeSlots?.length ?? 0})`,
                start: toLocalDateInput(rowDate),
                allDay: true,
                editable: false,
                extendedProps: {
                    calendarRowId: row.id,
                    eventType: "calendar-row",
                },
            });

            // Render the individual timeslots
            for (const slot of row.timeSlots ?? []) {
                eventItems.push({
                    id: slot.id,
                    title: `Slot (${slot.maxBookings})`,
                    start: new Date(slot.startTime).toISOString(),
                    end: new Date(slot.endTime).toISOString(),
                    allDay: false,
                    startEditable: true,
                    durationEditable: true,
                    extendedProps: {
                        calendarRowId: row.id,
                        eventType: "timeslot",
                        maxBookings: slot.maxBookings,
                        notes: slot.notes ?? "",
                    },
                });
            }
        }

        return eventItems;
    }, [calendarRows]);

    // Create calendar row if one doesn't exist,
    // then create the timeslot against that row.
    const handleDateSelect = async (selectionInfo: DateSelectArg) => {
        if (authUser?.type !== "COMPANYUSER") return;

        const targetUserId = selectedUserId || authUser.id;

        const selectedStart = new Date(selectionInfo.start);

        const existingCalendarRow = calendarRows.find((row) =>
            row.userId === targetUserId &&
            isSameDay(new Date(row.date), selectedStart)
        );

        let targetCalendarId = existingCalendarRow?.id;

        try {
            if (!targetCalendarId) {
                const createdCalendar =
                    await createCalendarRowMutation.mutateAsync({
                        payload: {
                            userId: targetUserId,
                            date: selectedStart.toISOString(),
                        },
                    });

                targetCalendarId = createdCalendar?.data?.id;
            }

            if (!targetCalendarId || selectionInfo.allDay) {
                return;
            }

            await createTimeSlotMutation.mutateAsync({
                payload: {
                    staffCalendarId: targetCalendarId,
                    startTime: selectedStart.toISOString(),
                    endTime: new Date(selectionInfo.end).toISOString(),
                    maxBookings: 1,
                },
            });
        } catch (error) {
            console.error("Failed to create calendar schedule", error);
        }
    };

    // Open the appropriate editor based on event type
    const handleEventClick = (info: EventClickArg) => {
        const { event } = info;

        const eventType = event.extendedProps.eventType;

        // Edit parent calendar row
        if (eventType === "calendar-row") {
            const calendarRowId = event.extendedProps.calendarRowId;

            if (!calendarRowId || !event.start) return;

            setEditingCalendarRow({
                id: calendarRowId,
                date: toLocalDateInput(event.start),
            });

            return;
        }

        // Edit timeslot
        if (eventType !== "timeslot") return;

        if (!event.start || !event.end) return;

        setEditingSlot({
            id: event.id,
            calendarRowId: event.extendedProps.calendarRowId,
            startTime: toLocalDateTimeInput(event.start),
            endTime: toLocalDateTimeInput(event.end),
            maxBookings: event.extendedProps.maxBookings,
            notes: event.extendedProps.notes ?? "",
        });
    };

    // Update calendar row
    const handleUpdateCalendarRow = async () => {
        if (!editingCalendarRow?.date) return;

        try {
            await updateCalendarRowMutation.mutateAsync({
                calendarId: editingCalendarRow.id,
                payload: {
                    date: new Date(
                        `${editingCalendarRow.date}T00:00:00`
                    ).toISOString(),
                },
            });

            setEditingCalendarRow(null);
        } catch (error) {
            console.error("Failed to update calendar row", error);
        }
    };

    // Delete calendar row
    const handleDeleteCalendarRow = async () => {
        if (!editingCalendarRow) return;

        const confirmed = window.confirm(
            "Are you sure you want to delete this calendar date?"
        );

        if (!confirmed) return;

        try {
            await deleteCalendarRowMutation.mutateAsync(
                editingCalendarRow.id
            );

            setEditingCalendarRow(null);
        } catch (error) {
            console.error("Failed to delete calendar row", error);
        }
    };

    // Update timeslot
    const handleUpdateTimeSlot = async () => {
        if (!editingSlot) return;

        const start = new Date(editingSlot.startTime);
        const end = new Date(editingSlot.endTime);

        if (
            !editingSlot.startTime ||
            !editingSlot.endTime ||
            Number.isNaN(start.getTime()) ||
            Number.isNaN(end.getTime()) ||
            end <= start ||
            !Number.isInteger(Number(editingSlot.maxBookings)) ||
            Number(editingSlot.maxBookings) < 1
        ) {
            return;
        }

        try {
            await updateTimeSlotMutation.mutateAsync({
                timeslotId: editingSlot.id,
                payload: {
                    startTime: start.toISOString(),
                    endTime: end.toISOString(),
                    maxBookings: Number(editingSlot.maxBookings),
                    notes: editingSlot.notes,
                },
            });

            setEditingSlot(null);
        } catch (error) {
            console.error("Failed to update timeslot", error);
        }
    };

    // Delete timeslot
    const handleDeleteTimeSlot = async () => {
        if (!editingSlot) return;

        const confirmed = window.confirm(
            "Are you sure you want to delete this timeslot?"
        );

        if (!confirmed) return;

        try {
            await deleteTimeSlotMutation.mutateAsync(editingSlot.id);

            setEditingSlot(null);
        } catch (error) {
            console.error("Failed to delete timeslot", error);
        }
    };

    // Persist drag-and-drop and resize operations
    const handleEventChange = async (info: EventChangeArg) => {
        const { event, revert } = info;

        if (event.extendedProps.eventType !== "timeslot") {
            revert();
            return;
        }

        if (!event.start || !event.end) {
            revert();
            return;
        }

        try {
            await updateTimeSlotMutation.mutateAsync({
                timeslotId: event.id,
                payload: {
                    startTime: event.start.toISOString(),
                    endTime: event.end.toISOString(),
                    maxBookings: Number(
                        event.extendedProps.maxBookings
                    ),
                    notes: event.extendedProps.notes ?? "",
                },
            });
        } catch (error) {
            revert();

            console.error("Failed to reschedule timeslot", error);
        }
    };

    const users = usersData?.data ?? [];

    return (
        <div className={styles.calendarmodalcontainer}>

            {/* Admin staff selector */}
            {isAdmin && (
                <label className={styles.filterBar}>
                    <span>Staff calendar</span>

                    <select
                        value={selectedUserId}
                        onChange={(event) =>
                            setSelectedUserId(event.target.value)
                        }
                    >
                        <option value="">
                            Select a staff member
                        </option>

                        {users.map((entry) => (
                            <option
                                key={entry.user.id}
                                value={entry.user.id}
                            >
                                {entry.user.firstName}{" "}
                                {entry.user.lastName}{" "}
                                {entry.user.email}
                            </option>
                        ))}
                    </select>
                </label>
            )}

            {/* FullCalendar */}
            <FullCalendar
                plugins={[
                    dayGridPlugin,
                    timeGridPlugin,
                    interactionPlugin,
                ]}
                initialView="timeGridWeek"
                headerToolbar={{
                    left: "prev,next today",
                    center: "title",
                    right: "dayGridMonth,timeGridWeek,timeGridDay",
                }}
                editable={true}
                selectable={
                    !createCalendarRowMutation.isPending &&
                    !createTimeSlotMutation.isPending &&
                    !deleteCalendarRowMutation.isPending
                }
                selectMirror={true}
                dayMaxEvents={true}
                events={events}
                select={handleDateSelect}
                eventClick={handleEventClick}
                eventChange={handleEventChange}
                eventOverlap={false}
                selectOverlap={false}
                height="80vh"
            />

            {isFetching && <p>Loading schedules...</p>}

            {/* Calendar row editing modal */}
            {editingCalendarRow && (
                <div className={styles.editModalOverlay}>
                    <div className={styles.editModal}>
                        <h3>Edit scheduled date</h3>

                        <label>
                            Calendar date

                            <input
                                type="date"
                                value={editingCalendarRow.date}
                                onChange={(event) =>
                                    setEditingCalendarRow((previous) =>
                                        previous
                                            ? {
                                                ...previous,
                                                date: event.target.value,
                                            }
                                            : null
                                    )
                                }
                            />
                        </label>

                        <div className={styles.modalActions}>
                            <button
                                type="button"
                                onClick={() =>
                                    setEditingCalendarRow(null)
                                }
                                disabled={
                                    updateCalendarRowMutation.isPending ||
                                    deleteCalendarRowMutation.isPending
                                }
                            >
                                Cancel
                            </button>

                            <button
                                type="button"
                                onClick={handleDeleteCalendarRow}
                                disabled={
                                    updateCalendarRowMutation.isPending ||
                                    deleteCalendarRowMutation.isPending
                                }
                            >
                                {deleteCalendarRowMutation.isPending
                                    ? "Deleting..."
                                    : "Delete"}
                            </button>

                            <button
                                type="button"
                                onClick={handleUpdateCalendarRow}
                                disabled={
                                    updateCalendarRowMutation.isPending ||
                                    deleteCalendarRowMutation.isPending
                                }
                            >
                                {updateCalendarRowMutation.isPending
                                    ? "Saving..."
                                    : "Save changes"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Timeslot editing modal */}
            {editingSlot && (
                <div className={styles.editModalOverlay}>
                    <div className={styles.editModal}>
                        <h3>Edit timeslot</h3>

                        <label>
                            Start time

                            <input
                                type="datetime-local"
                                value={editingSlot.startTime}
                                onChange={(event) =>
                                    setEditingSlot((previous) =>
                                        previous
                                            ? {
                                                ...previous,
                                                startTime: event.target.value,
                                            }
                                            : null
                                    )
                                }
                            />
                        </label>

                        <label>
                            End time

                            <input
                                type="datetime-local"
                                value={editingSlot.endTime}
                                onChange={(event) =>
                                    setEditingSlot((previous) =>
                                        previous
                                            ? {
                                                ...previous,
                                                endTime: event.target.value,
                                            }
                                            : null
                                    )
                                }
                            />
                        </label>

                        <label>
                            Maximum bookings

                            <input
                                type="number"
                                min={1}
                                step={1}
                                value={editingSlot.maxBookings}
                                onChange={(event) =>
                                    setEditingSlot((previous) =>
                                        previous
                                            ? {
                                                ...previous,
                                                maxBookings: Number(
                                                    event.target.value
                                                ),
                                            }
                                            : null
                                    )
                                }
                            />
                        </label>

                        <label>
                            Notes

                            <textarea
                                value={editingSlot.notes ?? ""}
                                onChange={(event) =>
                                    setEditingSlot((previous) =>
                                        previous
                                            ? {
                                                ...previous,
                                                notes: event.target.value,
                                            }
                                            : null
                                    )
                                }
                            />
                        </label>

                        <div className={styles.modalActions}>
                            <button
                                type="button"
                                onClick={() => setEditingSlot(null)}
                                disabled={
                                    updateTimeSlotMutation.isPending ||
                                    deleteTimeSlotMutation.isPending
                                }
                            >
                                Cancel
                            </button>

                            <button
                                type="button"
                                onClick={handleDeleteTimeSlot}
                                disabled={
                                    deleteTimeSlotMutation.isPending ||
                                    updateTimeSlotMutation.isPending
                                }
                            >
                                {deleteTimeSlotMutation.isPending
                                    ? "Deleting..."
                                    : "Delete"}
                            </button>

                            <button
                                type="button"
                                onClick={handleUpdateTimeSlot}
                                disabled={
                                    updateTimeSlotMutation.isPending ||
                                    deleteTimeSlotMutation.isPending
                                }
                            >
                                {updateTimeSlotMutation.isPending
                                    ? "Saving..."
                                    : "Save changes"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

