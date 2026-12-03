import cors from 'cors';
import express from 'express';
import path from 'path';
import nunjucks from 'nunjucks';
import config from './config/config.js';
import { errorHandler } from './middlewares/errorHandler.js';
import { AuthRoutes } from './modules/auth/index.js';
import { AdminRoutes, RolesRoutes, AdminUsersRoutes, AdminServiceRoutes, AdminBookingRoutes, AdminCalendarRoutes, AdminPromoRoutes } from './modules/admin/index.js';
import { AdminPromoUsageRoutes } from './modules/admin/admin.routes/analysis/index.js';
import PromoPublicRoutes from './modules/promocode/promocode.routes.js';
import { EmailRoutes } from './modules/emailService/index.js';
import { ProfileRoutes } from './modules/common/index.js';
import { LaundrocleanservicesRoutes } from './modules/laundrocleanservices/index.js';
import { StaffServiceRoutes, StaffBookingRoutes, StaffCalendarRoutes, UsersRouteForStaff } from './modules/staff/index.js';
import { ClientServiceRoutes, ClientBookingRoutes, GetCompanyBankAccount } from './modules/clientuser/index.js';
import { ServicepriceRoutes } from './modules/serviceprice/index.js';
import { DropOffPointRoutes } from './modules/locations/index.js';
import { ServiceAreaRoutes } from './modules/locations/index.js';
import swaggerUi from 'swagger-ui-express';
import swaggerSpec from './config/swagger.js';
import { globalLimiter, rateLimitDiagnostics } from './middlewares/rateLimiter.js';
import { POSDeviceRoutes } from './modules/financialtransactions/devices/index.js';
import { CompanyBankAccountRoutes, PaymentRoutes, WebhookRoutes } from './modules/financialtransactions/index.js';
import { AdminDashboardRoutes, StaffDashboardRoutes } from './modules/dashboard/index.js';
import { AnalysisRoutes } from './modules/analysis/index.js';


const app = express();

// Set TRUST_PROXY when deployed behind a reverse proxy so IP-based buckets use the
// real client IP instead of the proxy address. Leave unset for direct connections.
if (config.TRUST_PROXY !== undefined) {
  app.set('trust proxy', config.TRUST_PROXY);
}

const templatesPath = config.TEMPLATES_PATH;
const corsOptions = {
  origin: config.ALLOWED_ORIGINS,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
};


nunjucks.configure(templatesPath, {
  autoescape: true,
  express: app,
});

app.set('view engine', 'html');
// parse JSON bodies
app.use(express.json());

app.use(
  cors(corsOptions)
);

app.options(/.*/, cors(corsOptions));

app.use(globalLimiter);
app.use(rateLimitDiagnostics);

{/* EmailRoutes and static css for test purpose */}
app.use(express.static(path.join(templatesPath, 'styles')));
app.use('/templates', EmailRoutes);

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.set('view engine', 'html');

app.use('/api/v1/auth', AuthRoutes);
// important that AdminServiceRoutes comes before StaffServiceRoutes if not express does not hit all routes
app.use('/api/v1/admin', AdminRoutes, RolesRoutes, AdminUsersRoutes, AdminServiceRoutes, AdminBookingRoutes, AdminPromoRoutes, AdminPromoUsageRoutes, StaffServiceRoutes, AdminCalendarRoutes);
app.use('/api/v1/admin/dashboard', AdminDashboardRoutes);
app.use('/api/v1/admin/analysis', AdminPromoUsageRoutes, AnalysisRoutes);
app.use('/api/v1/promocodes', PromoPublicRoutes);
app.use('/api/v1/profile', ProfileRoutes);
app.use('/api/v1/services', LaundrocleanservicesRoutes);
app.use('/api/v1/service-price', ServicepriceRoutes);
app.use('/api/v1/staff', StaffServiceRoutes, StaffBookingRoutes, StaffCalendarRoutes, UsersRouteForStaff);
app.use('/api/v1/staff/dashboard', StaffDashboardRoutes);
app.use('/api/v1/client', ClientServiceRoutes, ClientBookingRoutes);
app.use('/api/v1/dropoffpoint', DropOffPointRoutes);
app.use('/api/v1/servicearea', ServiceAreaRoutes);
app.use('/api/v1/posdevices', POSDeviceRoutes);
app.use('/api/v1/payments', PaymentRoutes);
app.use('/api/v1/webhooks', WebhookRoutes);
app.use('/api/v1/company-bank-account', CompanyBankAccountRoutes);
app.use('/api/v1/client/company-bank-account', GetCompanyBankAccount,);

app.use(errorHandler);

app.get('/api', (req, res) => {
    res.json({ message: 'LaundroClean is running' });
});

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

export default app;
