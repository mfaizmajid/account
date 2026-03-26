import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { ok, created, noContent, notFound, badRequest, paginate } from '../utils/response';

export const contactSchema = z.object({
  type:          z.enum(['CUSTOMER', 'VENDOR', 'BOTH']),
  name:          z.string().min(2, 'Nama kenalan diperlukan'),
  email:         z.string().email().optional().or(z.literal('')),
  phone:         z.string().optional(),
  registrationNo: z.string().optional(),
  taxNo:         z.string().optional(),
  address:       z.string().optional(),
  city:          z.string().optional(),
  state:         z.string().optional(),
  country:       z.string().optional(),
  postcode:      z.string().optional(),
  creditLimit:   z.number().optional(),
  paymentTerms:  z.number().int().min(0).optional(),
  notes:         z.string().optional(),
});

export const updateContactSchema = contactSchema.partial();

// GET /api/contacts
export async function listContacts(req: Request, res: Response): Promise<void> {
  const page   = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit  = Math.min(100, parseInt(String(req.query.limit ?? '20')));
  const skip   = (page - 1) * limit;
  const type   = req.query.type as string | undefined;
  const search = String(req.query.search ?? '').trim();

  const where: Record<string, unknown> = { companyId: req.user!.companyId, isActive: true };
  if (type) where.type = { in: [type, 'BOTH'] };
  if (search) where.OR = [
    { name:  { contains: search } },
    { email: { contains: search } },
    { phone: { contains: search } },
  ];

  const [contacts, total] = await Promise.all([
    prisma.contact.findMany({
      where, skip, take: limit,
      orderBy: { name: 'asc' },
      select: {
        id: true, type: true, name: true, email: true,
        phone: true, taxNo: true, paymentTerms: true, isActive: true,
        _count: { select: { invoices: true, bills: true } },
      },
    }),
    prisma.contact.count({ where }),
  ]);
  paginate(res, contacts, total, page, limit);
}

// GET /api/contacts/:id
export async function getContact(req: Request, res: Response): Promise<void> {
  const contact = await prisma.contact.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
    include: {
      _count: { select: { invoices: true, bills: true, payments: true } },
    },
  });
  if (!contact) { notFound(res, 'Kenalan tidak ditemui'); return; }
  ok(res, contact);
}

// POST /api/contacts
export async function createContact(req: Request, res: Response): Promise<void> {
  const contact = await prisma.contact.create({
    data: { ...req.body, companyId: req.user!.companyId!, email: req.body.email || null },
  });
  created(res, contact, 'Kenalan berjaya dicipta');
}

// PUT /api/contacts/:id
export async function updateContact(req: Request, res: Response): Promise<void> {
  const contact = await prisma.contact.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!contact) { notFound(res, 'Kenalan tidak ditemui'); return; }

  const updated = await prisma.contact.update({
    where: { id: contact.id },
    data: { ...req.body, email: req.body.email || null },
  });
  ok(res, updated, 'Kenalan dikemas kini');
}

// DELETE /api/contacts/:id
export async function deleteContact(req: Request, res: Response): Promise<void> {
  const contact = await prisma.contact.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
    include: { _count: { select: { invoices: true, bills: true } } },
  });
  if (!contact) { notFound(res, 'Kenalan tidak ditemui'); return; }
  if (contact._count.invoices > 0 || contact._count.bills > 0) {
    badRequest(res, 'Kenalan mempunyai transaksi. Nyahaktifkan sahaja.'); return;
  }

  await prisma.contact.delete({ where: { id: contact.id } });
  noContent(res, 'Kenalan dipadam');
}

// GET /api/contacts/:id/statement - penyata kenalan
export async function getContactStatement(req: Request, res: Response): Promise<void> {
  const contact = await prisma.contact.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!contact) { notFound(res, 'Kenalan tidak ditemui'); return; }

  const startDate = req.query.startDate ? new Date(String(req.query.startDate)) : undefined;
  const endDate   = req.query.endDate   ? new Date(String(req.query.endDate))   : undefined;

  const dateFilter = startDate || endDate
    ? { gte: startDate, lte: endDate }
    : undefined;

  const [invoices, bills, payments] = await Promise.all([
    contact.type !== 'VENDOR'
      ? prisma.invoice.findMany({
          where: {
            contactId: contact.id,
            ...(dateFilter ? { issueDate: dateFilter } : {}),
            status: { not: 'VOID' },
          },
          select: {
            id: true, number: true, issueDate: true, dueDate: true,
            total: true, amountPaid: true, amountDue: true, status: true,
          },
          orderBy: { issueDate: 'asc' },
        })
      : [],
    contact.type !== 'CUSTOMER'
      ? prisma.bill.findMany({
          where: {
            contactId: contact.id,
            ...(dateFilter ? { issueDate: dateFilter } : {}),
            status: { not: 'VOID' },
          },
          select: {
            id: true, number: true, issueDate: true, dueDate: true,
            total: true, amountPaid: true, amountDue: true, status: true,
          },
          orderBy: { issueDate: 'asc' },
        })
      : [],
    prisma.payment.findMany({
      where: {
        contactId: contact.id,
        ...(dateFilter ? { date: dateFilter } : {}),
      },
      select: {
        id: true, type: true, amount: true, date: true, method: true, reference: true,
      },
      orderBy: { date: 'asc' },
    }),
  ]);

  const totalInvoiced = invoices.reduce((s, i) => s + i.total, 0);
  const totalBilled   = bills.reduce((s, b) => s + b.total, 0);
  const totalReceived = payments.filter(p => p.type === 'RECEIVED').reduce((s, p) => s + p.amount, 0);
  const totalPaid     = payments.filter(p => p.type === 'SENT').reduce((s, p) => s + p.amount, 0);

  ok(res, {
    contact,
    invoices,
    bills,
    payments,
    summary: {
      totalInvoiced,
      totalReceived,
      outstandingReceivable: totalInvoiced - totalReceived,
      totalBilled,
      totalPaid,
      outstandingPayable: totalBilled - totalPaid,
    },
  });
}
