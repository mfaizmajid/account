import dotenv from 'dotenv';
dotenv.config();

function opt(key: string, def: string): string {
  return process.env[key] ?? def;
}

export const env = {
  NODE_ENV:             opt('NODE_ENV', 'development'),
  PORT:                 parseInt(opt('PORT', '3000'), 10),
  DATABASE_URL:         opt('DATABASE_URL', 'file:./dev.db'),
  JWT_ACCESS_SECRET:    opt('JWT_ACCESS_SECRET', 'acc_secret_dev'),
  JWT_REFRESH_SECRET:   opt('JWT_REFRESH_SECRET', 'ref_secret_dev'),
  JWT_ACCESS_EXPIRES:   opt('JWT_ACCESS_EXPIRES_IN', '15m'),
  JWT_REFRESH_EXPIRES:  opt('JWT_REFRESH_EXPIRES_IN', '7d'),
  APP_NAME:             opt('APP_NAME', 'Sistem Perakaunan'),
  APP_URL:              opt('APP_URL', 'http://localhost:3000'),
  isDev: opt('NODE_ENV', 'development') === 'development',
};
