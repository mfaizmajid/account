import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { ok, created, noContent, notFound, badRequest } from '../utils/response';

export const bankAccountSchema = z.object({
  name:          z.string().min(1, 'Nama akaun bank diperlukan'),
  bankName:      z.string().optional(),
  accountNumber: z.string().optional(),
  currency:      z.string().length(3).default('MYR'),
  openingBalance: z.number().default(0),
  accountId:     z.string({ required_error: 'Akaun lejar diperlukan' }),
});

export const updateBankSchema = bankAccountSchema.partial().omit({ accountId: true });

// GET /api/bank-accounts
export async function listBankAccounts(req: Request, res: Response): Promise<void> {
  const banks = await prisma.bankAccount.findMany({
    where: { companyId: req.user!.companyId!, isActive: true },
    include: {
      account: { select: { id: true, code: true, name: true } },
      _count: { select: { payments: true } },
    },
    orderBy: { name: 'asc' },
  });
  ok(res, banks);
}

// GET /api/bank-accounts/:id
export async function getBankAccount(req: Request, res: Response): Promise<void> {
  const bank = await prisma.bankAccount.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
    include: { account: true },
  });
  if (!bank) { notFound(res, 'Akaun bank tidak ditemui'); return; }
  ok(res, bank);
}

// POST /api/bank-accounts
export async function createBankAccount(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId!;
  const { name, bankName, accountNumber, currency, openingBalance, accountId } = req.body;

  // Semak akaun lejar
  const ledgerAccount = await prisma.account.findFirst({ where: { id: accountId, companyId } });
  if (!ledgerAccount) { notFound(res, 'Akaun lejar tidak ditemui'); return; }

  const existing = await prisma.bankAccount.findUnique({ where: { accountId } });
  if (existing) { badRequest(res, 'Akaun lejar ini sudah dikaitkan dengan akaun bank lain'); return; }

  const bank = await prisma.bankAccount.create({
    data: {
      name, bankName, accountNumber, currency,
      openingBalance: openingBalance ?? 0,
      balance: openingBalance ?? 0,
      accountId, companyId,
    },
    include: { account: { select: { id: true, code: true, name: true } } },
  });
  created(res, bank, 'Akaun bank dicipta');
}

// PUT /api/bank-accounts/:id
export async function updateBankAccount(req: Request, res: Response): Promise<void> {
  const bank = await prisma.bankAccount.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!bank) { notFound(res, 'Akaun bank tidak ditemui'); return; }
  const updated = await prisma.bankAccount.update({ where: { id: bank.id }, data: req.body });
  ok(res, updated, 'Akaun bank dikemas kini');
}

// GET /api/bank-accounts/:id/transactions
export async function getBankTransactions(req: Request, res: Response): Promise<void> {
  const bank = await prisma.bankAccount.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!bank) { notFound(res, 'Akaun bank tidak ditemui'); return; }

  const page  = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit = Math.min(100, parseInt(String(req.query.limit ?? '20')));
  const skip  = (page - 1) * limit;

  const [txns, total] = await Promise.all([
    prisma.payment.findMany({
      where: { bankAccountId: bank.id },
      skip, take: limit,
      orderBy: { date: 'desc' },
      include: {
        contact: { select: { id: true, name: true } },
        invoice: { select: { id: true, number: true } },
        bill:    { select: { id: true, number: true } },
      },
    }),
    prisma.payment.count({ where: { bankAccountId: bank.id } }),
  ]);

  ok(res, txns, 'Transaksi bank', {
    total, page, limit,
    currentBalance: bank.balance,
  });
}
