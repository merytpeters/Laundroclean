import request from 'supertest';
import { jest } from '@jest/globals';
import { PromoType, TokenType, UserType } from '@prisma/client';
import jwt from 'jsonwebtoken';
import app from '../../src/app';
import config from '../../src/config/config';
import prisma from '../../src/config/prisma';
import AuthUtils from '../../src/modules/auth/auth.utils';
import PromoController from '../../src/modules/promocode/promo.controller';

const clientOneEmail = 'public-promo-client-one@test.com';
const clientTwoEmail = 'public-promo-client-two@test.com';
const staffEmail = 'public-promo-staff@test.com';
const serviceName = 'Public Promo Scope Service';
const promoCode = 'PUBLIC_PROMO_SCOPE';
const testEmails = [clientOneEmail, clientTwoEmail, staffEmail];

const accessToken = (id: string, type: UserType) =>
    jwt.sign(
        { id, type, tokenType: TokenType.ACCESS },
        config.JWT_SECRET,
        { expiresIn: '5m' }
    );

describe('Public promo usage privacy', () => {
    let clientOneToken = '';
    let staffToken = '';
    let clientOneId = '';
    let clientTwoId = '';

    beforeAll(async () => {
        const existingPromo = await prisma.promoCode.findUnique({ where: { code: promoCode } });
        if (existingPromo) {
            await prisma.promoUsage.deleteMany({ where: { promoCodeId: existingPromo.id } });
            await prisma.promoCode.delete({ where: { id: existingPromo.id } });
        }

        const users = await prisma.user.findMany({
            where: { email: { in: testEmails } },
            select: { id: true },
        });
        const userIds = users.map((user) => user.id);
        await prisma.promoUsage.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });

        const existingService = await prisma.service.findFirst({ where: { name: serviceName } });
        if (existingService) {
            await prisma.service.delete({ where: { id: existingService.id } });
        }

        const password = await AuthUtils.hashPassword('PublicPromoPass123!');
        const clientOne = await prisma.user.create({
            data: {
                email: clientOneEmail,
                password,
                type: UserType.CLIENT,
                isActive: true,
                isVerified: true,
                mustChangePassword: false,
            },
        });
        const clientTwo = await prisma.user.create({
            data: {
                email: clientTwoEmail,
                password,
                type: UserType.CLIENT,
                isActive: true,
                isVerified: true,
                mustChangePassword: false,
            },
        });
        const staff = await prisma.user.create({
            data: {
                email: staffEmail,
                password,
                type: UserType.COMPANYUSER,
                isActive: true,
                mustChangePassword: false,
            },
        });

        const service = await prisma.service.create({
            data: { name: serviceName, description: 'Public promo scope test service' },
        });
        const promo = await prisma.promoCode.create({
            data: {
                code: promoCode,
                description: 'Public promo scope test',
                serviceId: service.id,
                type: PromoType.FIXED_AMOUNT,
                value: 500,
                isActive: true,
                timesUsed: 6,
                usageLimit: 10,
            },
        });

        await prisma.promoUsage.createMany({
            data: [
                { userId: clientOne.id, promoCodeId: promo.id, timesUsed: 1 },
                { userId: clientTwo.id, promoCodeId: promo.id, timesUsed: 5 },
            ],
        });

        clientOneId = clientOne.id;
        clientTwoId = clientTwo.id;
        clientOneToken = accessToken(clientOne.id, UserType.CLIENT);
        staffToken = accessToken(staff.id, UserType.COMPANYUSER);
    });

    afterAll(async () => {
        const promo = await prisma.promoCode.findUnique({ where: { code: promoCode } });
        if (promo) {
            await prisma.promoUsage.deleteMany({ where: { promoCodeId: promo.id } });
            await prisma.promoCode.delete({ where: { id: promo.id } });
        }

        const users = await prisma.user.findMany({
            where: { email: { in: testEmails } },
            select: { id: true },
        });
        await prisma.promoUsage.deleteMany({
            where: { userId: { in: users.map((user) => user.id) } },
        });
        await prisma.user.deleteMany({ where: { email: { in: testEmails } } });

        const service = await prisma.service.findFirst({ where: { name: serviceName } });
        if (service) {
            await prisma.service.delete({ where: { id: service.id } });
        }

        await prisma.$disconnect();
    });

    const findTestPromo = (body: { data?: unknown }) => {
        const promos = Array.isArray(body.data) ? body.data : [];
        return promos.find((promo: { code?: string }) => promo.code === promoCode);
    };

    it('does not expose promo usages to unauthenticated callers', async () => {
        const res = await request(app).get('/api/v1/promocodes');

        expect(res.status).toBe(200);
        const promo = findTestPromo(res.body);
        expect(promo).toBeDefined();
        expect(promo).not.toHaveProperty('promoUsages');
        expect(promo).toHaveProperty('timesUsed', 6);
    });

    it('does not expose promo usages when the access token is invalid', async () => {
        const res = await request(app)
            .get('/api/v1/promocodes')
            .set('Authorization', 'Bearer invalid-token');

        expect(res.status).toBe(200);
        expect(findTestPromo(res.body)).not.toHaveProperty('promoUsages');
    });

    it('only returns the authenticated client own promo usages', async () => {
        const res = await request(app)
            .get('/api/v1/promocodes')
            .set('Authorization', `Bearer ${clientOneToken}`);

        expect(res.status).toBe(200);
        const promo = findTestPromo(res.body);
        expect(promo.promoUsages).toHaveLength(1);
        expect(promo.promoUsages[0]).toMatchObject({
            userId: clientOneId,
            timesUsed: 1,
        });
        expect(promo.promoUsages[0].userId).not.toBe(clientTwoId);
    });

    it('does not expose promo usages to non-admin company users', async () => {
        const res = await request(app)
            .get('/api/v1/promocodes')
            .set('Authorization', `Bearer ${staffToken}`);

        expect(res.status).toBe(200);
        expect(findTestPromo(res.body)).not.toHaveProperty('promoUsages');
    });

    it('still returns all promo usages to an admin', async () => {
        const json = jest.fn();
        const req = {
            user: {
                id: 'admin-id',
                type: UserType.COMPANYUSER,
                role: { title: 'ADMIN' },
            },
        } as any;
        const res = { status: jest.fn().mockReturnThis(), json } as any;

        await PromoController.getPromos(req, res, jest.fn() as any);

        const payload = json.mock.calls[0][0] as { data: Array<{ code: string; promoUsages: unknown[] }> };
        const promo = payload.data.find((item) => item.code === promoCode);
        expect(promo?.promoUsages).toHaveLength(2);
    });
});
