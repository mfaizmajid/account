import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';

import { env } from './config/env';
import { apiLimiter } from './middleware/rateLimiter';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

import authRoutes from './routes/auth';
import userRoutes from './routes/users';
import companyRoutes from './routes/company';
import departmentRoutes from './routes/departments';
import profileRoutes from './routes/profile';
import auditRoutes from './routes/audit';

const app = express();

// Security middleware
app.use(helmet());
app.use(cors({
  origin: [env.FRONTEND_URL, env.APP_URL],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Request parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Logging
if (env.isDev) {
  app.use(morgan('dev'));
} else {
  app.use(morgan('combined'));
}

// Static files (avatars)
app.use('/uploads', express.static(path.resolve(env.UPLOAD_PATH)));

// Rate limiting
app.use('/api', apiLimiter);

// Health check
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: env.APP_NAME,
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    environment: env.NODE_ENV,
  });
});

// API info
app.get('/api', (_req, res) => {
  res.json({
    success: true,
    message: `Selamat datang ke ${env.APP_NAME} API`,
    version: '1.0.0',
    endpoints: {
      auth: '/api/auth',
      users: '/api/users',
      company: '/api/company',
      departments: '/api/departments',
      profile: '/api/profile',
      auditLogs: '/api/audit-logs',
    },
    documentation: `${env.APP_URL}/api`,
  });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/company', companyRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/audit-logs', auditRoutes);

// 404 handler
app.use(notFoundHandler);

// Error handler
app.use(errorHandler);

// Start server
const server = app.listen(env.PORT, () => {
  console.log(`\n========================================`);
  console.log(`  ${env.APP_NAME}`);
  console.log(`  Server berjalan pada port ${env.PORT}`);
  console.log(`  URL: ${env.APP_URL}`);
  console.log(`  Persekitaran: ${env.NODE_ENV}`);
  console.log(`========================================\n`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('[Server] SIGTERM diterima, menutup pelayan...');
  server.close(() => {
    console.log('[Server] Pelayan ditutup');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('\n[Server] SIGINT diterima, menutup pelayan...');
  server.close(() => {
    console.log('[Server] Pelayan ditutup');
    process.exit(0);
  });
});

export default app;
