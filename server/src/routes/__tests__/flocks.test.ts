import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FlockCategory, HouseType, Role, UserStatus } from '@prisma/client';
import { createApp } from '../../app.js';
import { getJwtSecret } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { SESSION_COOKIE_NAME } from '../../middleware/auth.js';

const app = createApp();
let passwordHash = '';

function signToken(id: string, role: Role): string {
  return jwt.sign({ sub: id, role }, getJwtSecret(), { algorithm: 'HS256', expiresIn: '1h' });
}

async function createUserWithCookie(role: Role) {
  const user = await prisma.user.create({
    data: {
      fullName: `Flock ${role}`,
      email: `${role.toLowerCase()}.flocks@ziwani.test`,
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

beforeAll(async () => {
  expect(process.env.DATABASE_URL).toBe('file:./test.db');
  passwordHash = await bcrypt.hash('FlockTest#2026', 12);
});

beforeEach(async () => {
  await prisma.auditLog.deleteMany();
  await prisma.weightRecord.deleteMany();
  await prisma.mortalityRecord.deleteMany();
  await prisma.flock.deleteMany();
  await prisma.house.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.auditLog.deleteMany();
  await prisma.weightRecord.deleteMany();
  await prisma.mortalityRecord.deleteMany();
  await prisma.flock.deleteMany();
  await prisma.house.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('Flock management routes (isolated test.db)', () => {
  it('creates a flock, enforces house capacity/active status, and rejects duplicates', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);

    const activeHouse = await prisma.house.create({
      data: { code: 'H1', name: 'House 1', type: HouseType.LAYERS, capacity: 1000, isActive: true },
    });
    const inactiveHouse = await prisma.house.create({
      data: { code: 'H9', name: 'House 9', type: HouseType.LAYERS, capacity: 500, isActive: false },
    });

    // Invalid house assignment
    const missingHouseRes = await request(app)
      .post('/api/flocks')
      .set('Cookie', admin.cookie)
      .send({
        batchCode: 'BATCH-1',
        breed: 'ISA Brown',
        category: FlockCategory.LAYERS,
        dateOfBirth: '2026-08-01',
        initialCount: 400,
        houseId: 'non-existent-id',
      });
    expect(missingHouseRes.status).toBe(404);

    // Inactive house rejection
    const inactiveHouseRes = await request(app)
      .post('/api/flocks')
      .set('Cookie', admin.cookie)
      .send({
        batchCode: 'BATCH-1',
        breed: 'ISA Brown',
        category: FlockCategory.LAYERS,
        dateOfBirth: '2026-08-01',
        initialCount: 400,
        houseId: inactiveHouse.id,
      });
    expect(inactiveHouseRes.status).toBe(400);
    expect(inactiveHouseRes.body.code).toBe('HOUSE_INACTIVE');

    // Capacity exceeded rejection
    const overCapRes = await request(app)
      .post('/api/flocks')
      .set('Cookie', admin.cookie)
      .send({
        batchCode: 'BATCH-1',
        breed: 'ISA Brown',
        category: FlockCategory.LAYERS,
        dateOfBirth: '2026-08-01',
        initialCount: 1200,
        houseId: activeHouse.id,
      });
    expect(overCapRes.status).toBe(400);
    expect(overCapRes.body.code).toBe('HOUSE_CAPACITY_EXCEEDED');

    // Successful flock creation
    const createRes = await request(app)
      .post('/api/flocks')
      .set('Cookie', admin.cookie)
      .send({
        batchCode: 'batch-14',
        breed: 'ISA Brown',
        category: FlockCategory.LAYERS,
        dateOfBirth: '2026-08-01',
        initialCount: 800,
        houseId: activeHouse.id,
        notes: 'Source: Kenchic Thika',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.flock.batchCode).toBe('BATCH-14');
    expect(createRes.body.flock.currentCount).toBe(800);

    // Duplicate flock reference rejection
    const dupRes = await request(app)
      .post('/api/flocks')
      .set('Cookie', admin.cookie)
      .send({
        batchCode: 'BATCH-14',
        breed: 'Kuroiler',
        category: FlockCategory.CHICKS,
        dateOfBirth: '2026-08-05',
        initialCount: 100,
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('DUPLICATE_BATCH_CODE');

    // Audit log created
    const logs = await prisma.auditLog.findMany({
      where: { entityType: 'Flock', action: 'FLOCK_CREATED' },
    });
    expect(logs.length).toBe(1);
    expect(logs[0].actorId).toBe(admin.user.id);
  });

  it('records mortality transactionally, prevents negative population, and updates house occupancy', async () => {
    const manager = await createUserWithCookie(Role.MANAGER);
    const worker = await createUserWithCookie(Role.WORKER);

    const house = await prisma.house.create({
      data: { code: 'H2', name: 'House 2', type: HouseType.LAYERS, capacity: 500, isActive: true },
    });

    const createRes = await request(app)
      .post('/api/flocks')
      .set('Cookie', manager.cookie)
      .send({
        batchCode: 'BATCH-20',
        breed: 'Kuroiler',
        category: FlockCategory.LAYERS,
        dateOfBirth: '2026-09-01',
        initialCount: 100,
        houseId: house.id,
      });
    const flockId = createRes.body.flock.id as string;

    // Worker records 15 deaths
    const mortRes = await request(app)
      .post(`/api/flocks/${flockId}/mortality`)
      .set('Cookie', worker.cookie)
      .send({ count: 15, cause: 'Heat stress', notes: 'Afternoon spike' });
    expect(mortRes.status).toBe(201);
    expect(mortRes.body.flock.currentCount).toBe(85);
    expect(mortRes.body.mortalityRecord.count).toBe(15);

    // Mortality exceeding current population (90 > 85) -> rejected & rolled back
    const overMortRes = await request(app)
      .post(`/api/flocks/${flockId}/mortality`)
      .set('Cookie', worker.cookie)
      .send({ count: 90, cause: 'Predator' });
    expect(overMortRes.status).toBe(400);
    expect(overMortRes.body.code).toBe('MORTALITY_EXCEEDS_POPULATION');

    const dbFlock = await prisma.flock.findUniqueOrThrow({ where: { id: flockId } });
    expect(dbFlock.currentCount).toBe(85);
    const mortCount = await prisma.mortalityRecord.count({ where: { flockId } });
    expect(mortCount).toBe(1);

    // House occupancy reflects updated count (85) and remaining capacity (415)
    const housesRes = await request(app).get('/api/houses').set('Cookie', manager.cookie);
    expect(housesRes.status).toBe(200);
    expect(housesRes.body.houses[0].occupancy).toBe(85);
    expect(housesRes.body.houses[0].remainingCapacity).toBe(415);
    expect(housesRes.body.houses[0].activeFlockCount).toBe(1);
  });

  it('records weights, rejects invalid weights, and computes growth summary without fabricating data', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const worker = await createUserWithCookie(Role.WORKER);

    const createRes = await request(app)
      .post('/api/flocks')
      .set('Cookie', admin.cookie)
      .send({
        batchCode: 'BATCH-30',
        breed: 'Cobb 500',
        category: FlockCategory.BROILERS,
        dateOfBirth: '2026-10-01',
        initialCount: 300,
      });
    const flockId = createRes.body.flock.id as string;

    // Invalid weight rejected
    const badWeight = await request(app)
      .post(`/api/flocks/${flockId}/weights`)
      .set('Cookie', worker.cookie)
      .send({ avgWeightGrams: 0, sampleSize: 10 });
    expect(badWeight.status).toBe(400);
    expect(badWeight.body.code).toBe('VALIDATION');

    // Record two weight measurements
    const w1 = await request(app)
      .post(`/api/flocks/${flockId}/weights`)
      .set('Cookie', worker.cookie)
      .send({ avgWeightGrams: 420, sampleSize: 20, recordedAt: '2026-10-15' });
    expect(w1.status).toBe(201);

    const w2 = await request(app)
      .post(`/api/flocks/${flockId}/weights`)
      .set('Cookie', worker.cookie)
      .send({ avgWeightGrams: 890, sampleSize: 20, recordedAt: '2026-10-29' });
    expect(w2.status).toBe(201);

    const detailRes = await request(app).get(`/api/flocks/${flockId}`).set('Cookie', admin.cookie);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.flock.summary.measurementCount).toBe(2);
    expect(detailRes.body.flock.summary.latestAvgGrams).toBe(890);
    expect(detailRes.body.flock.summary.previousAvgGrams).toBe(420);
    expect(detailRes.body.flock.summary.changeGrams).toBe(470);
  });

  it('enforces role authorization across all flock endpoints', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const worker = await createUserWithCookie(Role.WORKER);
    const customer = await createUserWithCookie(Role.CUSTOMER);
    const driver = await createUserWithCookie(Role.DRIVER);

    const customerGet = await request(app).get('/api/flocks').set('Cookie', customer.cookie);
    expect(customerGet.status).toBe(403);

    const driverGet = await request(app).get('/api/flocks').set('Cookie', driver.cookie);
    expect(driverGet.status).toBe(403);

    const workerCreate = await request(app)
      .post('/api/flocks')
      .set('Cookie', worker.cookie)
      .send({
        batchCode: 'BATCH-99',
        breed: 'Kuroiler',
        category: FlockCategory.CHICKS,
        dateOfBirth: '2026-11-01',
        initialCount: 100,
      });
    expect(workerCreate.status).toBe(403);

    const adminCreate = await request(app)
      .post('/api/flocks')
      .set('Cookie', admin.cookie)
      .send({
        batchCode: 'BATCH-99',
        breed: 'Kuroiler',
        category: FlockCategory.CHICKS,
        dateOfBirth: '2026-11-01',
        initialCount: 100,
      });
    expect(adminCreate.status).toBe(201);
  });

  it('ignores invalid category/status filters instead of failing with a server error', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);

    const res = await request(app)
      .get('/api/flocks?category=constructor&status=toString')
      .set('Cookie', admin.cookie);
    expect(res.status).toBe(200);
    expect(res.body.flocks).toEqual([]);
  });
});
