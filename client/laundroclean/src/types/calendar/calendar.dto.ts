export type CalendarRowDto = {
    id: string;
    userId: string;
    date: string;
    notes?: string;
    createdAt?: string;
    updatedAt?: string;
}


export type TimeSlotsDto = {
    id: string;
    staffCalendarId: string;
    startTime: string;
    endTime: string;
    maxBookings: number;
    notes?: string;
    createdAt?: string;
    updatedAt?: string;
    deletedAt?: string;
    bookings: {
        customBookingId: string;
        status: boolean;
    }[];
};

type timeSlots = {
    timeSlots?: TimeSlotsDto[];
}

export type CalendarRowWithTimeSlotsDto = CalendarRowDto & timeSlots