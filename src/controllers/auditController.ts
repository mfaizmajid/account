import { Request, Response } from 'express';
import prisma from '../config/database';
import { sendSuccess, sendError, buildPaginationMeta } from '../utils/response';

// GET /api/audit-logs (Admin only)
export async function listAuditLogs(req: Request, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '20'))));
  const skip = (page - 1) * limit;
  const action = req.query.action as string | undefined;
  const entity = req.query.entity as string | undefined;
  const userId = req.query.userId as string | undefined;
  const startDate = req.query.startDate as string | undefined;
  const endDate = req.query.endDate as string | undefined;

  const companyId = req.user!.companyId;

  if (!companyId && req.user!.role !== 'SUPER_ADMIN') {
    sendError(res, 'Anda tidak dikaitkan dengan mana-mana syarikat', 400);
    return;
  }

  const where: Record<string, unknown> = {};

  if (req.user!.role !== 'SUPER_ADMIN' && companyId) {
    where.user = { companyId };
  }

  if (action) where.action = action;
  if (entity) where.entity = entity;
  if (userId) where.userId = userId;
  if (startDate || endDate) {
    where.createdAt = {
      ...(startDate && { gte: new Date(startDate) }),
      ...(endDate && { lte: new Date(endDate) }),
    };
  }

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  sendSuccess(res, logs, 'Log audit', 200, buildPaginationMeta(total, page, limit));
}
