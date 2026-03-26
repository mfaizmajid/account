import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { ok, created, noContent, notFound, badRequest, paginate } from '../utils/response';
import { round2 } from '../utils/accounting';
import { nextJournalNumber } from '../utils/numberGen';

export const paymentSchema = z.object({
  type:          z.enum(['RECEIVED', 'SENT']),
  contactId:     z.string().optional().nullable(),
  invoiceId:     z.string().optional().nullable(),
  billId:        z.string().optional().nullable(),
  bankAccountId: z.string({ required_error: 'Akaun bank diperlukan' }),
  amount:        z.number().positive('Amaun mestilah lebih dari 0'),
  date:          z.string().datetime(),
  method:        z.enum(['CASH', 'BANK_TRANSFER', 'CHEQUE', 'ONLINE', 'CARD']).optional(),
  reference:     z.string().optional(),
  notes:         z.string().optional(),
});

// GET /api/payments
export async function listPayments(req: Request, res: Response): Promise<void> {
  const page  = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit = Math.min(100, parseInt(String(req.query.limit ?? '20')));
  const skip  = (page - 1) * limit;
  const type  = req.query.type as string | undefined;

  const where: Record<string, unknown> = { companyId: req.user!.companyId };
  if (type) where.type = type;

  const [payments, total] = await Promise.all([
    prisma.payment.findMany({
      where, skip, take: limit,
      orderBy: { date: 'desc' },
      include: {
        contact:     { select: { id: true, name: true } },
        bankAccount: { select: { id: true, name: true } },
        invoice:     { select: { id: true, number: true } },
        bill:        { select: { id: true, number: true } },
      },
    }),
    prisma.payment.count({ where }),
  ]);
  paginate(res, payments, total, page, limit);
}

// GET /api/payments/:id
export async function getPayment(req: Request, res: Response): Promise<void> {
  const payment = await prisma.payment.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
    include: {
      contact:      true,
      bankAccount:  true,
      invoice:      { select: { id: true, number: true, total: true } },
      bill:         { select: { id: true, number: true, total: true } },
      journalEntry: { include: { lines: { include: { account: { select: { id: true, code: true, name: true } } } } } },
    },
  });
  if (!payment) { notFound(res, 'Pembayaran tidak ditemui'); return; }
  ok(res, payment);
}

// POST /api/payments
export async function createPayment(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId!;
  const { type, contactId, invoiceId, billId, bankAccountId, amount, date, method, reference, notes } = req.body;

  // Semak akaun bank
  const bankAccount = await prisma.bankAccount.findFirst({ where: { id: bankAccountId, companyId, isActive: true } });
  if (!bankAccount) { notFound(res, 'Akaun bank tidak ditemui'); return; }

  let arAccountId: string | null = null;
  let apAccountId: string | null = null;
  let resolvedContactId = contactId ?? null;

  if (invoiceId) {
    const invoice = await prisma.invoice.findFirst({ where: { id: invoiceId, companyId } });
    if (!invoice) { notFound(res, 'Invois tidak ditemui'); return; }
    if (invoice.status === 'VOID') { badRequest(res, 'Invois telah terbatal'); return; }
    if (invoice.amountDue < amount - 0.001) {
      badRequest(res, `Amaun melebihi baki invois (${invoice.amountDue.toFixed(2)})`); return;
    }
    resolvedContactId = invoice.contactId;

    // Cari akaun ABT
    const arAcc = await prisma.account.findFirst({ where: { companyId, isSystem: true, code: { startsWith: '111' } } });
    arAccountId = arAcc?.id ?? null;
  }

  if (billId) {
    const bill = await prisma.bill.findFirst({ where: { id: billId, companyId } });
    if (!bill) { notFound(res, 'Bil tidak ditemui'); return; }
    if (bill.status === 'VOID') { badRequest(res, 'Bil telah terbatal'); return; }
    if (bill.status === 'DRAFT') { badRequest(res, 'Bil belum diluluskan'); return; }
    if (bill.amountDue < amount - 0.001) {
      badRequest(res, `Amaun melebihi baki bil (${bill.amountDue.toFixed(2)})`); return;
    }
    resolvedContactId = bill.contactId;

    // Cari akaun ABB
    const apAcc = await prisma.account.findFirst({ where: { companyId, isSystem: true, code: { startsWith: '210' } } });
    apAccountId = apAcc?.id ?? null;
  }

  // Jana entri jurnal bergantung kepada jenis pembayaran
  const journalNumber = await nextJournalNumber(companyId);
  const journalLines: Array<{ accountId: string; description?: string; debit: number; credit: number; sortOrder: number }> = [];

  if (type === 'RECEIVED' && arAccountId) {
    // DR: Bank, CR: Akaun Belum Terima
    journalLines.push({ accountId: bankAccount.accountId, description: reference ?? 'Pembayaran diterima', debit: amount, credit: 0, sortOrder: 0 });
    journalLines.push({ accountId: arAccountId, description: reference ?? 'Pembayaran diterima', debit: 0, credit: amount, sortOrder: 1 });
  } else if (type === 'SENT' && apAccountId) {
    // DR: Akaun Belum Bayar, CR: Bank
    journalLines.push({ accountId: apAccountId, description: reference ?? 'Pembayaran dihantar', debit: amount, credit: 0, sortOrder: 0 });
    journalLines.push({ accountId: bankAccount.accountId, description: reference ?? 'Pembayaran dihantar', debit: 0, credit: amount, sortOrder: 1 });
  }

  // Jalankan dalam satu transaksi
  const result = await prisma.$transaction(async (tx) => {
    let journalEntryId: string | null = null;
    if (journalLines.length > 0) {
      const je = await tx.journalEntry.create({
        data: {
          number: journalNumber,
          date:   new Date(date),
          description: `Pembayaran ${type === 'RECEIVED' ? 'Diterima' : 'Dihantar'} - ${reference ?? ''}`,
          type:   'PAYMENT',
          status: 'POSTED',
          companyId,
          createdById: req.user!.userId,
          postedAt:    new Date(),
          totalDebit:  amount,
          totalCredit: amount,
          lines: { create: journalLines },
        },
      });
      journalEntryId = je.id;
    }

    const payment = await tx.payment.create({
      data: {
        type, contactId: resolvedContactId,
        invoiceId: invoiceId ?? null,
        billId:    billId ?? null,
        bankAccountId, amount,
        date:      new Date(date),
        method:    method ?? null,
        reference: reference ?? null,
        notes:     notes ?? null,
        journalEntryId,
        companyId,
        createdById: req.user!.userId,
      },
    });

    // Kemas kini baki invois
    if (invoiceId) {
      const inv = await tx.invoice.findUnique({ where: { id: invoiceId }, select: { total: true, amountPaid: true } });
      if (inv) {
        const newPaid = round2(inv.amountPaid + amount);
        const newDue  = round2(inv.total - newPaid);
        await tx.invoice.update({
          where: { id: invoiceId },
          data: {
            amountPaid: newPaid,
            amountDue:  newDue,
            status: newDue <= 0 ? 'PAID' : 'PARTIAL',
          },
        });
      }
    }

    // Kemas kini baki bil
    if (billId) {
      const bill = await tx.bill.findUnique({ where: { id: billId }, select: { total: true, amountPaid: true } });
      if (bill) {
        const newPaid = round2(bill.amountPaid + amount);
        const newDue  = round2(bill.total - newPaid);
        await tx.bill.update({
          where: { id: billId },
          data: {
            amountPaid: newPaid,
            amountDue:  newDue,
            status: newDue <= 0 ? 'PAID' : 'PARTIAL',
          },
        });
      }
    }

    // Kemas kini baki akaun bank
    const delta = type === 'RECEIVED' ? amount : -amount;
    await tx.bankAccount.update({
      where: { id: bankAccountId },
      data: { balance: { increment: delta } },
    });

    return payment;
  });

  created(res, result, 'Pembayaran berjaya direkod');
}

// DELETE /api/payments/:id - batal pembayaran
export async function deletePayment(req: Request, res: Response): Promise<void> {
  const payment = await prisma.payment.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!payment) { notFound(res, 'Pembayaran tidak ditemui'); return; }

  await prisma.$transaction(async (tx) => {
    // Batal entri jurnal
    if (payment.journalEntryId) {
      await tx.journalEntry.update({ where: { id: payment.journalEntryId }, data: { status: 'DRAFT' } });
    }

    // Pulihkan baki invois
    if (payment.invoiceId) {
      const inv = await tx.invoice.findUnique({ where: { id: payment.invoiceId } });
      if (inv) {
        const newPaid = round2(Math.max(0, inv.amountPaid - payment.amount));
        const newDue  = round2(inv.total - newPaid);
        await tx.invoice.update({
          where: { id: payment.invoiceId },
          data: {
            amountPaid: newPaid,
            amountDue:  newDue,
            status: newDue >= inv.total ? 'SENT' : 'PARTIAL',
          },
        });
      }
    }

    // Pulihkan baki bil
    if (payment.billId) {
      const bill = await tx.bill.findUnique({ where: { id: payment.billId } });
      if (bill) {
        const newPaid = round2(Math.max(0, bill.amountPaid - payment.amount));
        const newDue  = round2(bill.total - newPaid);
        await tx.bill.update({
          where: { id: payment.billId },
          data: {
            amountPaid: newPaid,
            amountDue:  newDue,
            status: newDue >= bill.total ? 'APPROVED' : 'PARTIAL',
          },
        });
      }
    }

    // Pulihkan baki bank
    const delta = payment.type === 'RECEIVED' ? -payment.amount : payment.amount;
    await tx.bankAccount.update({
      where: { id: payment.bankAccountId },
      data: { balance: { increment: delta } },
    });

    await tx.payment.delete({ where: { id: payment.id } });
  });

  noContent(res, 'Pembayaran dibatalkan');
}
