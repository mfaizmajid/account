/**
 * Fungsi pembantu perakaunan (catatan beregu)
 * Normal balance:
 *   ASSET    → Debit meningkat, Credit menurun
 *   EXPENSE  → Debit meningkat, Credit menurun
 *   LIABILITY→ Credit meningkat, Debit menurun
 *   EQUITY   → Credit meningkat, Debit menurun
 *   REVENUE  → Credit meningkat, Debit menurun
 */

export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';

/** Baki normal akaun (positif = normal, negatif = songsang) */
export function getBalance(
  type: AccountType,
  totalDebit: number,
  totalCredit: number,
): number {
  if (type === 'ASSET' || type === 'EXPENSE') {
    return totalDebit - totalCredit;
  }
  return totalCredit - totalDebit;
}

/** Kira jumlah baris (debit mestilah = credit) */
export function validateJournalLines(
  lines: Array<{ debit: number; credit: number }>,
): boolean {
  const totalDebit  = lines.reduce((s, l) => s + l.debit,  0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
  return Math.abs(totalDebit - totalCredit) < 0.001;
}

/** Bulatkan kepada 2 titik perpuluhan */
export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Kira subtotal, diskaun, cukai, jumlah bagi item */
export function calcLineAmounts(
  quantity: number,
  unitPrice: number,
  discountPct: number,
  taxRate: number,
) {
  const subtotal   = round2(quantity * unitPrice);
  const discount   = round2(subtotal * discountPct / 100);
  const taxable    = round2(subtotal - discount);
  const taxAmount  = round2(taxable * taxRate / 100);
  const amount     = round2(taxable + taxAmount);
  return { subtotal, discount, taxable, taxAmount, amount };
}

/** Kira jumlah keseluruhan invois/bil */
export function calcDocTotals(items: Array<{
  subtotal: number;
  discount: number;
  taxAmount: number;
  amount: number;
}>) {
  const subtotal       = round2(items.reduce((s, i) => s + i.subtotal,  0));
  const discountAmount = round2(items.reduce((s, i) => s + i.discount,  0));
  const taxAmount      = round2(items.reduce((s, i) => s + i.taxAmount, 0));
  const total          = round2(items.reduce((s, i) => s + i.amount,    0));
  return { subtotal, discountAmount, taxAmount, total };
}

/** Semak sama ada invois/bil sudah lewat */
export function isOverdue(dueDate: Date, status: string): boolean {
  return (status === 'SENT' || status === 'PARTIAL' || status === 'APPROVED')
    && new Date() > dueDate;
}

/** Format tarikh untuk paparan */
export function formatDate(date: Date): string {
  return date.toLocaleDateString('ms-MY', {
    day:   '2-digit',
    month: '2-digit',
    year:  'numeric',
  });
}

/** Tukar string ke nombor, pulangkan 0 jika tidak sah */
export function toNum(val: unknown): number {
  const n = Number(val);
  return isNaN(n) ? 0 : n;
}
