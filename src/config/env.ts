import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function required(key: string): string {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required environment variable: ${key}`);
  return val;
}

function optional(key: string, defaultValue: string): string {
  return process.env[key] ?? defaultValue;
}

export const env = {
  NODE_ENV: optional('NODE_ENV', 'development'),
  PORT: parseInt(optional('PORT', '3000'), 10),

  DATABASE_URL: optional('DATABASE_URL', 'file:./dev.db'),

  JWT_ACCESS_SECRET: optional('JWT_ACCESS_SECRET', 'access_secret_dev_only'),
  JWT_REFRESH_SECRET: optional('JWT_REFRESH_SECRET', 'refresh_secret_dev_only'),
  JWT_ACCESS_EXPIRES_IN: optional('JWT_ACCESS_EXPIRES_IN', '15m'),
  JWT_REFRESH_EXPIRES_IN: optional('JWT_REFRESH_EXPIRES_IN', '7d'),

  SMTP_HOST: optional('SMTP_HOST', 'smtp.ethereal.email'),
  SMTP_PORT: parseInt(optional('SMTP_PORT', '587'), 10),
  SMTP_SECURE: optional('SMTP_SECURE', 'false') === 'true',
  SMTP_USER: optional('SMTP_USER', ''),
  SMTP_PASS: optional('SMTP_PASS', ''),
  EMAIL_FROM: optional('EMAIL_FROM', 'Company Account System <noreply@company.com>'),

  APP_NAME: optional('APP_NAME', 'Company Account System'),
  APP_URL: optional('APP_URL', 'http://localhost:3000'),
  FRONTEND_URL: optional('FRONTEND_URL', 'http://localhost:3001'),

  UPLOAD_PATH: optional('UPLOAD_PATH', './uploads'),
  MAX_FILE_SIZE: parseInt(optional('MAX_FILE_SIZE', '5242880'), 10),

  isDev: optional('NODE_ENV', 'development') === 'development',
  isProd: optional('NODE_ENV', 'development') === 'production',
};
