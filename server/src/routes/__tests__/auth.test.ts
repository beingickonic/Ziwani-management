import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role, UserStatus } from '@prisma/client';
import { createApp } from '../../app.js';
import { getJwtSecret } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { SESSION_COOKIE_NAME } from '../../middleware/auth.js';

const app = createApp();
const TEST_PASSWORD = 'Password#2026';
let testPasswordHash = '';

beforeAll(async () => {
  expect(process.env.DATABASE_URL).toBe('file:./test.db');
  testPasswordHash = await bcrypt.hash(TEST_PASSWORD, 12);
});

beforeEach(async () => {
  await prisma.loginAttempt.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.loginAttempt.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('Auth routes (isolated test.db)', () => {
  it('uses isolated test.db instead of dev.db', () => {
    expect(process.env.DATABASE_URL).toBe('file:./test.db');
  });

  it('successful login sets the httpOnly session cookie and returns user without token in JSON', async () => {
    const user = await prisma.user.create({
      data: {
        fullName: 'Active Worker',
        email: 'active.test@ziwani.test',
        passwordHash: testPasswordHash,
        role: Role.WORKER,
        status: UserStatus.ACTIVE,
      },
    });

    const res = await request(app).post('/api/auth/login').send({
      email: '  ACTIVE.TEST@ziwani.test ',
      password: TEST_PASSWORD,
    });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeUndefined();
    expect(res.body.user).toEqual({
      id: user.id,
      fullName: 'Active Worker',
      role: 'WORKER',
      mustChangePassword: false,
    });

    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    const sessionCookie = Array.isArray(cookies)
      ? cookies.find((c) => c.startsWith('ziwani_session='))
      : undefined;
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain('HttpOnly');
    expect(sessionCookie).toContain('SameSite=Lax');
  });

  it('persists session on GET /api/auth/me and clears it on POST /api/auth/logout', async () => {
    const admin = await prisma.user.create({
      data: {
        fullName: 'Test Admin',
        email: 'admin.test@ziwani.test',
        passwordHash: testPasswordHash,
        role: Role.ADMIN,
        status: UserStatus.ACTIVE,
      },
    });

    const agent = request.agent(app);

    const loginRes = await agent.post('/api/auth/login').send({
      email: 'admin.test@ziwani.test',
      password: TEST_PASSWORD,
    });
    expect(loginRes.status).toBe(200);

    // Simulates browser refresh calling GET /api/auth/me with the httpOnly cookie.
    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user).toEqual({
      id: admin.id,
      fullName: 'Test Admin',
      role: 'ADMIN',
      mustChangePassword: false,
    });

    const logoutRes = await agent.post('/api/auth/logout');
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });

  it('wrong password counts down 4, 3, 2, 1 then returns 423', async () => {
    await prisma.user.create({
      data: {
        fullName: 'Active Worker',
        email: 'active.test@ziwani.test',
        passwordHash: testPasswordHash,
        role: Role.WORKER,
        status: UserStatus.ACTIVE,
      },
    });

    for (const expectedRemaining of [4, 3, 2, 1]) {
      const res = await request(app).post('/api/auth/login').send({
        email: 'active.test@ziwani.test',
        password: 'wrong-password',
      });
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
      expect(res.body.attemptsRemaining).toBe(expectedRemaining);
    }

    const lockedRes = await request(app).post('/api/auth/login').send({
      email: 'active.test@ziwani.test',
      password: 'wrong-password',
    });
    expect(lockedRes.status).toBe(423);
    expect(lockedRes.body.code).toBe('ACCOUNT_LOCKED');
  });

  it('unknown email counts down 4, 3, 2, 1 identically and then returns 423', async () => {
    const unknownEmail = 'nobody.test@ziwani.test';

    for (const expectedRemaining of [4, 3, 2, 1]) {
      const res = await request(app).post('/api/auth/login').send({
        email: unknownEmail,
        password: 'wrong-password',
      });
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
      expect(res.body.attemptsRemaining).toBe(expectedRemaining);
    }

    const lockedRes = await request(app).post('/api/auth/login').send({
      email: unknownEmail,
      password: 'wrong-password',
    });
    expect(lockedRes.status).toBe(423);
    expect(lockedRes.body.code).toBe('ACCOUNT_LOCKED');
  });

  it('pending user returns 401 on wrong password and 403 ACCOUNT_PENDING on right password', async () => {
    await prisma.user.create({
      data: {
        fullName: 'Pending Customer',
        email: 'pending.test@ziwani.test',
        passwordHash: testPasswordHash,
        role: Role.CUSTOMER,
        status: UserStatus.PENDING,
      },
    });

    const wrongRes = await request(app).post('/api/auth/login').send({
      email: 'pending.test@ziwani.test',
      password: 'wrong-password',
    });
    expect(wrongRes.status).toBe(401);
    expect(wrongRes.body.code).toBe('INVALID_CREDENTIALS');

    const rightRes = await request(app).post('/api/auth/login').send({
      email: 'pending.test@ziwani.test',
      password: TEST_PASSWORD,
    });
    expect(rightRes.status).toBe(403);
    expect(rightRes.body.code).toBe('ACCOUNT_PENDING');
  });

  it('disabled user returns 403 ACCOUNT_DISABLED on right password', async () => {
    await prisma.user.create({
      data: {
        fullName: 'Disabled User',
        email: 'disabled.test@ziwani.test',
        passwordHash: testPasswordHash,
        role: Role.WORKER,
        status: UserStatus.DISABLED,
      },
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'disabled.test@ziwani.test',
      password: TEST_PASSWORD,
    });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ACCOUNT_DISABLED');
  });

  it('locked user returns 423 even with the correct password', async () => {
    await prisma.user.create({
      data: {
        fullName: 'Locked User',
        email: 'locked.test@ziwani.test',
        passwordHash: testPasswordHash,
        role: Role.WORKER,
        status: UserStatus.LOCKED,
        failedAttempts: 5,
        lockedAt: new Date(),
      },
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'locked.test@ziwani.test',
      password: TEST_PASSWORD,
    });
    expect(res.status).toBe(423);
    expect(res.body.code).toBe('ACCOUNT_LOCKED');
  });

  it('logs response times for unknown email vs wrong password on real user', async () => {
    await prisma.user.create({
      data: {
        fullName: 'Timing User',
        email: 'timing.test@ziwani.test',
        passwordHash: testPasswordHash,
        role: Role.WORKER,
        status: UserStatus.ACTIVE,
      },
    });

    const t1Start = performance.now();
    await request(app).post('/api/auth/login').send({
      email: 'unknown.timing@ziwani.test',
      password: 'wrong-password',
    });
    const unknownMs = performance.now() - t1Start;

    const t2Start = performance.now();
    await request(app).post('/api/auth/login').send({
      email: 'timing.test@ziwani.test',
      password: 'wrong-password',
    });
    const realUserMs = performance.now() - t2Start;

    console.log(
      `[timing] unknown email: ${unknownMs.toFixed(1)}ms, real user wrong password: ${realUserMs.toFixed(1)}ms`,
    );
  });

  it('GET /api/auth/me returns 401 without a cookie, with invalid JWT, and with expired JWT', async () => {
    const noCookie = await request(app).get('/api/auth/me');
    expect(noCookie.status).toBe(401);

    const invalidJwt = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${SESSION_COOKIE_NAME}=not.a.valid.jwt`);
    expect(invalidJwt.status).toBe(401);

    const user = await prisma.user.create({
      data: {
        fullName: 'Expired Session User',
        email: 'expired.test@ziwani.test',
        passwordHash: testPasswordHash,
        role: Role.ADMIN,
        status: UserStatus.ACTIVE,
      },
    });

    const expiredToken = jwt.sign(
      { sub: user.id, role: user.role },
      getJwtSecret(),
      { algorithm: 'HS256', expiresIn: -10 },
    );

    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${SESSION_COOKIE_NAME}=${expiredToken}`);
    expect(expiredRes.status).toBe(401);
  });

  it('GET /api/auth/me returns 401 after the user is disabled', async () => {
    const user = await prisma.user.create({
      data: {
        fullName: 'Disable Target',
        email: 'disable.test@ziwani.test',
        passwordHash: testPasswordHash,
        role: Role.MANAGER,
        status: UserStatus.ACTIVE,
      },
    });

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'disable.test@ziwani.test',
      password: TEST_PASSWORD,
    });
    expect(loginRes.status).toBe(200);
    const cookieHeader = loginRes.headers['set-cookie'];

    const meBefore = await request(app).get('/api/auth/me').set('Cookie', cookieHeader);
    expect(meBefore.status).toBe(200);
    expect(meBefore.body.user.id).toBe(user.id);

    await prisma.user.update({
      where: { id: user.id },
      data: { status: UserStatus.DISABLED },
    });

    const meAfter = await request(app).get('/api/auth/me').set('Cookie', cookieHeader);
    expect(meAfter.status).toBe(401);
  });
});
