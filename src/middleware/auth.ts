import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, JwtPayload } from '../utils/jwt';
import { sendUnauthorized, sendForbidden } from '../utils/response';
import prisma from '../config/database';
type Role = 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'EMPLOYEE';

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload & { dbUser?: Record<string, unknown> };
    }
  }
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    sendUnauthorized(res, 'Token akses diperlukan');
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = verifyAccessToken(token);

    // Verify user still exists and is active
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        companyId: true,
      },
    });

    if (!user) {
      sendUnauthorized(res, 'Pengguna tidak ditemui');
      return;
    }

    if (user.status !== 'ACTIVE') {
      sendUnauthorized(res, 'Akaun anda tidak aktif atau telah digantung');
      return;
    }

    req.user = {
      userId: user.id,
      email: user.email,
      role: user.role,
      companyId: user.companyId,
    };
    next();
  } catch {
    sendUnauthorized(res, 'Token tidak sah atau telah tamat tempoh');
  }
}

export function authorize(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      sendUnauthorized(res);
      return;
    }

    if (!roles.includes(req.user.role as Role)) {
      sendForbidden(res, 'Anda tidak mempunyai kebenaran untuk tindakan ini');
      return;
    }

    next();
  };
}

export function authorizeOwnerOrRoles(
  getResourceUserId: (req: Request) => string | undefined,
  ...roles: Role[]
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      sendUnauthorized(res);
      return;
    }

    const isAuthorizedRole = roles.includes(req.user.role as Role);
    const resourceUserId = getResourceUserId(req);
    const isOwner = resourceUserId === req.user.userId;

    if (!isAuthorizedRole && !isOwner) {
      sendForbidden(res, 'Anda tidak mempunyai kebenaran untuk tindakan ini');
      return;
    }

    next();
  };
}
