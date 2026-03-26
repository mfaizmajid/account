import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import {
  sendSuccess,
  sendCreated,
  sendError,
  sendNotFound,
  buildPaginationMeta,
} from '../utils/response';
import { createAuditLog, AuditAction } from '../utils/audit';

export const createDepartmentSchema = z.object({
  name: z.string().min(2, 'Nama jabatan mestilah sekurang-kurangnya 2 aksara'),
  description: z.string().optional(),
  managerId: z.string().optional(),
});

export const updateDepartmentSchema = z.object({
  name: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  managerId: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
});

// GET /api/departments
export async function listDepartments(req: Request, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '20'))));
  const skip = (page - 1) * limit;
  const search = String(req.query.search ?? '').trim();
  const isActive = req.query.isActive !== undefined
    ? req.query.isActive === 'true'
    : undefined;

  const companyId = req.user!.companyId;
  if (!companyId) {
    sendError(res, 'Anda tidak dikaitkan dengan mana-mana syarikat', 400);
    return;
  }

  const where: Record<string, unknown> = { companyId };
  if (search) {
    where.name = { contains: search };
  }
  if (isActive !== undefined) where.isActive = isActive;

  const [departments, total] = await Promise.all([
    prisma.department.findMany({
      where,
      skip,
      take: limit,
      orderBy: { name: 'asc' },
      include: {
        manager: {
          select: { id: true, firstName: true, lastName: true, email: true, avatar: true },
        },
        _count: { select: { users: true } },
      },
    }),
    prisma.department.count({ where }),
  ]);

  sendSuccess(res, departments, 'Senarai jabatan', 200, buildPaginationMeta(total, page, limit));
}

// GET /api/departments/:id
export async function getDepartment(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const companyId = req.user!.companyId;

  const department = await prisma.department.findFirst({
    where: { id, ...(req.user!.role !== 'SUPER_ADMIN' ? { companyId: companyId! } : {}) },
    include: {
      manager: {
        select: { id: true, firstName: true, lastName: true, email: true, avatar: true },
      },
      users: {
        select: {
          id: true, firstName: true, lastName: true,
          email: true, position: true, avatar: true, status: true,
        },
        where: { status: 'ACTIVE' },
      },
      _count: { select: { users: true } },
    },
  });

  if (!department) {
    sendNotFound(res, 'Jabatan tidak ditemui');
    return;
  }

  sendSuccess(res, department);
}

// POST /api/departments
export async function createDepartment(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;

  if (!companyId) {
    sendError(res, 'Anda tidak dikaitkan dengan mana-mana syarikat', 400);
    return;
  }

  const { name, description, managerId } = req.body;

  // Verify manager belongs to same company
  if (managerId) {
    const manager = await prisma.user.findFirst({
      where: { id: managerId, companyId },
    });
    if (!manager) {
      sendError(res, 'Pengurus tidak ditemui dalam syarikat ini', 404);
      return;
    }
  }

  const department = await prisma.department.create({
    data: {
      name,
      description: description ?? null,
      companyId,
      managerId: managerId ?? null,
    },
    include: {
      manager: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
    },
  });

  await createAuditLog({
    userId: req.user!.userId,
    action: AuditAction.DEPARTMENT_CREATED,
    entity: 'Department',
    entityId: department.id,
    newData: { name, description },
    req,
  });

  sendCreated(res, department, 'Jabatan berjaya dicipta');
}

// PUT /api/departments/:id
export async function updateDepartment(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const companyId = req.user!.companyId;

  const existing = await prisma.department.findFirst({
    where: {
      id,
      ...(req.user!.role !== 'SUPER_ADMIN' ? { companyId: companyId! } : {}),
    },
  });

  if (!existing) {
    sendNotFound(res, 'Jabatan tidak ditemui');
    return;
  }

  const { name, description, managerId, isActive } = req.body;

  if (managerId) {
    const manager = await prisma.user.findFirst({
      where: { id: managerId, companyId: existing.companyId },
    });
    if (!manager) {
      sendError(res, 'Pengurus tidak ditemui dalam syarikat ini', 404);
      return;
    }
  }

  const updated = await prisma.department.update({
    where: { id },
    data: {
      ...(name !== undefined && { name }),
      ...(description !== undefined && { description }),
      ...(managerId !== undefined && { managerId }),
      ...(isActive !== undefined && { isActive }),
    },
    include: {
      manager: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
      _count: { select: { users: true } },
    },
  });

  await createAuditLog({
    userId: req.user!.userId,
    action: AuditAction.DEPARTMENT_UPDATED,
    entity: 'Department',
    entityId: id,
    oldData: existing,
    newData: req.body,
    req,
  });

  sendSuccess(res, updated, 'Jabatan berjaya dikemas kini');
}

// DELETE /api/departments/:id
export async function deleteDepartment(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const companyId = req.user!.companyId;

  const existing = await prisma.department.findFirst({
    where: {
      id,
      ...(req.user!.role !== 'SUPER_ADMIN' ? { companyId: companyId! } : {}),
    },
    include: { _count: { select: { users: true } } },
  });

  if (!existing) {
    sendNotFound(res, 'Jabatan tidak ditemui');
    return;
  }

  if (existing._count.users > 0) {
    sendError(res, `Jabatan ini masih mempunyai ${existing._count.users} pengguna. Pindahkan pengguna terlebih dahulu sebelum memadamnya.`, 400);
    return;
  }

  await prisma.department.delete({ where: { id } });

  await createAuditLog({
    userId: req.user!.userId,
    action: AuditAction.DEPARTMENT_DELETED,
    entity: 'Department',
    entityId: id,
    oldData: { name: existing.name },
    req,
  });

  sendSuccess(res, null, 'Jabatan berjaya dipadam');
}
