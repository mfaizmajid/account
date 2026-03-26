/**
 * Seed data - Sistem Perakaunan Syarikat
 * Carta Akaun Standard Malaysia (berdasarkan MPERS/MFRS)
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Memulakan seed data sistem perakaunan...\n');

  // ─── 1. SYARIKAT ─────────────────────────────────────────────
  const company = await prisma.company.upsert({
    where: { email: 'akaun@syarikatcontoh.com.my' },
    update: {},
    create: {
      name:           'Syarikat Contoh Sdn Bhd',
      registrationNo: '202301012345 (1234567-A)',
      taxNo:          'W80-1234567-80',
      email:          'akaun@syarikatcontoh.com.my',
      phone:          '+60312345678',
      address:        'No. 1, Jalan Bukit Bintang',
      city:           'Kuala Lumpur',
      state:          'Wilayah Persekutuan',
      country:        'Malaysia',
      postcode:       '55100',
      currency:       'MYR',
      fiscalYearStart: 1,
      invoicePrefix:  'INV',
      billPrefix:     'BILL',
      journalPrefix:  'JE',
    },
  });
  console.log(`[✓] Syarikat: ${company.name}`);

  // ─── 2. PENGGUNA ─────────────────────────────────────────────
  const users = [
    { email: 'pemilik@syarikatcontoh.com.my',  firstName: 'Ahmad',  lastName: 'Rashid',    role: 'OWNER'      },
    { email: 'akauntan@syarikatcontoh.com.my', firstName: 'Siti',   lastName: 'Aminah',    role: 'ACCOUNTANT' },
    { email: 'pengurus@syarikatcontoh.com.my', firstName: 'Farid',  lastName: 'Abdullah',  role: 'MANAGER'    },
    { email: 'viewer@syarikatcontoh.com.my',   firstName: 'Nurul',  lastName: 'Huda',      role: 'VIEWER'     },
  ];

  const passwords: Record<string, string> = {
    OWNER:      'Owner@1234',
    ACCOUNTANT: 'Akauntan@1234',
    MANAGER:    'Pengurus@1234',
    VIEWER:     'Viewer@1234',
  };

  for (const u of users) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        ...u,
        password:  await bcrypt.hash(passwords[u.role], 12),
        status:    'ACTIVE',
        companyId: company.id,
      },
    });
  }
  console.log(`[✓] ${users.length} pengguna dicipta`);

  // ─── 3. CARTA AKAUN (CHART OF ACCOUNTS) ──────────────────────
  type AccountInput = {
    code: string;
    name: string;
    type: string;
    subtype?: string;
    isSystem?: boolean;
    parentCode?: string;
    description?: string;
  };

  const accountDefs: AccountInput[] = [
    // ── ASET (ASSETS) ──────────────────────────────
    { code: '1000', name: 'ASET',                              type: 'ASSET',     subtype: 'CURRENT_ASSET',  isSystem: true,  description: 'Akaun induk aset' },

    // Aset Semasa (Current Assets)
    { code: '1100', name: 'Aset Semasa',                       type: 'ASSET',     subtype: 'CURRENT_ASSET',  parentCode: '1000' },
    { code: '1101', name: 'Tunai di Tangan',                   type: 'ASSET',     subtype: 'CURRENT_ASSET',  parentCode: '1100', isSystem: true },
    { code: '1110', name: 'Bank',                              type: 'ASSET',     subtype: 'CURRENT_ASSET',  parentCode: '1100' },
    { code: '1111', name: 'Maybank - Akaun Semasa',            type: 'ASSET',     subtype: 'CURRENT_ASSET',  parentCode: '1110', isSystem: true },
    { code: '1112', name: 'CIMB - Akaun Semasa',               type: 'ASSET',     subtype: 'CURRENT_ASSET',  parentCode: '1110' },
    { code: '1120', name: 'Akaun Belum Terima (Penghutang)',    type: 'ASSET',     subtype: 'CURRENT_ASSET',  parentCode: '1100', isSystem: true, description: 'Jumlah yang perlu diterima dari pelanggan' },
    { code: '1130', name: 'Inventori',                         type: 'ASSET',     subtype: 'CURRENT_ASSET',  parentCode: '1100' },
    { code: '1140', name: 'Bayaran Terdahulu (Prepayment)',     type: 'ASSET',     subtype: 'CURRENT_ASSET',  parentCode: '1100' },
    { code: '1150', name: 'Cukai Input (SST) Boleh Tuntut',    type: 'ASSET',     subtype: 'CURRENT_ASSET',  parentCode: '1100', isSystem: true },
    { code: '1160', name: 'Akaun Semasa Lain',                 type: 'ASSET',     subtype: 'CURRENT_ASSET',  parentCode: '1100' },

    // Aset Tetap (Fixed Assets)
    { code: '1200', name: 'Aset Tetap',                        type: 'ASSET',     subtype: 'FIXED_ASSET',    parentCode: '1000' },
    { code: '1210', name: 'Perabot dan Kelengkapan',           type: 'ASSET',     subtype: 'FIXED_ASSET',    parentCode: '1200' },
    { code: '1220', name: 'Peralatan Pejabat',                 type: 'ASSET',     subtype: 'FIXED_ASSET',    parentCode: '1200' },
    { code: '1230', name: 'Kenderaan',                         type: 'ASSET',     subtype: 'FIXED_ASSET',    parentCode: '1200' },
    { code: '1240', name: 'Bangunan',                          type: 'ASSET',     subtype: 'FIXED_ASSET',    parentCode: '1200' },
    { code: '1250', name: 'Tanah',                             type: 'ASSET',     subtype: 'FIXED_ASSET',    parentCode: '1200' },
    { code: '1290', name: 'Susut Nilai Terkumpul',             type: 'ASSET',     subtype: 'FIXED_ASSET',    parentCode: '1200', description: 'Akaun kontrak - nilai negatif' },

    // ── LIABILITI (LIABILITIES) ────────────────────
    { code: '2000', name: 'LIABILITI',                         type: 'LIABILITY', subtype: 'CURRENT_LIABILITY', isSystem: true, description: 'Akaun induk liabiliti' },

    // Liabiliti Semasa (Current Liabilities)
    { code: '2100', name: 'Liabiliti Semasa',                  type: 'LIABILITY', subtype: 'CURRENT_LIABILITY', parentCode: '2000' },
    { code: '2110', name: 'Akaun Belum Bayar (Pemiutang)',      type: 'LIABILITY', subtype: 'CURRENT_LIABILITY', parentCode: '2100', isSystem: true, description: 'Jumlah yang perlu dibayar kepada pembekal' },
    { code: '2120', name: 'Cukai Jualan (SST) Dikenakan',       type: 'LIABILITY', subtype: 'CURRENT_LIABILITY', parentCode: '2100', isSystem: true },
    { code: '2130', name: 'Gaji Terakru',                      type: 'LIABILITY', subtype: 'CURRENT_LIABILITY', parentCode: '2100' },
    { code: '2140', name: 'Pinjaman Bank (Jangka Pendek)',      type: 'LIABILITY', subtype: 'CURRENT_LIABILITY', parentCode: '2100' },
    { code: '2150', name: 'Cukai Pendapatan Terakru',           type: 'LIABILITY', subtype: 'CURRENT_LIABILITY', parentCode: '2100' },
    { code: '2160', name: 'Pendapatan Tertangguh',              type: 'LIABILITY', subtype: 'CURRENT_LIABILITY', parentCode: '2100' },
    { code: '2170', name: 'Dividen Perlu Dibayar',              type: 'LIABILITY', subtype: 'CURRENT_LIABILITY', parentCode: '2100' },

    // Liabiliti Jangka Panjang (Long-term Liabilities)
    { code: '2200', name: 'Liabiliti Jangka Panjang',          type: 'LIABILITY', subtype: 'LONG_TERM_LIABILITY', parentCode: '2000' },
    { code: '2210', name: 'Pinjaman Bank (Jangka Panjang)',     type: 'LIABILITY', subtype: 'LONG_TERM_LIABILITY', parentCode: '2200' },
    { code: '2220', name: 'Pinjaman Pajak Sewa',               type: 'LIABILITY', subtype: 'LONG_TERM_LIABILITY', parentCode: '2200' },

    // ── EKUITI (EQUITY) ────────────────────────────
    { code: '3000', name: 'EKUITI PEMEGANG SAHAM',             type: 'EQUITY',    subtype: 'EQUITY',         isSystem: true },
    { code: '3100', name: 'Modal Berbayar',                    type: 'EQUITY',    subtype: 'EQUITY',         parentCode: '3000', isSystem: true },
    { code: '3200', name: 'Keuntungan Tertahan',               type: 'EQUITY',    subtype: 'EQUITY',         parentCode: '3000', isSystem: true },
    { code: '3300', name: 'Rizab Am',                          type: 'EQUITY',    subtype: 'EQUITY',         parentCode: '3000' },
    { code: '3400', name: 'Akaun Pengeluaran',                 type: 'EQUITY',    subtype: 'EQUITY',         parentCode: '3000' },

    // ── HASIL (REVENUE) ────────────────────────────
    { code: '4000', name: 'HASIL',                             type: 'REVENUE',   subtype: 'REVENUE',        isSystem: true },
    { code: '4100', name: 'Hasil Jualan',                      type: 'REVENUE',   subtype: 'REVENUE',        parentCode: '4000', isSystem: true },
    { code: '4110', name: 'Jualan Barangan',                   type: 'REVENUE',   subtype: 'REVENUE',        parentCode: '4100' },
    { code: '4120', name: 'Jualan Perkhidmatan',               type: 'REVENUE',   subtype: 'REVENUE',        parentCode: '4100', isSystem: true },
    { code: '4130', name: 'Diskaun Jualan (Kontra)',            type: 'REVENUE',   subtype: 'REVENUE',        parentCode: '4100' },
    { code: '4200', name: 'Pendapatan Lain',                   type: 'REVENUE',   subtype: 'OTHER_INCOME',   parentCode: '4000' },
    { code: '4210', name: 'Faedah Bank',                       type: 'REVENUE',   subtype: 'OTHER_INCOME',   parentCode: '4200' },
    { code: '4220', name: 'Keuntungan Pelupusan Aset',         type: 'REVENUE',   subtype: 'OTHER_INCOME',   parentCode: '4200' },
    { code: '4230', name: 'Diskaun Diterima',                  type: 'REVENUE',   subtype: 'OTHER_INCOME',   parentCode: '4200' },
    { code: '4240', name: 'Pendapatan Dividen',                type: 'REVENUE',   subtype: 'OTHER_INCOME',   parentCode: '4200' },

    // ── PERBELANJAAN (EXPENSES) ───────────────────
    { code: '5000', name: 'PERBELANJAAN',                      type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', isSystem: true },

    // Kos Barang Dijual (COGS)
    { code: '5100', name: 'Kos Barang Dijual',                 type: 'EXPENSE',   subtype: 'COGS',           parentCode: '5000', isSystem: true },
    { code: '5110', name: 'Pembelian Inventori',               type: 'EXPENSE',   subtype: 'COGS',           parentCode: '5100', isSystem: true },
    { code: '5120', name: 'Kos Penghantaran',                  type: 'EXPENSE',   subtype: 'COGS',           parentCode: '5100' },
    { code: '5130', name: 'Kos Pengeluaran',                   type: 'EXPENSE',   subtype: 'COGS',           parentCode: '5100' },

    // Perbelanjaan Operasi (Operating Expenses)
    { code: '5200', name: 'Perbelanjaan Operasi',              type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5000', isSystem: true },
    { code: '5210', name: 'Gaji dan Upah',                     type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200', isSystem: true },
    { code: '5220', name: 'Caruman KWSP (Majikan)',             type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5230', name: 'SOCSO (Majikan)',                    type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5240', name: 'Sewa Bangunan/Pejabat',             type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5250', name: 'Utiliti (Air, Elektrik, Internet)',  type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5260', name: 'Telefon dan Komunikasi',            type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5270', name: 'Pemasaran dan Pengiklanan',         type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5280', name: 'Pejabat dan Alat Tulis',            type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5290', name: 'Penyelenggaraan dan Pembaikan',     type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5300', name: 'Perjalanan dan Pengangkutan',       type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5310', name: 'Insurans',                          type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5320', name: 'Yuran Profesional',                 type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200', description: 'Akauntan, Peguam, Perunding' },
    { code: '5330', name: 'Susut Nilai',                       type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5340', name: 'Perbelanjaan Bank',                 type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5350', name: 'Latihan dan Pembangunan',           type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },
    { code: '5360', name: 'Jamuan dan Hiburan',                type: 'EXPENSE',   subtype: 'OPERATING_EXPENSE', parentCode: '5200' },

    // Perbelanjaan Lain
    { code: '5400', name: 'Perbelanjaan Lain',                 type: 'EXPENSE',   subtype: 'OTHER_EXPENSE',  parentCode: '5000' },
    { code: '5410', name: 'Faedah Pinjaman',                   type: 'EXPENSE',   subtype: 'OTHER_EXPENSE',  parentCode: '5400' },
    { code: '5420', name: 'Denda dan Penalti',                 type: 'EXPENSE',   subtype: 'OTHER_EXPENSE',  parentCode: '5400' },
    { code: '5430', name: 'Kerugian Hutang Lapuk',             type: 'EXPENSE',   subtype: 'OTHER_EXPENSE',  parentCode: '5400' },
    { code: '5440', name: 'Kerugian Pelupusan Aset',           type: 'EXPENSE',   subtype: 'OTHER_EXPENSE',  parentCode: '5400' },
    { code: '5450', name: 'Cukai Pendapatan',                  type: 'EXPENSE',   subtype: 'OTHER_EXPENSE',  parentCode: '5400' },
  ];

  // Bina map kod ke ID untuk rujukan parent
  const codeToId: Record<string, string> = {};

  for (const def of accountDefs) {
    const parentId = def.parentCode ? codeToId[def.parentCode] : undefined;
    const acc = await prisma.account.upsert({
      where: { code_companyId: { code: def.code, companyId: company.id } },
      update: {},
      create: {
        code:        def.code,
        name:        def.name,
        type:        def.type,
        subtype:     def.subtype ?? null,
        description: def.description ?? null,
        parentId:    parentId ?? null,
        isSystem:    def.isSystem ?? false,
        companyId:   company.id,
      },
    });
    codeToId[def.code] = acc.id;
  }
  console.log(`[✓] ${accountDefs.length} akaun dalam carta akaun dicipta`);

  // ─── 4. KADAR CUKAI ──────────────────────────────────────────
  const taxRates = [
    { name: 'Tiada Cukai (0%)',  rate: 0,  type: 'BOTH',     taxAccountId: null },
    { name: 'SST 6% (Jualan)',   rate: 6,  type: 'SALES',    taxAccountId: codeToId['2120'] },
    { name: 'SST 10% (Perkhidmatan)', rate: 10, type: 'SALES', taxAccountId: codeToId['2120'] },
    { name: 'Cukai Input 6%',    rate: 6,  type: 'PURCHASE', taxAccountId: codeToId['1150'] },
  ];

  for (const t of taxRates) {
    await prisma.taxRate.create({ data: { ...t, companyId: company.id } }).catch(() => {});
  }
  console.log(`[✓] ${taxRates.length} kadar cukai dicipta`);

  // ─── 5. AKAUN BANK ────────────────────────────────────────────
  const bankAccountId = codeToId['1111'];
  const bank = await prisma.bankAccount.upsert({
    where: { accountId: bankAccountId },
    update: {},
    create: {
      name:           'Maybank - Akaun Semasa Utama',
      bankName:       'Malayan Banking Berhad (Maybank)',
      accountNumber:  '5621-0012345-6',
      currency:       'MYR',
      openingBalance: 50000,
      balance:        50000,
      accountId:      bankAccountId,
      companyId:      company.id,
    },
  });
  console.log(`[✓] Akaun bank dicipta: ${bank.name}`);

  // ─── 6. KENALAN (PELANGGAN & PEMBEKAL) ───────────────────────
  const contacts = [
    {
      type: 'CUSTOMER', name: 'Syarikat ABC Sdn Bhd',
      email: 'akaun@abc.com.my', phone: '+60312223333',
      registrationNo: '202001023456 (876543-D)',
      taxNo: 'W80-9876543-10', paymentTerms: 30,
      address: 'No. 10, Jalan Ampang, Kuala Lumpur',
    },
    {
      type: 'CUSTOMER', name: 'XYZ Trading Sdn Bhd',
      email: 'finance@xyz.com.my', phone: '+60322334455',
      paymentTerms: 14,
      address: 'Lot 5, Shah Alam Industrial Area',
    },
    {
      type: 'CUSTOMER', name: 'Encik Mohamad Ali',
      email: 'ali@gmail.com', phone: '+60123456789',
      paymentTerms: 0,
    },
    {
      type: 'VENDOR', name: 'Pembekal Bahan Sdn Bhd',
      email: 'sales@pembekal.com.my', phone: '+60344556677',
      registrationNo: '201901098765 (765432-E)',
      paymentTerms: 30,
      address: 'No. 3, Jalan Industri, Petaling Jaya',
    },
    {
      type: 'VENDOR', name: 'Syarikat IT Solutions',
      email: 'billing@itsolutions.com.my', phone: '+60311223344',
      paymentTerms: 14,
    },
    {
      type: 'BOTH', name: 'Global Trading Co.',
      email: 'accounts@globaltrading.com', phone: '+60322113344',
      paymentTerms: 30,
    },
  ];

  for (const c of contacts) {
    await prisma.contact.create({ data: { ...c, companyId: company.id } }).catch(() => {});
  }
  console.log(`[✓] ${contacts.length} kenalan dicipta`);

  // ─── 7. BARANGAN / PERKHIDMATAN ──────────────────────────────
  const items = [
    {
      code: 'SVC-001', name: 'Perkhidmatan Perundingan',
      type: 'SERVICE', salePrice: 200.00, unit: 'jam',
      revenueAccountId: codeToId['4120'],
      expenseAccountId: codeToId['5210'],
    },
    {
      code: 'SVC-002', name: 'Pembangunan Perisian',
      type: 'SERVICE', salePrice: 5000.00, unit: 'projek',
      revenueAccountId: codeToId['4120'],
    },
    {
      code: 'PRD-001', name: 'Komputer Riba',
      type: 'PRODUCT', salePrice: 3500.00, purchasePrice: 2800.00, unit: 'unit',
      revenueAccountId: codeToId['4110'],
      expenseAccountId: codeToId['5110'],
    },
    {
      code: 'PRD-002', name: 'Pencetak Laser',
      type: 'PRODUCT', salePrice: 1200.00, purchasePrice: 900.00, unit: 'unit',
      revenueAccountId: codeToId['4110'],
      expenseAccountId: codeToId['5110'],
    },
    {
      code: 'SVC-003', name: 'Naik Taraf Pelayan',
      type: 'SERVICE', salePrice: 800.00, unit: 'kali',
      revenueAccountId: codeToId['4120'],
    },
  ];

  for (const item of items) {
    await prisma.item.create({ data: { ...item, companyId: company.id } }).catch(() => {});
  }
  console.log(`[✓] ${items.length} barangan/perkhidmatan dicipta`);

  // ─── Ringkasan ────────────────────────────────────────────────
  console.log('\n' + '═'.repeat(60));
  console.log('  Seed data berjaya diselesaikan!');
  console.log('═'.repeat(60));
  console.log('\nAkaun Log Masuk:');
  console.log('  Pemilik    : pemilik@syarikatcontoh.com.my  / Owner@1234');
  console.log('  Akauntan   : akauntan@syarikatcontoh.com.my / Akauntan@1234');
  console.log('  Pengurus   : pengurus@syarikatcontoh.com.my / Pengurus@1234');
  console.log('  Viewer     : viewer@syarikatcontoh.com.my   / Viewer@1234');
  console.log('═'.repeat(60));
  console.log('\nEndpoint:  http://localhost:3000/api');
  console.log('Kesihatan: http://localhost:3000/health\n');
}

main()
  .catch(e => { console.error('Ralat seed:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());
