import { FlockCategory, FlockStatus } from '@prisma/client';
import { recordAuditLog } from '../lib/audit.js';
import { AppError } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';

export interface ListFlocksFilters {
  search?: string;
  houseId?: string;
  category?: FlockCategory;
  status?: FlockStatus;
}

export interface CreateFlockInput {
  batchCode: string;
  breed: string;
  category: FlockCategory;
  dateOfBirth: Date;
  initialCount: number;
  houseId?: string | null;
  notes?: string;
}

export interface UpdateFlockInput {
  breed?: string;
  category?: FlockCategory;
  houseId?: string | null;
  status?: FlockStatus;
  notes?: string | null;
}

export interface RecordMortalityInput {
  count: number;
  recordedAt?: Date;
  cause?: string;
  notes?: string;
}

export interface RecordWeightInput {
  avgWeightGrams: number;
  sampleSize: number;
  recordedAt?: Date;
  notes?: string;
}

export async function listFlocks(filters: ListFlocksFilters = {}) {
  const search = filters.search?.trim();

  const flocks = await prisma.flock.findMany({
    where: {
      houseId: filters.houseId || undefined,
      category: filters.category || undefined,
      status: filters.status || undefined,
      OR: search
        ? [
            { batchCode: { contains: search } },
            { breed: { contains: search } },
          ]
        : undefined,
    },
    orderBy: [{ status: 'asc' }, { dateOfBirth: 'desc' }],
    include: {
      house: {
        select: { id: true, code: true, name: true, capacity: true, isActive: true },
      },
    },
  });

  return flocks;
}

export async function getFlockById(id: string) {
  const flock = await prisma.flock.findUnique({
    where: { id },
    include: {
      house: {
        select: { id: true, code: true, name: true, capacity: true, isActive: true },
      },
      mortalityRecords: {
        orderBy: [{ recordedAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          recordedBy: { select: { id: true, fullName: true } },
        },
      },
      weightRecords: {
        orderBy: [{ recordedAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          recordedBy: { select: { id: true, fullName: true } },
        },
      },
    },
  });

  if (!flock) {
    throw new AppError(404, 'FLOCK_NOT_FOUND', 'Flock not found.');
  }

  const totalMortality = flock.mortalityRecords.reduce((sum, rec) => sum + rec.count, 0);
  const latestWeight = flock.weightRecords[0] ?? null;
  const previousWeight = flock.weightRecords[1] ?? null;

  return {
    ...flock,
    summary: {
      totalMortality,
      measurementCount: flock.weightRecords.length,
      latestAvgGrams: latestWeight ? latestWeight.avgWeightGrams : null,
      previousAvgGrams: previousWeight ? previousWeight.avgWeightGrams : null,
      changeGrams:
        latestWeight && previousWeight
          ? latestWeight.avgWeightGrams - previousWeight.avgWeightGrams
          : null,
    },
  };
}

export async function createFlock(input: CreateFlockInput, actorId: string) {
  const batchCode = input.batchCode.trim().toUpperCase();
  const breed = input.breed.trim();

  const existing = await prisma.flock.findUnique({ where: { batchCode } });
  if (existing) {
    throw new AppError(409, 'DUPLICATE_BATCH_CODE', `Flock ${batchCode} already exists.`);
  }

  return prisma.$transaction(async (tx) => {
    if (input.houseId) {
      const house = await tx.house.findUnique({
        where: { id: input.houseId },
        include: {
          flocks: {
            where: { status: FlockStatus.ACTIVE },
            select: { currentCount: true },
          },
        },
      });

      if (!house) {
        throw new AppError(404, 'HOUSE_NOT_FOUND', 'Selected house does not exist.');
      }
      if (!house.isActive) {
        throw new AppError(400, 'HOUSE_INACTIVE', `House ${house.code} is inactive.`);
      }

      const occupancy = house.flocks.reduce((sum, f) => sum + f.currentCount, 0);
      const remaining = house.capacity - occupancy;
      if (input.initialCount > remaining) {
        throw new AppError(
          400,
          'HOUSE_CAPACITY_EXCEEDED',
          `House ${house.code} has ${Math.max(0, remaining)} spaces left; cannot place ${input.initialCount} birds.`,
        );
      }
    }

    const flock = await tx.flock.create({
      data: {
        batchCode,
        breed,
        category: input.category,
        dateOfBirth: input.dateOfBirth,
        initialCount: input.initialCount,
        currentCount: input.initialCount,
        status: FlockStatus.ACTIVE,
        houseId: input.houseId ?? null,
        notes: input.notes?.trim() || null,
      },
      include: {
        house: {
          select: { id: true, code: true, name: true, capacity: true, isActive: true },
        },
      },
    });

    await recordAuditLog(tx, {
      actorId,
      action: 'FLOCK_CREATED',
      entityType: 'Flock',
      entityId: flock.id,
      details: {
        batchCode: flock.batchCode,
        category: flock.category,
        breed: flock.breed,
        initialCount: flock.initialCount,
        houseId: flock.houseId,
      },
    });

    return flock;
  });
}

export async function updateFlock(id: string, input: UpdateFlockInput, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.flock.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'FLOCK_NOT_FOUND', 'Flock not found.');
    }

    const nextStatus = input.status ?? existing.status;
    const nextHouseId = input.houseId !== undefined ? input.houseId : existing.houseId;

    if (nextHouseId && nextStatus === FlockStatus.ACTIVE && (nextHouseId !== existing.houseId || existing.status !== FlockStatus.ACTIVE)) {
      const house = await tx.house.findUnique({
        where: { id: nextHouseId },
        include: {
          flocks: {
            where: { status: FlockStatus.ACTIVE, id: { not: existing.id } },
            select: { currentCount: true },
          },
        },
      });

      if (!house) {
        throw new AppError(404, 'HOUSE_NOT_FOUND', 'Selected house does not exist.');
      }
      if (!house.isActive) {
        throw new AppError(400, 'HOUSE_INACTIVE', `House ${house.code} is inactive.`);
      }

      const occupancy = house.flocks.reduce((sum, f) => sum + f.currentCount, 0);
      const remaining = house.capacity - occupancy;
      if (existing.currentCount > remaining) {
        throw new AppError(
          400,
          'HOUSE_CAPACITY_EXCEEDED',
          `House ${house.code} has ${Math.max(0, remaining)} spaces left; cannot assign ${existing.currentCount} birds.`,
        );
      }
    }

    const updated = await tx.flock.update({
      where: { id },
      data: {
        breed: input.breed !== undefined ? input.breed.trim() : existing.breed,
        category: input.category ?? existing.category,
        houseId: nextHouseId,
        status: nextStatus,
        notes: input.notes !== undefined ? (input.notes?.trim() || null) : existing.notes,
      },
      include: {
        house: {
          select: { id: true, code: true, name: true, capacity: true, isActive: true },
        },
      },
    });

    await recordAuditLog(tx, {
      actorId,
      action: 'FLOCK_UPDATED',
      entityType: 'Flock',
      entityId: updated.id,
      details: {
        batchCode: updated.batchCode,
        houseId: updated.houseId,
        status: updated.status,
      },
    });

    return updated;
  });
}

export async function recordMortality(
  flockId: string,
  input: RecordMortalityInput,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const flock = await tx.flock.findUnique({ where: { id: flockId } });
    if (!flock) {
      throw new AppError(404, 'FLOCK_NOT_FOUND', 'Flock not found.');
    }
    if (flock.status !== FlockStatus.ACTIVE) {
      throw new AppError(400, 'FLOCK_NOT_ACTIVE', 'Mortality can only be recorded for active flocks.');
    }
    if (input.count > flock.currentCount) {
      throw new AppError(
        400,
        'MORTALITY_EXCEEDS_POPULATION',
        `Cannot record ${input.count} deaths when only ${flock.currentCount} birds remain.`,
      );
    }

    // Atomic conditional decrement to guard against concurrent updates causing negative count.
    const updateResult = await tx.flock.updateMany({
      where: {
        id: flockId,
        status: FlockStatus.ACTIVE,
        currentCount: { gte: input.count },
      },
      data: {
        currentCount: { decrement: input.count },
      },
    });

    if (updateResult.count === 0) {
      throw new AppError(
        400,
        'MORTALITY_EXCEEDS_POPULATION',
        'Mortality count exceeds current flock population.',
      );
    }

    const record = await tx.mortalityRecord.create({
      data: {
        flockId,
        count: input.count,
        recordedAt: input.recordedAt ?? new Date(),
        cause: input.cause?.trim() || null,
        notes: input.notes?.trim() || null,
        recordedById: actorId,
      },
      include: {
        recordedBy: { select: { id: true, fullName: true } },
      },
    });

    const updatedFlock = await tx.flock.findUniqueOrThrow({ where: { id: flockId } });

    await recordAuditLog(tx, {
      actorId,
      action: 'MORTALITY_RECORDED',
      entityType: 'Flock',
      entityId: flockId,
      details: {
        mortalityRecordId: record.id,
        count: input.count,
        previousCount: flock.currentCount,
        newCount: updatedFlock.currentCount,
        cause: record.cause,
      },
    });

    return {
      flock: updatedFlock,
      mortalityRecord: record,
    };
  });
}

export async function recordWeight(
  flockId: string,
  input: RecordWeightInput,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const flock = await tx.flock.findUnique({ where: { id: flockId } });
    if (!flock) {
      throw new AppError(404, 'FLOCK_NOT_FOUND', 'Flock not found.');
    }

    const record = await tx.weightRecord.create({
      data: {
        flockId,
        avgWeightGrams: input.avgWeightGrams,
        sampleSize: input.sampleSize,
        recordedAt: input.recordedAt ?? new Date(),
        notes: input.notes?.trim() || null,
        recordedById: actorId,
      },
      include: {
        recordedBy: { select: { id: true, fullName: true } },
      },
    });

    await recordAuditLog(tx, {
      actorId,
      action: 'WEIGHT_RECORDED',
      entityType: 'Flock',
      entityId: flockId,
      details: {
        weightRecordId: record.id,
        avgWeightGrams: record.avgWeightGrams,
        sampleSize: record.sampleSize,
      },
    });

    return record;
  });
}
