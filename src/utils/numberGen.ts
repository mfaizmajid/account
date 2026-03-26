import prisma from '../config/database';

/** Jana nombor unik untuk invois, bil, atau entri jurnal */
export async function nextInvoiceNumber(companyId: string): Promise<string> {
  const company = await prisma.company.update({
    where: { id: companyId },
    data: { nextInvoiceNo: { increment: 1 } },
    select: { invoicePrefix: true, nextInvoiceNo: true },
  });
  const year = new Date().getFullYear();
  return `${company.invoicePrefix}-${year}-${String(company.nextInvoiceNo).padStart(4, '0')}`;
}

export async function nextBillNumber(companyId: string): Promise<string> {
  const company = await prisma.company.update({
    where: { id: companyId },
    data: { nextBillNo: { increment: 1 } },
    select: { billPrefix: true, nextBillNo: true },
  });
  const year = new Date().getFullYear();
  return `${company.billPrefix}-${year}-${String(company.nextBillNo).padStart(4, '0')}`;
}

export async function nextJournalNumber(companyId: string): Promise<string> {
  const company = await prisma.company.update({
    where: { id: companyId },
    data: { nextJournalNo: { increment: 1 } },
    select: { journalPrefix: true, nextJournalNo: true },
  });
  const year = new Date().getFullYear();
  return `${company.journalPrefix}-${year}-${String(company.nextJournalNo).padStart(4, '0')}`;
}
