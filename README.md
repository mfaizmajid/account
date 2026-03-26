# Sistem Perakaunan Syarikat

Sistem perakaunan lengkap berasaskan catatan beregu (double-entry bookkeeping) untuk syarikat Malaysia, dibina dengan Node.js, Express, TypeScript, dan Prisma ORM.

## Ciri-ciri Utama

| Modul | Fungsi |
|-------|--------|
| **Carta Akaun** | 73 akaun standard Malaysia (Aset, Liabiliti, Ekuiti, Hasil, Perbelanjaan) |
| **Invois** | Cipta, hantar, kira pembayaran, jana entri jurnal automatik |
| **Bil Pembekal** | Rekod bil, lulus, bayar — entri jurnal automatik |
| **Pembayaran** | Terima dari pelanggan / hantar ke pembekal — kemas kini baki bank |
| **Entri Jurnal** | Jurnal manual dengan pengesahan catatan beregu |
| **Laporan Kewangan** | Imbangan Duga, P&L, Kunci Kira-kira, Lejar Am, Analisis Umur ABT/ABB |
| **Akaun Bank** | Rekod & jejak baki akaun bank |
| **Kenalan** | Pelanggan, Pembekal, atau kedua-dua |
| **Barangan/Perkhidmatan** | Katalog item dengan harga jual & beli |
| **Cukai SST** | Kadar cukai boleh dikonfigurasikan (SST 6%, 10%, dll.) |
| **Dashboard** | Ringkasan kewangan, carta bulanan, invois akan tamat tempoh |

## Aliran Kerja Perakaunan

```
INVOIS → Hantar → [DR: ABT, CR: Hasil, CR: Cukai]
                ↓
           PEMBAYARAN DITERIMA → [DR: Bank, CR: ABT]

BIL → Lulus → [DR: Perbelanjaan, DR: Cukai Input, CR: ABB]
           ↓
      PEMBAYARAN DIHANTAR → [DR: ABB, CR: Bank]
```

## Teknologi

- **Runtime**: Node.js 20+
- **Framework**: Express.js + TypeScript
- **ORM**: Prisma 5 + SQLite
- **Auth**: JWT (access + refresh token)
- **Validasi**: Zod
- **Keselamatan**: Helmet, CORS, Rate Limiting

## Pemasangan

```bash
# 1. Pasang pakej
npm install

# 2. Salin fail persekitaran
cp .env.example .env

# 3. Jalankan migrasi & seed data
npm run db:migrate

# 4. Mulakan pelayan
npm run dev
```

## Endpoint API

### Auth
| | Laluan | Keterangan |
|-|--------|------------|
| POST | `/api/auth/login` | Log masuk |
| POST | `/api/auth/refresh` | Perbaharui token |
| GET  | `/api/auth/me` | Profil pengguna |
| POST | `/api/auth/change-password` | Tukar kata laluan |

### Dashboard & Syarikat
| | Laluan | |
|-|--------|--|
| GET | `/api/dashboard` | Ringkasan kewangan |
| GET/PUT | `/api/company` | Maklumat syarikat |
| GET/POST | `/api/company/users` | Urus pengguna |

### Carta Akaun
| | Laluan | |
|-|--------|--|
| GET | `/api/accounts` | Senarai pokok akaun |
| GET | `/api/accounts/flat` | Senarai flat (dropdown) |
| GET | `/api/accounts/:id/ledger` | Lejar akaun |
| POST/PUT/DELETE | `/api/accounts` | CRUD |

### Kenalan, Item, Cukai, Bank
- `GET/POST/PUT/DELETE /api/contacts`
- `GET/POST/PUT/DELETE /api/items`
- `GET/POST/PUT/DELETE /api/tax-rates`
- `GET/POST/PUT /api/bank-accounts`
- `GET /api/bank-accounts/:id/transactions`

### Invois
- `GET/POST /api/invoices`
- `GET/PUT /api/invoices/:id`
- `PATCH /api/invoices/:id/send` — Jana entri jurnal
- `PATCH /api/invoices/:id/void`
- `DELETE /api/invoices/:id`

### Bil Pembekal
- `GET/POST /api/bills`
- `GET/PUT /api/bills/:id`
- `PATCH /api/bills/:id/approve` — Jana entri jurnal
- `PATCH /api/bills/:id/void`

### Pembayaran
- `GET/POST /api/payments` — Kemas kini baki bank & invois/bil
- `DELETE /api/payments/:id` — Batal pembayaran

### Entri Jurnal
- `GET/POST /api/journal-entries`
- `GET/PUT /api/journal-entries/:id`
- `PATCH /api/journal-entries/:id/post`

### Laporan Kewangan
| | Laluan | |
|-|--------|--|
| GET | `/api/reports/trial-balance` | Imbangan Duga |
| GET | `/api/reports/income-statement` | Penyata Pendapatan (P&L) |
| GET | `/api/reports/balance-sheet` | Kunci Kira-kira |
| GET | `/api/reports/general-ledger` | Lejar Am |
| GET | `/api/reports/ar-aging` | Analisis Umur ABT |
| GET | `/api/reports/ap-aging` | Analisis Umur ABB |

Parameter laporan: `?startDate=2024-01-01&endDate=2024-12-31`

## Peranan Pengguna

| Peranan | Kebenaran |
|---------|-----------|
| `OWNER` | Akses penuh termasuk tetapan syarikat & pengguna |
| `ACCOUNTANT` | Semua transaksi & laporan |
| `MANAGER` | Cipta invois/bil, lihat laporan |
| `VIEWER` | Baca sahaja |

## Akaun Demo

| Peranan | E-mel | Kata Laluan |
|---------|-------|-------------|
| Pemilik | pemilik@syarikatcontoh.com.my | Owner@1234 |
| Akauntan | akauntan@syarikatcontoh.com.my | Akauntan@1234 |
| Pengurus | pengurus@syarikatcontoh.com.my | Pengurus@1234 |
| Viewer | viewer@syarikatcontoh.com.my | Viewer@1234 |

## Perintah

```bash
npm run dev         # Pelayan pembangunan
npm run build       # Bina untuk pengeluaran
npm run db:seed     # Jana semula data seed
npm run db:studio   # Buka Prisma Studio
npm run db:reset    # Set semula DB & seed semula
```
