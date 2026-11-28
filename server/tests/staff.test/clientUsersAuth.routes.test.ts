import request from 'supertest';
import { TokenType, UserType } from '@prisma/client';
import jwt from 'jsonwebtoken';
import app from '../../src/app';
import config from '../../src/config/config';
import { PERMISSIONS } from '../../src/constants/permissions';
import prisma from '../../src/config/prisma';
import AuthUtils from '../../src/modules/auth/auth.utils';

const staffEmail = 'staff-client-users-auth@test.com';
const noPermissionEmail = 'staff-client-users-no-permission@test.com';
const clientEmail = 'staff-client-users-client@test.com';
const viewRoleTitle = 'STAFF_CLIENT_USERS_VIEW';
const noPermissionRoleTitle = 'STAFF_CLIENT_USERS_NO_VIEW';
const testEmails = [staffEmail, noPermissionEmail, clientEmail];

const accessToken = (id: string, type: UserType) =>
    jwt.sign(
        { id, type, tokenType: TokenType.ACCESS },
        config.JWT_SECRET,
        { expiresIn: '5m' }
    );

describe('Staff client-users route authentication', () => {
    let staffToken = '';
    let noPermissionToken = '';
    let clientToken = '';

    beforeAll(async () => {
        await prisma.user.deleteMany({ where: { email: { in: testEmails } } });
        await prisma.companyRoleTitle.deleteMany({
            where: { title: { in: [viewRoleTitle, noPermissionRoleTitle] } },
        });

        const password = await AuthUtils.hashPassword('StaffAuthPass123!');
        const viewRole = await prisma.companyRoleTitle.create({
            data: {
                title: viewRoleTitle,
                level: 5,
                permissions: [PERMISSIONS.USER.VIEW],
            },
        });
        const noPermissionRole = await prisma.companyRoleTitle.create({
            data: {
                title: noPermissionRoleTitle,
                level: 5,
                permissions: [],
            },
        });

        const staff = await prisma.user.create({
            data: {
                email: staffEmail,
                password,
                type: UserType.COMPANYUSER,
                role: { connect: { id: viewRole.id } },
                isActive: true,
                mustChangePassword: false,
            },
        });
        const noPermissionStaff = await prisma.user.create({
            data: {
                email: noPermissionEmail,
                password,
                type: UserType.COMPANYUSER,
                role: { connect: { id: noPermissionRole.id } },
                isActive: true,
                mustChangePassword: false,
            },
        });
        const client = await prisma.user.create({
            data: {
                email: clientEmail,
                password,
                type: UserType.CLIENT,
                isActive: true,
                isVerified: true,
                mustChangePassword: false,
            },
        });

        staffToken = accessToken(staff.id, UserType.COMPANYUSER);
        noPermissionToken = accessToken(noPermissionStaff.id, UserType.COMPANYUSER);
        clientToken = accessToken(client.id, UserType.CLIENT);
    });

    afterAll(async () => {
        await prisma.user.deleteMany({ where: { email: { in: testEmails } } });
        await prisma.companyRoleTitle.deleteMany({
            where: { title: { in: [viewRoleTitle, noPermissionRoleTitle] } },
        });
        await prisma.$disconnect();
    });

    it('rejects unauthenticated requests', async () => {
        const res = await request(app).get('/api/v1/staff/client-users');

        expect(res.status).toBe(401);
    });

    it('rejects client users', async () => {
        const res = await request(app)
            .get('/api/v1/staff/client-users')
            .set('Authorization', `Bearer ${clientToken}`);

        expect(res.status).toBe(403);
    });

    it('still requires the user:view permission', async () => {
        const res = await request(app)
            .get('/api/v1/staff/client-users')
            .set('Authorization', `Bearer ${noPermissionToken}`);

        expect(res.status).toBe(403);
    });

    it('allows staff users with the user:view permission', async () => {
        const res = await request(app)
            .get('/api/v1/staff/client-users')
            .set('Authorization', `Bearer ${staffToken}`);

        expect(res.status).toBe(200);
        expect(res.body).toHaveProperty('success', true);
    });
});
