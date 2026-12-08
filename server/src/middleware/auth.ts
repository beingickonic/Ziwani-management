import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role, UserStatus } from '@prisma/client';
import { getJwtSecret } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';

export const SESSION_COOKIE_NAME = 'ziwani_session';

export interface AuthenticatedUser {
  id: string;
  fullName: string;
  role: Role;
  mustChangePassword: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

interface SessionJwtPayload {
  sub?: string;
  role?: Role;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (!token) {
    res.status(401).json({ code: 'UNAUTHORIZED', message: 'Authentication required.' });
    return;
  }

  let payload: SessionJwtPayload;
  try {
    payload = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] }) as SessionJwtPayload;
  } catch {
    res.status(401).json({ code: 'UNAUTHORIZED', message: 'Invalid or expired session.' });
    return;
  }

  if (!payload.sub) {
    res.status(401).json({ code: 'UNAUTHORIZED', message: 'Invalid session.' });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        fullName: true,
        role: true,
        status: true,
        mustChangePassword: true,
      },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Account is not active.' });
      return;
    }

    req.user = {
      id: user.id,
      fullName: user.fullName,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
    };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Authentication required.' });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(403).json({ code: 'FORBIDDEN', message: 'Insufficient permissions.' });
      return;
    }

    next();
  };
}
