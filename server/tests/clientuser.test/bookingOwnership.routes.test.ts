import request from 'supertest';
import {
    BookingStatus,
    Currency,
    DeliveryType,
    PricingType,
    TokenType,
    UserType,
} from '@prisma/client';
import jwt from 'jsonwebtoken';
import app from '../../src/app';
import config from '../../src/config/config';
import prisma from '../../src/config/prisma';
import AuthUtils from '../../src/modules/auth/auth.utils';

const ownerEmail = 'booking-ownership-owner@test.com';
const otherEmail = 'booking-ownership-other@test.com';
const serviceName = 'Booking Ownership Test Service';
const testEmails = [ownerEmail, otherEmail];

const accessToken = (id: string) =>
    jwt.sign(
        { id, type: UserType.CLIENT, tokenType: TokenType.ACCESS },
        config.JWT_SECRET,
        { expiresIn: '5m' }
    );

describe('Client booking write ownership', () => {
    let ownerToken = '';
    let otherToken = '';
    let bookingId = '';

    beforeAll(async () => {
        const users = await prisma.user.findMany({
            where: { email: { in: testEmails } },
            select: { id: true },
        });
        const userIds = users.map((user) => user.id);
        const profiles = await prisma.profile.findMany({
            where: { userId: { in: userIds } },
            select: { id: true },
        });
        const profileIds = profiles.map((profile) => profile.id);

        await prisma.booking.deleteMany({ where: { profileId: { in: profileIds } } });
        await prisma.profile.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });

        const service = await prisma.service.findFirst({ where: { name: serviceName } });
        if (service) {
            await prisma.servicePrice.deleteMany({ where: { serviceId: service.id } });
            await prisma.service.delete({ where: { id: service.id } });
        }

        const password = await AuthUtils.hashPassword('OwnershipPass123!');
        const owner = await prisma.user.create({
            data: {
                email: ownerEmail,
                password,
                type: UserType.CLIENT,
                isActive: true,
                isVerified: true,
                mustChangePassword: false,
            },
        });
        const other = await prisma.user.create({
            data: {
                email: otherEmail,
                password,
                type: UserType.CLIENT,
                isActive: true,
                isVerified: true,
                mustChangePassword: false,
            },
        });

        const ownerProfile = await prisma.profile.create({
            data: { userId: owner.id, phoneNumber: '0800000001' },
        });

        const newService = await prisma.service.create({
            data: { name: serviceName, description: 'Ownership test service' },
        });
        await prisma.servicePrice.create({
            data: {
                serviceId: newService.id,
                amount: '150',
                currency: Currency.NAIRA,
                pricingType: PricingType.PER_KG,
                isActive: true,
            },
        });

        const booking = await prisma.booking.create({
            data: {
                profileId: ownerProfile.id,
                customBookingId: `OWNERSHIP-${Date.now()}`,
                serviceId: newService.id,
                unitPrice: 150,
                currency: Currency.NAIRA,
                pricingType: PricingType.PER_KG,
                totalAmount: 450,
                status: BookingStatus.PENDING,
                deliveryType: DeliveryType.DROP_OFF,
                weight: 3,
            },
        });

        ownerToken = accessToken(owner.id);
        otherToken = accessToken(other.id);
        bookingId = booking.id;
    });

    afterAll(async () => {
        const users = await prisma.user.findMany({
            where: { email: { in: testEmails } },
            select: { id: true },
        });
        const userIds = users.map((user) => user.id);
        const profiles = await prisma.profile.findMany({
            where: { userId: { in: userIds } },
            select: { id: true },
        });

        await prisma.booking.deleteMany({
            where: { profileId: { in: profiles.map((profile) => profile.id) } },
        });
        await prisma.profile.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });

        const service = await prisma.service.findFirst({ where: { name: serviceName } });
        if (service) {
            await prisma.servicePrice.deleteMany({ where: { serviceId: service.id } });
            await prisma.service.delete({ where: { id: service.id } });
        }

        await prisma.$disconnect();
    });

    it('rejects another client updating a booking', async () => {
        const res = await request(app)
            .patch(`/api/v1/client/bookings/${bookingId}`)
            .set('Authorization', `Bearer ${otherToken}`)
            .send({ additionalNotes: 'Not my booking', weight: 4 });

        expect(res.status).toBe(403);

        const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
        expect(booking?.additionalNote).toBeNull();
        expect(booking?.weight).toBe(3);
    });

    it('rejects another client cancelling a booking', async () => {
        const res = await request(app)
            .patch(`/api/v1/client/bookings/cancel/${bookingId}`)
            .set('Authorization', `Bearer ${otherToken}`);

        expect(res.status).toBe(403);

        const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
        expect(booking?.status).toBe(BookingStatus.PENDING);
        expect(booking?.deletedAt).toBeNull();
    });

    it('rejects another client cancelling through the booking status route', async () => {
        const res = await request(app)
            .patch(`/api/v1/client/bookings-status/${bookingId}`)
            .set('Authorization', `Bearer ${otherToken}`)
            .send({ status: BookingStatus.CANCELLED });

        expect(res.status).toBe(403);

        const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
        expect(booking?.status).toBe(BookingStatus.PENDING);
        expect(booking?.deletedAt).toBeNull();
    });

    it('still allows the owning client to update then cancel their booking', async () => {
        const updateRes = await request(app)
            .patch(`/api/v1/client/bookings/${bookingId}`)
            .set('Authorization', `Bearer ${ownerToken}`)
            .send({ additionalNotes: 'Owner note', weight: 3 });

        expect(updateRes.status).toBe(200);

        const cancelRes = await request(app)
            .patch(`/api/v1/client/bookings/cancel/${bookingId}`)
            .set('Authorization', `Bearer ${ownerToken}`);

        expect(cancelRes.status).toBe(200);

        const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
        expect(booking?.additionalNote).toBe('Owner note');
        expect(booking?.status).toBe(BookingStatus.CANCELLED);
        expect(booking?.deletedAt).not.toBeNull();
    });
});
