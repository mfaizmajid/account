import nodemailer from 'nodemailer';
import { env } from '../config/env';

let transporter: nodemailer.Transporter | null = null;

async function getTransporter(): Promise<nodemailer.Transporter> {
  if (transporter) return transporter;

  if (env.isDev && !env.SMTP_USER) {
    // Use Ethereal test account in development
    const testAccount = await nodemailer.createTestAccount();
    transporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: { user: testAccount.user, pass: testAccount.pass },
    });
    console.log('[Email] Test account:', testAccount.user);
    return transporter;
  }

  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });
  return transporter;
}

interface SendMailOptions {
  to: string;
  subject: string;
  html: string;
}

export async function sendMail({ to, subject, html }: SendMailOptions): Promise<void> {
  const t = await getTransporter();
  const info = await t.sendMail({
    from: env.EMAIL_FROM,
    to,
    subject,
    html,
  });

  if (env.isDev) {
    const previewUrl = nodemailer.getTestMessageUrl(info);
    if (previewUrl) {
      console.log(`[Email] Preview URL: ${previewUrl}`);
    }
  }
}

export async function sendVerificationEmail(
  email: string,
  firstName: string,
  token: string
): Promise<void> {
  const verifyUrl = `${env.APP_URL}/api/auth/verify-email/${token}`;
  await sendMail({
    to: email,
    subject: `[${env.APP_NAME}] Sahkan Alamat E-mel Anda`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2563eb;">Selamat Datang ke ${env.APP_NAME}!</h2>
        <p>Hai ${firstName},</p>
        <p>Terima kasih kerana mendaftar. Sila klik butang di bawah untuk mengesahkan alamat e-mel anda:</p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${verifyUrl}"
             style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold;">
            Sahkan E-mel
          </a>
        </div>
        <p>Atau salin dan tampal pautan ini dalam pelayar anda:</p>
        <p style="color: #6b7280;">${verifyUrl}</p>
        <p>Pautan ini akan tamat tempoh dalam 24 jam.</p>
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #9ca3af; font-size: 12px;">Jika anda tidak membuat permintaan ini, sila abaikan e-mel ini.</p>
      </div>
    `,
  });
}

export async function sendPasswordResetEmail(
  email: string,
  firstName: string,
  token: string
): Promise<void> {
  const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${token}`;
  await sendMail({
    to: email,
    subject: `[${env.APP_NAME}] Tetapkan Semula Kata Laluan`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2563eb;">Tetapan Semula Kata Laluan</h2>
        <p>Hai ${firstName},</p>
        <p>Kami menerima permintaan untuk menetapkan semula kata laluan akaun anda. Klik butang di bawah untuk meneruskan:</p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${resetUrl}"
             style="background-color: #dc2626; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold;">
            Tetapkan Semula Kata Laluan
          </a>
        </div>
        <p>Atau salin dan tampal pautan ini dalam pelayar anda:</p>
        <p style="color: #6b7280;">${resetUrl}</p>
        <p>Pautan ini akan tamat tempoh dalam 1 jam.</p>
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #9ca3af; font-size: 12px;">Jika anda tidak membuat permintaan ini, sila abaikan e-mel ini. Kata laluan anda tidak akan berubah.</p>
      </div>
    `,
  });
}

export async function sendWelcomeEmail(
  email: string,
  firstName: string,
  tempPassword?: string
): Promise<void> {
  await sendMail({
    to: email,
    subject: `[${env.APP_NAME}] Akaun Anda Telah Dibuat`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2563eb;">Akaun Anda Telah Berjaya Dibuat!</h2>
        <p>Hai ${firstName},</p>
        <p>Akaun anda di ${env.APP_NAME} telah berjaya dibuat oleh pentadbir.</p>
        ${tempPassword ? `
        <div style="background-color: #f3f4f6; padding: 16px; border-radius: 4px; margin: 20px 0;">
          <p style="margin: 0; font-weight: bold;">Kata Laluan Sementara:</p>
          <p style="margin: 8px 0 0; font-family: monospace; font-size: 18px;">${tempPassword}</p>
        </div>
        <p>Sila log masuk dan tukar kata laluan anda segera.</p>
        ` : ''}
        <div style="text-align: center; margin: 30px 0;">
          <a href="${env.FRONTEND_URL}/login"
             style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold;">
            Log Masuk Sekarang
          </a>
        </div>
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #9ca3af; font-size: 12px;">Jika ada pertanyaan, hubungi pentadbir sistem anda.</p>
      </div>
    `,
  });
}
