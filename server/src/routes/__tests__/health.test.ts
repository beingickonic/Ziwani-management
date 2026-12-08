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

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function createUserWithCookie(role: Role) {
  const user = await prisma.user.create({
    data: {
      fullName: `Health ${role}`,
      email: `${role.toLowerCase()}.health@ziwani.test`,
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

async function createHouse(code = 'H1', isActive = true) {
  return prisma.house.create({
    data: {
      code,
      name: `House ${code}`,
      type: HouseType.LAYERS,
      capacity: 2000,
      isActive,
    },
  });
}

async function createFlockRecord(options: {
  batchCode: string;
  houseId?: string | null;
  currentCount?: number;
  status?: FlockStatus;
}) {
  return prisma.flock.create({
    data: {
      batchCode: options.batchCode,
      breed: 'ISA Brown',
      category: FlockCategory.LAYERS,
      dateOfBirth: new Date('2026-06-01'),
      initialCount: options.currentCount ?? 100,
      currentCount: options.currentCount ?? 100,
      status: options.status ?? FlockStatus.ACTIVE,
      houseId: options.houseId ?? null,
    },
  });
}

function createMedicine(cookie: string, body: Record<string, unknown>) {
  return request(app).post('/api/health/medicines').set('Cookie', cookie).send(body);
}

function createVaccination(cookie: string, body: Record<string, unknown>) {
  return request(app).post('/api/health/vaccinations').set('Cookie', cookie).send(body);
}

function createDisease(cookie: string, body: Record<string, unknown>) {
  return request(app).post('/api/health/diseases').set('Cookie', cookie).send(body);
}

beforeAll(async () => {
  expect(process.env.DATABASE_URL).toBe('file:./test.db');
  passwordHash = await bcrypt.hash('HealthTest#2026', 12);
});

beforeEach(async () => {
  await prisma.vaccination.deleteMany();
  await prisma.diseaseRecord.deleteMany();
  await prisma.medicineStock.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.flock.deleteMany();
  await prisma.house.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.vaccination.deleteMany();
  await prisma.diseaseRecord.deleteMany();
  await prisma.medicineStock.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.flock.deleteMany();
  await prisma.house.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('Health management routes (isolated test.db)', () => {
  it('creates and updates medicine inventory with status and expiry filtering', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const expiryDate = addDaysIso(todayIso(), 10);

    const createRes = await createMedicine(admin.cookie, {
      name: 'Amprolium',
      unit: 'ml',
      openingQuantity: 10,
      reorderLevel: 20,
      expiryDate,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.medicine).toMatchObject({
      name: 'Amprolium',
      unit: 'ml',
      quantity: 10,
      reorderLevel: 20,
      status: 'LOW',
      expiryStatus: 'EXPIRING',
    });
    const medicineId = createRes.body.medicine.id as string;

    const duplicate = await createMedicine(admin.cookie, {
      name: 'Amprolium',
      unit: 'ml',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('DUPLICATE_MEDICINE_ITEM');

    const filtered = await request(app)
      .get('/api/health/medicines?search=Amp&status=LOW&expiry=EXPIRING')
      .set('Cookie', admin.cookie);
    expect(filtered.status).toBe(200);
    expect(filtered.body.medicines).toHaveLength(1);
    expect(filtered.body.medicines[0].id).toBe(medicineId);

    const updateRes = await request(app)
      .patch(`/api/health/medicines/${medicineId}`)
      .set('Cookie', admin.cookie)
      .send({
        unit: 'litre',
        quantity: 50,
        reorderLevel: 20,
        expiryDate: null,
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.medicine).toMatchObject({
      unit: 'litre',
      quantity: 50,
      status: 'OK',
      expiryStatus: 'NONE',
      expiryDate: null,
    });

    const invalid = await request(app)
      .patch(`/api/health/medicines/${medicineId}`)
      .set('Cookie', admin.cookie)
      .send({ quantity: -1 });
    expect(invalid.status).toBe(400);
    expect(invalid.body.code).toBe('VALIDATION');
  });

  it('schedules vaccinations, derives the house, detects overdue, and completes records', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const house = await createHouse();
    const flock = await createFlockRecord({ batchCode: 'BATCH-1', houseId: house.id });
    const today = todayIso();

    const createRes = await createVaccination(admin.cookie, {
      flockId: flock.id,
      vaccineName: 'Newcastle',
      scheduledDate: addDaysIso(today, -1),
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.vaccination).toMatchObject({
      flockId: flock.id,
      houseId: house.id,
      vaccineName: 'Newcastle',
      status: 'OVERDUE',
    });
    const vaccinationId = createRes.body.vaccination.id as string;

    const overdue = await request(app)
      .get('/api/health/vaccinations?status=OVERDUE')
      .set('Cookie', admin.cookie);
    expect(overdue.status).toBe(200);
    expect(overdue.body.items).toHaveLength(1);
    expect(overdue.body.items[0].id).toBe(vaccinationId);

    const completeRes = await request(app)
      .post(`/api/health/vaccinations/${vaccinationId}/complete`)
      .set('Cookie', admin.cookie)
      .send({ administeredAt: today, notes: 'Completed in house.' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.vaccination).toMatchObject({
      status: 'COMPLETED',
      notes: 'Completed in house.',
    });
    expect(completeRes.body.vaccination.administeredAt).toContain(today);
    expect(completeRes.body.vaccination.recordedBy.id).toBe(admin.user.id);

    const completeAgain = await request(app)
      .post(`/api/health/vaccinations/${vaccinationId}/complete`)
      .set('Cookie', admin.cookie)
      .send({ administeredAt: today });
    expect(completeAgain.status).toBe(400);
    expect(completeAgain.body.code).toBe('VACCINATION_ALREADY_COMPLETED');

    const notesOnly = await request(app)
      .patch(`/api/health/vaccinations/${vaccinationId}`)
      .set('Cookie', admin.cookie)
      .send({ notes: 'Corrected completion note.' });
    expect(notesOnly.status).toBe(200);
    expect(notesOnly.body.vaccination.notes).toBe('Corrected completion note.');

    const editCompleted = await request(app)
      .patch(`/api/health/vaccinations/${vaccinationId}`)
      .set('Cookie', admin.cookie)
      .send({ vaccineName: 'Changed' });
    expect(editCompleted.status).toBe(400);
    expect(editCompleted.body.code).toBe('VACCINATION_COMPLETED');

    const completed = await request(app)
      .get('/api/health/vaccinations?status=COMPLETED')
      .set('Cookie', admin.cookie);
    expect(completed.status).toBe(200);
    expect(completed.body.items).toHaveLength(1);
    expect(completed.body.items[0].id).toBe(vaccinationId);
  });

  it('reschedules and skips vaccinations and blocks completing skipped records', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const house = await createHouse();
    const flock = await createFlockRecord({ batchCode: 'BATCH-2', houseId: house.id });
    const today = todayIso();

    const createRes = await createVaccination(admin.cookie, {
      flockId: flock.id,
      vaccineName: 'Gumboro',
      scheduledDate: addDaysIso(today, 3),
    });
    expect(createRes.status).toBe(201);
    const vaccinationId = createRes.body.vaccination.id as string;

    const skipRes = await request(app)
      .patch(`/api/health/vaccinations/${vaccinationId}`)
      .set('Cookie', admin.cookie)
      .send({
        vaccineName: 'Gumboro Booster',
        scheduledDate: addDaysIso(today, 5),
        status: 'SKIPPED',
        notes: 'Vet advised to skip.',
      });
    expect(skipRes.status).toBe(200);
    expect(skipRes.body.vaccination).toMatchObject({
      vaccineName: 'Gumboro Booster',
      status: 'SKIPPED',
    });

    const completeSkipped = await request(app)
      .post(`/api/health/vaccinations/${vaccinationId}/complete`)
      .set('Cookie', admin.cookie)
      .send({ administeredAt: today });
    expect(completeSkipped.status).toBe(400);
    expect(completeSkipped.body.code).toBe('VACCINATION_SKIPPED');

    const reopen = await request(app)
      .patch(`/api/health/vaccinations/${vaccinationId}`)
      .set('Cookie', admin.cookie)
      .send({
        scheduledDate: addDaysIso(today, 1),
        status: 'UPCOMING',
      });
    expect(reopen.status).toBe(200);
    expect(reopen.body.vaccination.status).toBe('UPCOMING');

    const upcoming = await request(app)
      .get('/api/health/vaccinations?status=UPCOMING')
      .set('Cookie', admin.cookie);
    expect(upcoming.status).toBe(200);
    expect(upcoming.body.items).toHaveLength(1);
    expect(upcoming.body.items[0].id).toBe(vaccinationId);
  });

  it('validates vaccination flock, medicine, and role permissions', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const manager = await createUserWithCookie(Role.MANAGER);
    const worker = await createUserWithCookie(Role.WORKER);
    const dispatcher = await createUserWithCookie(Role.DISPATCHER);
    const customer = await createUserWithCookie(Role.CUSTOMER);
    const driver = await createUserWithCookie(Role.DRIVER);
    const house = await createHouse();
    const activeFlock = await createFlockRecord({ batchCode: 'BATCH-3', houseId: house.id });
    const inactiveFlock = await createFlockRecord({
      batchCode: 'BATCH-4',
      houseId: house.id,
      status: FlockStatus.COMPLETED,
    });

    const unauth = await request(app).get('/api/health/medicines');
    expect(unauth.status).toBe(401);

    const customerGet = await request(app)
      .get('/api/health/medicines')
      .set('Cookie', customer.cookie);
    expect(customerGet.status).toBe(403);
    const driverGet = await request(app)
      .get('/api/health/medicines')
      .set('Cookie', driver.cookie);
    expect(driverGet.status).toBe(403);
    const dispatcherGet = await request(app)
      .get('/api/health/medicines')
      .set('Cookie', dispatcher.cookie);
    expect(dispatcherGet.status).toBe(200);

    const workerMedicine = await createMedicine(worker.cookie, {
      name: 'Oxytetracycline',
      unit: 'g',
    });
    expect(workerMedicine.status).toBe(403);

    const managerMedicine = await createMedicine(manager.cookie, {
      name: 'Oxytetracycline',
      unit: 'g',
      openingQuantity: 100,
    });
    expect(managerMedicine.status).toBe(201);

    const dispatcherVaccination = await createVaccination(dispatcher.cookie, {
      flockId: activeFlock.id,
      vaccineName: 'Fowl Pox',
      scheduledDate: todayIso(),
    });
    expect(dispatcherVaccination.status).toBe(403);

    const workerVaccination = await createVaccination(worker.cookie, {
      flockId: activeFlock.id,
      vaccineName: 'Fowl Pox',
      scheduledDate: todayIso(),
    });
    expect(workerVaccination.status).toBe(201);

    const missingFlock = await createVaccination(admin.cookie, {
      flockId: 'missing-flock',
      vaccineName: 'Fowl Pox',
      scheduledDate: todayIso(),
    });
    expect(missingFlock.status).toBe(404);
    expect(missingFlock.body.code).toBe('FLOCK_NOT_FOUND');

    const inactive = await createVaccination(admin.cookie, {
      flockId: inactiveFlock.id,
      vaccineName: 'Fowl Pox',
      scheduledDate: todayIso(),
    });
    expect(inactive.status).toBe(400);
    expect(inactive.body.code).toBe('FLOCK_NOT_ACTIVE');

    const missingMedicine = await createVaccination(admin.cookie, {
      flockId: activeFlock.id,
      medicineId: 'missing-medicine',
      vaccineName: 'Fowl Pox',
      scheduledDate: todayIso(),
    });
    expect(missingMedicine.status).toBe(404);
    expect(missingMedicine.body.code).toBe('MEDICINE_NOT_FOUND');
  });

  it('creates and updates disease records with population and medicine validation', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const house = await createHouse();
    const flock = await createFlockRecord({
      batchCode: 'BATCH-5',
      houseId: house.id,
      currentCount: 100,
    });
    const medicine = await createMedicine(admin.cookie, {
      name: 'Tylosin',
      unit: 'g',
      openingQuantity: 20,
    });
    const medicineId = medicine.body.medicine.id as string;
    const today = todayIso();

    const createRes = await createDisease(admin.cookie, {
      flockId: flock.id,
      medicineId,
      diagnosis: 'Respiratory infection',
      affectedCount: 20,
      treatmentNotes: 'Isolate affected birds.',
      recordedAt: today,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.disease).toMatchObject({
      flockId: flock.id,
      diagnosis: 'Respiratory infection',
      affectedCount: 20,
      medicineId,
    });
    const diseaseId = createRes.body.disease.id as string;

    const filtered = await request(app)
      .get(`/api/health/diseases?search=Respiratory&houseId=${house.id}`)
      .set('Cookie', admin.cookie);
    expect(filtered.status).toBe(200);
    expect(filtered.body.items).toHaveLength(1);
    expect(filtered.body.items[0].id).toBe(diseaseId);

    const updateRes = await request(app)
      .patch(`/api/health/diseases/${diseaseId}`)
      .set('Cookie', admin.cookie)
      .send({
        affectedCount: 30,
        treatmentNotes: 'Updated treatment plan.',
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.disease).toMatchObject({
      affectedCount: 30,
      treatmentNotes: 'Updated treatment plan.',
    });

    const tooMany = await request(app)
      .patch(`/api/health/diseases/${diseaseId}`)
      .set('Cookie', admin.cookie)
      .send({ affectedCount: 200 });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.code).toBe('AFFECTED_COUNT_EXCEEDS_POPULATION');

    const missingMedicine = await request(app)
      .patch(`/api/health/diseases/${diseaseId}`)
      .set('Cookie', admin.cookie)
      .send({ medicineId: 'missing-medicine' });
    expect(missingMedicine.status).toBe(404);
    expect(missingMedicine.body.code).toBe('MEDICINE_NOT_FOUND');
  });

  it('summarizes health inventory, vaccination work, disease records, and today alerts', async () => {
    const admin = await createUserWithCookie(Role.ADMIN);
    const house = await createHouse();
    const flock = await createFlockRecord({
      batchCode: 'BATCH-6',
      houseId: house.id,
      currentCount: 100,
    });
    const today = todayIso();
    const tomorrow = addDaysIso(today, 1);
    const yesterday = addDaysIso(today, -1);

    await createMedicine(admin.cookie, {
      name: 'Low Med',
      unit: 'ml',
      openingQuantity: 5,
      reorderLevel: 10,
    });
    await createMedicine(admin.cookie, {
      name: 'Out Med',
      unit: 'ml',
      openingQuantity: 0,
      reorderLevel: 5,
    });
    await createMedicine(admin.cookie, {
      name: 'Expiring Med',
      unit: 'g',
      openingQuantity: 50,
      expiryDate: addDaysIso(today, 10),
    });
    await createMedicine(admin.cookie, {
      name: 'Expired Med',
      unit: 'g',
      openingQuantity: 50,
      expiryDate: yesterday,
    });

    await createVaccination(admin.cookie, {
      flockId: flock.id,
      vaccineName: 'Due Today',
      scheduledDate: today,
    });
    await createVaccination(admin.cookie, {
      flockId: flock.id,
      vaccineName: 'Overdue',
      scheduledDate: yesterday,
    });
    await createVaccination(admin.cookie, {
      flockId: flock.id,
      vaccineName: 'Upcoming',
      scheduledDate: addDaysIso(today, 3),
    });
    const completedRes = await createVaccination(admin.cookie, {
      flockId: flock.id,
      vaccineName: 'Completed',
      scheduledDate: yesterday,
    });
    await request(app)
      .post(`/api/health/vaccinations/${completedRes.body.vaccination.id}/complete`)
      .set('Cookie', admin.cookie)
      .send({ administeredAt: today });
    const skippedRes = await createVaccination(admin.cookie, {
      flockId: flock.id,
      vaccineName: 'Skipped',
      scheduledDate: today,
    });
    await request(app)
      .patch(`/api/health/vaccinations/${skippedRes.body.vaccination.id}`)
      .set('Cookie', admin.cookie)
      .send({ status: 'SKIPPED' });

    await createDisease(admin.cookie, {
      flockId: flock.id,
      diagnosis: 'Coccidiosis',
      affectedCount: 5,
      recordedAt: today,
    });
    await createDisease(admin.cookie, {
      flockId: flock.id,
      diagnosis: 'Old case',
      affectedCount: 3,
      recordedAt: yesterday,
    });

    const summaryRes = await request(app)
      .get(`/api/health/summary?from=${today}&to=${today}`)
      .set('Cookie', admin.cookie);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.summary.inventory).toMatchObject({
      itemCount: 4,
      lowStockCount: 1,
      outOfStockCount: 1,
      expiringSoonCount: 1,
      expiredCount: 1,
    });
    expect(summaryRes.body.summary.vaccinations).toMatchObject({
      dueTodayCount: 1,
      overdueCount: 1,
      upcomingCount: 1,
      completedCount: 1,
      skippedCount: 1,
    });
    expect(summaryRes.body.summary.diseases).toMatchObject({
      recordCount: 1,
      affectedCount: 5,
    });
    expect(summaryRes.body.summary.diseases.byHouse[0]).toMatchObject({
      code: 'H1',
      recordCount: 1,
      affectedCount: 5,
    });
    expect(summaryRes.body.summary.diseases.topDiagnoses[0]).toMatchObject({
      diagnosis: 'Coccidiosis',
      recordCount: 1,
      affectedCount: 5,
    });
    expect(summaryRes.body.summary.nextVaccinations.length).toBeGreaterThanOrEqual(3);

    const todayRes = await request(app)
      .get('/api/health/today')
      .set('Cookie', admin.cookie);
    expect(todayRes.status).toBe(200);
    const health = todayRes.body.health;
    expect(health.date).toBe(today);
    expect(health.dueToday).toHaveLength(1);
    expect(health.overdue).toHaveLength(1);
    expect(health.upcoming).toHaveLength(1);
    expect(health.inventory).toMatchObject({
      itemCount: 4,
      lowStockCount: 1,
      outOfStockCount: 1,
      expiringSoonCount: 1,
      expiredCount: 1,
    });
    expect(health.medicineWarnings.lowStock).toHaveLength(2);
    expect(health.medicineWarnings.expiring).toHaveLength(2);
    expect(health.diseasesToday).toMatchObject({
      recordCount: 1,
      affectedCount: 5,
    });
    expect(health.houses).toHaveLength(1);
    expect(health.houses[0]).toMatchObject({
      houseId: house.id,
      houseCode: 'H1',
      status: 'overdue',
      flockBatchCode: 'BATCH-6',
    });

    const emptySummary = await request(app)
      .get(`/api/health/summary?from=${tomorrow}&to=${tomorrow}`)
      .set('Cookie', admin.cookie);
    expect(emptySummary.status).toBe(200);
    expect(emptySummary.body.summary.diseases.recordCount).toBe(0);

    const badRange = await request(app)
      .get(`/api/health/summary?from=${today}&to=${yesterday}`)
      .set('Cookie', admin.cookie);
    expect(badRange.status).toBe(400);
    expect(badRange.body.code).toBe('INVALID_DATE_RANGE');
  });
});
