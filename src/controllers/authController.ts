import { Request, Response } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import prisma from '../config/database';
import { signAccess, signRefresh, verifyRefresh } from '../utils/jwt';
import { ok, unauthorized, notFound, badRequest } from '../utils/response';

export const loginSchema = z.object({
  email:    z.string().email('Format e-mel tidak sah'),
  password: z.string().min(1, 'Kata laluan diperlukan'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword:     z.string().min(8, 'Kata laluan baru mestilah sekurang-kurangnya 8 aksara'),
});

// POST /api/auth/login
export async function login(req: Request, res: Response): Promise<void> {
  const { email, password } = req.body;

  const user = await prisma.user.findUnique({
    where: { email },
    include: { company: { select: { id: true, name: true, currency: true } } },
  });

  if (!user) { unauthorized(res, 'E-mel atau kata laluan tidak betul'); return; }

  const valid = await bcrypt.compare(password, user.password);
  if (!valid)  { unauthorized(res, 'E-mel atau kata laluan tidak betul'); return; }

  if (user.status !== 'ACTIVE') { unauthorized(res, 'Akaun tidak aktif'); return; }

  const payload = { userId: user.id, email: user.email, role: user.role, companyId: user.companyId };
  const accessToken  = signAccess(payload);
  const refreshToken = signRefresh(payload);

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  ok(res, {
    accessToken,
    refreshToken,
    user: {
      id:        user.id,
      email:     user.email,
      firstName: user.firstName,
      lastName:  user.lastName,
      role:      user.role,
      company:   user.company,
    },
  }, 'Log masuk berjaya');
}

// POST /api/auth/refresh
export async function refresh(req: Request, res: Response): Promise<void> {
  const { refreshToken: token } = req.body;
  if (!token) { unauthorized(res, 'Refresh token diperlukan'); return; }

  try {
    const payload = verifyRefresh(token);
    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user || user.status !== 'ACTIVE') { unauthorized(res); return; }

    const newPayload   = { userId: user.id, email: user.email, role: user.role, companyId: user.companyId };
    const accessToken  = signAccess(newPayload);
    const refreshToken = signRefresh(newPayload);
    ok(res, { accessToken, refreshToken }, 'Token diperbaharui');
  } catch {
    unauthorized(res, 'Refresh token tidak sah');
  }
}

// GET /api/auth/me
export async function getMe(req: Request, res: Response): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    select: {
      id: true, email: true, firstName: true, lastName: true,
      role: true, status: true, lastLoginAt: true, createdAt: true,
      company: { select: { id: true, name: true, currency: true, email: true, taxNo: true } },
    },
  });
  if (!user) { notFound(res); return; }
  ok(res, user);
}

// POST /api/auth/change-password
export async function changePassword(req: Request, res: Response): Promise<void> {
  const { currentPassword, newPassword } = req.body;
  const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
  if (!user) { notFound(res); return; }

  const valid = await bcrypt.compare(currentPassword, user.password);
  if (!valid) { badRequest(res, 'Kata laluan semasa tidak betul'); return; }

  const hashed = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({ where: { id: user.id }, data: { password: hashed } });
  ok(res, null, 'Kata laluan berjaya ditukar');
}
