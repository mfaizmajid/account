import { Request, Response } from 'express';
import prisma from '../config/database';
import { ok } from '../utils/response';
import { round2 } from '../utils/accounting';

// GET /api/dashboard
export async function getDashboard(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId!;
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfYear  = new Date(now.getFullYear(), 0, 1);

  const [
    // Ringkasan invois
    totalInvoicesDraft,
    totalInvoicesSent,
    totalInvoicesOverdue,
    totalInvoicesPaid,

    // Ringkasan bil
    totalBillsDraft,
    totalBillsApproved,
    totalBillsOverdue,

    // Jumlah bulan ini
    monthInvoices,
    monthBills,
    monthPaymentsIn,
    monthPaymentsOut,

    // Invois akan tamat tempoh
    upcomingDue,

    // Akaun bank
    bankAccounts,

    // 5 invois terkini
    recentInvoices,

    // 5 bil terkini
    recentBills,
  ] = await Promise.all([
    prisma.invoice.count({ where: { companyId, status: 'DRAFT' } }),
    prisma.invoice.count({ where: { companyId, status: { in: ['SENT', 'PARTIAL'] } } }),
    prisma.invoice.count({ where: { companyId, status: 'OVERDUE', dueDate: { lt: now } } }),
    prisma.invoice.count({ where: { companyId, status: 'PAID' } }),

    prisma.bill.count({ where: { companyId, status: 'DRAFT' } }),
    prisma.bill.count({ where: { companyId, status: { in: ['APPROVED', 'PARTIAL'] } } }),
    prisma.bill.count({ where: { companyId, status: 'OVERDUE', dueDate: { lt: now } } }),

    prisma.invoice.aggregate({
      where: { companyId, status: { not: 'VOID' }, issueDate: { gte: startOfMonth } },
      _sum: { total: true },
    }),
    prisma.bill.aggregate({
      where: { companyId, status: { not: 'VOID' }, issueDate: { gte: startOfMonth } },
      _sum: { total: true },
    }),
    prisma.payment.aggregate({
      where: { companyId, type: 'RECEIVED', date: { gte: startOfMonth } },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: { companyId, type: 'SENT', date: { gte: startOfMonth } },
      _sum: { amount: true },
    }),

    prisma.invoice.findMany({
      where: {
        companyId,
        status: { in: ['SENT', 'PARTIAL'] },
        dueDate: { gte: now, lte: new Date(now.getTime() + 7 * 86400000) },
      },
      include: { contact: { select: { id: true, name: true } } },
      orderBy: { dueDate: 'asc' },
      take: 5,
    }),

    prisma.bankAccount.findMany({
      where: { companyId, isActive: true },
      select: { id: true, name: true, bankName: true, currency: true, balance: true },
    }),

    prisma.invoice.findMany({
      where: { companyId },
      include: { contact: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),

    prisma.bill.findMany({
      where: { companyId },
      include: { contact: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
  ]);

  // Carta bulanan (12 bulan)
  const monthlyData = await Promise.all(
    Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const start = new Date(d.getFullYear(), d.getMonth(), 1);
      const end   = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59);
      return Promise.all([
        prisma.invoice.aggregate({
          where: { companyId, status: { not: 'VOID' }, issueDate: { gte: start, lte: end } },
          _sum: { total: true },
        }),
        prisma.bill.aggregate({
          where: { companyId, status: { not: 'VOID' }, issueDate: { gte: start, lte: end } },
          _sum: { total: true },
        }),
      ]).then(([inv, bill]) => ({
        month:   `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        revenue: round2(inv._sum.total ?? 0),
        expense: round2(bill._sum.total ?? 0),
      }));
    })
  );

  // Jumlah ABT dan ABB
  const arTotal = await prisma.invoice.aggregate({
    where: { companyId, status: { in: ['SENT', 'PARTIAL', 'OVERDUE'] } },
    _sum: { amountDue: true },
  });
  const apTotal = await prisma.bill.aggregate({
    where: { companyId, status: { in: ['APPROVED', 'PARTIAL', 'OVERDUE'] } },
    _sum: { amountDue: true },
  });

  ok(res, {
    invoices: {
      draft:   totalInvoicesDraft,
      pending: totalInvoicesSent,
      overdue: totalInvoicesOverdue,
      paid:    totalInvoicesPaid,
    },
    bills: {
      draft:    totalBillsDraft,
      approved: totalBillsApproved,
      overdue:  totalBillsOverdue,
    },
    thisMonth: {
      revenue:  round2(monthInvoices._sum.total  ?? 0),
      expenses: round2(monthBills._sum.total      ?? 0),
      received: round2(monthPaymentsIn._sum.amount  ?? 0),
      paid:     round2(monthPaymentsOut._sum.amount ?? 0),
    },
    receivables: round2(arTotal._sum.amountDue ?? 0),
    payables:    round2(apTotal._sum.amountDue ?? 0),
    bankAccounts,
    upcomingDue,
    recentInvoices,
    recentBills,
    monthlyChart: monthlyData.reverse(),
  });
}
