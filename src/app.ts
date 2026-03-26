import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

import { env } from './config/env';
import { apiLimiter } from './middleware/rateLimiter';
import { notFound, errorHandler } from './middleware/errorHandler';
import { authenticate } from './middleware/auth';
import { getDashboard } from './controllers/dashboardController';

import authRoutes        from './routes/auth';
import companyRoutes     from './routes/company';
import accountRoutes     from './routes/accounts';
import contactRoutes     from './routes/contacts';
import itemRoutes        from './routes/items';
import taxRateRoutes     from './routes/taxRates';
import bankAccountRoutes from './routes/bankAccounts';
import invoiceRoutes     from './routes/invoices';
import billRoutes        from './routes/bills';
import paymentRoutes     from './routes/payments';
import journalRoutes     from './routes/journals';
import reportRoutes      from './routes/reports';

const app = express();

// ─── Keselamatan ─────────────────────────────────────────────
app.use(helmet());
app.use(cors({ origin: '*', methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'], allowedHeaders: ['Content-Type','Authorization'] }));

// ─── Parsing ──────────────────────────────────────────────────
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// ─── Log ──────────────────────────────────────────────────────
app.use(morgan(env.isDev ? 'dev' : 'combined'));

// ─── Had Kadar ────────────────────────────────────────────────
app.use('/api', apiLimiter);

// ─── Semak Kesihatan ──────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: env.APP_NAME, timestamp: new Date().toISOString() });
});

// ─── Maklumat API ─────────────────────────────────────────────
app.get('/api', (_req, res) => {
  res.json({
    success: true,
    message: `${env.APP_NAME} API v1.0`,
    endpoints: {
      auth:         '/api/auth',
      dashboard:    '/api/dashboard',
      company:      '/api/company',
      accounts:     '/api/accounts',
      contacts:     '/api/contacts',
      items:        '/api/items',
      taxRates:     '/api/tax-rates',
      bankAccounts: '/api/bank-accounts',
      invoices:     '/api/invoices',
      bills:        '/api/bills',
      payments:     '/api/payments',
      journals:     '/api/journal-entries',
      reports:      '/api/reports',
    },
  });
});

// ─── Laluan ───────────────────────────────────────────────────
app.use('/api/auth',           authRoutes);
app.use('/api/dashboard',      authenticate, getDashboard as express.RequestHandler);
app.use('/api/company',        companyRoutes);
app.use('/api/accounts',       accountRoutes);
app.use('/api/contacts',       contactRoutes);
app.use('/api/items',          itemRoutes);
app.use('/api/tax-rates',      taxRateRoutes);
app.use('/api/bank-accounts',  bankAccountRoutes);
app.use('/api/invoices',       invoiceRoutes);
app.use('/api/bills',          billRoutes);
app.use('/api/payments',       paymentRoutes);
app.use('/api/journal-entries', journalRoutes);
app.use('/api/reports',        reportRoutes);

// ─── Pengendalian Ralat ───────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

// ─── Mulakan Pelayan ──────────────────────────────────────────
const server = app.listen(env.PORT, () => {
  console.log(`\n${'═'.repeat(50)}`);
  console.log(`  ${env.APP_NAME}`);
  console.log(`  URL  : ${env.APP_URL}`);
  console.log(`  Port : ${env.PORT}`);
  console.log(`  Mod  : ${env.NODE_ENV}`);
  console.log(`${'═'.repeat(50)}\n`);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT',  () => server.close(() => process.exit(0)));

export default app;
