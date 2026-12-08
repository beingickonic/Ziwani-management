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
      fullName: `Feed ${role}`,
      email: `${role.toLowerCase()}.feed@ziwani.test`,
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

async function createSupplier(name = 'Feed Supplier', isActive = true) {
  return prisma.supplier.create({
    data: {
      name,
      phone: '0700000000',
      category: 'Feed',
      isActive,
    },
  });
}

async function createFeed(
  cookie: string,
  body: Record<string, unknown>,
) {
  return request(app).post('/api/feed/items').set('Cookie', cookie).send(body);
}

async function postRestock(cookie: string, body: Record<string, unknown>) {
  return request(app).post('/api/feed/restocks').set('Cookie', cookie).send(body);
}

async function postUsage(cookie: string, body: Record<string, unknown>) {
  return request(app).post('/api/feed/usages').set('Cookie', cookie).send(body);
}

beforeAll(async () => {
  expect(process.env.DATABASE_URL).toBe('file:./test.db');
  passwordHash = await bcrypt.hash('FeedTest#2026', 12);
});

beforeEach(async () => {
  await prisma.feedUsage.deleteMany();
  await prisma.feedRestock.deleteMany();
  await prisma.feedStock.deleteMany();
  await prisma.supplierPayment.deleteMany();
  await prisma.supplierDelivery.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.flock.deleteMany();
  await prisma.house.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.feedUsage.deleteMany();
  await prisma.feedRestock.deleteMany();
  await prisma.feedStock.deleteMany();
  await prisma.supplierPayment.deleteMany();
  await prisma.supplierDelivery.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.flock.deleteMany();
  await prisma.house.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('Feed management routes (isolated test.db)', () => {
  it('creates a feed item with opening stock, updates metadata, and rejects duplicates', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const manager = await createUserWithCookie(Role.MANAGER);

    const createRes = await createFeed(admin.cookie, {
      name: 'Layer Mash',
      feedType: 'Layers',
      openingQuantityKg: 100,
      reorderLevelKg: 40,
      unitCostKes: 50,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.item).toMatchObject({
      name: 'Layer Mash',
      feedType: 'Layers',
      quantityKg: 100,
      reorderLevelKg: 40,
      unitCostKes: 50,
      status: 'OK',
    });
    const itemId = createRes.body.item.id as string;

    const duplicate = await createFeed(admin.cookie, {
      name: 'Layer Mash',
      feedType: 'Layers',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('DUPLICATE_FEED_ITEM');

    const patchRes = await request(app)
      .patch(`/api/feed/items/${itemId}`)
      .set('Cookie', manager.cookie)
      .send({ name: 'Layer Mash Premium', reorderLevelKg: 150, unitCostKes: 55 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.item).toMatchObject({
      name: 'Layer Mash Premium',
      quantityKg: 100,
      reorderLevelKg: 150,
      unitCostKes: 55,
      status: 'LOW',
    });

    const listRes = await request(app).get('/api/feed/items').set('Cookie', admin.cookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.items[0]).toMatchObject({
      name: 'Layer Mash Premium',
      quantityKg: 100,
      totalRestockedKg: 0,
      totalUsedKg: 0,
    });

    const detailRes = await request(app)
      .get(`/api/feed/items/${itemId}`)
      .set('Cookie', admin.cookie);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.item.summary).toMatchObject({
      totalRestockedKg: 0,
      totalUsedKg: 0,
      restockCount: 0,
      usageCount: 0,
    });

    const logs = await prisma.auditLog.findMany({
      where: { entityType: 'FeedStock', entityId: itemId },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs.map((log) => log.action)).toEqual([
      'FEED_ITEM_CREATED',
      'FEED_ITEM_UPDATED',
    ]);
  });

  it('restocks feed, records supplier/reference, and rejects duplicate references and inactive suppliers', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const supplier = await createSupplier('Feed Co');
    const inactiveSupplier = await createSupplier('Closed Feed Co', false);

    const feedRes = await createFeed(admin.cookie, {
      name: 'Grower Mash',
      feedType: 'Broilers',
      openingQuantityKg: 10,
      unitCostKes: 60,
    });
    const itemId = feedRes.body.item.id as string;

    const restockRes = await postRestock(admin.cookie, {
      feedStockId: itemId,
      supplierId: supplier.id,
      quantityKg: 50,
      totalCostKes: 5000,
      restockedAt: '2026-11-01',
      reference: 'INV-100',
      notes: 'First delivery',
    });
    expect(restockRes.status).toBe(201);
    expect(restockRes.body.restock).toMatchObject({
      quantityKg: 50,
      totalCostKes: 5000,
      supplier: { name: 'Feed Co' },
    });
    expect(restockRes.body.restock.notes).toBe('Ref: INV-100 · First delivery');
    expect(restockRes.body.feedStock.quantityKg).toBe(60);

    const duplicate = await postRestock(admin.cookie, {
      feedStockId: itemId,
      quantityKg: 5,
      totalCostKes: 500,
      reference: 'INV-100',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('DUPLICATE_RESTOCK_REFERENCE');

    const inactive = await postRestock(admin.cookie, {
      feedStockId: itemId,
      supplierId: inactiveSupplier.id,
      quantityKg: 5,
      totalCostKes: 500,
    });
    expect(inactive.status).toBe(400);
    expect(inactive.body.code).toBe('SUPPLIER_INACTIVE');

    const missingSupplier = await postRestock(admin.cookie, {
      feedStockId: itemId,
      supplierId: 'missing-supplier',
      quantityKg: 5,
      totalCostKes: 500,
    });
    expect(missingSupplier.status).toBe(404);
    expect(missingSupplier.body.code).toBe('SUPPLIER_NOT_FOUND');

    const invalidQuantity = await postRestock(admin.cookie, {
      feedStockId: itemId,
      quantityKg: -1,
      totalCostKes: 500,
    });
    expect(invalidQuantity.status).toBe(400);
    expect(invalidQuantity.body.code).toBe('VALIDATION');

    const logs = await prisma.auditLog.findMany({
      where: { entityType: 'FeedRestock', action: 'FEED_RESTOCKED' },
    });
    expect(logs).toHaveLength(1);
    const details = JSON.parse(logs[0].details ?? '{}') as Record<string, unknown>;
    expect(details.feedStockId).toBe(itemId);
    expect(details.quantityKg).toBe(50);
    expect(details.reference).toBe('INV-100');
  });

  it('deducts feed usage atomically and validates house, flock, and stock availability', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const h1 = await createHouse('H1');
    const h2 = await createHouse('H2');
    const inactiveHouse = await createHouse('H9', HouseType.LAYERS, false);

    const flock = await prisma.flock.create({
      data: {
        batchCode: 'FEED-BATCH-1',
        breed: 'ISA Brown',
        category: FlockCategory.LAYERS,
        dateOfBirth: new Date('2026-06-01'),
        initialCount: 1000,
        currentCount: 900,
        status: FlockStatus.ACTIVE,
        houseId: h1.id,
      },
    });

    const feedRes = await createFeed(admin.cookie, {
      name: 'Layer Mash',
      feedType: 'Layers',
      openingQuantityKg: 100,
    });
    const itemId = feedRes.body.item.id as string;

    const missingHouse = await postUsage(admin.cookie, {
      feedStockId: itemId,
      houseId: 'missing-house',
      quantityKg: 10,
    });
    expect(missingHouse.status).toBe(404);
    expect(missingHouse.body.code).toBe('HOUSE_NOT_FOUND');

    const inactive = await postUsage(admin.cookie, {
      feedStockId: itemId,
      houseId: inactiveHouse.id,
      quantityKg: 10,
    });
    expect(inactive.status).toBe(400);
    expect(inactive.body.code).toBe('HOUSE_INACTIVE');

    const wrongHouse = await postUsage(admin.cookie, {
      feedStockId: itemId,
      houseId: h2.id,
      flockId: flock.id,
      quantityKg: 10,
    });
    expect(wrongHouse.status).toBe(400);
    expect(wrongHouse.body.code).toBe('FLOCK_NOT_IN_HOUSE');

    const missingHouseField = await postUsage(admin.cookie, {
      feedStockId: itemId,
      quantityKg: 10,
    });
    expect(missingHouseField.status).toBe(400);
    expect(missingHouseField.body.code).toBe('VALIDATION');

    const zeroQuantity = await postUsage(admin.cookie, {
      feedStockId: itemId,
      houseId: h1.id,
      quantityKg: 0,
    });
    expect(zeroQuantity.status).toBe(400);
    expect(zeroQuantity.body.code).toBe('VALIDATION');

    const usageRes = await postUsage(admin.cookie, {
      feedStockId: itemId,
      houseId: h1.id,
      flockId: flock.id,
      quantityKg: 30,
      usedAt: '2026-11-03',
      notes: 'Morning feeding',
    });
    expect(usageRes.status).toBe(201);
    expect(usageRes.body.usage).toMatchObject({
      quantityKg: 30,
      house: { code: 'H1' },
      flock: { batchCode: 'FEED-BATCH-1' },
    });
    expect(usageRes.body.feedStock.quantityKg).toBe(70);

    const tooMuch = await postUsage(admin.cookie, {
      feedStockId: itemId,
      houseId: h1.id,
      quantityKg: 100,
    });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.code).toBe('INSUFFICIENT_FEED');
    expect(await prisma.feedUsage.count()).toBe(1);

    const stock = await prisma.feedStock.findUniqueOrThrow({ where: { id: itemId } });
    expect(stock.quantityKg).toBe(70);

    const logs = await prisma.auditLog.findMany({
      where: { entityType: 'FeedUsage', action: 'FEED_USAGE_RECORDED' },
    });
    expect(logs).toHaveLength(1);
    const details = JSON.parse(logs[0].details ?? '{}') as Record<string, unknown>;
    expect(details.houseId).toBe(h1.id);
    expect(details.quantityKg).toBe(30);
    expect(details.previousQuantityKg).toBe(100);
    expect(details.newQuantityKg).toBe(70);
  });

  it('prevents concurrent usages from driving stock negative', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const house = await createHouse('H1');

    const feedRes = await createFeed(admin.cookie, {
      name: 'Layer Mash',
      feedType: 'Layers',
      openingQuantityKg: 5,
    });
    const itemId = feedRes.body.item.id as string;

    const results = await Promise.all([
      postUsage(admin.cookie, {
        feedStockId: itemId,
        houseId: house.id,
        quantityKg: 4,
      }),
      postUsage(admin.cookie, {
        feedStockId: itemId,
        houseId: house.id,
        quantityKg: 4,
      }),
    ]);

    const statuses = results.map((result) => result.status).sort();
    expect(statuses).toEqual([201, 400]);
    const stock = await prisma.feedStock.findUniqueOrThrow({ where: { id: itemId } });
    expect(stock.quantityKg).toBe(1);
    expect(await prisma.feedUsage.count()).toBe(1);
  });

  it('merges opening, restock, and usage movements with running balances and filters', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const house = await createHouse('H1');

    const stock = await prisma.feedStock.create({
      data: {
        name: 'Layer Mash',
        feedType: 'Layers',
        quantityKg: 100,
        reorderLevelKg: 20,
        unitCostKes: 50,
        createdAt: new Date('2026-11-01T00:00:00.000Z'),
      },
    });

    const restockRes = await postRestock(admin.cookie, {
      feedStockId: stock.id,
      quantityKg: 50,
      totalCostKes: 2500,
      restockedAt: '2026-11-02',
      reference: 'INV-200',
    });
    expect(restockRes.status).toBe(201);

    const usageRes = await postUsage(admin.cookie, {
      feedStockId: stock.id,
      houseId: house.id,
      quantityKg: 20,
      usedAt: '2026-11-03',
    });
    expect(usageRes.status).toBe(201);

    const allRes = await request(app)
      .get(`/api/feed/movements?feedStockId=${stock.id}&pageSize=10`)
      .set('Cookie', admin.cookie);
    expect(allRes.status).toBe(200);
    expect(allRes.body.items).toHaveLength(3);
    expect(allRes.body.pagination).toMatchObject({ total: 3, page: 1, pageSize: 10 });

    const [usage, restock, initial] = allRes.body.items;
    expect(usage).toMatchObject({
      type: 'USAGE',
      direction: 'OUT',
      quantityKg: 20,
      balanceKg: 130,
      houseCode: 'H1',
    });
    expect(restock).toMatchObject({
      type: 'RESTOCK',
      direction: 'IN',
      quantityKg: 50,
      balanceKg: 150,
      reference: 'INV-200',
      totalCostKes: 2500,
    });
    expect(initial).toMatchObject({
      type: 'INITIAL',
      direction: 'IN',
      quantityKg: 100,
      balanceKg: 100,
    });
    expect(initial.occurredAt).toContain('2026-11-01');

    const restocksOnly = await request(app)
      .get(`/api/feed/movements?feedStockId=${stock.id}&type=RESTOCK`)
      .set('Cookie', admin.cookie);
    expect(restocksOnly.status).toBe(200);
    expect(restocksOnly.body.items).toHaveLength(1);
    expect(restocksOnly.body.items[0].type).toBe('RESTOCK');

    const oneDay = await request(app)
      .get(`/api/feed/movements?feedStockId=${stock.id}&from=2026-11-03&to=2026-11-03`)
      .set('Cookie', admin.cookie);
    expect(oneDay.status).toBe(200);
    expect(oneDay.body.items).toHaveLength(1);
    expect(oneDay.body.items[0]).toMatchObject({ type: 'USAGE', balanceKg: 130 });

    const byHouse = await request(app)
      .get(`/api/feed/movements?houseId=${house.id}`)
      .set('Cookie', admin.cookie);
    expect(byHouse.status).toBe(200);
    expect(byHouse.body.items).toHaveLength(1);
    expect(byHouse.body.items[0].houseId).toBe(house.id);

    const page1 = await request(app)
      .get(`/api/feed/movements?feedStockId=${stock.id}&page=1&pageSize=1`)
      .set('Cookie', admin.cookie);
    expect(page1.status).toBe(200);
    expect(page1.body.items).toHaveLength(1);
    expect(page1.body.pagination).toMatchObject({ total: 3, totalPages: 3 });

    const invalidRange = await request(app)
      .get('/api/feed/movements?from=2026-12-31&to=2026-12-01')
      .set('Cookie', admin.cookie);
    expect(invalidRange.status).toBe(400);
    expect(invalidRange.body.code).toBe('INVALID_DATE_RANGE');
  });

  it('orders opening stock before same-day date-only restocks and usages', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const house = await createHouse('H1');

    const stock = await prisma.feedStock.create({
      data: {
        name: 'Layer Mash',
        feedType: 'Layers',
        quantityKg: 100,
        reorderLevelKg: 10,
        unitCostKes: 50,
        createdAt: new Date('2026-11-01T12:30:00.000Z'),
      },
    });

    const restockRes = await postRestock(admin.cookie, {
      feedStockId: stock.id,
      quantityKg: 50,
      totalCostKes: 2500,
      restockedAt: '2026-11-01',
    });
    expect(restockRes.status).toBe(201);

    const usageRes = await postUsage(admin.cookie, {
      feedStockId: stock.id,
      houseId: house.id,
      quantityKg: 20,
      usedAt: '2026-11-01',
    });
    expect(usageRes.status).toBe(201);

    const res = await request(app)
      .get(`/api/feed/movements?feedStockId=${stock.id}&pageSize=10`)
      .set('Cookie', admin.cookie);
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(3);

    const [usage, restock, initial] = res.body.items;
    expect(usage).toMatchObject({ type: 'USAGE', balanceKg: 130 });
    expect(restock).toMatchObject({ type: 'RESTOCK', balanceKg: 150 });
    expect(initial).toMatchObject({
      type: 'INITIAL',
      balanceKg: 100,
      occurredAt: '2026-11-01T00:00:00.000Z',
    });
  });

  it('computes inventory, consumption, restock, house, supplier, and period summaries', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const supplier = await createSupplier('Feed Co');
    const h1 = await createHouse('H1');
    const h2 = await createHouse('H2');

    const feedARes = await createFeed(admin.cookie, {
      name: 'Layer Mash',
      feedType: 'Layers',
      openingQuantityKg: 100,
      reorderLevelKg: 200,
      unitCostKes: 50,
    });
    const feedBRes = await createFeed(admin.cookie, {
      name: 'Broiler Starter',
      feedType: 'Broilers',
      openingQuantityKg: 0,
      reorderLevelKg: 10,
      unitCostKes: 100,
    });
    const feedAId = feedARes.body.item.id as string;
    const feedBId = feedBRes.body.item.id as string;

    await postRestock(admin.cookie, {
      feedStockId: feedAId,
      supplierId: supplier.id,
      quantityKg: 50,
      totalCostKes: 5000,
      restockedAt: '2026-11-01',
    });
    await postRestock(admin.cookie, {
      feedStockId: feedBId,
      quantityKg: 20,
      totalCostKes: 3000,
      restockedAt: '2026-11-02',
    });
    await postUsage(admin.cookie, {
      feedStockId: feedAId,
      houseId: h1.id,
      quantityKg: 30,
      usedAt: '2026-11-02',
    });
    await postUsage(admin.cookie, {
      feedStockId: feedBId,
      houseId: h2.id,
      quantityKg: 5,
      usedAt: '2026-11-03',
    });

    const summaryRes = await request(app)
      .get('/api/feed/summary?from=2026-11-01&to=2026-11-30')
      .set('Cookie', admin.cookie);
    expect(summaryRes.status).toBe(200);
    const summary = summaryRes.body.summary;

    expect(summary.hasData).toBe(true);
    expect(summary.inventory).toMatchObject({
      itemCount: 2,
      totalQuantityKg: 135,
      totalValueKes: 7500,
      lowStockCount: 1,
      outOfStockCount: 0,
    });
    expect(summary.totals).toMatchObject({
      restockedKg: 70,
      restockCostKes: 8000,
      usedKg: 35,
      restockCount: 2,
      usageCount: 2,
    });

    const feedA = summary.byFeed.find(
      (row: { feedStockId: string }) => row.feedStockId === feedAId,
    );
    expect(feedA).toMatchObject({
      name: 'Layer Mash',
      currentQuantityKg: 120,
      status: 'LOW',
      restockedKg: 50,
      restockCostKes: 5000,
      usedKg: 30,
      restockCount: 1,
      usageCount: 1,
    });

    expect(summary.byHouse).toHaveLength(2);
    expect(summary.byHouse[0]).toMatchObject({ code: 'H1', usedKg: 30, usageCount: 1 });
    expect(summary.byHouse[1]).toMatchObject({ code: 'H2', usedKg: 5, usageCount: 1 });

    expect(summary.bySupplier).toHaveLength(2);
    expect(summary.bySupplier[0]).toMatchObject({
      name: 'Feed Co',
      restockedKg: 50,
      restockCostKes: 5000,
      restockCount: 1,
    });
    expect(summary.bySupplier[1]).toMatchObject({
      name: 'No supplier',
      restockedKg: 20,
      restockCostKes: 3000,
    });

    expect(summary.daily).toHaveLength(30);
    const nov1 = summary.daily.find((row: { date: string }) => row.date === '2026-11-01');
    const nov2 = summary.daily.find((row: { date: string }) => row.date === '2026-11-02');
    const nov3 = summary.daily.find((row: { date: string }) => row.date === '2026-11-03');
    expect(nov1).toMatchObject({ restockedKg: 50, usedKg: 0 });
    expect(nov2).toMatchObject({ restockedKg: 20, usedKg: 30, restockCostKes: 3000 });
    expect(nov3).toMatchObject({ restockedKg: 0, usedKg: 5 });

    expect(summary.monthly).toHaveLength(1);
    expect(summary.monthly[0]).toMatchObject({
      month: '2026-11',
      restockedKg: 70,
      restockCostKes: 8000,
      usedKg: 35,
      restockCount: 2,
      usageCount: 2,
    });

    const feedOnly = await request(app)
      .get(`/api/feed/summary?from=2026-11-01&to=2026-11-30&feedStockId=${feedAId}`)
      .set('Cookie', admin.cookie);
    expect(feedOnly.status).toBe(200);
    expect(feedOnly.body.summary.totals).toMatchObject({
      restockedKg: 50,
      restockCostKes: 5000,
      usedKg: 30,
      restockCount: 1,
      usageCount: 1,
    });
    expect(feedOnly.body.summary.byFeed).toHaveLength(1);

    const empty = await request(app)
      .get('/api/feed/summary?from=2026-12-01&to=2026-12-31')
      .set('Cookie', admin.cookie);
    expect(empty.status).toBe(200);
    expect(empty.body.summary.hasData).toBe(false);
    expect(empty.body.summary.daily).toHaveLength(31);
    expect(empty.body.summary.totals.usedKg).toBe(0);

    const invalidRange = await request(app)
      .get('/api/feed/summary?from=2026-12-31&to=2026-12-01')
      .set('Cookie', admin.cookie);
    expect(invalidRange.status).toBe(400);
    expect(invalidRange.body.code).toBe('INVALID_DATE_RANGE');
  });

  it("returns today's feed stock, warnings, consumption, and recent movements", async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const house = await createHouse('H1');

    const lowFeedRes = await createFeed(admin.cookie, {
      name: 'Layer Mash',
      feedType: 'Layers',
      openingQuantityKg: 10,
      reorderLevelKg: 20,
      unitCostKes: 50,
    });
    const outFeedRes = await createFeed(admin.cookie, {
      name: 'Chick Crumbs',
      feedType: 'Chicks',
      openingQuantityKg: 0,
      reorderLevelKg: 5,
      unitCostKes: 80,
    });
    const lowFeedId = lowFeedRes.body.item.id as string;
    expect(outFeedRes.status).toBe(201);

    await postRestock(admin.cookie, {
      feedStockId: lowFeedId,
      quantityKg: 5,
      totalCostKes: 1000,
    });
    await postUsage(admin.cookie, {
      feedStockId: lowFeedId,
      houseId: house.id,
      quantityKg: 2,
    });
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await postUsage(admin.cookie, {
      feedStockId: lowFeedId,
      houseId: house.id,
      quantityKg: 1,
      usedAt: yesterday,
    });

    const todayRes = await request(app).get('/api/feed/today').set('Cookie', admin.cookie);
    expect(todayRes.status).toBe(200);
    const feed = todayRes.body.feed;

    expect(feed.date).toBe(new Date().toISOString().slice(0, 10));
    expect(feed.inventory).toMatchObject({
      itemCount: 2,
      totalQuantityKg: 12,
      lowStockCount: 1,
      outOfStockCount: 1,
    });
    expect(feed.today).toMatchObject({
      restockedKg: 5,
      restockCostKes: 1000,
      usedKg: 2,
      restockCount: 1,
      usageCount: 1,
    });
    expect(feed.yesterdayTotals).toMatchObject({ usedKg: 1, usageCount: 1 });
    expect(feed.lowStock).toHaveLength(2);
    expect(feed.lowStock.map((row: { status: string }) => row.status).sort()).toEqual([
      'LOW',
      'OUT',
    ]);
    expect(feed.recentMovements.length).toBeGreaterThanOrEqual(3);
  });

  it('enforces role authorization for feed reads and writes', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const manager = await createUserWithCookie(Role.MANAGER);
    const worker = await createUserWithCookie(Role.WORKER);
    const dispatcher = await createUserWithCookie(Role.DISPATCHER);
    const customer = await createUserWithCookie(Role.CUSTOMER);
    const driver = await createUserWithCookie(Role.DRIVER);
    const house = await createHouse('H1');

    const unauth = await request(app).get('/api/feed/items');
    expect(unauth.status).toBe(401);

    const customerGet = await request(app).get('/api/feed/items').set('Cookie', customer.cookie);
    expect(customerGet.status).toBe(403);
    const driverGet = await request(app).get('/api/feed/items').set('Cookie', driver.cookie);
    expect(driverGet.status).toBe(403);
    const dispatcherGet = await request(app)
      .get('/api/feed/items')
      .set('Cookie', dispatcher.cookie);
    expect(dispatcherGet.status).toBe(200);

    const workerCreate = await createFeed(worker.cookie, {
      name: 'Layer Mash',
      feedType: 'Layers',
    });
    expect(workerCreate.status).toBe(403);

    const managerCreate = await createFeed(manager.cookie, {
      name: 'Layer Mash',
      feedType: 'Layers',
      openingQuantityKg: 100,
    });
    expect(managerCreate.status).toBe(201);
    const itemId = managerCreate.body.item.id as string;

    const workerRestock = await postRestock(worker.cookie, {
      feedStockId: itemId,
      quantityKg: 10,
      totalCostKes: 1000,
    });
    expect(workerRestock.status).toBe(403);

    const adminRestock = await postRestock(admin.cookie, {
      feedStockId: itemId,
      quantityKg: 10,
      totalCostKes: 1000,
    });
    expect(adminRestock.status).toBe(201);

    const dispatcherUsage = await postUsage(dispatcher.cookie, {
      feedStockId: itemId,
      houseId: house.id,
      quantityKg: 5,
    });
    expect(dispatcherUsage.status).toBe(403);

    const workerUsage = await postUsage(worker.cookie, {
      feedStockId: itemId,
      houseId: house.id,
      quantityKg: 5,
    });
    expect(workerUsage.status).toBe(201);

    const managerUsage = await postUsage(manager.cookie, {
      feedStockId: itemId,
      houseId: house.id,
      quantityKg: 5,
    });
    expect(managerUsage.status).toBe(201);
  });
});
