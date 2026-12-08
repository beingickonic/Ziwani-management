import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role, UserStatus } from '@prisma/client';
import { getJwtSecret } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { requireAuth, requireRole, SESSION_COOKIE_NAME } from '../../middleware/auth.js';

const ALL_ROLES: Role[] = [
  Role.ADMIN,
  Role.MANAGER,
  Role.WORKER,
  Role.DISPATCHER,
  Role.DRIVER,
  Role.CUSTOMER,
];

function createRbacTestApp() {
  const app = express();
  app.use(cookieParser());

  for (const role of ALL_ROLES) {
    app.get(`/api/rbac/${role.toLowerCase()}`, requireAuth, requireRole(role), (req, res) => {
      res.status(200).json({ ok: true, role: req.user?.role });
    });
  }

  return app;
}

const rbacApp = createRbacTestApp();
let passwordHash = '';

beforeAll(async () => {
  passwordHash = await bcrypt.hash('RbacPass#2026', 12);
});

beforeEach(async () => {
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('Six-role server authorization (requireAuth + requireRole)', () => {
  it('rejects unauthenticated requests with 401 on all role-protected routes', async () => {
    for (const role of ALL_ROLES) {
      const res = await request(rbacApp).get(`/api/rbac/${role.toLowerCase()}`);
      expect(res.status).toBe(401);
    }
  });

  it('allows each authorized role (200) and rejects every other role (403)', async () => {
    const tokensByRole = new Map<Role, string>();

    for (const role of ALL_ROLES) {
      const user = await prisma.user.create({
        data: {
          fullName: `Test ${role}`,
          email: `${role.toLowerCase()}.rbac@ziwani.test`,
          passwordHash,
          role,
          status: UserStatus.ACTIVE,
        },
      });
      const token = jwt.sign(
        { sub: user.id, role: user.role },
        getJwtSecret(),
        { algorithm: 'HS256', expiresIn: '1h' },
      );
      tokensByRole.set(role, token);
    }

    for (const targetRole of ALL_ROLES) {
      const path = `/api/rbac/${targetRole.toLowerCase()}`;
      for (const callerRole of ALL_ROLES) {
        const token = tokensByRole.get(callerRole)!;
        const res = await request(rbacApp)
          .get(path)
          .set('Cookie', `${SESSION_COOKIE_NAME}=${token}`);

        if (callerRole === targetRole) {
          expect(res.status).toBe(200);
          expect(res.body.role).toBe(targetRole);
        } else {
          expect(res.status).toBe(403);
          expect(res.body.code).toBe('FORBIDDEN');
        }
      }
    }
  });

  it('rejects disabled and pending accounts with 401 even when JWT is cryptographically valid', async () => {
    const disabledUser = await prisma.user.create({
      data: {
        fullName: 'Disabled Driver',
        email: 'disabled.driver@ziwani.test',
        passwordHash,
        role: Role.DRIVER,
        status: UserStatus.DISABLED,
      },
    });
    const pendingUser = await prisma.user.create({
      data: {
        fullName: 'Pending Customer',
        email: 'pending.customer@ziwani.test',
        passwordHash,
        role: Role.CUSTOMER,
        status: UserStatus.PENDING,
      },
    });

    const disabledToken = jwt.sign(
      { sub: disabledUser.id, role: disabledUser.role },
      getJwtSecret(),
      { algorithm: 'HS256', expiresIn: '1h' },
    );
    const pendingToken = jwt.sign(
      { sub: pendingUser.id, role: pendingUser.role },
      getJwtSecret(),
      { algorithm: 'HS256', expiresIn: '1h' },
    );

    const disabledRes = await request(rbacApp)
      .get('/api/rbac/driver')
      .set('Cookie', `${SESSION_COOKIE_NAME}=${disabledToken}`);
    expect(disabledRes.status).toBe(401);

    const pendingRes = await request(rbacApp)
      .get('/api/rbac/customer')
      .set('Cookie', `${SESSION_COOKIE_NAME}=${pendingToken}`);
    expect(pendingRes.status).toBe(401);
  });
});
