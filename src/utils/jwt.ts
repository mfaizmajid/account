import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';

export interface JwtPayload {
  userId: string;
  email: string;
  role: string;
  companyId: string | null;
}

export const signAccess  = (p: JwtPayload) =>
  jwt.sign(p, env.JWT_ACCESS_SECRET,  { expiresIn: env.JWT_ACCESS_EXPIRES  as SignOptions['expiresIn'] });

export const signRefresh = (p: JwtPayload) =>
  jwt.sign(p, env.JWT_REFRESH_SECRET, { expiresIn: env.JWT_REFRESH_EXPIRES as SignOptions['expiresIn'] });

export const verifyAccess  = (t: string) => jwt.verify(t, env.JWT_ACCESS_SECRET)  as JwtPayload;
export const verifyRefresh = (t: string) => jwt.verify(t, env.JWT_REFRESH_SECRET) as JwtPayload;
