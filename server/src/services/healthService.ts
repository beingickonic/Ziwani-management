import { FlockStatus, Prisma, VaccinationStatus } from '@prisma/client';
import { recordAuditLog } from '../lib/audit.js';
import { AppError } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_SUMMARY_DAYS = 366;
const EXPIRY_WINDOW_DAYS = 30;
const EPSILON = 0.0005;

export type MedicineStockStatus = 'OUT' | 'LOW' | 'OK';
export type MedicineExpiryStatus = 'NONE' | 'OK' | 'EXPIRING' | 'EXPIRED';

export interface ListMedicinesFilters {
  search?: string;
  status?: MedicineStockStatus;
  expiry?: Exclude<MedicineExpiryStatus, 'NONE' | 'OK'>;
}

export interface CreateMedicineInput {
  name: string;
  unit: string;
  openingQuantity?: number;
  reorderLevel?: number;
  expiryDate?: string | null;
}

export interface UpdateMedicineInput {
  name?: string;
  unit?: string;
  quantity?: number;
  reorderLevel?: number;
  expiryDate?: string | null;
}

export interface ListVaccinationsFilters {
  search?: string;
  status?: VaccinationStatus;
  flockId?: string;
  houseId?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface CreateVaccinationInput {
  flockId: string;
  medicineId?: string | null;
  vaccineName: string;
  scheduledDate: string;
  notes?: string;
}

export interface UpdateVaccinationInput {
  vaccineName?: string;
  scheduledDate?: string;
  medicineId?: string | null;
  notes?: string | null;
  status?: Extract<VaccinationStatus, 'UPCOMING' | 'SKIPPED'>;
}

export interface CompleteVaccinationInput {
  administeredAt?: string;
  notes?: string;
}

export interface ListDiseasesFilters {
  search?: string;
  flockId?: string;
  houseId?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface CreateDiseaseInput {
  flockId: string;
  medicineId?: string | null;
  diagnosis: string;
  affectedCount: number;
  treatmentNotes?: string;
  recordedAt?: string;
}

export interface UpdateDiseaseInput {
  medicineId?: string | null;
  diagnosis?: string;
  affectedCount?: number;
  treatmentNotes?: string | null;
  recordedAt?: string;
}

export interface HealthSummaryQuery {
  from?: string;
  to?: string;
}

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseDateOnly(value: string, field = 'date'): Date {
  const match = DATE_ONLY_REGEX.exec(value);
  if (!match) {
    throw new AppError(400, 'INVALID_DATE', `${field} must use the YYYY-MM-DD format.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(parsed.getTime()) || toIsoDate(parsed) !== value) {
    throw new AppError(400, 'INVALID_DATE', `${field} is not a valid calendar date.`);
  }
  return parsed;
}

function roundQuantity(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function medicineStatus(quantity: number, reorderLevel: number): MedicineStockStatus {
  if (quantity <= EPSILON) return 'OUT';
  if (reorderLevel > 0 && quantity <= reorderLevel) return 'LOW';
  return 'OK';
}

function medicineExpiryStatus(
  expiryDate: Date | null,
  today: Date,
): MedicineExpiryStatus {
  if (!expiryDate) return 'NONE';
  if (expiryDate.getTime() < today.getTime()) return 'EXPIRED';
  if (expiryDate.getTime() <= addUtcDays(today, EXPIRY_WINDOW_DAYS).getTime()) {
    return 'EXPIRING';
  }
  return 'OK';
}

function effectiveVaccinationStatus(
  status: VaccinationStatus,
  scheduledDate: Date,
  today: Date,
): VaccinationStatus {
  if (status === VaccinationStatus.COMPLETED || status === VaccinationStatus.SKIPPED) {
    return status;
  }
  return scheduledDate.getTime() < today.getTime()
    ? VaccinationStatus.OVERDUE
    : VaccinationStatus.UPCOMING;
}

function decorateMedicine(
  stock: {
    id: string;
    name: string;
    unit: string;
    quantity: number;
    reorderLevel: number;
    expiryDate: Date | null;
    createdAt: Date;
    updatedAt: Date;
  },
  today: Date,
) {
  return {
    ...stock,
    status: medicineStatus(stock.quantity, stock.reorderLevel),
    expiryStatus: medicineExpiryStatus(stock.expiryDate, today),
  };
}

async function assertMedicineExists(
  tx: Prisma.TransactionClient,
  medicineId: string | null | undefined,
) {
  if (!medicineId) return;
  const medicine = await tx.medicineStock.findUnique({
    where: { id: medicineId },
    select: { id: true, name: true },
  });
  if (!medicine) {
    throw new AppError(404, 'MEDICINE_NOT_FOUND', 'Selected medicine does not exist.');
  }
}

async function getActiveFlock(
  tx: Prisma.TransactionClient,
  flockId: string,
) {
  const flock = await tx.flock.findUnique({
    where: { id: flockId },
    select: {
      id: true,
      batchCode: true,
      currentCount: true,
      status: true,
      houseId: true,
      house: { select: { id: true, code: true, name: true } },
    },
  });
  if (!flock) {
    throw new AppError(404, 'FLOCK_NOT_FOUND', 'Flock not found.');
  }
  if (flock.status !== FlockStatus.ACTIVE) {
    throw new AppError(400, 'FLOCK_NOT_ACTIVE', 'Health records require an active flock.');
  }
  return flock;
}

export async function listMedicines(filters: ListMedicinesFilters = {}) {
  const today = startOfUtcDay(new Date());
  const search = filters.search?.trim();

  const stocks = await prisma.medicineStock.findMany({
    where: {
      OR: search
        ? [{ name: { contains: search } }, { unit: { contains: search } }]
        : undefined,
    },
    orderBy: { name: 'asc' },
  });

  return stocks
    .map((stock) => decorateMedicine(stock, today))
    .filter((stock) => (filters.status ? stock.status === filters.status : true))
    .filter((stock) => (filters.expiry ? stock.expiryStatus === filters.expiry : true));
}

export async function createMedicine(input: CreateMedicineInput, actorId: string) {
  const name = input.name.trim();
  const unit = input.unit.trim();
  const expiryDate = input.expiryDate
    ? parseDateOnly(input.expiryDate, 'expiryDate')
    : null;
  const quantity = roundQuantity(input.openingQuantity ?? 0);

  if (!name || !unit) {
    throw new AppError(400, 'VALIDATION', 'Medicine name and unit are required.');
  }
  if (!Number.isFinite(quantity) || quantity < 0) {
    throw new AppError(400, 'INVALID_QUANTITY', 'Medicine quantity cannot be negative.');
  }

  const existing = await prisma.medicineStock.findUnique({ where: { name } });
  if (existing) {
    throw new AppError(409, 'DUPLICATE_MEDICINE_ITEM', `Medicine ${name} already exists.`);
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const stock = await tx.medicineStock.create({
        data: {
          name,
          unit,
          quantity,
          reorderLevel: roundQuantity(input.reorderLevel ?? 0),
          expiryDate,
        },
      });

      await recordAuditLog(tx, {
        actorId,
        action: 'MEDICINE_ITEM_CREATED',
        entityType: 'MedicineStock',
        entityId: stock.id,
        details: {
          name: stock.name,
          unit: stock.unit,
          openingQuantity: stock.quantity,
          reorderLevel: stock.reorderLevel,
          expiryDate: stock.expiryDate ? toIsoDate(stock.expiryDate) : null,
        },
      });

      return decorateMedicine(stock, startOfUtcDay(new Date()));
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, 'DUPLICATE_MEDICINE_ITEM', `Medicine ${name} already exists.`);
    }
    throw error;
  }
}

export async function updateMedicine(
  id: string,
  input: UpdateMedicineInput,
  actorId: string,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.medicineStock.findUnique({ where: { id } });
      if (!existing) {
        throw new AppError(404, 'MEDICINE_ITEM_NOT_FOUND', 'Medicine item not found.');
      }

      const nextName = input.name !== undefined ? input.name.trim() : existing.name;
      const nextUnit = input.unit !== undefined ? input.unit.trim() : existing.unit;
      const nextQuantity =
        input.quantity !== undefined ? roundQuantity(input.quantity) : existing.quantity;
      const nextReorderLevel =
        input.reorderLevel !== undefined
          ? roundQuantity(input.reorderLevel)
          : existing.reorderLevel;
      const nextExpiryDate =
        input.expiryDate === undefined
          ? existing.expiryDate
          : input.expiryDate === null
            ? null
            : parseDateOnly(input.expiryDate, 'expiryDate');

      if (!nextName || !nextUnit) {
        throw new AppError(400, 'VALIDATION', 'Medicine name and unit are required.');
      }
      if (!Number.isFinite(nextQuantity) || nextQuantity < 0) {
        throw new AppError(400, 'INVALID_QUANTITY', 'Medicine quantity cannot be negative.');
      }
      if (!Number.isFinite(nextReorderLevel) || nextReorderLevel < 0) {
        throw new AppError(400, 'INVALID_REORDER_LEVEL', 'Reorder level cannot be negative.');
      }

      if (nextName !== existing.name) {
        const duplicate = await tx.medicineStock.findUnique({ where: { name: nextName } });
        if (duplicate) {
          throw new AppError(
            409,
            'DUPLICATE_MEDICINE_ITEM',
            `Medicine ${nextName} already exists.`,
          );
        }
      }

      const updated = await tx.medicineStock.update({
        where: { id },
        data: {
          name: nextName,
          unit: nextUnit,
          quantity: nextQuantity,
          reorderLevel: nextReorderLevel,
          expiryDate: nextExpiryDate,
        },
      });

      const changes: Record<string, { from: unknown; to: unknown }> = {};
      if (updated.name !== existing.name) changes.name = { from: existing.name, to: updated.name };
      if (updated.unit !== existing.unit) changes.unit = { from: existing.unit, to: updated.unit };
      if (updated.quantity !== existing.quantity) {
        changes.quantity = { from: existing.quantity, to: updated.quantity };
      }
      if (updated.reorderLevel !== existing.reorderLevel) {
        changes.reorderLevel = { from: existing.reorderLevel, to: updated.reorderLevel };
      }
      const existingExpiry = existing.expiryDate ? toIsoDate(existing.expiryDate) : null;
      const updatedExpiry = updated.expiryDate ? toIsoDate(updated.expiryDate) : null;
      if (existingExpiry !== updatedExpiry) {
        changes.expiryDate = { from: existingExpiry, to: updatedExpiry };
      }

      await recordAuditLog(tx, {
        actorId,
        action: 'MEDICINE_ITEM_UPDATED',
        entityType: 'MedicineStock',
        entityId: updated.id,
        details: { name: updated.name, changes },
      });

      return decorateMedicine(updated, startOfUtcDay(new Date()));
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(
        409,
        'DUPLICATE_MEDICINE_ITEM',
        'A medicine item with that name already exists.',
      );
    }
    throw error;
  }
}

export async function listVaccinations(filters: ListVaccinationsFilters = {}) {
  const today = startOfUtcDay(new Date());
  const page = filters.page && filters.page > 0 ? filters.page : 1;
  const pageSize =
    filters.pageSize && filters.pageSize > 0 ? Math.min(filters.pageSize, 100) : 20;
  const from = filters.from ? parseDateOnly(filters.from, 'from') : undefined;
  const to = filters.to ? parseDateOnly(filters.to, 'to') : undefined;

  if (from && to && from > to) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'The start date must be on or before the end date.');
  }

  const search = filters.search?.trim();
  const where: Prisma.VaccinationWhereInput = {
    flockId: filters.flockId || undefined,
    houseId: filters.houseId || undefined,
    scheduledDate:
      from || to
        ? {
            gte: from,
            lt: to ? addUtcDays(to, 1) : undefined,
          }
        : undefined,
    OR: search
      ? [
          { vaccineName: { contains: search } },
          { flock: { is: { batchCode: { contains: search } } } },
          { medicine: { is: { name: { contains: search } } } },
        ]
      : undefined,
  };

  if (filters.status === VaccinationStatus.OVERDUE) {
    where.AND = [
      { status: { in: [VaccinationStatus.UPCOMING, VaccinationStatus.OVERDUE] } },
      { scheduledDate: { lt: today } },
    ];
  } else if (filters.status === VaccinationStatus.UPCOMING) {
    where.AND = [
      { status: VaccinationStatus.UPCOMING },
      { scheduledDate: { gte: today } },
    ];
  } else if (filters.status) {
    where.status = filters.status;
  }

  const [total, records] = await Promise.all([
    prisma.vaccination.count({ where }),
    prisma.vaccination.findMany({
      where,
      orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        flock: {
          select: {
            id: true,
            batchCode: true,
            breed: true,
            status: true,
            houseId: true,
            house: { select: { id: true, code: true, name: true } },
          },
        },
        house: { select: { id: true, code: true, name: true } },
        medicine: { select: { id: true, name: true, unit: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
    }),
  ]);

  return {
    items: records.map((record) => ({
      ...record,
      status: effectiveVaccinationStatus(record.status, record.scheduledDate, today),
    })),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function createVaccination(input: CreateVaccinationInput, actorId: string) {
  const vaccineName = input.vaccineName.trim();
  const scheduledDate = parseDateOnly(input.scheduledDate, 'scheduledDate');
  const medicineId = input.medicineId || null;

  if (!vaccineName) {
    throw new AppError(400, 'VALIDATION', 'Vaccine name is required.');
  }

  return prisma.$transaction(async (tx) => {
    const flock = await getActiveFlock(tx, input.flockId);
    await assertMedicineExists(tx, medicineId);

    const record = await tx.vaccination.create({
      data: {
        flockId: flock.id,
        houseId: flock.houseId,
        medicineId,
        vaccineName,
        scheduledDate,
        status: VaccinationStatus.UPCOMING,
        notes: input.notes?.trim() || null,
        recordedById: actorId,
      },
      include: {
        flock: {
          select: {
            id: true,
            batchCode: true,
            breed: true,
            status: true,
            houseId: true,
            house: { select: { id: true, code: true, name: true } },
          },
        },
        house: { select: { id: true, code: true, name: true } },
        medicine: { select: { id: true, name: true, unit: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
    });

    await recordAuditLog(tx, {
      actorId,
      action: 'VACCINATION_SCHEDULED',
      entityType: 'Vaccination',
      entityId: record.id,
      details: {
        flockId: record.flockId,
        flockBatchCode: flock.batchCode,
        houseId: record.houseId,
        medicineId: record.medicineId,
        vaccineName: record.vaccineName,
        scheduledDate: toIsoDate(record.scheduledDate),
      },
    });

    return {
      ...record,
      status: effectiveVaccinationStatus(
        record.status,
        record.scheduledDate,
        startOfUtcDay(new Date()),
      ),
    };
  });
}

export async function updateVaccination(
  id: string,
  input: UpdateVaccinationInput,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.vaccination.findUnique({
      where: { id },
      include: {
        flock: { select: { id: true, batchCode: true, houseId: true } },
      },
    });
    if (!existing) {
      throw new AppError(404, 'VACCINATION_NOT_FOUND', 'Vaccination not found.');
    }

    if (existing.status === VaccinationStatus.COMPLETED) {
      const onlyNotes = input.notes !== undefined && Object.keys(input).length === 1;
      if (!onlyNotes) {
        throw new AppError(
          400,
          'VACCINATION_COMPLETED',
          'Completed vaccinations can only have their notes updated.',
        );
      }
    }

    const nextVaccineName =
      input.vaccineName !== undefined ? input.vaccineName.trim() : existing.vaccineName;
    const nextScheduledDate =
      input.scheduledDate !== undefined
        ? parseDateOnly(input.scheduledDate, 'scheduledDate')
        : existing.scheduledDate;
    const nextMedicineId =
      input.medicineId !== undefined ? input.medicineId || null : existing.medicineId;
    const nextStatus = input.status ?? existing.status;

    if (!nextVaccineName) {
      throw new AppError(400, 'VALIDATION', 'Vaccine name is required.');
    }

    await assertMedicineExists(tx, nextMedicineId);

    const updated = await tx.vaccination.update({
      where: { id },
      data: {
        vaccineName: nextVaccineName,
        scheduledDate: nextScheduledDate,
        medicineId: nextMedicineId,
        notes: input.notes !== undefined ? input.notes?.trim() || null : existing.notes,
        status: nextStatus,
      },
      include: {
        flock: {
          select: {
            id: true,
            batchCode: true,
            breed: true,
            status: true,
            houseId: true,
            house: { select: { id: true, code: true, name: true } },
          },
        },
        house: { select: { id: true, code: true, name: true } },
        medicine: { select: { id: true, name: true, unit: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
    });

    await recordAuditLog(tx, {
      actorId,
      action: 'VACCINATION_UPDATED',
      entityType: 'Vaccination',
      entityId: updated.id,
      details: {
        flockId: updated.flockId,
        flockBatchCode: existing.flock.batchCode,
        vaccineName: updated.vaccineName,
        scheduledDate: toIsoDate(updated.scheduledDate),
        status: updated.status,
      },
    });

    return {
      ...updated,
      status: effectiveVaccinationStatus(
        updated.status,
        updated.scheduledDate,
        startOfUtcDay(new Date()),
      ),
    };
  });
}

export async function completeVaccination(
  id: string,
  input: CompleteVaccinationInput,
  actorId: string,
) {
  const administeredAt = input.administeredAt
    ? parseDateOnly(input.administeredAt, 'administeredAt')
    : new Date();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.vaccination.findUnique({
      where: { id },
      include: {
        flock: { select: { id: true, batchCode: true } },
      },
    });
    if (!existing) {
      throw new AppError(404, 'VACCINATION_NOT_FOUND', 'Vaccination not found.');
    }
    if (existing.status === VaccinationStatus.COMPLETED) {
      throw new AppError(
        400,
        'VACCINATION_ALREADY_COMPLETED',
        'This vaccination has already been completed.',
      );
    }
    if (existing.status === VaccinationStatus.SKIPPED) {
      throw new AppError(
        400,
        'VACCINATION_SKIPPED',
        'Skipped vaccinations cannot be completed. Reopen the schedule first.',
      );
    }

    const updated = await tx.vaccination.update({
      where: { id },
      data: {
        status: VaccinationStatus.COMPLETED,
        administeredAt,
        recordedById: actorId,
        notes: input.notes !== undefined ? input.notes?.trim() || null : existing.notes,
      },
      include: {
        flock: {
          select: {
            id: true,
            batchCode: true,
            breed: true,
            status: true,
            houseId: true,
            house: { select: { id: true, code: true, name: true } },
          },
        },
        house: { select: { id: true, code: true, name: true } },
        medicine: { select: { id: true, name: true, unit: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
    });

    await recordAuditLog(tx, {
      actorId,
      action: 'VACCINATION_COMPLETED',
      entityType: 'Vaccination',
      entityId: updated.id,
      details: {
        flockId: updated.flockId,
        flockBatchCode: existing.flock.batchCode,
        vaccineName: updated.vaccineName,
        scheduledDate: toIsoDate(updated.scheduledDate),
        administeredAt: toIsoDate(administeredAt),
      },
    });

    return {
      ...updated,
      status: VaccinationStatus.COMPLETED,
    };
  });
}

export async function listDiseases(filters: ListDiseasesFilters = {}) {
  const page = filters.page && filters.page > 0 ? filters.page : 1;
  const pageSize =
    filters.pageSize && filters.pageSize > 0 ? Math.min(filters.pageSize, 100) : 20;
  const from = filters.from ? parseDateOnly(filters.from, 'from') : undefined;
  const to = filters.to ? parseDateOnly(filters.to, 'to') : undefined;

  if (from && to && from > to) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'The start date must be on or before the end date.');
  }

  const search = filters.search?.trim();
  const where: Prisma.DiseaseRecordWhereInput = {
    flockId: filters.flockId || undefined,
    recordedAt:
      from || to
        ? {
            gte: from,
            lt: to ? addUtcDays(to, 1) : undefined,
          }
        : undefined,
    flock: filters.houseId ? { is: { houseId: filters.houseId } } : undefined,
    OR: search
      ? [
          { diagnosis: { contains: search } },
          { treatmentNotes: { contains: search } },
          { flock: { is: { batchCode: { contains: search } } } },
          { medicine: { is: { name: { contains: search } } } },
        ]
      : undefined,
  };

  const [total, records] = await Promise.all([
    prisma.diseaseRecord.count({ where }),
    prisma.diseaseRecord.findMany({
      where,
      orderBy: [{ recordedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        flock: {
          select: {
            id: true,
            batchCode: true,
            breed: true,
            status: true,
            houseId: true,
            house: { select: { id: true, code: true, name: true } },
          },
        },
        medicine: { select: { id: true, name: true, unit: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
    }),
  ]);

  return {
    items: records,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function createDisease(input: CreateDiseaseInput, actorId: string) {
  const diagnosis = input.diagnosis.trim();
  const recordedAt = input.recordedAt
    ? parseDateOnly(input.recordedAt, 'recordedAt')
    : new Date();
  const medicineId = input.medicineId || null;

  if (!diagnosis) {
    throw new AppError(400, 'VALIDATION', 'Diagnosis is required.');
  }

  return prisma.$transaction(async (tx) => {
    const flock = await getActiveFlock(tx, input.flockId);
    if (input.affectedCount > flock.currentCount) {
      throw new AppError(
        400,
        'AFFECTED_COUNT_EXCEEDS_POPULATION',
        `Cannot record ${input.affectedCount} affected birds when only ${flock.currentCount} remain.`,
      );
    }
    await assertMedicineExists(tx, medicineId);

    const record = await tx.diseaseRecord.create({
      data: {
        flockId: flock.id,
        medicineId,
        diagnosis,
        affectedCount: input.affectedCount,
        treatmentNotes: input.treatmentNotes?.trim() || null,
        recordedAt,
        recordedById: actorId,
      },
      include: {
        flock: {
          select: {
            id: true,
            batchCode: true,
            breed: true,
            status: true,
            houseId: true,
            house: { select: { id: true, code: true, name: true } },
          },
        },
        medicine: { select: { id: true, name: true, unit: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
    });

    await recordAuditLog(tx, {
      actorId,
      action: 'DISEASE_RECORDED',
      entityType: 'DiseaseRecord',
      entityId: record.id,
      details: {
        flockId: record.flockId,
        flockBatchCode: flock.batchCode,
        medicineId: record.medicineId,
        diagnosis: record.diagnosis,
        affectedCount: record.affectedCount,
        recordedAt: toIsoDate(record.recordedAt),
      },
    });

    return record;
  });
}

export async function updateDisease(
  id: string,
  input: UpdateDiseaseInput,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.diseaseRecord.findUnique({
      where: { id },
      include: {
        flock: { select: { id: true, batchCode: true, currentCount: true } },
      },
    });
    if (!existing) {
      throw new AppError(404, 'DISEASE_RECORD_NOT_FOUND', 'Disease record not found.');
    }

    const nextAffectedCount =
      input.affectedCount !== undefined ? input.affectedCount : existing.affectedCount;
    const nextMedicineId =
      input.medicineId !== undefined ? input.medicineId || null : existing.medicineId;
    const nextDiagnosis =
      input.diagnosis !== undefined ? input.diagnosis.trim() : existing.diagnosis;

    if (!nextDiagnosis) {
      throw new AppError(400, 'VALIDATION', 'Diagnosis is required.');
    }
    if (nextAffectedCount > existing.flock.currentCount) {
      throw new AppError(
        400,
        'AFFECTED_COUNT_EXCEEDS_POPULATION',
        `Cannot record ${nextAffectedCount} affected birds when only ${existing.flock.currentCount} remain.`,
      );
    }

    await assertMedicineExists(tx, nextMedicineId);

    const updated = await tx.diseaseRecord.update({
      where: { id },
      data: {
        medicineId: nextMedicineId,
        diagnosis: nextDiagnosis,
        affectedCount: nextAffectedCount,
        treatmentNotes:
          input.treatmentNotes !== undefined
            ? input.treatmentNotes?.trim() || null
            : existing.treatmentNotes,
        recordedAt:
          input.recordedAt !== undefined
            ? parseDateOnly(input.recordedAt, 'recordedAt')
            : existing.recordedAt,
      },
      include: {
        flock: {
          select: {
            id: true,
            batchCode: true,
            breed: true,
            status: true,
            houseId: true,
            house: { select: { id: true, code: true, name: true } },
          },
        },
        medicine: { select: { id: true, name: true, unit: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
    });

    await recordAuditLog(tx, {
      actorId,
      action: 'DISEASE_RECORD_UPDATED',
      entityType: 'DiseaseRecord',
      entityId: updated.id,
      details: {
        flockId: updated.flockId,
        flockBatchCode: existing.flock.batchCode,
        diagnosis: updated.diagnosis,
        affectedCount: updated.affectedCount,
        recordedAt: toIsoDate(updated.recordedAt),
      },
    });

    return updated;
  });
}

export async function getHealthSummary(query: HealthSummaryQuery = {}) {
  const today = startOfUtcDay(new Date());
  const to = query.to ? parseDateOnly(query.to, 'to') : today;
  const from = query.from ? parseDateOnly(query.from, 'from') : addUtcDays(to, -29);

  if (from > to) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'The start date must be on or before the end date.');
  }

  const dayCount = Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  if (dayCount > MAX_SUMMARY_DAYS) {
    throw new AppError(
      400,
      'DATE_RANGE_TOO_LARGE',
      `Summaries are limited to ${MAX_SUMMARY_DAYS} days.`,
    );
  }

  const tomorrow = addUtcDays(today, 1);
  const nextWeek = addUtcDays(today, 8);
  const rangeEnd = addUtcDays(to, 1);

  const [medicines, dueTodayCount, overdueCount, upcomingCount, completedCount, skippedCount] =
    await Promise.all([
      prisma.medicineStock.findMany(),
      prisma.vaccination.count({
        where: {
          status: { in: [VaccinationStatus.UPCOMING, VaccinationStatus.OVERDUE] },
          scheduledDate: { gte: today, lt: tomorrow },
        },
      }),
      prisma.vaccination.count({
        where: {
          status: { in: [VaccinationStatus.UPCOMING, VaccinationStatus.OVERDUE] },
          scheduledDate: { lt: today },
        },
      }),
      prisma.vaccination.count({
        where: {
          status: VaccinationStatus.UPCOMING,
          scheduledDate: { gte: tomorrow, lt: nextWeek },
        },
      }),
      prisma.vaccination.count({
        where: {
          status: VaccinationStatus.COMPLETED,
          administeredAt: { gte: from, lt: rangeEnd },
        },
      }),
      prisma.vaccination.count({
        where: {
          status: VaccinationStatus.SKIPPED,
          scheduledDate: { gte: from, lt: rangeEnd },
        },
      }),
    ]);

  const diseases = await prisma.diseaseRecord.findMany({
    where: { recordedAt: { gte: from, lt: rangeEnd } },
    orderBy: [{ recordedAt: 'desc' }, { createdAt: 'desc' }],
    include: {
      flock: {
        select: {
          id: true,
          batchCode: true,
          houseId: true,
          house: { select: { id: true, code: true, name: true } },
        },
      },
      medicine: { select: { id: true, name: true, unit: true } },
      recordedBy: { select: { id: true, fullName: true } },
    },
  });

  const nextVaccinationRecords = await prisma.vaccination.findMany({
    where: {
      status: { in: [VaccinationStatus.UPCOMING, VaccinationStatus.OVERDUE] },
      scheduledDate: { lt: nextWeek },
    },
    orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'asc' }],
    take: 5,
    include: {
      flock: {
        select: {
          id: true,
          batchCode: true,
          houseId: true,
          house: { select: { id: true, code: true, name: true } },
        },
      },
      medicine: { select: { id: true, name: true, unit: true } },
    },
  });

  let lowStockCount = 0;
  let outOfStockCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  for (const medicine of medicines) {
    const status = medicineStatus(medicine.quantity, medicine.reorderLevel);
    const expiry = medicineExpiryStatus(medicine.expiryDate, today);
    if (status === 'LOW') lowStockCount += 1;
    if (status === 'OUT') outOfStockCount += 1;
    if (expiry === 'EXPIRING') expiringSoonCount += 1;
    if (expiry === 'EXPIRED') expiredCount += 1;
  }

  const byHouseMap = new Map<
    string,
    { houseId: string | null; code: string; name: string; recordCount: number; affectedCount: number }
  >();
  const diagnosisMap = new Map<
    string,
    { diagnosis: string; recordCount: number; affectedCount: number }
  >();
  let affectedCount = 0;

  for (const disease of diseases) {
    affectedCount += disease.affectedCount;
    const houseKey = disease.flock.houseId ?? 'unassigned';
    const houseRow = byHouseMap.get(houseKey);
    if (houseRow) {
      houseRow.recordCount += 1;
      houseRow.affectedCount += disease.affectedCount;
    } else {
      byHouseMap.set(houseKey, {
        houseId: disease.flock.houseId,
        code: disease.flock.house?.code ?? 'Unassigned',
        name: disease.flock.house?.name ?? 'Unassigned',
        recordCount: 1,
        affectedCount: disease.affectedCount,
      });
    }

    const diagnosisKey = disease.diagnosis.toLowerCase();
    const diagnosisRow = diagnosisMap.get(diagnosisKey);
    if (diagnosisRow) {
      diagnosisRow.recordCount += 1;
      diagnosisRow.affectedCount += disease.affectedCount;
    } else {
      diagnosisMap.set(diagnosisKey, {
        diagnosis: disease.diagnosis,
        recordCount: 1,
        affectedCount: disease.affectedCount,
      });
    }
  }

  return {
    range: { from: toIsoDate(from), to: toIsoDate(to) },
    inventory: {
      itemCount: medicines.length,
      lowStockCount,
      outOfStockCount,
      expiringSoonCount,
      expiredCount,
    },
    vaccinations: {
      dueTodayCount,
      overdueCount,
      upcomingCount,
      completedCount,
      skippedCount,
    },
    diseases: {
      recordCount: diseases.length,
      affectedCount,
      byHouse: Array.from(byHouseMap.values()).sort(
        (a, b) => b.affectedCount - a.affectedCount,
      ),
      topDiagnoses: Array.from(diagnosisMap.values())
        .sort((a, b) => b.recordCount - a.recordCount || b.affectedCount - a.affectedCount)
        .slice(0, 5),
      recent: diseases.slice(0, 5),
    },
    nextVaccinations: nextVaccinationRecords.map((record) => ({
      ...record,
      status: effectiveVaccinationStatus(record.status, record.scheduledDate, today),
    })),
  };
}

export async function getTodayHealth() {
  const today = startOfUtcDay(new Date());
  const tomorrow = addUtcDays(today, 1);
  const nextWeek = addUtcDays(today, 8);

  const [medicines, vaccinations, diseasesToday] = await Promise.all([
    prisma.medicineStock.findMany({ orderBy: { name: 'asc' } }),
    prisma.vaccination.findMany({
      where: {
        status: { in: [VaccinationStatus.UPCOMING, VaccinationStatus.OVERDUE] },
        scheduledDate: { lt: nextWeek },
      },
      orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'asc' }],
      include: {
        flock: {
          select: {
            id: true,
            batchCode: true,
            houseId: true,
            house: { select: { id: true, code: true, name: true } },
          },
        },
        house: { select: { id: true, code: true, name: true } },
        medicine: { select: { id: true, name: true, unit: true } },
      },
    }),
    prisma.diseaseRecord.findMany({
      where: { recordedAt: { gte: today, lt: tomorrow } },
      orderBy: [{ recordedAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        flock: {
          select: {
            id: true,
            batchCode: true,
            houseId: true,
            house: { select: { id: true, code: true, name: true } },
          },
        },
        medicine: { select: { id: true, name: true, unit: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
    }),
  ]);

  let lowStockCount = 0;
  let outOfStockCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  const lowStock = [];
  const expiring = [];

  for (const medicine of medicines) {
    const status = medicineStatus(medicine.quantity, medicine.reorderLevel);
    const expiry = medicineExpiryStatus(medicine.expiryDate, today);
    const decorated = decorateMedicine(medicine, today);
    if (status === 'LOW') lowStockCount += 1;
    if (status === 'OUT') outOfStockCount += 1;
    if (expiry === 'EXPIRING') expiringSoonCount += 1;
    if (expiry === 'EXPIRED') expiredCount += 1;
    if (status !== 'OK') lowStock.push(decorated);
    if (expiry === 'EXPIRING' || expiry === 'EXPIRED') expiring.push(decorated);
  }

  lowStock.sort((a, b) => {
    if (a.status === b.status) return a.quantity - b.quantity;
    return a.status === 'OUT' ? -1 : 1;
  });
  expiring.sort((a, b) => {
    const aTime = a.expiryDate ? a.expiryDate.getTime() : Number.POSITIVE_INFINITY;
    const bTime = b.expiryDate ? b.expiryDate.getTime() : Number.POSITIVE_INFINITY;
    return aTime - bTime;
  });

  const dueToday = [];
  const overdue = [];
  const upcoming = [];
  const nextByHouse = new Map<
    string,
    {
      houseId: string;
      houseCode: string;
      vaccineName: string;
      scheduledDate: string;
      status: 'due-today' | 'overdue' | 'upcoming';
      flockBatchCode: string;
    }
  >();

  for (const record of vaccinations) {
    const status = effectiveVaccinationStatus(record.status, record.scheduledDate, today);
    const decorated = { ...record, status };
    if (record.scheduledDate.getTime() < today.getTime()) {
      overdue.push(decorated);
    } else if (record.scheduledDate.getTime() < tomorrow.getTime()) {
      dueToday.push(decorated);
    } else if (record.scheduledDate.getTime() < nextWeek.getTime()) {
      upcoming.push(decorated);
    }

    const currentHouseId = record.flock.houseId;
    const currentHouseCode = record.flock.house?.code;
    if (currentHouseId && currentHouseCode && !nextByHouse.has(currentHouseId)) {
      nextByHouse.set(currentHouseId, {
        houseId: currentHouseId,
        houseCode: currentHouseCode,
        vaccineName: record.vaccineName,
        scheduledDate: toIsoDate(record.scheduledDate),
        status:
          record.scheduledDate.getTime() < today.getTime()
            ? 'overdue'
            : record.scheduledDate.getTime() < tomorrow.getTime()
              ? 'due-today'
              : 'upcoming',
        flockBatchCode: record.flock.batchCode,
      });
    }
  }

  return {
    date: toIsoDate(today),
    inventory: {
      itemCount: medicines.length,
      lowStockCount,
      outOfStockCount,
      expiringSoonCount,
      expiredCount,
    },
    dueToday,
    overdue,
    upcoming,
    medicineWarnings: {
      lowStock: lowStock.slice(0, 5),
      expiring: expiring.slice(0, 5),
    },
    diseasesToday: {
      recordCount: diseasesToday.length,
      affectedCount: diseasesToday.reduce((sum, record) => sum + record.affectedCount, 0),
      records: diseasesToday.slice(0, 5),
    },
    houses: Array.from(nextByHouse.values()),
  };
}
