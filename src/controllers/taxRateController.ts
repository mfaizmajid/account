import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { ok, created, noContent, notFound } from '../utils/response';

export const taxSchema = z.object({
  name:         z.string().min(1, 'Nama kadar cukai diperlukan'),
  rate:         z.number().min(0).max(100),
  type:         z.enum(['SALES', 'PURCHASE', 'BOTH']).default('BOTH'),
  taxAccountId: z.string().optional().nullable(),
});

// GET /api/tax-rates
export async function listTaxRates(req: Request, res: Response): Promise<void> {
  const rates = await prisma.taxRate.findMany({
    where: { companyId: req.user!.companyId!, isActive: true },
    orderBy: { name: 'asc' },
  });
  ok(res, rates);
}

// POST /api/tax-rates
export async function createTaxRate(req: Request, res: Response): Promise<void> {
  const rate = await prisma.taxRate.create({
    data: { ...req.body, companyId: req.user!.companyId! },
  });
  created(res, rate, 'Kadar cukai dicipta');
}

// PUT /api/tax-rates/:id
export async function updateTaxRate(req: Request, res: Response): Promise<void> {
  const rate = await prisma.taxRate.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!rate) { notFound(res, 'Kadar cukai tidak ditemui'); return; }
  const updated = await prisma.taxRate.update({ where: { id: rate.id }, data: req.body });
  ok(res, updated, 'Kadar cukai dikemas kini');
}

// DELETE /api/tax-rates/:id
export async function deleteTaxRate(req: Request, res: Response): Promise<void> {
  const rate = await prisma.taxRate.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!rate) { notFound(res, 'Kadar cukai tidak ditemui'); return; }
  await prisma.taxRate.update({ where: { id: rate.id }, data: { isActive: false } });
  noContent(res, 'Kadar cukai dinyahaktifkan');
}
