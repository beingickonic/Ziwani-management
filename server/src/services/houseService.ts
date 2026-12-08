import { FlockStatus, HouseType } from '@prisma/client';
import { recordAuditLog } from '../lib/audit.js';
import { AppError } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';

export interface CreateHouseInput {
  code: string;
  name: string;
  type: HouseType;
  capacity: number;
}

export interface UpdateHouseInput {
  code?: string;
  name?: string;
  type?: HouseType;
  capacity?: number;
}

export async function listHouses(includeInactive = true) {
  const houses = await prisma.house.findMany({
    where: includeInactive ? undefined : { isActive: true },
    orderBy: { code: 'asc' },
    include: {
      flocks: {
        where: { status: FlockStatus.ACTIVE },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          batchCode: true,
          breed: true,
          category: true,
          currentCount: true,
        },
      },
    },
  });

  return houses.map((house) => {
    const occupancy = house.flocks.reduce((sum, flock) => sum + flock.currentCount, 0);
    return {
      id: house.id,
      code: house.code,
      name: house.name,
      type: house.type,
      capacity: house.capacity,
      isActive: house.isActive,
      occupancy,
      remainingCapacity: Math.max(0, house.capacity - occupancy),
      activeFlockCount: house.flocks.length,
      activeFlocks: house.flocks,
      createdAt: house.createdAt,
      updatedAt: house.updatedAt,
    };
  });
}

export async function createHouse(input: CreateHouseInput, actorId: string) {
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();

  const existing = await prisma.house.findUnique({ where: { code } });
  if (existing) {
    throw new AppError(409, 'DUPLICATE_HOUSE_CODE', `House code ${code} already exists.`);
  }

  return prisma.$transaction(async (tx) => {
    const house = await tx.house.create({
      data: {
        code,
        name,
        type: input.type,
        capacity: input.capacity,
        isActive: true,
      },
    });

    await recordAuditLog(tx, {
      actorId,
      action: 'HOUSE_CREATED',
      entityType: 'House',
      entityId: house.id,
      details: { code: house.code, name: house.name, type: house.type, capacity: house.capacity },
    });

    return {
      ...house,
      occupancy: 0,
      activeFlocks: [],
    };
  });
}

export async function updateHouse(id: string, input: UpdateHouseInput, actorId: string) {
  const existing = await prisma.house.findUnique({
    where: { id },
    include: {
      flocks: {
        where: { status: FlockStatus.ACTIVE },
        select: {
          id: true,
          batchCode: true,
          breed: true,
          category: true,
          currentCount: true,
        },
      },
    },
  });

  if (!existing) {
    throw new AppError(404, 'HOUSE_NOT_FOUND', 'House not found.');
  }

  const occupancy = existing.flocks.reduce((sum, flock) => sum + flock.currentCount, 0);

  if (input.capacity !== undefined && input.capacity < occupancy) {
    throw new AppError(
      400,
      'CAPACITY_BELOW_OCCUPANCY',
      `Capacity cannot be less than current occupancy (${occupancy} birds).`,
    );
  }

  const nextCode = input.code !== undefined ? input.code.trim().toUpperCase() : existing.code;
  if (nextCode !== existing.code) {
    const duplicate = await prisma.house.findUnique({ where: { code: nextCode } });
    if (duplicate) {
      throw new AppError(409, 'DUPLICATE_HOUSE_CODE', `House code ${nextCode} already exists.`);
    }
  }

  const nextName = input.name !== undefined ? input.name.trim() : existing.name;
  const nextType = input.type ?? existing.type;
  const nextCapacity = input.capacity ?? existing.capacity;

  return prisma.$transaction(async (tx) => {
    const updated = await tx.house.update({
      where: { id },
      data: {
        code: nextCode,
        name: nextName,
        type: nextType,
        capacity: nextCapacity,
      },
    });

    await recordAuditLog(tx, {
      actorId,
      action: 'HOUSE_UPDATED',
      entityType: 'House',
      entityId: updated.id,
      details: {
        code: updated.code,
        name: updated.name,
        type: updated.type,
        capacity: updated.capacity,
      },
    });

    return {
      ...updated,
      occupancy,
      activeFlocks: existing.flocks,
    };
  });
}

export async function setHouseActive(id: string, isActive: boolean, actorId: string) {
  const existing = await prisma.house.findUnique({
    where: { id },
    include: {
      flocks: {
        where: { status: FlockStatus.ACTIVE },
        select: {
          id: true,
          batchCode: true,
          breed: true,
          category: true,
          currentCount: true,
        },
      },
    },
  });

  if (!existing) {
    throw new AppError(404, 'HOUSE_NOT_FOUND', 'House not found.');
  }

  const occupancy = existing.flocks.reduce((sum, flock) => sum + flock.currentCount, 0);

  if (!isActive && occupancy > 0) {
    throw new AppError(
      409,
      'HOUSE_HAS_ACTIVE_FLOCKS',
      `Cannot deactivate house ${existing.code} while it holds ${occupancy} active birds.`,
    );
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.house.update({
      where: { id },
      data: { isActive },
    });

    await recordAuditLog(tx, {
      actorId,
      action: isActive ? 'HOUSE_ACTIVATED' : 'HOUSE_DEACTIVATED',
      entityType: 'House',
      entityId: updated.id,
      details: { code: updated.code, isActive },
    });

    return {
      ...updated,
      occupancy,
      activeFlocks: existing.flocks,
    };
  });
}
