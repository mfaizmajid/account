# Sistem Akaun Syarikat

Sistem pengurusan akaun lengkap untuk syarikat, dibina dengan Node.js, Express, TypeScript, Prisma ORM, dan SQLite.

## Ciri-ciri

- **Pengesahan (Authentication)**
  - Daftar & Log Masuk dengan JWT (Access + Refresh Token)
  - Pengesahan E-mel
  - Terlupa / Tetap Semula Kata Laluan
  - Tukar Kata Laluan
  - Pengurusan Sesi Aktif

- **Pengurusan Pengguna**
  - CRUD pengguna penuh
  - Kawalan Akses Berasaskan Peranan (RBAC)
  - Status Akaun (Aktif, Tidak Aktif, Digantung, Menunggu Pengesahan)
  - Carian & penapisan dengan pagination

- **Pengurusan Syarikat**
  - Maklumat syarikat
  - Statistik (jumlah pengguna, jabatan, dll.)

- **Pengurusan Jabatan**
  - CRUD jabatan
  - Penugasan pengurus jabatan
  - Senarai ahli jabatan

- **Profil Pengguna**
  - Kemaskini profil
  - Muat naik gambar profil (avatar)
  - Sejarah aktiviti
  - Pengurusan sesi

- **Log Audit**
  - Pengesanan semua tindakan penting
  - Penapisan mengikut tarikh, tindakan, entiti

## Peranan Pengguna

| Peranan | Keterangan |
|---------|------------|
| `SUPER_ADMIN` | Akses penuh ke semua syarikat |
| `ADMIN` | Pengurusan pengguna & syarikat sendiri |
| `MANAGER` | Lihat pengguna & jabatan |
| `EMPLOYEE` | Akses profil sahaja |

## Teknologi

- **Runtime**: Node.js 20+
- **Framework**: Express.js 4.x
- **Bahasa**: TypeScript
- **ORM**: Prisma 5.x
- **Database**: SQLite (boleh tukar ke PostgreSQL/MySQL)
- **Auth**: JWT (jsonwebtoken + bcryptjs)
- **Validasi**: Zod
- **E-mel**: Nodemailer
- **Keselamatan**: Helmet, CORS, Rate Limiting

## Pemasangan

```bash
# 1. Clone repositori
git clone <url>
cd account

# 2. Pasang pakej
npm install

# 3. Salin fail env
cp .env.example .env

# 4. Edit .env mengikut keperluan
# (sekurang-kurangnya tukar JWT secrets)

# 5. Jalankan migrasi database
npm run db:migrate

# 6. Isi data awal (optional)
npm run db:seed

# 7. Mulakan pelayan
npm run dev
```

## Endpoint API

### Auth (`/api/auth`)
| Kaedah | Laluan | Keterangan |
|--------|--------|------------|
| POST | `/register` | Daftar akaun baru |
| POST | `/login` | Log masuk |
| POST | `/logout` | Log keluar |
| POST | `/refresh` | Perbaharui token |
| GET | `/me` | Maklumat pengguna semasa |
| GET | `/verify-email/:token` | Sahkan e-mel |
| POST | `/forgot-password` | Minta tetap semula kata laluan |
| POST | `/reset-password` | Tetap semula kata laluan |
| POST | `/change-password` | Tukar kata laluan |
| POST | `/resend-verification` | Hantar semula e-mel pengesahan |

### Pengguna (`/api/users`) — Admin & ke atas
| Kaedah | Laluan | Keterangan |
|--------|--------|------------|
| GET | `/` | Senarai pengguna (dengan pagination) |
| POST | `/` | Cipta pengguna baru |
| GET | `/:id` | Butiran pengguna |
| PUT | `/:id` | Kemaskini pengguna |
| DELETE | `/:id` | Padam pengguna |
| PATCH | `/:id/status` | Tukar status pengguna |
| PATCH | `/:id/role` | Tukar peranan pengguna |
| GET | `/:id/audit-logs` | Log audit pengguna |

### Syarikat (`/api/company`)
| Kaedah | Laluan | Keterangan |
|--------|--------|------------|
| GET | `/` | Maklumat syarikat |
| PUT | `/` | Kemaskini syarikat (Admin) |
| GET | `/stats` | Statistik syarikat (Admin) |
| GET | `/all` | Semua syarikat (Super Admin) |

### Jabatan (`/api/departments`)
| Kaedah | Laluan | Keterangan |
|--------|--------|------------|
| GET | `/` | Senarai jabatan |
| GET | `/:id` | Butiran jabatan & ahli |
| POST | `/` | Cipta jabatan (Admin) |
| PUT | `/:id` | Kemaskini jabatan (Admin) |
| DELETE | `/:id` | Padam jabatan (Admin) |

### Profil (`/api/profile`)
| Kaedah | Laluan | Keterangan |
|--------|--------|------------|
| GET | `/` | Profil pengguna semasa |
| PUT | `/` | Kemaskini profil |
| POST | `/avatar` | Muat naik gambar profil |
| DELETE | `/avatar` | Padam gambar profil |
| GET | `/activity` | Sejarah aktiviti |
| GET | `/sessions` | Sesi aktif |
| DELETE | `/sessions/:id` | Tamatkan sesi |
| DELETE | `/sessions/all` | Tamatkan semua sesi |

### Log Audit (`/api/audit-logs`) — Admin & ke atas
| Kaedah | Laluan | Keterangan |
|--------|--------|------------|
| GET | `/` | Senarai log audit |

## Data Awal (Seed)

Selepas menjalankan `npm run db:seed`:

| Peranan | E-mel | Kata Laluan |
|---------|-------|-------------|
| Super Admin | superadmin@contoh.com | Admin@1234 |
| Admin | admin@contoh.com | Admin@1234 |
| Pengurus IT | pengurus.it@contoh.com | Manager@1234 |
| Pekerja | ali.hassan@contoh.com | Employee@1234 |

## Perintah Berguna

```bash
npm run dev          # Pelayan pembangunan
npm run build        # Bina untuk pengeluaran
npm run start        # Mulakan pelayan pengeluaran
npm run db:migrate   # Jalankan migrasi
npm run db:seed      # Isi data awal
npm run db:studio    # Buka Prisma Studio
npm run db:reset     # Set semula database
```
