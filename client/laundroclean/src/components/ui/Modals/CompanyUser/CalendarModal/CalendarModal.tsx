import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { DateSelectArg, EventInput } from "@fullcalendar/core/index.js";
import { useEffect, useMemo, useState } from "react";
import styles from "./CalendarModal.module.css";
import { useAuth } from "src/context/AuthContext";
import { useCreateCalendarRow, useCalendarRows, useCreateTimeSlot } from "src/hooks/calendar/useCalendar";
import { useGetUsers } from "src/hooks/companyUser/useUser/useUser";
import type { CalendarRowWithTimeSlotsDto } from "src/types/calendar/calendar.dto";

const isSameDay = (a: Date, b: Date) =>
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate();

export default function CalendarModal() {
    const { authUser } = useAuth();
    const isAdmin = authUser?.type === "COMPANYUSER" && authUser.uiRole === "ADMIN";
    const [selectedUserId, setSelectedUserId] = useState<string>(authUser?.id ?? "");

    useEffect(() => {
        if (authUser?.id) {
            setSelectedUserId((previousValue) => previousValue || authUser.id);
        }
    }, [authUser?.id]);

    const { data: usersData } = useGetUsers(
        { type: "COMPANYUSER" },
        { type: "COMPANYUSER" },
        { enabled: isAdmin }
    );

    const createCalendarRowMutation = useCreateCalendarRow();
    const createTimeSlotMutation = useCreateTimeSlot();

    const calendarParams = useMemo(
        () => ({ userId: selectedUserId || authUser?.id }),
        [selectedUserId, authUser?.id]
    );

    const { data: calendarRowsData, isFetching } = useCalendarRows({
        params: calendarParams,
        enabled: Boolean(authUser?.type === "COMPANYUSER"),
    });

    const calendarRows = useMemo<CalendarRowWithTimeSlotsDto[]>(() => {
        if (!calendarRowsData) return [];
        return Array.isArray(calendarRowsData) ? calendarRowsData : [calendarRowsData];
    }, [calendarRowsData]);

    const events = useMemo<EventInput[]>(() => {
        const eventItems: EventInput[] = [];

        for (const row of calendarRows) {
            const rowDate = new Date(row.date);

            if (!row.timeSlots || row.timeSlots.length === 0) {
                eventItems.push({
                    id: `calendar-${row.id}`,
                    title: "Scheduled",
                    start: rowDate.toISOString(),
                    allDay: true,
                });
                continue;
            }

            for (const slot of row.timeSlots) {
                eventItems.push({
                    id: slot.id,
                    title: `Slot (${slot.maxBookings})`,
                    start: new Date(slot.startTime).toISOString(),
                    end: new Date(slot.endTime).toISOString(),
                    allDay: false,
                });
            }
        }

        return eventItems;
    }, [calendarRows]);

    const handleDateSelect = async (selectionInfo: DateSelectArg) => {
        if (authUser?.type !== "COMPANYUSER") return;

        const targetUserId = selectedUserId || authUser.id;
        const selectedStart = new Date(selectionInfo.start);

        const existingCalendarRow = calendarRows.find((row) =>
            row.userId === targetUserId && isSameDay(new Date(row.date), selectedStart)
        );

        let targetCalendarId = existingCalendarRow?.id;

        if (!targetCalendarId) {
            const createdCalendar = await createCalendarRowMutation.mutateAsync({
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
    };

    const users = usersData?.data ?? [];

    return (
        <div className={styles.calendarmodalcontainer}>
            {isAdmin && (
                <label className={styles.filterBar}>
                    <span>Staff calendar</span>
                    <select
                        value={selectedUserId}
                        onChange={(event) => setSelectedUserId(event.target.value)}
                    >
                        <option value="">Select a staff member</option>
                        {users.map((entry) => (
                            <option key={entry.user.id} value={entry.user.id}>
                                {entry.user.firstName} {entry.user.lastName} {entry.user.email}
                            </option>
                        ))}
                    </select>
                </label>
            )}

            <FullCalendar
                plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
                initialView="timeGridWeek"
                headerToolbar={{
                    left: "prev, next today",
                    center: "title",
                    right: "dayGridMonth, timeGridWeek, timeGridDay"
                }}
                editable={true}
                selectable={true}
                selectMirror={true}
                dayMaxEvents={true}
                events={events}
                select={handleDateSelect}
                // eventClick={handleEventClick}
                // eventChange={handleEventChange}
                height="80vh"
            />
            {isFetching && <p>Loading schedules...</p>}
        </div>
    )
}