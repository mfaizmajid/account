import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { ok, created, noContent, notFound, badRequest, paginate } from '../utils/response';
import { calcLineAmounts, calcDocTotals, round2 } from '../utils/accounting';
import { nextInvoiceNumber, nextJournalNumber } from '../utils/numberGen';

const lineSchema = z.object({
  itemId:      z.string().optional().nullable(),
  description: z.string().min(1, 'Huraian item diperlukan'),
  quantity:    z.number().positive('Kuantiti mestilah lebih dari 0'),
  unitPrice:   z.number().min(0),
  discount:    z.number().min(0).max(100).default(0),
  taxRateId:   z.string().optional().nullable(),
  accountId:   z.string().optional().nullable(),
  sortOrder:   z.number().int().default(0),
});

export const invoiceSchema = z.object({
  contactId:  z.string({ required_error: 'Pelanggan diperlukan' }),
  issueDate:  z.string().datetime(),
  dueDate:    z.string().datetime(),
  reference:  z.string().optional(),
  notes:      z.string().optional(),
  terms:      z.string().optional(),
  items:      z.array(lineSchema).min(1, 'Sekurang-kurangnya satu item diperlukan'),
});

export const updateInvoiceSchema = invoiceSchema.partial().extend({
  items: z.array(lineSchema).min(1).optional(),
});

// Kira amaun setiap baris
async function resolveLines(
  rawItems: z.infer<typeof invoiceSchema>['items'],
  companyId: string,
) {
  return Promise.all(rawItems.map(async (item, idx) => {
    let taxRate = 0;
    let taxRateId = item.taxRateId ?? null;

    if (taxRateId) {
      const tr = await prisma.taxRate.findFirst({ where: { id: taxRateId, companyId, isActive: true } });
      taxRate = tr?.rate ?? 0;
    }

    const calc = calcLineAmounts(item.quantity, item.unitPrice, item.discount ?? 0, taxRate);
    return {
      itemId:      item.itemId ?? null,
      description: item.description,
      quantity:    item.quantity,
      unitPrice:   item.unitPrice,
      discount:    item.discount ?? 0,
      subtotal:    calc.subtotal,
      taxRateId,
      taxAmount:   calc.taxAmount,
      amount:      calc.amount,
      accountId:   item.accountId ?? null,
      sortOrder:   item.sortOrder ?? idx,
    };
  }));
}

// GET /api/invoices
export async function listInvoices(req: Request, res: Response): Promise<void> {
  const page      = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit     = Math.min(100, parseInt(String(req.query.limit ?? '20')));
  const skip      = (page - 1) * limit;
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

  const [invoices, total] = await Promise.all([
    prisma.invoice.findMany({
      where, skip, take: limit,
      orderBy: { issueDate: 'desc' },
      include: {
        contact: { select: { id: true, name: true, email: true } },
        _count:  { select: { items: true } },
      },
    }),
    prisma.invoice.count({ where }),
  ]);
  paginate(res, invoices, total, page, limit);
}

// GET /api/invoices/:id
export async function getInvoice(req: Request, res: Response): Promise<void> {
  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
    include: {
      contact: true,
      items: { orderBy: { sortOrder: 'asc' }, include: { taxRate: true } },
      payments: { include: { bankAccount: { select: { id: true, name: true } } } },
      journalEntry: { include: { lines: { include: { account: { select: { id: true, code: true, name: true } } } } } },
    },
  });
  if (!invoice) { notFound(res, 'Invois tidak ditemui'); return; }
  ok(res, invoice);
}

// POST /api/invoices
export async function createInvoice(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId!;
  const { contactId, issueDate, dueDate, reference, notes, terms, items: rawItems } = req.body;

  const contact = await prisma.contact.findFirst({ where: { id: contactId, companyId } });
  if (!contact) { notFound(res, 'Pelanggan tidak ditemui'); return; }

  const lines  = await resolveLines(rawItems, companyId);
  const totals = calcDocTotals(lines);
  const number = await nextInvoiceNumber(companyId);

  const invoice = await prisma.invoice.create({
    data: {
      number, contactId,
      issueDate: new Date(issueDate),
      dueDate:   new Date(dueDate),
      reference, notes, terms,
      ...totals,
      amountDue: totals.total,
      status:    'DRAFT',
      companyId,
      createdById: req.user!.userId,
      items: { create: lines },
    },
    include: {
      contact: { select: { id: true, name: true } },
      items:   { orderBy: { sortOrder: 'asc' } },
    },
  });
  created(res, invoice, 'Invois berjaya dicipta');
}

// PUT /api/invoices/:id
export async function updateInvoice(req: Request, res: Response): Promise<void> {
  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!invoice) { notFound(res, 'Invois tidak ditemui'); return; }
  if (invoice.status !== 'DRAFT') {
    badRequest(res, 'Hanya invois DRAF boleh dikemas kini'); return;
  }

  const companyId = req.user!.companyId!;
  const { contactId, issueDate, dueDate, reference, notes, terms, items: rawItems } = req.body;

  let updateData: Record<string, unknown> = {
    ...(contactId  && { contactId }),
    ...(issueDate  && { issueDate: new Date(issueDate) }),
    ...(dueDate    && { dueDate:   new Date(dueDate) }),
    ...(reference  !== undefined && { reference }),
    ...(notes      !== undefined && { notes }),
    ...(terms      !== undefined && { terms }),
  };

  if (rawItems?.length) {
    const lines  = await resolveLines(rawItems, companyId);
    const totals = calcDocTotals(lines);
    updateData = {
      ...updateData, ...totals,
      amountDue: totals.total - invoice.amountPaid,
    };
    await prisma.invoiceItem.deleteMany({ where: { invoiceId: invoice.id } });
    await prisma.invoiceItem.createMany({ data: lines.map(l => ({ ...l, invoiceId: invoice.id })) });
  }

  const updated = await prisma.invoice.update({
    where: { id: invoice.id },
    data: updateData,
    include: { items: { orderBy: { sortOrder: 'asc' } }, contact: true },
  });
  ok(res, updated, 'Invois dikemas kini');
}

// PATCH /api/invoices/:id/send - tandakan sebagai dihantar (jana entri jurnal)
export async function sendInvoice(req: Request, res: Response): Promise<void> {
  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
    include: {
      items: { include: { taxRate: true } },
      contact: true,
    },
  });
  if (!invoice) { notFound(res, 'Invois tidak ditemui'); return; }
  if (invoice.status !== 'DRAFT') {
    badRequest(res, 'Hanya invois DRAF boleh dihantar'); return;
  }

  const companyId = req.user!.companyId!;

  // Cari akaun sistem
  const [arAccount, revenueAccount, taxPayableAccount] = await Promise.all([
    prisma.account.findFirst({ where: { companyId, isSystem: true, subtype: 'CURRENT_ASSET', code: { startsWith: '111' } } }),
    prisma.account.findFirst({ where: { companyId, isSystem: true, type: 'REVENUE' } }),
    prisma.account.findFirst({ where: { companyId, isSystem: true, code: { startsWith: '211' } } }),
  ]);

  if (!arAccount) { badRequest(res, 'Akaun Belum Terima tidak ditemui dalam carta akaun'); return; }

  // Jana entri jurnal: DR Akaun Belum Terima, CR Hasil, CR Cukai Dikenakan
  const journalNumber = await nextJournalNumber(companyId);
  const journalLines: Array<{ accountId: string; description?: string; debit: number; credit: number; sortOrder: number }> = [];

  // DR: Akaun Belum Terima (jumlah penuh invois)
  journalLines.push({ accountId: arAccount.id, description: `Invois ${invoice.number} - ${invoice.contact.name}`, debit: invoice.total, credit: 0, sortOrder: 0 });

  // CR: Hasil mengikut setiap baris
  let sortOrder = 1;
  for (const item of invoice.items) {
    const accountId = item.accountId ?? revenueAccount?.id;
    if (!accountId) continue;
    const taxable = round2(item.subtotal - item.discount);
    journalLines.push({ accountId, description: item.description, debit: 0, credit: taxable, sortOrder: sortOrder++ });
  }

  // CR: Cukai Dikenakan (jika ada)
  if (invoice.taxAmount > 0 && taxPayableAccount) {
    journalLines.push({ accountId: taxPayableAccount.id, description: 'Cukai Jualan (SST)', debit: 0, credit: invoice.taxAmount, sortOrder: sortOrder++ });
  }

  const journalEntry = await prisma.journalEntry.create({
    data: {
      number:      journalNumber,
      date:        invoice.issueDate,
      description: `Invois ${invoice.number} - ${invoice.contact.name}`,
      type:        'INVOICE',
      status:      'POSTED',
      companyId,
      createdById: req.user!.userId,
      postedAt:    new Date(),
      totalDebit:  invoice.total,
      totalCredit: invoice.total,
      lines:       { create: journalLines },
    },
  });

  const updated = await prisma.invoice.update({
    where: { id: invoice.id },
    data: { status: 'SENT', journalEntryId: journalEntry.id },
  });
  ok(res, updated, 'Invois dihantar dan entri jurnal dijana');
}

// PATCH /api/invoices/:id/void
export async function voidInvoice(req: Request, res: Response): Promise<void> {
  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!invoice) { notFound(res, 'Invois tidak ditemui'); return; }
  if (invoice.status === 'VOID') { badRequest(res, 'Invois sudah terbatal'); return; }
  if (invoice.amountPaid > 0) { badRequest(res, 'Invois mempunyai pembayaran. Batalkan pembayaran dahulu.'); return; }

  // Batal entri jurnal jika ada
  if (invoice.journalEntryId) {
    await prisma.journalEntry.update({
      where: { id: invoice.journalEntryId },
      data: { status: 'DRAFT' },
    });
  }

  const updated = await prisma.invoice.update({
    where: { id: invoice.id },
    data: { status: 'VOID' },
  });
  ok(res, updated, 'Invois dibatalkan');
}

// DELETE /api/invoices/:id
export async function deleteInvoice(req: Request, res: Response): Promise<void> {
  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!invoice) { notFound(res, 'Invois tidak ditemui'); return; }
  if (invoice.status !== 'DRAFT') { badRequest(res, 'Hanya invois DRAF boleh dipadam'); return; }

  await prisma.invoice.delete({ where: { id: invoice.id } });
  noContent(res, 'Invois dipadam');
}
