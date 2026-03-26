import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';

export function notFound(req: Request, res: Response): void {
  res.status(404).json({ success: false, message: `Laluan '${req.method} ${req.path}' tidak ditemui` });
}

export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  console.error('[Ralat]', err.message, env.isDev ? err.stack : '');

  if (err.constructor.name === 'PrismaClientKnownRequestError') {
    const e = err as { code?: string; meta?: { target?: string[] } };
    if (e.code === 'P2002') {
      res.status(409).json({ success: false, message: `Rekod dengan ${e.meta?.target?.[0] ?? 'nilai'} ini sudah wujud` });
      return;
    }
    if (e.code === 'P2025') {
      res.status(404).json({ success: false, message: 'Rekod tidak ditemui' });
      return;
    }
  }

  if (err.name === 'JsonWebTokenError')  { res.status(401).json({ success: false, message: 'Token tidak sah' }); return; }
  if (err.name === 'TokenExpiredError')  { res.status(401).json({ success: false, message: 'Token tamat tempoh' }); return; }

  res.status(500).json({
    success: false,
    message: 'Ralat pelayan dalaman',
    ...(env.isDev ? { error: err.message } : {}),
  });
}
