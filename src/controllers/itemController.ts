import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { ok, created, noContent, notFound, badRequest } from '../utils/response';

export const itemSchema = z.object({
  code:              z.string().optional(),
  name:              z.string().min(1, 'Nama item diperlukan'),
  description:       z.string().optional(),
  type:              z.enum(['PRODUCT', 'SERVICE']).default('SERVICE'),
  salePrice:         z.number().min(0).default(0),
  purchasePrice:     z.number().min(0).default(0),
  unit:              z.string().optional(),
  revenueAccountId:  z.string().optional().nullable(),
  expenseAccountId:  z.string().optional().nullable(),
  taxRateId:         z.string().optional().nullable(),
});

export const updateItemSchema = itemSchema.partial();

// GET /api/items
export async function listItems(req: Request, res: Response): Promise<void> {
  const type   = req.query.type as string | undefined;
  const search = String(req.query.search ?? '').trim();

  const where: Record<string, unknown> = { companyId: req.user!.companyId, isActive: true };
  if (type) where.type = type;
  if (search) where.OR = [
    { name: { contains: search } },
    { code: { contains: search } },
  ];

  const items = await prisma.item.findMany({
    where,
    orderBy: { name: 'asc' },
    include: {
      revenueAccount: { select: { id: true, code: true, name: true } } as Record<string, unknown>,
      expenseAccount: { select: { id: true, code: true, name: true } } as Record<string, unknown>,
    } as Record<string, unknown>,
  });
  ok(res, items);
}

// GET /api/items/:id
export async function getItem(req: Request, res: Response): Promise<void> {
  const item = await prisma.item.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!item) { notFound(res, 'Item tidak ditemui'); return; }
  ok(res, item);
}

// POST /api/items
export async function createItem(req: Request, res: Response): Promise<void> {
  const item = await prisma.item.create({
    data: { ...req.body, companyId: req.user!.companyId! },
  });
  created(res, item, 'Item berjaya dicipta');
}

// PUT /api/items/:id
export async function updateItem(req: Request, res: Response): Promise<void> {
  const item = await prisma.item.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!item) { notFound(res, 'Item tidak ditemui'); return; }
  const updated = await prisma.item.update({ where: { id: item.id }, data: req.body });
  ok(res, updated, 'Item dikemas kini');
}

// DELETE /api/items/:id
export async function deleteItem(req: Request, res: Response): Promise<void> {
  const item = await prisma.item.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!item) { notFound(res, 'Item tidak ditemui'); return; }
  await prisma.item.update({ where: { id: item.id }, data: { isActive: false } });
  noContent(res, 'Item dinyahaktifkan');
}
