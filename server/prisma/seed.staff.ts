import '../src/config/config.js';
import AuthUtils from '../src/modules/auth/auth.utils.js';
import prisma from '../src/config/prisma.js';

/**
 * Local UI-only seed. Creates a STAFF company user that can sign in immediately:
 * the account is verified and does not require a password change.
 * STAFF_EMAIL / STAFF_PASSWORD must be set in .env.
 */
const STAFF_PERMISSIONS = [
  'user:view',
  'booking:view',
  'booking:create',
  'booking:update',
  'bookingstatus:update',
  'service:view',
  'calendar:view',
  'calendar:create',
  'calendar:update',
  'timeslot:view',
  'timeslot:create',
  'timeslot:update',
  'payment:view',
];

async function seedStaff() {
  const STAFF_EMAIL = process.env.STAFF_EMAIL;
  const STAFF_PASSWORD = process.env.STAFF_PASSWORD;

  if (!STAFF_EMAIL || !STAFF_PASSWORD) {
    throw new Error('STAFF_EMAIL and STAFF_PASSWORD must be set in server/.env');
  }

  const staffRole = await prisma.companyRoleTitle.upsert({
    where: { title: 'STAFF' },
    update: { level: 8, permissions: STAFF_PERMISSIONS },
    create: {
      title: 'STAFF',
      level: 8,
      permissions: STAFF_PERMISSIONS,
    },
  });

  const password = await AuthUtils.hashPassword(STAFF_PASSWORD);

  const user = await prisma.user.upsert({
    where: { email: STAFF_EMAIL },
    update: {
      password,
      type: 'COMPANYUSER',
      roleId: staffRole.id,
      isActive: true,
      isVerified: true,
      emailVerifiedAt: new Date(),
      mustChangePassword: false,
    },
    create: {
      email: STAFF_EMAIL,
      password,
      type: 'COMPANYUSER',
      roleId: staffRole.id,
      firstName: 'Local',
      lastName: 'Staff',
      isActive: true,
      isVerified: true,
      emailVerifiedAt: new Date(),
      mustChangePassword: false,
    },
  });

  await prisma.profile.upsert({
    where: { userId: user.id },
    update: {},
    create: { userId: user.id },
  });

  console.log(`Test staff ready: ${STAFF_EMAIL} / ${STAFF_PASSWORD} (verified, no password change required)`);
}

seedStaff()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
