import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  FlockCategory,
  FlockStatus,
  HouseType,
  Role,
  UserStatus,
} from '@prisma/client';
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
      fullName: `Egg ${role}`,
      email: `${role.toLowerCase()}.eggs@ziwani.test`,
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

async function createHouse(
  code: string,
  type: HouseType = HouseType.LAYERS,
  isActive = true,
  capacity = 2000,
) {
  return prisma.house.create({
    data: { code, name: `House ${code}`, type, capacity, isActive },
  });
}

async function postCollection(
  cookie: string,
  body: Record<string, unknown>,
) {
  return request(app).post('/api/eggs').set('Cookie', cookie).send(body);
}

beforeAll(async () => {
  expect(process.env.DATABASE_URL).toBe('file:./test.db');
  passwordHash = await bcrypt.hash('EggTest#2026', 12);
});

beforeEach(async () => {
  await prisma.eggCollection.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.flock.deleteMany();
  await prisma.house.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.eggCollection.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.flock.deleteMany();
  await prisma.house.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('Egg production routes (isolated test.db)', () => {
  it('creates a collection, writes an audit log, and retrieves the record', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const house = await createHouse('H1');

    const createRes = await postCollection(admin.cookie, {
      houseId: house.id,
      collectedDate: '2026-11-10',
      totalEggs: 500,
      fertileEggs: 400,
      brokenEggs: 20,
      notes: 'Morning collection',
    });

    expect(createRes.status).toBe(201);
    expect(createRes.body.collection.totalEggs).toBe(500);
    expect(createRes.body.collection.fertileEggs).toBe(400);
    expect(createRes.body.collection.brokenEggs).toBe(20);
    expect(createRes.body.collection.house.code).toBe('H1');
    expect(createRes.body.collection.recordedBy.fullName).toBe('Egg ADMIN');
    expect(createRes.body.collection.collectedDate).toContain('2026-11-10');

    const collectionId = createRes.body.collection.id as string;
    const detailRes = await request(app)
      .get(`/api/eggs/${collectionId}`)
      .set('Cookie', admin.cookie);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.collection.id).toBe(collectionId);

    const logs = await prisma.auditLog.findMany({
      where: { entityType: 'EggCollection', action: 'EGG_COLLECTION_CREATED' },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0].actorId).toBe(admin.user.id);
    expect(logs[0].entityId).toBe(collectionId);
    const details = JSON.parse(logs[0].details ?? '{}') as Record<string, unknown>;
    expect(details.houseId).toBe(house.id);
    expect(details.totalEggs).toBe(500);
  });

  it('rejects missing/inactive houses, negative quantities, and invalid classifications', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const activeHouse = await createHouse('H1');
    const inactiveHouse = await createHouse('H9', HouseType.LAYERS, false);

    const missingHouse = await postCollection(admin.cookie, {
      houseId: 'does-not-exist',
      collectedDate: '2026-11-10',
      totalEggs: 100,
    });
    expect(missingHouse.status).toBe(404);
    expect(missingHouse.body.code).toBe('HOUSE_NOT_FOUND');

    const inactive = await postCollection(admin.cookie, {
      houseId: inactiveHouse.id,
      collectedDate: '2026-11-10',
      totalEggs: 100,
    });
    expect(inactive.status).toBe(400);
    expect(inactive.body.code).toBe('HOUSE_INACTIVE');

    const negative = await postCollection(admin.cookie, {
      houseId: activeHouse.id,
      collectedDate: '2026-11-10',
      totalEggs: -1,
    });
    expect(negative.status).toBe(400);
    expect(negative.body.code).toBe('VALIDATION');

    const negativeFertile = await postCollection(admin.cookie, {
      houseId: activeHouse.id,
      collectedDate: '2026-11-10',
      totalEggs: 100,
      fertileEggs: -5,
    });
    expect(negativeFertile.status).toBe(400);
    expect(negativeFertile.body.code).toBe('VALIDATION');

    const overClassified = await postCollection(admin.cookie, {
      houseId: activeHouse.id,
      collectedDate: '2026-11-10',
      totalEggs: 100,
      fertileEggs: 80,
      brokenEggs: 30,
    });
    expect(overClassified.status).toBe(400);
    expect(overClassified.body.code).toBe('VALIDATION');

    expect(await prisma.eggCollection.count()).toBe(0);
  });

  it('prevents duplicate house/day collections while allowing other houses and dates', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const h1 = await createHouse('H1');
    const h2 = await createHouse('H2');

    const first = await postCollection(admin.cookie, {
      houseId: h1.id,
      collectedDate: '2026-11-11',
      totalEggs: 100,
    });
    expect(first.status).toBe(201);

    const duplicate = await postCollection(admin.cookie, {
      houseId: h1.id,
      collectedDate: '2026-11-11',
      totalEggs: 200,
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('DUPLICATE_EGG_COLLECTION');

    const otherHouse = await postCollection(admin.cookie, {
      houseId: h2.id,
      collectedDate: '2026-11-11',
      totalEggs: 150,
    });
    expect(otherHouse.status).toBe(201);

    const otherDate = await postCollection(admin.cookie, {
      houseId: h1.id,
      collectedDate: '2026-11-12',
      totalEggs: 120,
    });
    expect(otherDate.status).toBe(201);

    expect(await prisma.eggCollection.count()).toBe(3);
  });

  it('filters by house, date range, and search, and paginates history', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const h1 = await createHouse('H1');
    const h2 = await createHouse('H2');

    const seeds = [
      { houseId: h1.id, collectedDate: '2026-11-01', totalEggs: 100, notes: 'alpha' },
      { houseId: h1.id, collectedDate: '2026-11-02', totalEggs: 110, notes: 'beta' },
      { houseId: h2.id, collectedDate: '2026-11-02', totalEggs: 90, notes: 'gamma' },
      { houseId: h2.id, collectedDate: '2026-11-03', totalEggs: 95, notes: 'delta' },
      { houseId: h1.id, collectedDate: '2026-11-04', totalEggs: 120, notes: 'epsilon' },
    ];
    for (const seed of seeds) {
      const res = await postCollection(admin.cookie, seed);
      expect(res.status).toBe(201);
    }

    const byHouse = await request(app)
      .get(`/api/eggs?houseId=${h1.id}`)
      .set('Cookie', admin.cookie);
    expect(byHouse.status).toBe(200);
    expect(byHouse.body.items).toHaveLength(3);
    expect(byHouse.body.items.every((item: { houseId: string }) => item.houseId === h1.id)).toBe(
      true,
    );

    const byDate = await request(app)
      .get('/api/eggs?from=2026-11-02&to=2026-11-03')
      .set('Cookie', admin.cookie);
    expect(byDate.status).toBe(200);
    expect(byDate.body.items).toHaveLength(3);

    const bySearch = await request(app)
      .get('/api/eggs?search=gamma')
      .set('Cookie', admin.cookie);
    expect(bySearch.status).toBe(200);
    expect(bySearch.body.items).toHaveLength(1);
    expect(bySearch.body.items[0].house.code).toBe('H2');

    const page1 = await request(app)
      .get('/api/eggs?page=1&pageSize=2')
      .set('Cookie', admin.cookie);
    expect(page1.status).toBe(200);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.pagination).toMatchObject({ page: 1, pageSize: 2, total: 5, totalPages: 3 });

    const page3 = await request(app)
      .get('/api/eggs?page=3&pageSize=2')
      .set('Cookie', admin.cookie);
    expect(page3.status).toBe(200);
    expect(page3.body.items).toHaveLength(1);

    const seen = new Set<string>([
      ...page1.body.items.map((item: { id: string }) => item.id),
      ...page3.body.items.map((item: { id: string }) => item.id),
    ]);
    expect(seen.size).toBe(3);

    const empty = await request(app)
      .get('/api/eggs?from=2026-12-01&to=2026-12-31')
      .set('Cookie', admin.cookie);
    expect(empty.status).toBe(200);
    expect(empty.body.items).toHaveLength(0);
    expect(empty.body.pagination.total).toBe(0);
  });

  it('corrects a collection, preserves the record, and writes an audit trail', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const manager = await createUserWithCookie(Role.MANAGER);
    const house = await createHouse('H1');

    const createRes = await postCollection(admin.cookie, {
      houseId: house.id,
      collectedDate: '2026-11-15',
      totalEggs: 300,
      fertileEggs: 200,
      brokenEggs: 10,
      notes: 'Initial count',
    });
    const id = createRes.body.collection.id as string;

    const patchRes = await request(app)
      .patch(`/api/eggs/${id}`)
      .set('Cookie', manager.cookie)
      .send({ totalEggs: 280, brokenEggs: 15, notes: 'Corrected count' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.collection.totalEggs).toBe(280);
    expect(patchRes.body.collection.brokenEggs).toBe(15);
    expect(patchRes.body.collection.notes).toBe('Corrected count');

    const logs = await prisma.auditLog.findMany({
      where: { entityType: 'EggCollection', entityId: id },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs.map((log) => log.action)).toEqual([
      'EGG_COLLECTION_CREATED',
      'EGG_COLLECTION_UPDATED',
    ]);
    expect(logs[1].actorId).toBe(manager.user.id);
    const changes = JSON.parse(logs[1].details ?? '{}').changes as Record<
      string,
      { from: unknown; to: unknown }
    >;
    expect(changes.totalEggs).toEqual({ from: 300, to: 280 });
    expect(changes.brokenEggs).toEqual({ from: 10, to: 15 });

    // The original row is still present, not deleted.
    expect(await prisma.eggCollection.count()).toBe(1);

    const invalidClassification = await request(app)
      .patch(`/api/eggs/${id}`)
      .set('Cookie', manager.cookie)
      .send({ fertileEggs: 400 });
    expect(invalidClassification.status).toBe(400);
    expect(invalidClassification.body.code).toBe('CLASSIFICATION_EXCEEDS_TOTAL');

    await postCollection(admin.cookie, {
      houseId: house.id,
      collectedDate: '2026-11-16',
      totalEggs: 100,
    });
    const duplicateMove = await request(app)
      .patch(`/api/eggs/${id}`)
      .set('Cookie', manager.cookie)
      .send({ collectedDate: '2026-11-16' });
    expect(duplicateMove.status).toBe(409);
    expect(duplicateMove.body.code).toBe('DUPLICATE_EGG_COLLECTION');
  });

  it('enforces role authorization for reading, creating, and correcting records', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const manager = await createUserWithCookie(Role.MANAGER);
    const worker = await createUserWithCookie(Role.WORKER);
    const dispatcher = await createUserWithCookie(Role.DISPATCHER);
    const customer = await createUserWithCookie(Role.CUSTOMER);
    const driver = await createUserWithCookie(Role.DRIVER);
    const house = await createHouse('H1');

    const unauth = await request(app).get('/api/eggs');
    expect(unauth.status).toBe(401);

    const customerGet = await request(app).get('/api/eggs').set('Cookie', customer.cookie);
    expect(customerGet.status).toBe(403);
    const driverGet = await request(app).get('/api/eggs').set('Cookie', driver.cookie);
    expect(driverGet.status).toBe(403);
    const dispatcherGet = await request(app).get('/api/eggs').set('Cookie', dispatcher.cookie);
    expect(dispatcherGet.status).toBe(200);

    const customerPost = await postCollection(customer.cookie, {
      houseId: house.id,
      collectedDate: '2026-11-25',
      totalEggs: 50,
    });
    expect(customerPost.status).toBe(403);

    const workerPost = await postCollection(worker.cookie, {
      houseId: house.id,
      collectedDate: '2026-11-25',
      totalEggs: 50,
    });
    expect(workerPost.status).toBe(201);
    const id = workerPost.body.collection.id as string;

    const workerPatch = await request(app)
      .patch(`/api/eggs/${id}`)
      .set('Cookie', worker.cookie)
      .send({ totalEggs: 45 });
    expect(workerPatch.status).toBe(403);

    const managerPatch = await request(app)
      .patch(`/api/eggs/${id}`)
      .set('Cookie', manager.cookie)
      .send({ totalEggs: 45 });
    expect(managerPatch.status).toBe(200);

    const adminPost = await postCollection(admin.cookie, {
      houseId: house.id,
      collectedDate: '2026-11-26',
      totalEggs: 60,
    });
    expect(adminPost.status).toBe(201);
  });

  it('computes accurate daily, weekly, monthly, house, and percentage summaries', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const h1 = await createHouse('H1');
    const h2 = await createHouse('H2');

    const seeds = [
      { houseId: h1.id, collectedDate: '2026-11-01', totalEggs: 100, fertileEggs: 80, brokenEggs: 5 },
      { houseId: h1.id, collectedDate: '2026-11-02', totalEggs: 120, fertileEggs: 90, brokenEggs: 10 },
      { houseId: h2.id, collectedDate: '2026-11-02', totalEggs: 60, fertileEggs: 40, brokenEggs: 2 },
      { houseId: h2.id, collectedDate: '2026-11-30', totalEggs: 200, fertileEggs: 150, brokenEggs: 20 },
    ];
    for (const seed of seeds) {
      const res = await postCollection(admin.cookie, seed);
      expect(res.status).toBe(201);
    }

    const summaryRes = await request(app)
      .get('/api/eggs/summary?from=2026-11-01&to=2026-11-30')
      .set('Cookie', admin.cookie);
    expect(summaryRes.status).toBe(200);
    const summary = summaryRes.body.summary;

    expect(summary.hasData).toBe(true);
    expect(summary.totals).toMatchObject({
      totalEggs: 480,
      fertileEggs: 360,
      brokenEggs: 37,
      collectionCount: 4,
      brokenPercentage: 7.7,
      fertilePercentage: 75,
    });

    expect(summary.byHouse).toHaveLength(2);
    expect(summary.byHouse[0]).toMatchObject({
      code: 'H2',
      totalEggs: 260,
      fertileEggs: 190,
      brokenEggs: 22,
      collectionCount: 2,
      sharePercentage: 54.2,
    });
    expect(summary.byHouse[1]).toMatchObject({
      code: 'H1',
      totalEggs: 220,
      sharePercentage: 45.8,
    });

    expect(summary.daily).toHaveLength(30);
    const nov1 = summary.daily.find((day: { date: string }) => day.date === '2026-11-01');
    const nov2 = summary.daily.find((day: { date: string }) => day.date === '2026-11-02');
    const nov3 = summary.daily.find((day: { date: string }) => day.date === '2026-11-03');
    const nov30 = summary.daily.find((day: { date: string }) => day.date === '2026-11-30');
    expect(nov1.totalEggs).toBe(100);
    expect(nov2.totalEggs).toBe(180);
    expect(nov3.totalEggs).toBe(0);
    expect(nov30.totalEggs).toBe(200);

    const weekNov2 = summary.weekly.find(
      (week: { weekStart: string }) => week.weekStart === '2026-11-02',
    );
    const weekNov30 = summary.weekly.find(
      (week: { weekStart: string }) => week.weekStart === '2026-11-30',
    );
    expect(weekNov2.totalEggs).toBe(180);
    expect(weekNov30.totalEggs).toBe(200);

    expect(summary.monthly).toHaveLength(1);
    expect(summary.monthly[0]).toMatchObject({
      month: '2026-11',
      totalEggs: 480,
      collectionCount: 4,
    });

    const houseSummary = await request(app)
      .get(`/api/eggs/summary?from=2026-11-01&to=2026-11-30&houseId=${h1.id}`)
      .set('Cookie', admin.cookie);
    expect(houseSummary.status).toBe(200);
    expect(houseSummary.body.summary.totals.totalEggs).toBe(220);
    expect(houseSummary.body.summary.byHouse).toHaveLength(1);
    expect(houseSummary.body.summary.byHouse[0].code).toBe('H1');

    const empty = await request(app)
      .get('/api/eggs/summary?from=2026-12-01&to=2026-12-31')
      .set('Cookie', admin.cookie);
    expect(empty.status).toBe(200);
    expect(empty.body.summary.hasData).toBe(false);
    expect(empty.body.summary.totals.totalEggs).toBe(0);
    expect(empty.body.summary.byHouse).toHaveLength(0);
    expect(empty.body.summary.monthly).toHaveLength(0);
    expect(empty.body.summary.daily).toHaveLength(31);

    const invalidRange = await request(app)
      .get('/api/eggs/summary?from=2026-12-31&to=2026-12-01')
      .set('Cookie', admin.cookie);
    expect(invalidRange.status).toBe(400);
    expect(invalidRange.body.code).toBe('INVALID_DATE_RANGE');
  });

  it("returns today's production by house and identifies missing collections", async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const h1 = await createHouse('H1', HouseType.LAYERS);
    const h2 = await createHouse('H2', HouseType.CHICKS);
    const h3 = await createHouse('H3', HouseType.BROILERS);

    const today = new Date().toISOString().slice(0, 10);
    const yesterdayDate = new Date(Date.now() - 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    await postCollection(admin.cookie, {
      houseId: h1.id,
      collectedDate: today,
      totalEggs: 250,
      fertileEggs: 200,
      brokenEggs: 5,
    });
    await postCollection(admin.cookie, {
      houseId: h1.id,
      collectedDate: yesterdayDate,
      totalEggs: 230,
    });

    const res = await request(app).get('/api/eggs/today').set('Cookie', admin.cookie);
    expect(res.status).toBe(200);
    const production = res.body.production;
    expect(production.date).toBe(today);
    expect(production.totals.totalEggs).toBe(250);
    expect(production.collectionCount).toBe(1);

    const h1Row = production.houses.find((house: { houseId: string }) => house.houseId === h1.id);
    const h2Row = production.houses.find((house: { houseId: string }) => house.houseId === h2.id);
    const h3Row = production.houses.find((house: { houseId: string }) => house.houseId === h3.id);
    expect(h1Row.today.totalEggs).toBe(250);
    expect(h1Row.yesterdayTotal).toBe(230);
    expect(h2Row.today).toBeNull();
    expect(h3Row.today).toBeNull();
    expect(production.missingHouseIds).toContain(h3.id);
    expect(production.missingHouseIds).not.toContain(h2.id);
    expect(production.missingHouseIds).not.toContain(h1.id);
  });

  it('supports optional flock association and rejects flocks outside the house', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const h1 = await createHouse('H1');
    const h2 = await createHouse('H2');

    const flock = await prisma.flock.create({
      data: {
        batchCode: 'BATCH-EGG-1',
        breed: 'ISA Brown',
        category: FlockCategory.LAYERS,
        dateOfBirth: new Date('2026-06-01'),
        initialCount: 1000,
        currentCount: 900,
        status: FlockStatus.ACTIVE,
        houseId: h1.id,
      },
    });

    const withFlock = await postCollection(admin.cookie, {
      houseId: h1.id,
      flockId: flock.id,
      collectedDate: '2026-11-20',
      totalEggs: 300,
    });
    expect(withFlock.status).toBe(201);
    expect(withFlock.body.collection.flock.batchCode).toBe('BATCH-EGG-1');

    const wrongHouse = await postCollection(admin.cookie, {
      houseId: h2.id,
      flockId: flock.id,
      collectedDate: '2026-11-21',
      totalEggs: 100,
    });
    expect(wrongHouse.status).toBe(400);
    expect(wrongHouse.body.code).toBe('FLOCK_NOT_IN_HOUSE');
  });
});
