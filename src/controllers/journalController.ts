import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { ok, created, noContent, notFound, badRequest, paginate } from '../utils/response';
import { validateJournalLines } from '../utils/accounting';
import { nextJournalNumber } from '../utils/numberGen';

const lineSchema = z.object({
  accountId:   z.string({ required_error: 'Akaun diperlukan' }),
  description: z.string().optional(),
  debit:       z.number().min(0).default(0),
  credit:      z.number().min(0).default(0),
  sortOrder:   z.number().int().default(0),
});

export const journalSchema = z.object({
  date:        z.string().datetime(),
  description: z.string().min(1, 'Huraian entri jurnal diperlukan'),
  reference:   z.string().optional(),
  lines:       z.array(lineSchema).min(2, 'Sekurang-kurangnya 2 baris diperlukan'),
}).refine(
  data => {
    const totalDebit  = data.lines.reduce((s, l) => s + l.debit,  0);
    const totalCredit = data.lines.reduce((s, l) => s + l.credit, 0);
    return Math.abs(totalDebit - totalCredit) < 0.001;
  },
  { message: 'Jumlah debit mesti sama dengan jumlah kredit' },
);

// GET /api/journal-entries
export async function listJournals(req: Request, res: Response): Promise<void> {
  const page   = Math.max(1, parseInt(String(req.query.page ?? '1')));
  const limit  = Math.min(100, parseInt(String(req.query.limit ?? '20')));
  const skip   = (page - 1) * limit;
  const status = req.query.status as string | undefined;
  const type   = req.query.type as string | undefined;
  const search = String(req.query.search ?? '').trim();

  const startDate = req.query.startDate ? new Date(String(req.query.startDate)) : undefined;
  const endDate   = req.query.endDate   ? new Date(String(req.query.endDate))   : undefined;

  const where: Record<string, unknown> = { companyId: req.user!.companyId };
  if (status) where.status = status;
  if (type) where.type = type;
  if (search) where.OR = [
    { number: { contains: search } },
    { description: { contains: search } },
  ];
  if (startDate || endDate) where.date = {
    ...(startDate ? { gte: startDate } : {}),
    ...(endDate   ? { lte: endDate }   : {}),
  };

  const [entries, total] = await Promise.all([
    prisma.journalEntry.findMany({
      where, skip, take: limit,
      orderBy: { date: 'desc' },
      include: {
        _count: { select: { lines: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true } },
      },
    }),
    prisma.journalEntry.count({ where }),
  ]);
  paginate(res, entries, total, page, limit);
}

// GET /api/journal-entries/:id
export async function getJournal(req: Request, res: Response): Promise<void> {
  const entry = await prisma.journalEntry.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
    include: {
      lines: {
        orderBy: { sortOrder: 'asc' },
        include: { account: { select: { id: true, code: true, name: true, type: true } } },
      },
      createdBy: { select: { id: true, firstName: true, lastName: true } },
      invoice:   { select: { id: true, number: true } },
      bill:      { select: { id: true, number: true } },
      payment:   { select: { id: true, amount: true, type: true } },
    },
  });
  if (!entry) { notFound(res, 'Entri jurnal tidak ditemui'); return; }
  ok(res, entry);
}

// POST /api/journal-entries
export async function createJournal(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId!;
  const { date, description, reference, lines } = req.body;

  if (!validateJournalLines(lines)) {
    badRequest(res, 'Jumlah debit mesti sama dengan jumlah kredit'); return;
  }

  // Sahkan semua akaun wujud
  for (const line of lines) {
    const acc = await prisma.account.findFirst({ where: { id: line.accountId, companyId, isActive: true } });
    if (!acc) { notFound(res, `Akaun dengan ID '${line.accountId}' tidak ditemui`); return; }
  }

  const totalDebit = lines.reduce((s: number, l: { debit: number }) => s + l.debit, 0);
  const number = await nextJournalNumber(companyId);

  const entry = await prisma.journalEntry.create({
    data: {
      number,
      date:        new Date(date),
      description,
      reference:   reference ?? null,
      type:        'MANUAL',
      status:      'DRAFT',
      companyId,
      createdById: req.user!.userId,
      totalDebit,
      totalCredit: totalDebit,
      lines: {
        create: lines.map((l: { accountId: string; description?: string; debit: number; credit: number; sortOrder: number }, i: number) => ({
          accountId:   l.accountId,
          description: l.description ?? null,
          debit:       l.debit,
          credit:      l.credit,
          sortOrder:   l.sortOrder ?? i,
        })),
      },
    },
    include: {
      lines: {
        orderBy: { sortOrder: 'asc' },
        include: { account: { select: { id: true, code: true, name: true } } },
      },
    },
  });
  created(res, entry, 'Entri jurnal berjaya dicipta');
}

// PUT /api/journal-entries/:id
export async function updateJournal(req: Request, res: Response): Promise<void> {
  const entry = await prisma.journalEntry.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!entry) { notFound(res, 'Entri jurnal tidak ditemui'); return; }
  if (entry.status === 'POSTED') { badRequest(res, 'Entri jurnal yang telah disiarkan tidak boleh diubah'); return; }
  if (entry.type !== 'MANUAL') { badRequest(res, 'Hanya entri jurnal manual boleh diubah'); return; }

  const { date, description, reference, lines } = req.body;

  if (lines && !validateJournalLines(lines)) {
    badRequest(res, 'Jumlah debit mesti sama dengan jumlah kredit'); return;
  }

  let updateData: Record<string, unknown> = {
    ...(date        && { date: new Date(date) }),
    ...(description && { description }),
    ...(reference !== undefined && { reference }),
  };

  if (lines?.length) {
    const totalDebit = lines.reduce((s: number, l: { debit: number }) => s + l.debit, 0);
    updateData = { ...updateData, totalDebit, totalCredit: totalDebit };
    await prisma.journalLine.deleteMany({ where: { journalEntryId: entry.id } });
    await prisma.journalLine.createMany({
      data: lines.map((l: Record<string, unknown>, i: number) => ({
        journalEntryId: entry.id,
        accountId:      l.accountId,
        description:    l.description ?? null,
        debit:          l.debit as number,
        credit:         l.credit as number,
        sortOrder:      (l.sortOrder as number) ?? i,
      })),
    });
  }

  const updated = await prisma.journalEntry.update({
    where: { id: entry.id },
    data: updateData,
    include: { lines: { orderBy: { sortOrder: 'asc' }, include: { account: { select: { id: true, code: true, name: true } } } } },
  });
  ok(res, updated, 'Entri jurnal dikemas kini');
}

// PATCH /api/journal-entries/:id/post - siarkan entri jurnal
export async function postJournal(req: Request, res: Response): Promise<void> {
  const entry = await prisma.journalEntry.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
    include: { lines: true },
  });
  if (!entry) { notFound(res, 'Entri jurnal tidak ditemui'); return; }
  if (entry.status === 'POSTED') { badRequest(res, 'Entri jurnal sudah disiarkan'); return; }
  if (!validateJournalLines(entry.lines)) {
    badRequest(res, 'Entri jurnal tidak seimbang. Semak debit dan kredit.'); return;
  }

  const updated = await prisma.journalEntry.update({
    where: { id: entry.id },
    data: { status: 'POSTED', postedAt: new Date() },
  });
  ok(res, updated, 'Entri jurnal disiarkan');
}

// DELETE /api/journal-entries/:id
export async function deleteJournal(req: Request, res: Response): Promise<void> {
  const entry = await prisma.journalEntry.findFirst({
    where: { id: req.params.id, companyId: req.user!.companyId! },
  });
  if (!entry) { notFound(res, 'Entri jurnal tidak ditemui'); return; }
  if (entry.status === 'POSTED') { badRequest(res, 'Entri jurnal yang telah disiarkan tidak boleh dipadam'); return; }
  if (entry.type !== 'MANUAL') { badRequest(res, 'Hanya entri jurnal manual boleh dipadam'); return; }

  await prisma.journalEntry.delete({ where: { id: entry.id } });
  noContent(res, 'Entri jurnal dipadam');
}
