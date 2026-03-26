import { Request, Response } from 'express';
import { z } from 'zod';
import path from 'path';
import fs from 'fs';
import prisma from '../config/database';
import { sendSuccess, sendError, sendNotFound } from '../utils/response';
import { createAuditLog, AuditAction } from '../utils/audit';
import { env } from '../config/env';

export const updateProfileSchema = z.object({
  firstName: z.string().min(2, 'Nama pertama mestilah sekurang-kurangnya 2 aksara').optional(),
  lastName: z.string().min(2, 'Nama akhir mestilah sekurang-kurangnya 2 aksara').optional(),
  phone: z.string().optional().nullable(),
});

// GET /api/profile
export async function getProfile(req: Request, res: Response): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      avatar: true,
      role: true,
      status: true,
      emailVerified: true,
      position: true,
      employeeId: true,
      joinDate: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
      company: {
        select: { id: true, name: true, email: true, logo: true, phone: true },
      },
      department: {
        select: { id: true, name: true },
      },
    },
  });

  if (!user) {
    sendNotFound(res, 'Profil tidak ditemui');
    return;
  }

  sendSuccess(res, user);
}

// PUT /api/profile
export async function updateProfile(req: Request, res: Response): Promise<void> {
  const existing = await prisma.user.findUnique({
    where: { id: req.user!.userId },
  });

  if (!existing) {
    sendNotFound(res, 'Pengguna tidak ditemui');
    return;
  }

  const { firstName, lastName, phone } = req.body;

  const updated = await prisma.user.update({
    where: { id: req.user!.userId },
    data: {
      ...(firstName !== undefined && { firstName }),
      ...(lastName !== undefined && { lastName }),
      ...(phone !== undefined && { phone }),
    },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      avatar: true,
      role: true,
      status: true,
      updatedAt: true,
    },
  });

  await createAuditLog({
    userId: req.user!.userId,
    action: AuditAction.PROFILE_UPDATED,
    entity: 'User',
    entityId: req.user!.userId,
    oldData: { firstName: existing.firstName, lastName: existing.lastName, phone: existing.phone },
    newData: req.body,
    req,
  });

  sendSuccess(res, updated, 'Profil berjaya dikemas kini');
}

// POST /api/profile/avatar
export async function uploadAvatar(req: Request, res: Response): Promise<void> {
  if (!req.file) {
    sendError(res, 'Fail gambar diperlukan', 400);
    return;
  }

  const existing = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    select: { avatar: true },
  });

  // Delete old avatar file
  if (existing?.avatar) {
    const oldPath = path.join(process.cwd(), existing.avatar.replace('/uploads/', 'uploads/'));
    if (fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }

  const avatarUrl = `/uploads/avatars/${req.file.filename}`;

  const updated = await prisma.user.update({
    where: { id: req.user!.userId },
    data: { avatar: avatarUrl },
    select: { id: true, avatar: true },
  });

  await createAuditLog({
    userId: req.user!.userId,
    action: AuditAction.AVATAR_UPDATED,
    entity: 'User',
    entityId: req.user!.userId,
    req,
  });

  sendSuccess(res, updated, 'Gambar profil berjaya dikemas kini');
}

// DELETE /api/profile/avatar
export async function deleteAvatar(req: Request, res: Response): Promise<void> {
  const existing = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    select: { avatar: true },
  });

  if (!existing?.avatar) {
    sendError(res, 'Tiada gambar profil untuk dipadam', 400);
    return;
  }

  const filePath = path.join(process.cwd(), existing.avatar.replace('/uploads/', 'uploads/'));
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  await prisma.user.update({
    where: { id: req.user!.userId },
    data: { avatar: null },
  });

  sendSuccess(res, null, 'Gambar profil berjaya dipadam');
}

// GET /api/profile/activity
export async function getActivity(req: Request, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? '10'))));
  const skip = (page - 1) * limit;

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where: { userId: req.user!.userId },
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        action: true,
        entity: true,
        entityId: true,
        ipAddress: true,
        createdAt: true,
      },
    }),
    prisma.auditLog.count({ where: { userId: req.user!.userId } }),
  ]);

  sendSuccess(res, logs, 'Sejarah aktiviti', 200, {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  });
}

// GET /api/profile/sessions
export async function getSessions(req: Request, res: Response): Promise<void> {
  const sessions = await prisma.refreshToken.findMany({
    where: { userId: req.user!.userId, expiresAt: { gt: new Date() } },
    select: {
      id: true,
      createdAt: true,
      expiresAt: true,
      ipAddress: true,
      userAgent: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  sendSuccess(res, sessions, 'Senarai sesi aktif');
}

// DELETE /api/profile/sessions/:id
export async function revokeSession(req: Request, res: Response): Promise<void> {
  const { id } = req.params;

  const session = await prisma.refreshToken.findFirst({
    where: { id, userId: req.user!.userId },
  });

  if (!session) {
    sendNotFound(res, 'Sesi tidak ditemui');
    return;
  }

  await prisma.refreshToken.delete({ where: { id } });

  sendSuccess(res, null, 'Sesi berjaya ditamatkan');
}

// DELETE /api/profile/sessions
export async function revokeAllSessions(req: Request, res: Response): Promise<void> {
  await prisma.refreshToken.deleteMany({ where: { userId: req.user!.userId } });
  sendSuccess(res, null, 'Semua sesi lain berjaya ditamatkan');
}
