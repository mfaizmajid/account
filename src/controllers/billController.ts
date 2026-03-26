import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { ok, created, noContent, notFound, badRequest, paginate } from '../utils/response';
import { calcLineAmounts, calcDocTotals, round2 } from '../utils/accounting';
import { nextBillNumber, nextJournalNumber } from '../utils/numberGen';

const lineSchema = z.object({
  itemId:      z.string().optional().nullable(),
  description: z.string().min(1, 'Huraian item diperlukan'),
  quantity:    z.number().positive(),
  unitPrice:   z.number().min(0),
  discount:    z.number().min(0).max(100).default(0),
  taxRateId:   z.string().optional().nullable(),
  accountId:   z.string().optional().nullable(),
  sortOrder:   z.number().int().default(0),
});

export const billSchema = z.object({
  contactId:  z.string({ required_error: 'Pembekal diperlukan' }),
  reference:  z.string().optional(),
  issueDate:  z.string().datetime(),
  dueDate:    z.string().datetime(),
  notes:      z.string().optional(),
  items:      z.array(lineSchema).min(1, 'Sekurang-kurangnya satu item diperlukan'),
});

export const updateBillSchema = billSchema.partial().extend({
  items: z.array(lineSchema).min(1).optional(),
});

async function resolveLines(rawItems: z.infer<typeof billSchema>['items'], companyId: string) {
  return Promise.all(rawItems.map(async (item, idx) => {
    let taxRate = 0;
    const taxRateId = item.taxRateId ?? null;
    if (taxRateId) {
      const tr = await prisma.taxRate.findFirst({ where: { id: taxRateId, companyId, isActive: true } });
      taxRate = tr?.rate ?? 0;
    }
    const calc = calcLineAmounts(item.quantity, item.unitPrice, item.discount ?? 0, taxRate);
    return {
      itemId: item.itemId ?? null,
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discount: item.discount ?? 0,
      subtotal: calc.subtotal,
      taxRateId,
      taxAmount: calc.taxAmount,
      amount: calc.amount,
      accountId: item.accountId ?? null,
      sortOrder: item.sortOrder ?? idx,
    };
  }));
}

// GET /api/bills
export async function listBills(req: Request, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit = Math.min(100, parseInt(String(req.query.limit ?? '20')));
  const skip = (page - 1) * limit;
  const status    = req.query.status as string | undefined;
  const contactId = req.query.contactId as string | undefined;
  const search    = String(req.query.search ?? '').trim();

  const where: Record<string, unknown> = { companyId: req.user!.companyId };
  if (status) where.status = status;
  if (contactId) where.contactId = contactId;
  if (search) where.OR = [
    { number:    { contains: search } },
    { reference: { contains: search } },
    { contact:   { name: { contains: search } } },
  ];

  const [bills, total] = await Promise.all([
    prisma.bill.findMany({
      where, skip, take: limit,
      orderBy: { issueDate: 'desc' },
      include: { contact: { select: { id: true, name: true } } },
    }),
    prisma.bill.count({ where }),
  ]);
  paginate(res, bills, total, page, limit);
}

// GET /api/bills/:id
export async function getBill(req: Request, res: Response): Promise<void> {
  const bill = await prisma.bill.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
    include: {
      contact: true,
      items: { orderBy: { sortOrder: 'asc' }, include: { taxRate: true } },
      payments: { include: { bankAccount: { select: { id: true, name: true } } } },
      journalEntry: { include: { lines: { include: { account: { select: { id: true, code: true, name: true } } } } } },
    },
  });
  if (!bill) { notFound(res, 'Bil tidak ditemui'); return; }
  ok(res, bill);
}

// POST /api/bills
export async function createBill(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId!;
  const { contactId, reference, issueDate, dueDate, notes, items: rawItems } = req.body;

  const contact = await prisma.contact.findFirst({ where: { id: contactId, companyId } });
  if (!contact) { notFound(res, 'Pembekal tidak ditemui'); return; }

  const lines  = await resolveLines(rawItems, companyId);
  const totals = calcDocTotals(lines);
  const number = await nextBillNumber(companyId);

  const bill = await prisma.bill.create({
    data: {
      number, contactId, reference,
      issueDate: new Date(issueDate),
      dueDate:   new Date(dueDate),
      notes,
      ...totals,
      amountDue: totals.total,
      status: 'DRAFT',
      companyId,
      createdById: req.user!.userId,
      items: { create: lines },
    },
    include: { contact: { select: { id: true, name: true } }, items: { orderBy: { sortOrder: 'asc' } } },
  });
  created(res, bill, 'Bil berjaya dicipta');
}

// PUT /api/bills/:id
export async function updateBill(req: Request, res: Response): Promise<void> {
  const bill = await prisma.bill.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!bill) { notFound(res, 'Bil tidak ditemui'); return; }
  if (bill.status !== 'DRAFT') { badRequest(res, 'Hanya bil DRAF boleh dikemas kini'); return; }

  const companyId = req.user!.companyId!;
  const { contactId, reference, issueDate, dueDate, notes, items: rawItems } = req.body;

  let updateData: Record<string, unknown> = {
    ...(contactId && { contactId }),
    ...(reference !== undefined && { reference }),
    ...(issueDate && { issueDate: new Date(issueDate) }),
    ...(dueDate   && { dueDate:   new Date(dueDate) }),
    ...(notes !== undefined && { notes }),
  };

  if (rawItems?.length) {
    const lines  = await resolveLines(rawItems, companyId);
    const totals = calcDocTotals(lines);
    updateData = { ...updateData, ...totals, amountDue: totals.total - bill.amountPaid };
    await prisma.billItem.deleteMany({ where: { billId: bill.id } });
    await prisma.billItem.createMany({ data: lines.map(l => ({ ...l, billId: bill.id })) });
  }

  const updated = await prisma.bill.update({
    where: { id: bill.id },
    data: updateData,
    include: { items: { orderBy: { sortOrder: 'asc' } }, contact: true },
  });
  ok(res, updated, 'Bil dikemas kini');
}

// PATCH /api/bills/:id/approve - luluskan bil (jana entri jurnal)
export async function approveBill(req: Request, res: Response): Promise<void> {
  const bill = await prisma.bill.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
    include: { items: { include: { taxRate: true } }, contact: true },
  });
  if (!bill) { notFound(res, 'Bil tidak ditemui'); return; }
  if (bill.status !== 'DRAFT') { badRequest(res, 'Hanya bil DRAF boleh diluluskan'); return; }

  const companyId = req.user!.companyId!;

  // Cari akaun sistem
  const [apAccount, expenseAccount, taxClaimAccount] = await Promise.all([
    prisma.account.findFirst({ where: { companyId, isSystem: true, code: { startsWith: '210' } } }),
    prisma.account.findFirst({ where: { companyId, isSystem: true, type: 'EXPENSE', subtype: 'OPERATING_EXPENSE' } }),
    prisma.account.findFirst({ where: { companyId, isSystem: true, code: { startsWith: '115' } } }),
  ]);

  if (!apAccount) { badRequest(res, 'Akaun Belum Bayar tidak ditemui dalam carta akaun'); return; }

  const journalNumber = await nextJournalNumber(companyId);
  const journalLines: Array<{ accountId: string; description?: string; debit: number; credit: number; sortOrder: number }> = [];

  // DR: Perbelanjaan mengikut setiap baris
  let sortOrder = 0;
  for (const item of bill.items) {
    const accountId = item.accountId ?? expenseAccount?.id;
    if (!accountId) continue;
    const taxable = round2(item.subtotal - item.discount);
    journalLines.push({ accountId, description: item.description, debit: taxable, credit: 0, sortOrder: sortOrder++ });
  }

  // DR: Cukai Input (jika ada)
  if (bill.taxAmount > 0 && taxClaimAccount) {
    journalLines.push({ accountId: taxClaimAccount.id, description: 'Cukai Input (SST)', debit: bill.taxAmount, credit: 0, sortOrder: sortOrder++ });
  }

  // CR: Akaun Belum Bayar (jumlah penuh bil)
  journalLines.push({ accountId: apAccount.id, description: `Bil ${bill.number} - ${bill.contact.name}`, debit: 0, credit: bill.total, sortOrder: sortOrder++ });

  const journalEntry = await prisma.journalEntry.create({
    data: {
      number:      journalNumber,
      date:        bill.issueDate,
      description: `Bil ${bill.number} - ${bill.contact.name}`,
      type:        'BILL',
      status:      'POSTED',
      companyId,
      createdById: req.user!.userId,
      postedAt:    new Date(),
      totalDebit:  bill.total,
      totalCredit: bill.total,
      lines:       { create: journalLines },
    },
  });

  const updated = await prisma.bill.update({
    where: { id: bill.id },
    data: { status: 'APPROVED', journalEntryId: journalEntry.id },
  });
  ok(res, updated, 'Bil diluluskan dan entri jurnal dijana');
}

// PATCH /api/bills/:id/void
export async function voidBill(req: Request, res: Response): Promise<void> {
  const bill = await prisma.bill.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!bill) { notFound(res, 'Bil tidak ditemui'); return; }
  if (bill.status === 'VOID') { badRequest(res, 'Bil sudah terbatal'); return; }
  if (bill.amountPaid > 0) { badRequest(res, 'Bil mempunyai pembayaran. Batalkan pembayaran dahulu.'); return; }

  if (bill.journalEntryId) {
    await prisma.journalEntry.update({ where: { id: bill.journalEntryId }, data: { status: 'DRAFT' } });
  }

  const updated = await prisma.bill.update({ where: { id: bill.id }, data: { status: 'VOID' } });
  ok(res, updated, 'Bil dibatalkan');
}

// DELETE /api/bills/:id
export async function deleteBill(req: Request, res: Response): Promise<void> {
  const bill = await prisma.bill.findFirst({ where: { id: req.params.id, companyId: req.user!.companyId! } });
  if (!bill) { notFound(res, 'Bil tidak ditemui'); return; }
  if (bill.status !== 'DRAFT') { badRequest(res, 'Hanya bil DRAF boleh dipadam'); return; }
  await prisma.bill.delete({ where: { id: bill.id } });
  noContent(res, 'Bil dipadam');
}
