import { Request, Response, NextFunction } from 'express';
import { verifyAccess, JwtPayload } from '../utils/jwt';
import { unauthorized, forbidden } from '../utils/response';
import prisma from '../config/database';

declare global {
  namespace Express {
    interface Request { user?: JwtPayload; }
  }
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) { unauthorized(res); return; }

  const token = header.slice(7);
  try {
    const payload = verifyAccess(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, status: true },
    });
    if (!user || user.status !== 'ACTIVE') { unauthorized(res, 'Akaun tidak aktif'); return; }
    req.user = payload;
    next();
  } catch {
    unauthorized(res, 'Token tidak sah atau telah tamat tempoh');
  }
}

type Role = 'OWNER' | 'ACCOUNTANT' | 'MANAGER' | 'VIEWER';

export function allow(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) { unauthorized(res); return; }
    if (!roles.includes(req.user.role as Role)) { forbidden(res); return; }
    next();
  };
}
