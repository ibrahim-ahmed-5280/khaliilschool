import jwt from 'jsonwebtoken';
import { PlatformRole, TenantRole } from '@prisma/client';

export type AuthPayload = {
  sub: string;
  tenantId?: string | null;
  branchId?: string | null;
  tenantRoles: TenantRole[];
  platformRoles: PlatformRole[];
};

const accessSecret = process.env.JWT_ACCESS_SECRET ?? 'change-me';
const refreshSecret = process.env.JWT_REFRESH_SECRET ?? 'change-me';
const accessTtl = process.env.JWT_ACCESS_TTL ?? '15m';
const refreshTtl = process.env.JWT_REFRESH_TTL ?? '7d';

export function signAccessToken(payload: AuthPayload) {
  return jwt.sign(payload, accessSecret, { expiresIn: accessTtl });
}

export function signRefreshToken(payload: AuthPayload) {
  return jwt.sign(payload, refreshSecret, { expiresIn: refreshTtl });
}

export function verifyAccessToken(token: string) {
  return jwt.verify(token, accessSecret) as AuthPayload;
}

export function verifyRefreshToken(token: string) {
  return jwt.verify(token, refreshSecret) as AuthPayload;
}
