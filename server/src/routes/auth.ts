import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { UserStatus } from '@prisma/client';
import { z } from 'zod';
import { getJwtSecret } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth, SESSION_COOKIE_NAME } from '../middleware/auth.js';

const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;

// Fixed bcrypt cost-12 hash used when no active user exists so timing matches real lookups.
const DUMMY_PASSWORD_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO9Y7vM4uW8vR7xS8K5X5bC5e1cW0b5e2';

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.VITEST === 'true',
  handler: (_req, res) => {
    res.status(429).json({
      code: 'RATE_LIMITED',
      message: 'Too many login attempts. Please try again later.',
    });
  },
});

function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MAX_AGE_MS,
  };
}

export const authRouter = Router();

authRouter.post('/login', loginRateLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION',
        message: 'Invalid login input.',
        fields: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { email, password } = parsed.data;

    // 1. Find the user by email.
    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        fullName: true,
        role: true,
        status: true,
        passwordHash: true,
        mustChangePassword: true,
        failedAttempts: true,
      },
    });

    // 2. If the user exists and status is LOCKED: return 423 immediately.
    if (user && user.status === UserStatus.LOCKED) {
      res.status(423).json({
        code: 'ACCOUNT_LOCKED',
        message: 'Account is locked.',
      });
      return;
    }

    // 3. Treat attempt as "unknown" if no user OR status is not ACTIVE.
    const isRealAttempt = Boolean(user && user.status === UserStatus.ACTIVE);

    // 4. Always run bcrypt.compare to keep response timing consistent.
    const hashToCompare = user ? user.passwordHash : DUMMY_PASSWORD_HASH;
    const passwordMatches = await bcrypt.compare(password, hashToCompare);

    // 5. Wrong password handling.
    if (!passwordMatches) {
      if (isRealAttempt && user) {
        const nextFailedAttempts = user.failedAttempts + 1;
        if (nextFailedAttempts >= MAX_FAILED_ATTEMPTS) {
          await prisma.user.update({
            where: { id: user.id },
            data: {
              failedAttempts: nextFailedAttempts,
              status: UserStatus.LOCKED,
              lockedAt: new Date(),
            },
          });
          res.status(423).json({
            code: 'ACCOUNT_LOCKED',
            message: 'Account is locked.',
          });
          return;
        }

        await prisma.user.update({
          where: { id: user.id },
          data: { failedAttempts: nextFailedAttempts },
        });

        res.status(401).json({
          code: 'INVALID_CREDENTIALS',
          message: 'Email or password is incorrect.',
          attemptsRemaining: MAX_FAILED_ATTEMPTS - nextFailedAttempts,
        });
        return;
      }

      // Unknown attempt (no user, or non-ACTIVE user such as PENDING/DISABLED).
      const now = new Date();
      const existingAttempt = await prisma.loginAttempt.findUnique({
        where: { email },
      });

      const isExpired =
        existingAttempt !== null &&
        now.getTime() - existingAttempt.lastFailedAt.getTime() > ATTEMPT_WINDOW_MS;

      const baseCount = existingAttempt && !isExpired ? existingAttempt.failedCount : 0;
      const nextCount = baseCount + 1;

      await prisma.loginAttempt.upsert({
        where: { email },
        create: {
          email,
          failedCount: nextCount,
          lastFailedAt: now,
        },
        update: {
          failedCount: nextCount,
          lastFailedAt: now,
        },
      });

      if (nextCount >= MAX_FAILED_ATTEMPTS) {
        res.status(423).json({
          code: 'ACCOUNT_LOCKED',
          message: 'Account is locked.',
        });
        return;
      }

      res.status(401).json({
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect.',
        attemptsRemaining: MAX_FAILED_ATTEMPTS - nextCount,
      });
      return;
    }

    // 6. Password is correct.
    if (!user) {
      res.status(401).json({
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect.',
        attemptsRemaining: MAX_FAILED_ATTEMPTS - 1,
      });
      return;
    }

    if (user.status === UserStatus.PENDING) {
      res.status(403).json({
        code: 'ACCOUNT_PENDING',
        message: 'Account is pending approval.',
      });
      return;
    }

    if (user.status === UserStatus.DISABLED) {
      res.status(403).json({
        code: 'ACCOUNT_DISABLED',
        message: 'Account is disabled.',
      });
      return;
    }

    // ACTIVE user: reset failedAttempts, update lastLoginAt, clear LoginAttempt, sign JWT.
    const now = new Date();
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          failedAttempts: 0,
          lastLoginAt: now,
        },
      }),
      prisma.loginAttempt.deleteMany({
        where: { email },
      }),
    ]);

    const token = jwt.sign(
      { sub: user.id, role: user.role },
      getJwtSecret(),
      { algorithm: 'HS256', expiresIn: '8h' },
    );

    res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    res.status(200).json({
      user: {
        id: user.id,
        fullName: user.fullName,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
      },
    });
  } catch (error) {
    next(error);
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.status(200).json({ user: req.user });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
  res.status(200).json({ ok: true });
});
