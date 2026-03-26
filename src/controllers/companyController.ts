import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { ok, notFound, badRequest } from '../utils/response';

export const updateCompanySchema = z.object({
  name:            z.string().min(2).optional(),
  registrationNo:  z.string().optional(),
  taxNo:           z.string().optional(),
  phone:           z.string().optional(),
  address:         z.string().optional(),
  city:            z.string().optional(),
  state:           z.string().optional(),
  country:         z.string().optional(),
  postcode:        z.string().optional(),
  currency:        z.string().length(3).optional(),
  fiscalYearStart: z.number().int().min(1).max(12).optional(),
  invoicePrefix:   z.string().min(1).max(10).optional(),
  billPrefix:      z.string().min(1).max(10).optional(),
});

// GET /api/company
export async function getCompany(req: Request, res: Response): Promise<void> {
  const company = await prisma.company.findUnique({
    where: { id: req.user!.companyId! },
    include: {
      _count: {
        select: { users: true, contacts: true, invoices: true, bills: true },
      },
    },
  });
  if (!company) { notFound(res, 'Syarikat tidak ditemui'); return; }
  ok(res, company);
}

// PUT /api/company
export async function updateCompany(req: Request, res: Response): Promise<void> {
  const id = req.user!.companyId;
  if (!id) { badRequest(res, 'Tiada syarikat dikaitkan'); return; }

  const updated = await prisma.company.update({
    where: { id },
    data: req.body,
  });
  ok(res, updated, 'Maklumat syarikat dikemas kini');
}

// GET /api/company/users
export async function getCompanyUsers(req: Request, res: Response): Promise<void> {
  const users = await prisma.user.findMany({
    where: { companyId: req.user!.companyId! },
    select: {
      id: true, email: true, firstName: true,
      lastName: true, role: true, status: true,
      lastLoginAt: true, createdAt: true,
    },
    orderBy: { createdAt: 'asc' },
  });
  ok(res, users);
}

// POST /api/company/users
export const createUserSchema = z.object({
  email:     z.string().email(),
  password:  z.string().min(8),
  firstName: z.string().min(1),
  lastName:  z.string().min(1),
  role:      z.enum(['OWNER', 'ACCOUNTANT', 'MANAGER', 'VIEWER']).default('ACCOUNTANT'),
});

export async function createUser(req: Request, res: Response): Promise<void> {
  const bcrypt = await import('bcryptjs');
  const { email, password, firstName, lastName, role } = req.body;

  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) { ok(res, null, 'E-mel sudah digunakan'); return; }

  const hashed = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: {
      email, password: hashed, firstName, lastName, role,
      status: 'ACTIVE',
      companyId: req.user!.companyId!,
    },
    select: { id: true, email: true, firstName: true, lastName: true, role: true, status: true },
  });

  ok(res, user, 'Pengguna berjaya dicipta');
}
