import type { Request, Response, NextFunction } from 'express';
import { PlatformRole, TenantRole } from '@prisma/client';
import { verifyAccessToken, type AuthPayload } from '../lib/jwt.js';

export type AuthRequest = Request & { auth?: AuthPayload };

function getToken(req: Request) {
  const header = req.headers.authorization;
  if (!header) return null;
  const [type, token] = header.split(' ');
  if (type !== 'Bearer' || !token) return null;
  return token;
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const token = getToken(req);
  if (!token) {
    res.status(401).json({ error: 'Missing access token' });
    return;
  }
  try {
    req.auth = verifyAccessToken(token);
    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requirePlatformRole(...roles: PlatformRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const auth = req.auth;
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const hasRole = roles.some((role) => auth.platformRoles.includes(role));
    if (!hasRole) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    next();
  };
}

export function requireTenantRole(...roles: TenantRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const auth = req.auth;
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const isSuperAdmin = auth.platformRoles.includes(PlatformRole.SUPER_ADMIN);
    if (isSuperAdmin) {
      next();
      return;
    }
    const hasRole = roles.some((role) => auth.tenantRoles.includes(role));
    if (!hasRole) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    next();
  };
}
