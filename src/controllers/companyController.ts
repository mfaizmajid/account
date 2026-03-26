import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { sendSuccess, sendNotFound, sendError } from '../utils/response';
import { createAuditLog, AuditAction } from '../utils/audit';

export const updateCompanySchema = z.object({
  name: z.string().min(2, 'Nama syarikat mestilah sekurang-kurangnya 2 aksara').optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  country: z.string().optional(),
  postcode: z.string().optional(),
  website: z.string().url('Format URL tidak sah').optional().or(z.literal('')),
  registrationNo: z.string().optional(),
});

// GET /api/company
export async function getCompany(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;

  if (!companyId) {
    sendError(res, 'Anda tidak dikaitkan dengan mana-mana syarikat', 400);
    return;
  }

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: {
      _count: {
        select: {
          users: true,
          departments: true,
        },
      },
    },
  });

  if (!company) {
    sendNotFound(res, 'Syarikat tidak ditemui');
    return;
  }

  sendSuccess(res, company);
}

// PUT /api/company
export async function updateCompany(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;

  if (!companyId) {
    sendError(res, 'Anda tidak dikaitkan dengan mana-mana syarikat', 400);
    return;
  }

  const existing = await prisma.company.findUnique({ where: { id: companyId } });
  if (!existing) {
    sendNotFound(res, 'Syarikat tidak ditemui');
    return;
  }

  const { name, phone, address, city, state, country, postcode, website, registrationNo } = req.body;

  const updated = await prisma.company.update({
    where: { id: companyId },
    data: {
      ...(name !== undefined && { name }),
      ...(phone !== undefined && { phone }),
      ...(address !== undefined && { address }),
      ...(city !== undefined && { city }),
      ...(state !== undefined && { state }),
      ...(country !== undefined && { country }),
      ...(postcode !== undefined && { postcode }),
      ...(website !== undefined && { website: website || null }),
      ...(registrationNo !== undefined && { registrationNo }),
    },
  });

  await createAuditLog({
    userId: req.user!.userId,
    action: AuditAction.COMPANY_UPDATED,
    entity: 'Company',
    entityId: companyId,
    oldData: existing,
    newData: req.body,
    req,
  });

  sendSuccess(res, updated, 'Maklumat syarikat berjaya dikemas kini');
}

// GET /api/company/stats
export async function getCompanyStats(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;

  if (!companyId) {
    sendError(res, 'Anda tidak dikaitkan dengan mana-mana syarikat', 400);
    return;
  }

  const [
    totalUsers,
    activeUsers,
    pendingUsers,
    suspendedUsers,
    totalDepartments,
    usersByRole,
    recentUsers,
    recentAuditLogs,
  ] = await Promise.all([
    prisma.user.count({ where: { companyId } }),
    prisma.user.count({ where: { companyId, status: 'ACTIVE' } }),
    prisma.user.count({ where: { companyId, status: 'PENDING_VERIFICATION' } }),
    prisma.user.count({ where: { companyId, status: 'SUSPENDED' } }),
    prisma.department.count({ where: { companyId, isActive: true } }),
    prisma.user.groupBy({
      by: ['role'],
      where: { companyId },
      _count: { role: true },
    }),
    prisma.user.findMany({
      where: { companyId },
      select: {
        id: true, firstName: true, lastName: true, email: true,
        role: true, status: true, createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
    prisma.auditLog.findMany({
      where: { user: { companyId } },
      include: {
        user: { select: { firstName: true, lastName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);

  sendSuccess(res, {
    users: {
      total: totalUsers,
      active: activeUsers,
      pending: pendingUsers,
      suspended: suspendedUsers,
      byRole: usersByRole.reduce((acc, r) => {
        acc[r.role] = r._count.role;
        return acc;
      }, {} as Record<string, number>),
    },
    departments: { total: totalDepartments },
    recentUsers,
    recentAuditLogs,
  });
}

// GET /api/company/all (Super Admin only)
export async function listAllCompanies(req: Request, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '20'))));
  const skip = (page - 1) * limit;

  const [companies, total] = await Promise.all([
    prisma.company.findMany({
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { users: true, departments: true } } },
    }),
    prisma.company.count(),
  ]);

  sendSuccess(res, companies, 'Senarai semua syarikat', 200, { total, page, limit });
}
