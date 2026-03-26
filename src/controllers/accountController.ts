import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { ok, created, noContent, notFound, badRequest, conflict, paginate } from '../utils/response';

const ACCOUNT_TYPES   = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'] as const;
const ACCOUNT_SUBTYPES = [
  'CURRENT_ASSET', 'FIXED_ASSET', 'OTHER_ASSET',
  'CURRENT_LIABILITY', 'LONG_TERM_LIABILITY',
  'EQUITY',
  'REVENUE', 'OTHER_INCOME',
  'COGS', 'OPERATING_EXPENSE', 'OTHER_EXPENSE',
] as const;

export const accountSchema = z.object({
  code:        z.string().min(1, 'Kod akaun diperlukan'),
  name:        z.string().min(2, 'Nama akaun diperlukan'),
  type:        z.enum(ACCOUNT_TYPES),
  subtype:     z.enum(ACCOUNT_SUBTYPES).optional(),
  description: z.string().optional(),
  parentId:    z.string().optional().nullable(),
  isActive:    z.boolean().optional(),
});

export const updateAccountSchema = accountSchema.partial();

// GET /api/accounts
export async function listAccounts(req: Request, res: Response): Promise<void> {
  const type     = req.query.type as string | undefined;
  const search   = String(req.query.search ?? '').trim();
  const isActive = req.query.isActive !== undefined ? req.query.isActive === 'true' : undefined;
  const flat     = req.query.flat === 'true';

  const where: Record<string, unknown> = { companyId: req.user!.companyId };
  if (type) where.type = type;
  if (search) where.OR = [
    { name: { contains: search } },
    { code: { contains: search } },
  ];
  if (isActive !== undefined) where.isActive = isActive;
  if (!flat) where.parentId = null; // hanya akaun akar jika bukan flat

  const accounts = await prisma.account.findMany({
    where,
    orderBy: [{ code: 'asc' }],
    include: {
      children: {
        where: { isActive: isActive ?? true },
        orderBy: { code: 'asc' },
        include: {
          children: {
            where: { isActive: isActive ?? true },
            orderBy: { code: 'asc' },
          },
        },
      },
    },
  });
  ok(res, accounts);
}

// GET /api/accounts/flat - senarai flat untuk dropdown
export async function listAccountsFlat(req: Request, res: Response): Promise<void> {
  const type = req.query.type as string | undefined;
  const where: Record<string, unknown> = { companyId: req.user!.companyId, isActive: true };
  if (type) where.type = type;

  const accounts = await prisma.account.findMany({
    where,
    orderBy: [{ code: 'asc' }],
    select: { id: true, code: true, name: true, type: true, subtype: true },
  });
  ok(res, accounts);
}

// GET /api/accounts/:id
export async function getAccount(req: Request, res: Response): Promise<void> {
  const account = await prisma.account.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
    include: {
      parent: { select: { id: true, code: true, name: true } },
      children: { orderBy: { code: 'asc' }, select: { id: true, code: true, name: true, type: true } },
      _count: { select: { journalLines: true } },
    },
  });
  if (!account) { notFound(res, 'Akaun tidak ditemui'); return; }
  ok(res, account);
}

// POST /api/accounts
export async function createAccount(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId!;
  const { code, name, type, subtype, description, parentId } = req.body;

  const exists = await prisma.account.findUnique({ where: { code_companyId: { code, companyId } } });
  if (exists) { conflict(res, `Akaun dengan kod '${code}' sudah wujud`); return; }

  if (parentId) {
    const parent = await prisma.account.findFirst({ where: { id: parentId, companyId } });
    if (!parent) { notFound(res, 'Akaun induk tidak ditemui'); return; }
  }

  const account = await prisma.account.create({
    data: { code, name, type, subtype, description, parentId: parentId ?? null, companyId, isActive: true },
  });
  created(res, account, 'Akaun berjaya dicipta');
}

// PUT /api/accounts/:id
export async function updateAccount(req: Request, res: Response): Promise<void> {
  const account = await prisma.account.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!account) { notFound(res, 'Akaun tidak ditemui'); return; }

  // Semak kod duplikasi
  if (req.body.code && req.body.code !== account.code) {
    const dup = await prisma.account.findUnique({
      where: { code_companyId: { code: req.body.code, companyId: account.companyId } },
    });
    if (dup) { conflict(res, `Kod '${req.body.code}' sudah digunakan`); return; }
  }

  const updated = await prisma.account.update({
    where: { id: account.id },
    data: req.body,
  });
  ok(res, updated, 'Akaun dikemas kini');
}

// DELETE /api/accounts/:id
export async function deleteAccount(req: Request, res: Response): Promise<void> {
  const account = await prisma.account.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
    include: { _count: { select: { journalLines: true, children: true } } },
  });
  if (!account) { notFound(res, 'Akaun tidak ditemui'); return; }
  if (account.isSystem) { badRequest(res, 'Akaun sistem tidak boleh dipadam'); return; }
  if (account._count.journalLines > 0) {
    badRequest(res, 'Akaun mempunyai transaksi. Tidak boleh dipadam. Nyahaktifkan sahaja.'); return;
  }
  if (account._count.children > 0) {
    badRequest(res, 'Akaun mempunyai akaun kecil. Padamkan akaun kecil dahulu.'); return;
  }

  await prisma.account.delete({ where: { id: account.id } });
  noContent(res, 'Akaun dipadam');
}

// GET /api/accounts/:id/ledger - lejar akaun
export async function getAccountLedger(req: Request, res: Response): Promise<void> {
  const account = await prisma.account.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!account) { notFound(res, 'Akaun tidak ditemui'); return; }

  const startDate = req.query.startDate ? new Date(String(req.query.startDate)) : undefined;
  const endDate   = req.query.endDate   ? new Date(String(req.query.endDate))   : undefined;
  const page  = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit = Math.min(100, parseInt(String(req.query.limit ?? '50')));
  const skip  = (page - 1) * limit;

  const where: Record<string, unknown> = {
    accountId: account.id,
    journalEntry: {
      status: 'POSTED',
      ...(startDate || endDate ? {
        date: {
          ...(startDate ? { gte: startDate } : {}),
          ...(endDate   ? { lte: endDate }   : {}),
        },
      } : {}),
    },
  };

  const [lines, total] = await Promise.all([
    prisma.journalLine.findMany({
      where,
      skip,
      take: limit,
      orderBy: { journalEntry: { date: 'asc' } },
      include: {
        journalEntry: {
          select: { id: true, number: true, date: true, description: true, type: true },
        },
      },
    }),
    prisma.journalLine.count({ where }),
  ]);

  // Kira baki berjalan
  let runningBalance = 0;
  const isDebitNormal = account.type === 'ASSET' || account.type === 'EXPENSE';
  const linesWithBalance = lines.map(line => {
    runningBalance += isDebitNormal
      ? line.debit - line.credit
      : line.credit - line.debit;
    return { ...line, balance: Math.round(runningBalance * 100) / 100 };
  });

  paginate(res, linesWithBalance, total, page, limit);
}
