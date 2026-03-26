import { Request, Response } from 'express';
import prisma from '../config/database';
import { ok, badRequest } from '../utils/response';
import { getBalance, round2, AccountType } from '../utils/accounting';

function parseDateRange(req: Request) {
  const now = new Date();
  const startDate = req.query.startDate
    ? new Date(String(req.query.startDate))
    : new Date(now.getFullYear(), 0, 1); // Jan 1 tahun semasa
  const endDate = req.query.endDate
    ? new Date(String(req.query.endDate))
    : now;
  return { startDate, endDate };
}

// ─── IMBANGAN DUGA (TRIAL BALANCE) ───────────────────────────────────────────
// GET /api/reports/trial-balance
export async function trialBalance(req: Request, res: Response): Promise<void> {
  const { endDate } = parseDateRange(req);
  const companyId = req.user!.companyId!;

  const accounts = await prisma.account.findMany({
    where: { companyId, isActive: true },
    include: {
      journalLines: {
        where: { journalEntry: { status: 'POSTED', date: { lte: endDate } } },
        select: { debit: true, credit: true },
      },
    },
    orderBy: { code: 'asc' },
  });

  const rows = accounts
    .map(acc => {
      const totalDebit  = acc.journalLines.reduce((s, l) => s + l.debit,  0);
      const totalCredit = acc.journalLines.reduce((s, l) => s + l.credit, 0);
      const balance     = getBalance(acc.type as AccountType, totalDebit, totalCredit);
      return {
        code:     acc.code,
        name:     acc.name,
        type:     acc.type,
        subtype:  acc.subtype,
        debit:    round2(totalDebit),
        credit:   round2(totalCredit),
        balance:  round2(balance),
        // Normal balance position
        normalDebit:  (acc.type === 'ASSET' || acc.type === 'EXPENSE') ? round2(balance) : 0,
        normalCredit: (acc.type === 'LIABILITY' || acc.type === 'EQUITY' || acc.type === 'REVENUE') ? round2(balance) : 0,
      };
    })
    .filter(r => r.balance !== 0 || req.query.showZero === 'true');

  const totalNormalDebit  = round2(rows.reduce((s, r) => s + r.normalDebit,  0));
  const totalNormalCredit = round2(rows.reduce((s, r) => s + r.normalCredit, 0));
  const isBalanced = Math.abs(totalNormalDebit - totalNormalCredit) < 0.01;

  ok(res, {
    asOf:               endDate.toISOString().split('T')[0],
    accounts:           rows,
    totalNormalDebit,
    totalNormalCredit,
    isBalanced,
    difference:         round2(totalNormalDebit - totalNormalCredit),
  });
}

// ─── PENYATA PENDAPATAN (P&L) ─────────────────────────────────────────────────
// GET /api/reports/income-statement
export async function incomeStatement(req: Request, res: Response): Promise<void> {
  const { startDate, endDate } = parseDateRange(req);
  const companyId = req.user!.companyId!;

  const accounts = await prisma.account.findMany({
    where: { companyId, type: { in: ['REVENUE', 'EXPENSE'] }, isActive: true },
    include: {
      journalLines: {
        where: { journalEntry: { status: 'POSTED', date: { gte: startDate, lte: endDate } } },
        select: { debit: true, credit: true },
      },
    },
    orderBy: { code: 'asc' },
  });

  const buildSection = (type: 'REVENUE' | 'EXPENSE', subtype?: string) =>
    accounts
      .filter(a => a.type === type && (!subtype || a.subtype === subtype))
      .map(a => {
        const totalDebit  = a.journalLines.reduce((s, l) => s + l.debit,  0);
        const totalCredit = a.journalLines.reduce((s, l) => s + l.credit, 0);
        const balance     = getBalance(type, totalDebit, totalCredit);
        return { id: a.id, code: a.code, name: a.name, subtype: a.subtype, amount: round2(balance) };
      })
      .filter(r => r.amount !== 0);

  const revenue      = buildSection('REVENUE', 'REVENUE');
  const otherIncome  = buildSection('REVENUE', 'OTHER_INCOME');
  const cogs         = buildSection('EXPENSE', 'COGS');
  const opExpenses   = buildSection('EXPENSE', 'OPERATING_EXPENSE');
  const otherExpenses = buildSection('EXPENSE', 'OTHER_EXPENSE');

  const totalRevenue     = round2(revenue.reduce((s, r)     => s + r.amount, 0));
  const totalOtherIncome = round2(otherIncome.reduce((s, r) => s + r.amount, 0));
  const totalCogs        = round2(cogs.reduce((s, r)        => s + r.amount, 0));
  const grossProfit      = round2(totalRevenue - totalCogs);
  const totalOpExp       = round2(opExpenses.reduce((s, r)  => s + r.amount, 0));
  const operatingProfit  = round2(grossProfit - totalOpExp);
  const totalOtherExp    = round2(otherExpenses.reduce((s, r) => s + r.amount, 0));
  const netProfit        = round2(operatingProfit + totalOtherIncome - totalOtherExp);

  ok(res, {
    period:       { from: startDate.toISOString().split('T')[0], to: endDate.toISOString().split('T')[0] },
    revenue:      { items: revenue,      total: totalRevenue },
    otherIncome:  { items: otherIncome,  total: totalOtherIncome },
    cogs:         { items: cogs,         total: totalCogs },
    grossProfit,
    operatingExpenses: { items: opExpenses,    total: totalOpExp },
    operatingProfit,
    otherExpenses: { items: otherExpenses, total: totalOtherExp },
    netProfit,
  });
}

// ─── KUNCI KIRA-KIRA (BALANCE SHEET) ─────────────────────────────────────────
// GET /api/reports/balance-sheet
export async function balanceSheet(req: Request, res: Response): Promise<void> {
  const { endDate } = parseDateRange(req);
  const companyId = req.user!.companyId!;

  const accounts = await prisma.account.findMany({
    where: { companyId, type: { in: ['ASSET', 'LIABILITY', 'EQUITY'] }, isActive: true },
    include: {
      journalLines: {
        where: { journalEntry: { status: 'POSTED', date: { lte: endDate } } },
        select: { debit: true, credit: true },
      },
    },
    orderBy: { code: 'asc' },
  });

  // Kira keuntungan/kerugian terkumpul sehingga tarikh ini
  const plAccounts = await prisma.account.findMany({
    where: { companyId, type: { in: ['REVENUE', 'EXPENSE'] }, isActive: true },
    include: {
      journalLines: {
        where: { journalEntry: { status: 'POSTED', date: { lte: endDate } } },
        select: { debit: true, credit: true },
      },
    },
  });

  const netProfit = round2(plAccounts.reduce((total, acc) => {
    const d = acc.journalLines.reduce((s, l) => s + l.debit,  0);
    const c = acc.journalLines.reduce((s, l) => s + l.credit, 0);
    const bal = getBalance(acc.type as AccountType, d, c);
    return acc.type === 'REVENUE' ? total + bal : total - bal;
  }, 0));

  const buildSection = (type: 'ASSET' | 'LIABILITY' | 'EQUITY', subtype?: string) =>
    accounts
      .filter(a => a.type === type && (!subtype || a.subtype === subtype))
      .map(a => {
        const d = a.journalLines.reduce((s, l) => s + l.debit,  0);
        const c = a.journalLines.reduce((s, l) => s + l.credit, 0);
        return { id: a.id, code: a.code, name: a.name, subtype: a.subtype, amount: round2(getBalance(type, d, c)) };
      })
      .filter(r => r.amount !== 0);

  const currentAssets = buildSection('ASSET', 'CURRENT_ASSET');
  const fixedAssets   = buildSection('ASSET', 'FIXED_ASSET');
  const otherAssets   = buildSection('ASSET', 'OTHER_ASSET');
  const currentLiab   = buildSection('LIABILITY', 'CURRENT_LIABILITY');
  const longTermLiab  = buildSection('LIABILITY', 'LONG_TERM_LIABILITY');
  const equity        = buildSection('EQUITY', 'EQUITY');

  const totalCurrentAssets = round2(currentAssets.reduce((s, r) => s + r.amount, 0));
  const totalFixedAssets   = round2(fixedAssets.reduce((s, r)   => s + r.amount, 0));
  const totalOtherAssets   = round2(otherAssets.reduce((s, r)   => s + r.amount, 0));
  const totalAssets        = round2(totalCurrentAssets + totalFixedAssets + totalOtherAssets);

  const totalCurrentLiab   = round2(currentLiab.reduce((s, r)  => s + r.amount, 0));
  const totalLongTermLiab  = round2(longTermLiab.reduce((s, r)  => s + r.amount, 0));
  const totalLiabilities   = round2(totalCurrentLiab + totalLongTermLiab);

  const totalEquityAccounts = round2(equity.reduce((s, r) => s + r.amount, 0));
  const totalEquity         = round2(totalEquityAccounts + netProfit);

  const isBalanced = Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01;

  ok(res, {
    asOf:    endDate.toISOString().split('T')[0],
    assets: {
      currentAssets:  { items: currentAssets, total: totalCurrentAssets },
      fixedAssets:    { items: fixedAssets,   total: totalFixedAssets },
      otherAssets:    { items: otherAssets,   total: totalOtherAssets },
      total:          totalAssets,
    },
    liabilities: {
      currentLiabilities:  { items: currentLiab,  total: totalCurrentLiab },
      longTermLiabilities: { items: longTermLiab, total: totalLongTermLiab },
      total:               totalLiabilities,
    },
    equity: {
      items:       equity,
      currentYearProfit: netProfit,
      total:       totalEquity,
    },
    totalLiabilitiesAndEquity: round2(totalLiabilities + totalEquity),
    isBalanced,
  });
}

// ─── LEJAR AM (GENERAL LEDGER) ────────────────────────────────────────────────
// GET /api/reports/general-ledger
export async function generalLedger(req: Request, res: Response): Promise<void> {
  const { startDate, endDate } = parseDateRange(req);
  const companyId = req.user!.companyId!;
  const accountId = req.query.accountId as string | undefined;

  const where: Record<string, unknown> = { companyId, isActive: true };
  if (accountId) where.id = accountId;

  const accounts = await prisma.account.findMany({
    where,
    include: {
      journalLines: {
        where: {
          journalEntry: { status: 'POSTED', date: { gte: startDate, lte: endDate } },
        },
        include: { journalEntry: { select: { id: true, number: true, date: true, description: true, type: true } } },
        orderBy: { journalEntry: { date: 'asc' } },
      },
    },
    orderBy: { code: 'asc' },
  });

  const ledger = accounts
    .filter(acc => acc.journalLines.length > 0)
    .map(acc => {
      const isDebitNormal = acc.type === 'ASSET' || acc.type === 'EXPENSE';
      let runningBalance = 0;

      const lines = acc.journalLines.map(line => {
        runningBalance += isDebitNormal
          ? line.debit - line.credit
          : line.credit - line.debit;
        return {
          journalEntryId:     line.journalEntry.id,
          journalNumber:      line.journalEntry.number,
          date:               line.journalEntry.date,
          description:        line.description ?? line.journalEntry.description,
          type:               line.journalEntry.type,
          debit:              round2(line.debit),
          credit:             round2(line.credit),
          runningBalance:     round2(runningBalance),
        };
      });

      const totalDebit  = round2(lines.reduce((s, l) => s + l.debit,  0));
      const totalCredit = round2(lines.reduce((s, l) => s + l.credit, 0));

      return {
        accountId: acc.id,
        code:      acc.code,
        name:      acc.name,
        type:      acc.type,
        lines,
        totalDebit,
        totalCredit,
        closingBalance: round2(runningBalance),
      };
    });

  ok(res, {
    period: { from: startDate.toISOString().split('T')[0], to: endDate.toISOString().split('T')[0] },
    accounts: ledger,
  });
}

// ─── ANALISIS UMUR AKAUN BELUM TERIMA ────────────────────────────────────────
// GET /api/reports/ar-aging
export async function arAging(req: Request, res: Response): Promise<void> {
  const asOf = req.query.asOf ? new Date(String(req.query.asOf)) : new Date();
  const companyId = req.user!.companyId!;

  const invoices = await prisma.invoice.findMany({
    where: { companyId, status: { in: ['SENT', 'PARTIAL', 'OVERDUE'] } },
    include: { contact: { select: { id: true, name: true } } },
  });

  const aged = invoices.map(inv => {
    const daysOverdue = Math.max(0, Math.floor((asOf.getTime() - inv.dueDate.getTime()) / 86400000));
    return {
      invoiceId:   inv.id,
      number:      inv.number,
      contact:     inv.contact.name,
      issueDate:   inv.issueDate,
      dueDate:     inv.dueDate,
      total:       inv.total,
      amountPaid:  inv.amountPaid,
      amountDue:   inv.amountDue,
      daysOverdue,
      bucket: daysOverdue === 0 ? 'SEMASA' : daysOverdue <= 30 ? '1-30 HARI' : daysOverdue <= 60 ? '31-60 HARI' : daysOverdue <= 90 ? '61-90 HARI' : 'LEBIH 90 HARI',
    };
  });

  const summary = {
    current:     round2(aged.filter(i => i.bucket === 'SEMASA').reduce((s, i) => s + i.amountDue, 0)),
    days1_30:    round2(aged.filter(i => i.bucket === '1-30 HARI').reduce((s, i) => s + i.amountDue, 0)),
    days31_60:   round2(aged.filter(i => i.bucket === '31-60 HARI').reduce((s, i) => s + i.amountDue, 0)),
    days61_90:   round2(aged.filter(i => i.bucket === '61-90 HARI').reduce((s, i) => s + i.amountDue, 0)),
    over90:      round2(aged.filter(i => i.bucket === 'LEBIH 90 HARI').reduce((s, i) => s + i.amountDue, 0)),
    total:       round2(aged.reduce((s, i) => s + i.amountDue, 0)),
  };

  ok(res, { asOf: asOf.toISOString().split('T')[0], invoices: aged, summary });
}

// ─── ANALISIS UMUR AKAUN BELUM BAYAR ─────────────────────────────────────────
// GET /api/reports/ap-aging
export async function apAging(req: Request, res: Response): Promise<void> {
  const asOf = req.query.asOf ? new Date(String(req.query.asOf)) : new Date();
  const companyId = req.user!.companyId!;

  const bills = await prisma.bill.findMany({
    where: { companyId, status: { in: ['APPROVED', 'PARTIAL', 'OVERDUE'] } },
    include: { contact: { select: { id: true, name: true } } },
  });

  const aged = bills.map(bill => {
    const daysOverdue = Math.max(0, Math.floor((asOf.getTime() - bill.dueDate.getTime()) / 86400000));
    return {
      billId:      bill.id,
      number:      bill.number,
      contact:     bill.contact.name,
      issueDate:   bill.issueDate,
      dueDate:     bill.dueDate,
      total:       bill.total,
      amountPaid:  bill.amountPaid,
      amountDue:   bill.amountDue,
      daysOverdue,
      bucket: daysOverdue === 0 ? 'SEMASA' : daysOverdue <= 30 ? '1-30 HARI' : daysOverdue <= 60 ? '31-60 HARI' : daysOverdue <= 90 ? '61-90 HARI' : 'LEBIH 90 HARI',
    };
  });

  const summary = {
    current:   round2(aged.filter(b => b.bucket === 'SEMASA').reduce((s, b) => s + b.amountDue, 0)),
    days1_30:  round2(aged.filter(b => b.bucket === '1-30 HARI').reduce((s, b) => s + b.amountDue, 0)),
    days31_60: round2(aged.filter(b => b.bucket === '31-60 HARI').reduce((s, b) => s + b.amountDue, 0)),
    days61_90: round2(aged.filter(b => b.bucket === '61-90 HARI').reduce((s, b) => s + b.amountDue, 0)),
    over90:    round2(aged.filter(b => b.bucket === 'LEBIH 90 HARI').reduce((s, b) => s + b.amountDue, 0)),
    total:     round2(aged.reduce((s, b) => s + b.amountDue, 0)),
  };

  ok(res, { asOf: asOf.toISOString().split('T')[0], bills: aged, summary });
}
