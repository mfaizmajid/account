import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { hashPassword, generateToken, getTokenExpiry } from '../utils/password';
import { sendWelcomeEmail } from '../utils/email';
import {
  sendSuccess,
  sendCreated,
  sendError,
  sendNotFound,
  buildPaginationMeta,
} from '../utils/response';
import { createAuditLog, AuditAction } from '../utils/audit';
type Role = 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'EMPLOYEE';
type UserStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'PENDING_VERIFICATION';

const userSelect = {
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
  company: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
};

export const createUserSchema = z.object({
  email: z.string().email('Format e-mel tidak sah'),
  firstName: z.string().min(2, 'Nama pertama mestilah sekurang-kurangnya 2 aksara'),
  lastName: z.string().min(2, 'Nama akhir mestilah sekurang-kurangnya 2 aksara'),
  phone: z.string().optional(),
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'EMPLOYEE']).optional(),
  departmentId: z.string().optional(),
  position: z.string().optional(),
  employeeId: z.string().optional(),
  joinDate: z.string().datetime().optional(),
  sendWelcomeEmail: z.boolean().optional().default(true),
});

export const updateUserSchema = z.object({
  firstName: z.string().min(2).optional(),
  lastName: z.string().min(2).optional(),
  phone: z.string().optional(),
  position: z.string().optional(),
  employeeId: z.string().optional(),
  departmentId: z.string().nullable().optional(),
  joinDate: z.string().datetime().nullable().optional(),
});

// GET /api/users
export async function listUsers(req: Request, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '20'))));
  const skip = (page - 1) * limit;
  const search = String(req.query.search ?? '').trim();
  const role = req.query.role as Role | undefined;
  const status = req.query.status as UserStatus | undefined;
  const departmentId = req.query.departmentId as string | undefined;

  const where: Record<string, unknown> = {};

  // Company scope - non-super-admins can only see their company's users
  if (req.user!.role !== 'SUPER_ADMIN') {
    where.companyId = req.user!.companyId;
  }

  if (search) {
    where.OR = [
      { firstName: { contains: search } },
      { lastName: { contains: search } },
      { email: { contains: search } },
    ];
  }
  if (role) where.role = role;
  if (status) where.status = status;
  if (departmentId) where.departmentId = departmentId;

  const [users, total] = await Promise.all([
    prisma.user.findMany({ where, select: userSelect, skip, take: limit, orderBy: { createdAt: 'desc' } }),
    prisma.user.count({ where }),
  ]);

  sendSuccess(res, users, 'Senarai pengguna', 200, buildPaginationMeta(total, page, limit));
}

// GET /api/users/:id
export async function getUser(req: Request, res: Response): Promise<void> {
  const { id } = req.params;

  const where: Record<string, unknown> = { id };
  if (req.user!.role !== 'SUPER_ADMIN') {
    where.companyId = req.user!.companyId;
  }

  const user = await prisma.user.findFirst({ where, select: userSelect });

  if (!user) {
    sendNotFound(res, 'Pengguna tidak ditemui');
    return;
  }

  sendSuccess(res, user);
}

// POST /api/users
export async function createUser(req: Request, res: Response): Promise<void> {
  const { email, firstName, lastName, phone, role, departmentId, position, employeeId, joinDate, sendWelcomeEmail: shouldSendWelcome } = req.body;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    sendError(res, 'E-mel ini sudah didaftarkan', 409);
    return;
  }

  // Validate department belongs to same company
  if (departmentId && req.user!.companyId) {
    const dept = await prisma.department.findFirst({
      where: { id: departmentId, companyId: req.user!.companyId! },
    });
    if (!dept) {
      sendError(res, 'Jabatan tidak ditemui', 404);
      return;
    }
  }

  const tempPassword = generateToken(6);
  const hashedPassword = await hashPassword(tempPassword);
  const verifyToken = generateToken();
  const verifyExpiry = getTokenExpiry(24 * 60);

  const user = await prisma.user.create({
    data: {
      email,
      password: hashedPassword,
      firstName,
      lastName,
      phone,
      role: role ?? 'EMPLOYEE',
      status: 'ACTIVE',
      emailVerified: true,
      emailVerifyToken: verifyToken,
      emailVerifyExpiry: verifyExpiry,
      companyId: req.user!.companyId,
      departmentId: departmentId ?? null,
      position: position ?? null,
      employeeId: employeeId ?? null,
      joinDate: joinDate ? new Date(joinDate) : null,
    },
    select: userSelect,
  });

  if (shouldSendWelcome !== false) {
    sendWelcomeEmail(email, firstName, tempPassword).catch(console.error);
  }

  await createAuditLog({
    userId: req.user!.userId,
    action: AuditAction.USER_CREATED,
    entity: 'User',
    entityId: user.id,
    newData: { email, firstName, lastName, role },
    req,
  });

  sendCreated(res, user, 'Pengguna berjaya dicipta');
}

// PUT /api/users/:id
export async function updateUser(req: Request, res: Response): Promise<void> {
  const { id } = req.params;

  const existing = await prisma.user.findFirst({
    where: {
      id,
      ...(req.user!.role !== 'SUPER_ADMIN' ? { companyId: req.user!.companyId } : {}),
    },
  });

  if (!existing) {
    sendNotFound(res, 'Pengguna tidak ditemui');
    return;
  }

  const { firstName, lastName, phone, position, employeeId, departmentId, joinDate } = req.body;

  if (departmentId && req.user!.companyId) {
    const dept = await prisma.department.findFirst({
      where: { id: departmentId, companyId: req.user!.companyId! },
    });
    if (!dept) {
      sendError(res, 'Jabatan tidak ditemui', 404);
      return;
    }
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      ...(firstName !== undefined && { firstName }),
      ...(lastName !== undefined && { lastName }),
      ...(phone !== undefined && { phone }),
      ...(position !== undefined && { position }),
      ...(employeeId !== undefined && { employeeId }),
      ...(departmentId !== undefined && { departmentId }),
      ...(joinDate !== undefined && { joinDate: joinDate ? new Date(joinDate) : null }),
    },
    select: userSelect,
  });

  await createAuditLog({
    userId: req.user!.userId,
    action: AuditAction.USER_UPDATED,
    entity: 'User',
    entityId: id,
    oldData: existing,
    newData: req.body,
    req,
  });

  sendSuccess(res, updated, 'Pengguna berjaya dikemas kini');
}

// DELETE /api/users/:id
export async function deleteUser(req: Request, res: Response): Promise<void> {
  const { id } = req.params;

  if (id === req.user!.userId) {
    sendError(res, 'Anda tidak boleh memadam akaun anda sendiri', 400);
    return;
  }

  const existing = await prisma.user.findFirst({
    where: {
      id,
      ...(req.user!.role !== 'SUPER_ADMIN' ? { companyId: req.user!.companyId } : {}),
    },
  });

  if (!existing) {
    sendNotFound(res, 'Pengguna tidak ditemui');
    return;
  }

  await prisma.user.delete({ where: { id } });

  await createAuditLog({
    userId: req.user!.userId,
    action: AuditAction.USER_DELETED,
    entity: 'User',
    entityId: id,
    oldData: { email: existing.email, firstName: existing.firstName, lastName: existing.lastName },
    req,
  });

  sendSuccess(res, null, 'Pengguna berjaya dipadam');
}

// PATCH /api/users/:id/status
export const updateStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION']),
  reason: z.string().optional(),
});

export async function updateUserStatus(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const { status } = req.body;

  if (id === req.user!.userId) {
    sendError(res, 'Anda tidak boleh menukar status akaun anda sendiri', 400);
    return;
  }

  const existing = await prisma.user.findFirst({
    where: {
      id,
      ...(req.user!.role !== 'SUPER_ADMIN' ? { companyId: req.user!.companyId } : {}),
    },
  });

  if (!existing) {
    sendNotFound(res, 'Pengguna tidak ditemui');
    return;
  }

  const updated = await prisma.user.update({
    where: { id },
    data: { status },
    select: { id: true, email: true, status: true },
  });

  await createAuditLog({
    userId: req.user!.userId,
    action: AuditAction.USER_STATUS_CHANGED,
    entity: 'User',
    entityId: id,
    oldData: { status: existing.status },
    newData: { status },
    req,
  });

  sendSuccess(res, updated, 'Status pengguna berjaya dikemas kini');
}

// PATCH /api/users/:id/role
export const updateRoleSchema = z.object({
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'EMPLOYEE']),
});

export async function updateUserRole(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const { role } = req.body;

  if (id === req.user!.userId) {
    sendError(res, 'Anda tidak boleh menukar peranan anda sendiri', 400);
    return;
  }

  // Only SUPER_ADMIN can assign SUPER_ADMIN role
  if (role === 'SUPER_ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
    sendError(res, 'Hanya Super Admin yang boleh memberikan peranan Super Admin', 403);
    return;
  }

  const existing = await prisma.user.findFirst({
    where: {
      id,
      ...(req.user!.role !== 'SUPER_ADMIN' ? { companyId: req.user!.companyId } : {}),
    },
  });

  if (!existing) {
    sendNotFound(res, 'Pengguna tidak ditemui');
    return;
  }

  const updated = await prisma.user.update({
    where: { id },
    data: { role },
    select: { id: true, email: true, role: true },
  });

  await createAuditLog({
    userId: req.user!.userId,
    action: AuditAction.USER_ROLE_CHANGED,
    entity: 'User',
    entityId: id,
    oldData: { role: existing.role },
    newData: { role },
    req,
  });

  sendSuccess(res, updated, 'Peranan pengguna berjaya dikemas kini');
}

// GET /api/users/:id/audit-logs
export async function getUserAuditLogs(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const page = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '20'))));
  const skip = (page - 1) * limit;

  // Verify user belongs to company
  const user = await prisma.user.findFirst({
    where: {
      id,
      ...(req.user!.role !== 'SUPER_ADMIN' ? { companyId: req.user!.companyId } : {}),
    },
  });

  if (!user) {
    sendNotFound(res, 'Pengguna tidak ditemui');
    return;
  }

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where: { userId: id },
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.auditLog.count({ where: { userId: id } }),
  ]);

  sendSuccess(res, logs, 'Log audit pengguna', 200, buildPaginationMeta(total, page, limit));
}
