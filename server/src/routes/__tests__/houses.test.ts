import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FlockCategory, FlockStatus, HouseType, Role, UserStatus } from '@prisma/client';
import { createApp } from '../../app.js';
import { getJwtSecret } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { SESSION_COOKIE_NAME } from '../../middleware/auth.js';

const app = createApp();
let passwordHash = '';

function signToken(id: string, role: Role): string {
  return jwt.sign({ sub: id, role }, getJwtSecret(), { algorithm: 'HS256', expiresIn: '1h' });
}

beforeAll(async () => {
  expect(process.env.DATABASE_URL).toBe('file:./test.db');
  passwordHash = await bcrypt.hash('HouseTest#2026', 12);
});

beforeEach(async () => {
  await prisma.auditLog.deleteMany();
  await prisma.flock.deleteMany();
  await prisma.house.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.auditLog.deleteMany();
  await prisma.flock.deleteMany();
  await prisma.house.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

async function createUserWithCookie(role: Role) {
  const user = await prisma.user.create({
    data: {
      fullName: `Test ${role}`,
      email: `${role.toLowerCase()}.houses@ziwani.test`,
      passwordHash,
      role,
      status: UserStatus.ACTIVE,
    },
  });
  return {
    user,
    cookie: `${SESSION_COOKIE_NAME}=${signToken(user.id, user.role)}`,
  };
}

describe('House management routes (isolated test.db)', () => {
  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/houses');
    expect(res.status).toBe(401);
  });

  it('enforces role permissions for reading and mutating houses', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const worker = await createUserWithCookie(Role.WORKER);
    const customer = await createUserWithCookie(Role.CUSTOMER);
    const driver = await createUserWithCookie(Role.DRIVER);

    const customerGet = await request(app).get('/api/houses').set('Cookie', customer.cookie);
    expect(customerGet.status).toBe(403);

    const driverGet = await request(app).get('/api/houses').set('Cookie', driver.cookie);
    expect(driverGet.status).toBe(403);

    const workerGet = await request(app).get('/api/houses').set('Cookie', worker.cookie);
    expect(workerGet.status).toBe(200);

    const workerPost = await request(app)
      .post('/api/houses')
      .set('Cookie', worker.cookie)
      .send({ code: 'H7', name: 'House 7', type: HouseType.LAYERS, capacity: 500 });
    expect(workerPost.status).toBe(403);

    const adminPost = await request(app)
      .post('/api/houses')
      .set('Cookie', admin.cookie)
      .send({ code: 'h7', name: 'House 7 — Layers', type: HouseType.LAYERS, capacity: 500 });
    expect(adminPost.status).toBe(201);
    expect(adminPost.body.house.code).toBe('H7');
  });

  it('rejects duplicate house codes and invalid input', async () => {
    const manager = await createUserWithCookie(Role.MANAGER);

    await request(app)
      .post('/api/houses')
      .set('Cookie', manager.cookie)
      .send({ code: 'H1', name: 'House 1', type: HouseType.LAYERS, capacity: 1200 });

    const duplicate = await request(app)
      .post('/api/houses')
      .set('Cookie', manager.cookie)
      .send({ code: 'h1', name: 'Duplicate', type: HouseType.LAYERS, capacity: 900 });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('DUPLICATE_HOUSE_CODE');

    const invalid = await request(app)
      .post('/api/houses')
      .set('Cookie', manager.cookie)
      .send({ code: '!', name: 'X', type: 'INVALID', capacity: 0 });
    expect(invalid.status).toBe(400);
    expect(invalid.body.code).toBe('VALIDATION');
  });

  it('displays occupancy, enforces capacity constraints, blocks deactivating occupied houses, and writes audit logs', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);

    const createRes = await request(app)
      .post('/api/houses')
      .set('Cookie', admin.cookie)
      .send({ code: 'H1', name: 'House 1 — Layers', type: HouseType.LAYERS, capacity: 1500 });
    expect(createRes.status).toBe(201);
    const houseId = createRes.body.house.id as string;

    const flock = await prisma.flock.create({
      data: {
        batchCode: 'BATCH-14',
        breed: 'ISA Brown',
        category: FlockCategory.LAYERS,
        dateOfBirth: new Date('2026-06-01'),
        initialCount: 1200,
        currentCount: 1180,
        status: FlockStatus.ACTIVE,
        houseId,
      },
    });

    const listRes = await request(app).get('/api/houses').set('Cookie', admin.cookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.houses[0].occupancy).toBe(1180);
    expect(listRes.body.houses[0].activeFlocks[0].batchCode).toBe('BATCH-14');

    const shrinkRes = await request(app)
      .patch(`/api/houses/${houseId}`)
      .set('Cookie', admin.cookie)
      .send({ capacity: 1000 });
    expect(shrinkRes.status).toBe(400);
    expect(shrinkRes.body.code).toBe('CAPACITY_BELOW_OCCUPANCY');

    const deactivateOccupied = await request(app)
      .patch(`/api/houses/${houseId}/status`)
      .set('Cookie', admin.cookie)
      .send({ isActive: false });
    expect(deactivateOccupied.status).toBe(409);
    expect(deactivateOccupied.body.code).toBe('HOUSE_HAS_ACTIVE_FLOCKS');

    // Mark flock completed so house becomes empty and can be deactivated.
    await prisma.flock.update({
      where: { id: flock.id },
      data: { status: FlockStatus.COMPLETED, currentCount: 0 },
    });

    const deactivateEmpty = await request(app)
      .patch(`/api/houses/${houseId}/status`)
      .set('Cookie', admin.cookie)
      .send({ isActive: false });
    expect(deactivateEmpty.status).toBe(200);
    expect(deactivateEmpty.body.house.isActive).toBe(false);

    const reactivate = await request(app)
      .patch(`/api/houses/${houseId}/status`)
      .set('Cookie', admin.cookie)
      .send({ isActive: true });
    expect(reactivate.status).toBe(200);
    expect(reactivate.body.house.isActive).toBe(true);

    const logs = await prisma.auditLog.findMany({
      where: { entityType: 'House', entityId: houseId },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs.map((l) => l.action)).toEqual([
      'HOUSE_CREATED',
      'HOUSE_DEACTIVATED',
      'HOUSE_ACTIVATED',
    ]);
  });
});
