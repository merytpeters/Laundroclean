import '../src/config/config.js';
import AuthUtils from '../src/modules/auth/auth.utils.js';
import prisma from '../src/config/prisma.js';

/**
 * Local UI-only seed. Creates a verified CLIENT that can sign in immediately.
 * CLIENT_EMAIL / CLIENT_PASSWORD must be set in .env.
 */
async function seedClient() {
  const CLIENT_EMAIL = process.env.CLIENT_EMAIL;
  const CLIENT_PASSWORD = process.env.CLIENT_PASSWORD;

  if (!CLIENT_EMAIL || !CLIENT_PASSWORD) {
    throw new Error('CLIENT_EMAIL and CLIENT_PASSWORD must be set in server/.env');
  }

  const password = await AuthUtils.hashPassword(CLIENT_PASSWORD);

  const user = await prisma.user.upsert({
    where: { email: CLIENT_EMAIL },
    update: {
      password,
      type: 'CLIENT',
      roleId: null,
      firstName: 'Local',
      lastName: 'Client',
      isActive: true,
      isVerified: true,
      emailVerifiedAt: new Date(),
      mustChangePassword: false,
    },
    create: {
      email: CLIENT_EMAIL,
      password,
      type: 'CLIENT',
      firstName: 'Local',
      lastName: 'Client',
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

  console.log(`Test client ready: ${CLIENT_EMAIL} / ${CLIENT_PASSWORD} (verified, no password change required)`);
}

seedClient()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
