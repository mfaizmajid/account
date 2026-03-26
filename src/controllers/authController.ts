import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { hashPassword, comparePassword, generateToken, getTokenExpiry, isTokenExpired } from '../utils/password';
import { signAccessToken, signRefreshToken, verifyRefreshToken, getRefreshTokenExpiry } from '../utils/jwt';
import { sendVerificationEmail, sendPasswordResetEmail } from '../utils/email';
import { sendSuccess, sendCreated, sendError, sendUnauthorized, sendNotFound } from '../utils/response';
import { createAuditLog, AuditAction } from '../utils/audit';

export const registerSchema = z.object({
  email: z.string().email('Format e-mel tidak sah'),
  password: z
    .string()
    .min(8, 'Kata laluan mestilah sekurang-kurangnya 8 aksara')
    .regex(/[A-Z]/, 'Kata laluan mestilah mengandungi sekurang-kurangnya satu huruf besar')
    .regex(/[0-9]/, 'Kata laluan mestilah mengandungi sekurang-kurangnya satu nombor'),
  firstName: z.string().min(2, 'Nama pertama mestilah sekurang-kurangnya 2 aksara'),
  lastName: z.string().min(2, 'Nama akhir mestilah sekurang-kurangnya 2 aksara'),
  phone: z.string().optional(),
  companyName: z.string().min(2, 'Nama syarikat diperlukan').optional(),
});

export const loginSchema = z.object({
  email: z.string().email('Format e-mel tidak sah'),
  password: z.string().min(1, 'Kata laluan diperlukan'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Format e-mel tidak sah'),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Token diperlukan'),
  password: z
    .string()
    .min(8, 'Kata laluan mestilah sekurang-kurangnya 8 aksara')
    .regex(/[A-Z]/, 'Kata laluan mestilah mengandungi sekurang-kurangnya satu huruf besar')
    .regex(/[0-9]/, 'Kata laluan mestilah mengandungi sekurang-kurangnya satu nombor'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Kata laluan semasa diperlukan'),
  newPassword: z
    .string()
    .min(8, 'Kata laluan baru mestilah sekurang-kurangnya 8 aksara')
    .regex(/[A-Z]/, 'Kata laluan mestilah mengandungi sekurang-kurangnya satu huruf besar')
    .regex(/[0-9]/, 'Kata laluan mestilah mengandungi sekurang-kurangnya satu nombor'),
});

// POST /api/auth/register
export async function register(req: Request, res: Response): Promise<void> {
  const { email, password, firstName, lastName, phone, companyName } = req.body;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    sendError(res, 'E-mel ini sudah didaftarkan', 409);
    return;
  }

  const hashedPassword = await hashPassword(password);
  const verifyToken = generateToken();
  const verifyExpiry = getTokenExpiry(24 * 60); // 24 hours

  let company = null;
  if (companyName) {
    const existingCompany = await prisma.company.findUnique({ where: { email } });
    if (!existingCompany) {
      company = await prisma.company.create({
        data: { name: companyName, email },
      });
    }
  }

  const user = await prisma.user.create({
    data: {
      email,
      password: hashedPassword,
      firstName,
      lastName,
      phone,
      role: company ? 'ADMIN' : 'EMPLOYEE',
      status: 'PENDING_VERIFICATION',
      emailVerifyToken: verifyToken,
      emailVerifyExpiry: verifyExpiry,
      companyId: company?.id,
    },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      role: true,
      status: true,
      createdAt: true,
    },
  });

  // Send verification email (non-blocking)
  sendVerificationEmail(email, firstName, verifyToken).catch(console.error);

  await createAuditLog({
    userId: user.id,
    action: AuditAction.REGISTER,
    entity: 'User',
    entityId: user.id,
    newData: { email, firstName, lastName },
    req,
  });

  sendCreated(res, user, 'Akaun berjaya didaftarkan. Sila semak e-mel anda untuk pengesahan.');
}

// POST /api/auth/login
export async function login(req: Request, res: Response): Promise<void> {
  const { email, password } = req.body;

  const user = await prisma.user.findUnique({
    where: { email },
    include: { company: { select: { id: true, name: true } } },
  });

  if (!user) {
    sendUnauthorized(res, 'E-mel atau kata laluan tidak betul');
    return;
  }

  const isValid = await comparePassword(password, user.password);
  if (!isValid) {
    sendUnauthorized(res, 'E-mel atau kata laluan tidak betul');
    return;
  }

  if (user.status === 'SUSPENDED') {
    sendError(res, 'Akaun anda telah digantung. Sila hubungi pentadbir.', 403);
    return;
  }

  if (user.status === 'INACTIVE') {
    sendError(res, 'Akaun anda tidak aktif.', 403);
    return;
  }

  if (user.status === 'PENDING_VERIFICATION') {
    sendError(res, 'Sila sahkan e-mel anda sebelum log masuk.', 403);
    return;
  }

  const payload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    companyId: user.companyId,
  };

  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);

  await prisma.refreshToken.create({
    data: {
      token: refreshToken,
      userId: user.id,
      expiresAt: getRefreshTokenExpiry(),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    },
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  await createAuditLog({
    userId: user.id,
    action: AuditAction.LOGIN,
    entity: 'User',
    entityId: user.id,
    req,
  });

  sendSuccess(res, {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      status: user.status,
      avatar: user.avatar,
      company: user.company,
    },
  }, 'Log masuk berjaya');
}

// POST /api/auth/logout
export async function logout(req: Request, res: Response): Promise<void> {
  const { refreshToken } = req.body;

  if (refreshToken) {
    await prisma.refreshToken.deleteMany({ where: { token: refreshToken } });
  }

  await createAuditLog({
    userId: req.user?.userId,
    action: AuditAction.LOGOUT,
    entity: 'User',
    entityId: req.user?.userId,
    req,
  });

  sendSuccess(res, null, 'Log keluar berjaya');
}

// POST /api/auth/refresh
export async function refreshToken(req: Request, res: Response): Promise<void> {
  const { refreshToken: token } = req.body;

  if (!token) {
    sendUnauthorized(res, 'Refresh token diperlukan');
    return;
  }

  const stored = await prisma.refreshToken.findUnique({
    where: { token },
    include: { user: true },
  });

  if (!stored) {
    sendUnauthorized(res, 'Refresh token tidak sah');
    return;
  }

  if (new Date() > stored.expiresAt) {
    await prisma.refreshToken.delete({ where: { id: stored.id } });
    sendUnauthorized(res, 'Refresh token telah tamat tempoh');
    return;
  }

  if (stored.user.status !== 'ACTIVE') {
    sendUnauthorized(res, 'Akaun tidak aktif');
    return;
  }

  try {
    verifyRefreshToken(token);
  } catch {
    await prisma.refreshToken.delete({ where: { id: stored.id } });
    sendUnauthorized(res, 'Refresh token tidak sah');
    return;
  }

  const payload = {
    userId: stored.user.id,
    email: stored.user.email,
    role: stored.user.role,
    companyId: stored.user.companyId,
  };

  const newAccessToken = signAccessToken(payload);
  const newRefreshToken = signRefreshToken(payload);

  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: {
      token: newRefreshToken,
      expiresAt: getRefreshTokenExpiry(),
    },
  });

  await createAuditLog({
    userId: stored.user.id,
    action: AuditAction.TOKEN_REFRESHED,
    entity: 'User',
    entityId: stored.user.id,
    req,
  });

  sendSuccess(res, { accessToken: newAccessToken, refreshToken: newRefreshToken }, 'Token berjaya diperbaharui');
}

// GET /api/auth/verify-email/:token
export async function verifyEmail(req: Request, res: Response): Promise<void> {
  const { token } = req.params;

  const user = await prisma.user.findFirst({
    where: { emailVerifyToken: token },
  });

  if (!user) {
    sendError(res, 'Token pengesahan tidak sah atau sudah digunakan', 400);
    return;
  }

  if (user.emailVerifyExpiry && isTokenExpired(user.emailVerifyExpiry)) {
    sendError(res, 'Token pengesahan telah tamat tempoh. Minta semula pengesahan e-mel.', 400);
    return;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerified: true,
      status: 'ACTIVE',
      emailVerifyToken: null,
      emailVerifyExpiry: null,
    },
  });

  await createAuditLog({
    userId: user.id,
    action: AuditAction.EMAIL_VERIFIED,
    entity: 'User',
    entityId: user.id,
    req,
  });

  sendSuccess(res, null, 'E-mel berjaya disahkan. Anda kini boleh log masuk.');
}

// POST /api/auth/forgot-password
export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const { email } = req.body;

  const user = await prisma.user.findUnique({ where: { email } });

  // Always return success to prevent email enumeration
  if (!user || user.status === 'INACTIVE') {
    sendSuccess(res, null, 'Jika e-mel ini wujud, anda akan menerima arahan tetap semula kata laluan.');
    return;
  }

  const resetToken = generateToken();
  const resetExpiry = getTokenExpiry(60); // 1 hour

  await prisma.user.update({
    where: { id: user.id },
    data: {
      resetPasswordToken: resetToken,
      resetPasswordExpiry: resetExpiry,
    },
  });

  sendPasswordResetEmail(email, user.firstName, resetToken).catch(console.error);

  await createAuditLog({
    userId: user.id,
    action: AuditAction.PASSWORD_RESET_REQUEST,
    entity: 'User',
    entityId: user.id,
    req,
  });

  sendSuccess(res, null, 'Jika e-mel ini wujud, anda akan menerima arahan tetap semula kata laluan.');
}

// POST /api/auth/reset-password
export async function resetPassword(req: Request, res: Response): Promise<void> {
  const { token, password } = req.body;

  const user = await prisma.user.findFirst({
    where: { resetPasswordToken: token },
  });

  if (!user) {
    sendError(res, 'Token tetap semula tidak sah atau sudah digunakan', 400);
    return;
  }

  if (user.resetPasswordExpiry && isTokenExpired(user.resetPasswordExpiry)) {
    sendError(res, 'Token tetap semula telah tamat tempoh. Minta semula tetap semula kata laluan.', 400);
    return;
  }

  const hashedPassword = await hashPassword(password);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: hashedPassword,
      resetPasswordToken: null,
      resetPasswordExpiry: null,
    },
  });

  // Invalidate all refresh tokens
  await prisma.refreshToken.deleteMany({ where: { userId: user.id } });

  await createAuditLog({
    userId: user.id,
    action: AuditAction.PASSWORD_RESET,
    entity: 'User',
    entityId: user.id,
    req,
  });

  sendSuccess(res, null, 'Kata laluan berjaya ditetapkan semula. Sila log masuk dengan kata laluan baru.');
}

// GET /api/auth/me
export async function getMe(req: Request, res: Response): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      avatar: true,
      role: true,
      status: true,
      emailVerified: true,
      position: true,
      employeeId: true,
      joinDate: true,
      lastLoginAt: true,
      createdAt: true,
      company: {
        select: { id: true, name: true, email: true, logo: true },
      },
      department: {
        select: { id: true, name: true },
      },
    },
  });

  if (!user) {
    sendNotFound(res, 'Pengguna tidak ditemui');
    return;
  }

  sendSuccess(res, user);
}

// POST /api/auth/change-password
export async function changePassword(req: Request, res: Response): Promise<void> {
  const { currentPassword, newPassword } = req.body;

  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
  });

  if (!user) {
    sendNotFound(res, 'Pengguna tidak ditemui');
    return;
  }

  const isValid = await comparePassword(currentPassword, user.password);
  if (!isValid) {
    sendError(res, 'Kata laluan semasa tidak betul', 400);
    return;
  }

  const hashedPassword = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: user.id },
    data: { password: hashedPassword },
  });

  // Invalidate all other refresh tokens
  await prisma.refreshToken.deleteMany({ where: { userId: user.id } });

  await createAuditLog({
    userId: user.id,
    action: AuditAction.PASSWORD_CHANGED,
    entity: 'User',
    entityId: user.id,
    req,
  });

  sendSuccess(res, null, 'Kata laluan berjaya ditukar');
}

// POST /api/auth/resend-verification
export async function resendVerification(req: Request, res: Response): Promise<void> {
  const { email } = req.body;

  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || user.emailVerified) {
    sendSuccess(res, null, 'Jika akaun ini memerlukan pengesahan, e-mel akan dihantar.');
    return;
  }

  const verifyToken = generateToken();
  const verifyExpiry = getTokenExpiry(24 * 60);

  await prisma.user.update({
    where: { id: user.id },
    data: { emailVerifyToken: verifyToken, emailVerifyExpiry: verifyExpiry },
  });

  sendVerificationEmail(email, user.firstName, verifyToken).catch(console.error);

  sendSuccess(res, null, 'E-mel pengesahan telah dihantar semula.');
}
