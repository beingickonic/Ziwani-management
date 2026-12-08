import { FlockStatus, HouseType, Prisma } from '@prisma/client';
import { recordAuditLog } from '../lib/audit.js';
import { AppError } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_SUMMARY_DAYS = 366;

export interface ListEggCollectionsFilters {
  houseId?: string;
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface CreateEggCollectionInput {
  houseId: string;
  flockId?: string | null;
  collectedDate: string;
  totalEggs: number;
  fertileEggs: number;
  brokenEggs: number;
  notes?: string;
}

export interface UpdateEggCollectionInput {
  houseId?: string;
  flockId?: string | null;
  collectedDate?: string;
  totalEggs?: number;
  fertileEggs?: number;
  brokenEggs?: number;
  notes?: string | null;
}

export interface ProductionSummaryQuery {
  from?: string;
  to?: string;
  houseId?: string;
}

interface EggTotals {
  totalEggs: number;
  fertileEggs: number;
  brokenEggs: number;
  collectionCount: number;
}

function percentage(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return Math.round((part / whole) * 1000) / 10;
}

function withPercentages(totals: EggTotals) {
  return {
    ...totals,
    brokenPercentage: percentage(totals.brokenEggs, totals.totalEggs),
    fertilePercentage: percentage(totals.fertileEggs, totals.totalEggs),
  };
}

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function parseDateOnly(value: string, field = 'date'): Date {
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

function mondayOf(date: Date): Date {
  const offset = (date.getUTCDay() + 6) % 7;
  return addUtcDays(date, -offset);
}

function monthKey(date: Date): string {
  return date.toISOString().slice(0, 7);
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
  );
}

const eggInclude = {
  house: { select: { id: true, code: true, name: true, type: true, isActive: true } },
  flock: { select: { id: true, batchCode: true, breed: true, category: true } },
  recordedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.EggCollectionInclude;

async function loadHouseOrThrow(tx: Prisma.TransactionClient, houseId: string) {
  const house = await tx.house.findUnique({
    where: { id: houseId },
    include: {
      flocks: {
        where: { status: FlockStatus.ACTIVE },
        select: { id: true, batchCode: true, breed: true, category: true },
      },
    },
  });

  if (!house) {
    throw new AppError(404, 'HOUSE_NOT_FOUND', 'Selected house does not exist.');
  }

  return house;
}

function validateCounts(totalEggs: number, fertileEggs: number, brokenEggs: number): void {
  if (!Number.isInteger(totalEggs) || totalEggs < 0) {
    throw new AppError(400, 'INVALID_QUANTITY', 'Total eggs must be a non-negative whole number.');
  }
  if (!Number.isInteger(fertileEggs) || fertileEggs < 0) {
    throw new AppError(400, 'INVALID_QUANTITY', 'Fertile eggs must be a non-negative whole number.');
  }
  if (!Number.isInteger(brokenEggs) || brokenEggs < 0) {
    throw new AppError(400, 'INVALID_QUANTITY', 'Broken eggs must be a non-negative whole number.');
  }
  if (fertileEggs + brokenEggs > totalEggs) {
    throw new AppError(
      400,
      'CLASSIFICATION_EXCEEDS_TOTAL',
      'Fertile and broken eggs cannot be more than the total eggs collected.',
    );
  }
}

export async function listEggCollections(filters: ListEggCollectionsFilters = {}) {
  const page = filters.page && filters.page > 0 ? filters.page : 1;
  const pageSize = filters.pageSize && filters.pageSize > 0 ? Math.min(filters.pageSize, 100) : 20;
  const search = filters.search?.trim();

  let collectedDateFilter: Prisma.DateTimeFilter | undefined;
  if (filters.from || filters.to) {
    const from = filters.from ? parseDateOnly(filters.from, 'from') : undefined;
    const to = filters.to ? parseDateOnly(filters.to, 'to') : undefined;
    if (from && to && from > to) {
      throw new AppError(400, 'INVALID_DATE_RANGE', 'The start date must be on or before the end date.');
    }
    collectedDateFilter = {
      gte: from,
      lt: to ? addUtcDays(to, 1) : undefined,
    };
  }

  const where: Prisma.EggCollectionWhereInput = {
    houseId: filters.houseId || undefined,
    collectedDate: collectedDateFilter,
    OR: search
      ? [
          { notes: { contains: search } },
          { house: { code: { contains: search } } },
          { house: { name: { contains: search } } },
          { flock: { batchCode: { contains: search } } },
        ]
      : undefined,
  };

  const [total, items] = await prisma.$transaction([
    prisma.eggCollection.count({ where }),
    prisma.eggCollection.findMany({
      where,
      orderBy: [{ collectedDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: eggInclude,
    }),
  ]);

  return {
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function getEggCollectionById(id: string) {
  const collection = await prisma.eggCollection.findUnique({
    where: { id },
    include: eggInclude,
  });

  if (!collection) {
    throw new AppError(404, 'EGG_COLLECTION_NOT_FOUND', 'Egg collection not found.');
  }

  return collection;
}

export async function createEggCollection(input: CreateEggCollectionInput, actorId: string) {
  const collectedDate = parseDateOnly(input.collectedDate, 'collectedDate');
  const totalEggs = input.totalEggs;
  const fertileEggs = input.fertileEggs ?? 0;
  const brokenEggs = input.brokenEggs ?? 0;
  validateCounts(totalEggs, fertileEggs, brokenEggs);

  try {
    return await prisma.$transaction(async (tx) => {
      const house = await loadHouseOrThrow(tx, input.houseId);
      if (!house.isActive) {
        throw new AppError(400, 'HOUSE_INACTIVE', `House ${house.code} is inactive.`);
      }

      if (input.flockId) {
        const flock = house.flocks.find((candidate) => candidate.id === input.flockId);
        if (!flock) {
          throw new AppError(
            400,
            'FLOCK_NOT_IN_HOUSE',
            'The selected flock is not an active flock in this house.',
          );
        }
      }

      const duplicate = await tx.eggCollection.findUnique({
        where: { houseId_collectedDate: { houseId: input.houseId, collectedDate } },
      });
      if (duplicate) {
        throw new AppError(
          409,
          'DUPLICATE_EGG_COLLECTION',
          `A collection for house ${house.code} on ${input.collectedDate} already exists.`,
        );
      }

      const collection = await tx.eggCollection.create({
        data: {
          houseId: input.houseId,
          flockId: input.flockId ?? null,
          collectedDate,
          totalEggs,
          fertileEggs,
          brokenEggs,
          notes: input.notes?.trim() || null,
          recordedById: actorId,
        },
        include: eggInclude,
      });

      await recordAuditLog(tx, {
        actorId,
        action: 'EGG_COLLECTION_CREATED',
        entityType: 'EggCollection',
        entityId: collection.id,
        details: {
          houseId: collection.houseId,
          houseCode: collection.house.code,
          flockId: collection.flockId,
          collectedDate: input.collectedDate,
          totalEggs,
          fertileEggs,
          brokenEggs,
        },
      });

      return collection;
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(
        409,
        'DUPLICATE_EGG_COLLECTION',
        `A collection for house ${input.houseId} on ${input.collectedDate} already exists.`,
      );
    }
    throw error;
  }
}

export async function updateEggCollection(
  id: string,
  input: UpdateEggCollectionInput,
  actorId: string,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.eggCollection.findUnique({
        where: { id },
        include: eggInclude,
      });
      if (!existing) {
        throw new AppError(404, 'EGG_COLLECTION_NOT_FOUND', 'Egg collection not found.');
      }

      const nextHouseId = input.houseId ?? existing.houseId;
      const nextFlockId = input.flockId !== undefined ? input.flockId : existing.flockId;
      const nextCollectedDate =
        input.collectedDate !== undefined
          ? parseDateOnly(input.collectedDate, 'collectedDate')
          : existing.collectedDate;
      const nextTotal = input.totalEggs ?? existing.totalEggs;
      const nextFertile = input.fertileEggs ?? existing.fertileEggs;
      const nextBroken = input.brokenEggs ?? existing.brokenEggs;
      const nextNotes = input.notes !== undefined ? (input.notes?.trim() || null) : existing.notes;

      validateCounts(nextTotal, nextFertile, nextBroken);

      const houseChanged = nextHouseId !== existing.houseId;
      const dateChanged = nextCollectedDate.getTime() !== existing.collectedDate.getTime();

      if (houseChanged) {
        const house = await loadHouseOrThrow(tx, nextHouseId);
        if (!house.isActive) {
          throw new AppError(400, 'HOUSE_INACTIVE', `House ${house.code} is inactive.`);
        }
      }

      if (nextFlockId) {
        const flock = await tx.flock.findUnique({
          where: { id: nextFlockId },
          select: { id: true, houseId: true, status: true },
        });
        if (!flock || flock.houseId !== nextHouseId) {
          throw new AppError(
            400,
            'FLOCK_NOT_IN_HOUSE',
            'The selected flock is not an active flock in this house.',
          );
        }
        if (flock.status !== FlockStatus.ACTIVE) {
          throw new AppError(
            400,
            'FLOCK_NOT_IN_HOUSE',
            'The selected flock is not an active flock in this house.',
          );
        }
      }

      if (houseChanged || dateChanged) {
        const duplicate = await tx.eggCollection.findUnique({
          where: {
            houseId_collectedDate: {
              houseId: nextHouseId,
              collectedDate: nextCollectedDate,
            },
          },
        });
        if (duplicate && duplicate.id !== existing.id) {
          throw new AppError(
            409,
            'DUPLICATE_EGG_COLLECTION',
            `A collection for this house on ${toIsoDate(nextCollectedDate)} already exists.`,
          );
        }
      }

      const updated = await tx.eggCollection.update({
        where: { id },
        data: {
          houseId: nextHouseId,
          flockId: nextFlockId,
          collectedDate: nextCollectedDate,
          totalEggs: nextTotal,
          fertileEggs: nextFertile,
          brokenEggs: nextBroken,
          notes: nextNotes,
        },
        include: eggInclude,
      });

      const changes: Record<string, { from: unknown; to: unknown }> = {};
      if (nextHouseId !== existing.houseId) {
        changes.houseId = { from: existing.houseId, to: nextHouseId };
      }
      if (nextFlockId !== existing.flockId) {
        changes.flockId = { from: existing.flockId, to: nextFlockId };
      }
      if (nextCollectedDate.getTime() !== existing.collectedDate.getTime()) {
        changes.collectedDate = {
          from: toIsoDate(existing.collectedDate),
          to: toIsoDate(nextCollectedDate),
        };
      }
      if (nextTotal !== existing.totalEggs) {
        changes.totalEggs = { from: existing.totalEggs, to: nextTotal };
      }
      if (nextFertile !== existing.fertileEggs) {
        changes.fertileEggs = { from: existing.fertileEggs, to: nextFertile };
      }
      if (nextBroken !== existing.brokenEggs) {
        changes.brokenEggs = { from: existing.brokenEggs, to: nextBroken };
      }
      if (nextNotes !== existing.notes) {
        changes.notes = { from: existing.notes, to: nextNotes };
      }

      await recordAuditLog(tx, {
        actorId,
        action: 'EGG_COLLECTION_UPDATED',
        entityType: 'EggCollection',
        entityId: updated.id,
        details: {
          houseId: updated.houseId,
          houseCode: updated.house.code,
          collectedDate: toIsoDate(updated.collectedDate),
          changes,
        },
      });

      return updated;
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(
        409,
        'DUPLICATE_EGG_COLLECTION',
        'A collection for this house on that date already exists.',
      );
    }
    throw error;
  }
}

async function aggregateRange(from: Date, toInclusive: Date, houseId?: string): Promise<EggTotals> {
  const result = await prisma.eggCollection.aggregate({
    where: {
      houseId: houseId || undefined,
      collectedDate: { gte: from, lt: addUtcDays(toInclusive, 1) },
    },
    _sum: { totalEggs: true, fertileEggs: true, brokenEggs: true },
    _count: { _all: true },
  });

  return {
    totalEggs: result._sum.totalEggs ?? 0,
    fertileEggs: result._sum.fertileEggs ?? 0,
    brokenEggs: result._sum.brokenEggs ?? 0,
    collectionCount: result._count._all,
  };
}

export async function getProductionSummary(query: ProductionSummaryQuery = {}) {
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

  const houseId = query.houseId || undefined;

  const records = await prisma.eggCollection.findMany({
    where: {
      houseId,
      collectedDate: { gte: from, lt: addUtcDays(to, 1) },
    },
    orderBy: [{ collectedDate: 'asc' }, { house: { code: 'asc' } }],
    include: {
      house: { select: { id: true, code: true, name: true, type: true } },
    },
  });

  const totals: EggTotals = {
    totalEggs: 0,
    fertileEggs: 0,
    brokenEggs: 0,
    collectionCount: records.length,
  };

  const houseMap = new Map<
    string,
    {
      houseId: string;
      code: string;
      name: string;
      type: HouseType;
      totalEggs: number;
      fertileEggs: number;
      brokenEggs: number;
      collectionCount: number;
    }
  >();

  const dailyMap = new Map<string, EggTotals>();
  const weeklyMap = new Map<string, EggTotals & { weekStart: string; weekEnd: string }>();
  const monthlyMap = new Map<string, EggTotals & { month: string }>();

  for (let cursor = from; cursor <= to; cursor = addUtcDays(cursor, 1)) {
    dailyMap.set(toIsoDate(cursor), {
      totalEggs: 0,
      fertileEggs: 0,
      brokenEggs: 0,
      collectionCount: 0,
    });
  }

  for (const record of records) {
    totals.totalEggs += record.totalEggs;
    totals.fertileEggs += record.fertileEggs;
    totals.brokenEggs += record.brokenEggs;

    const existingHouse = houseMap.get(record.houseId);
    if (existingHouse) {
      existingHouse.totalEggs += record.totalEggs;
      existingHouse.fertileEggs += record.fertileEggs;
      existingHouse.brokenEggs += record.brokenEggs;
      existingHouse.collectionCount += 1;
    } else {
      houseMap.set(record.houseId, {
        houseId: record.houseId,
        code: record.house.code,
        name: record.house.name,
        type: record.house.type,
        totalEggs: record.totalEggs,
        fertileEggs: record.fertileEggs,
        brokenEggs: record.brokenEggs,
        collectionCount: 1,
      });
    }

    const dateKey = toIsoDate(record.collectedDate);
    const day = dailyMap.get(dateKey);
    if (day) {
      day.totalEggs += record.totalEggs;
      day.fertileEggs += record.fertileEggs;
      day.brokenEggs += record.brokenEggs;
      day.collectionCount += 1;
    }

    const weekStart = mondayOf(record.collectedDate);
    const weekKey = toIsoDate(weekStart);
    const week = weeklyMap.get(weekKey);
    if (week) {
      week.totalEggs += record.totalEggs;
      week.fertileEggs += record.fertileEggs;
      week.brokenEggs += record.brokenEggs;
      week.collectionCount += 1;
    } else {
      weeklyMap.set(weekKey, {
        weekStart: weekKey,
        weekEnd: toIsoDate(addUtcDays(weekStart, 6)),
        totalEggs: record.totalEggs,
        fertileEggs: record.fertileEggs,
        brokenEggs: record.brokenEggs,
        collectionCount: 1,
      });
    }

    const month = monthKey(record.collectedDate);
    const monthTotals = monthlyMap.get(month);
    if (monthTotals) {
      monthTotals.totalEggs += record.totalEggs;
      monthTotals.fertileEggs += record.fertileEggs;
      monthTotals.brokenEggs += record.brokenEggs;
      monthTotals.collectionCount += 1;
    } else {
      monthlyMap.set(month, {
        month,
        totalEggs: record.totalEggs,
        fertileEggs: record.fertileEggs,
        brokenEggs: record.brokenEggs,
        collectionCount: 1,
      });
    }
  }

  const totalEggs = totals.totalEggs;
  const byHouse = Array.from(houseMap.values())
    .map((house) => ({
      ...house,
      sharePercentage: percentage(house.totalEggs, totalEggs),
      brokenPercentage: percentage(house.brokenEggs, house.totalEggs),
      fertilePercentage: percentage(house.fertileEggs, house.totalEggs),
    }))
    .sort((a, b) => b.totalEggs - a.totalEggs);

  const daily = Array.from(dailyMap.entries())
    .map(([date, dayTotals]) => ({
      date,
      ...dayTotals,
      brokenPercentage: percentage(dayTotals.brokenEggs, dayTotals.totalEggs),
      fertilePercentage: percentage(dayTotals.fertileEggs, dayTotals.totalEggs),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const weekly = Array.from(weeklyMap.values())
    .map((week) => ({
      ...week,
      brokenPercentage: percentage(week.brokenEggs, week.totalEggs),
      fertilePercentage: percentage(week.fertileEggs, week.totalEggs),
    }))
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart));

  const monthly = Array.from(monthlyMap.values())
    .map((month) => ({
      ...month,
      brokenPercentage: percentage(month.brokenEggs, month.totalEggs),
      fertilePercentage: percentage(month.fertileEggs, month.totalEggs),
    }))
    .sort((a, b) => a.month.localeCompare(b.month));

  const weekStart = mondayOf(today);
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));

  const [todayTotals, weekTotals, monthTotals] = await Promise.all([
    aggregateRange(today, today, houseId),
    aggregateRange(weekStart, today, houseId),
    aggregateRange(monthStart, today, houseId),
  ]);

  return {
    range: { from: toIsoDate(from), to: toIsoDate(to), houseId: houseId ?? null },
    hasData: totals.collectionCount > 0,
    totals: withPercentages(totals),
    byHouse,
    daily,
    weekly,
    monthly,
    periods: {
      today: { from: toIsoDate(today), to: toIsoDate(today), ...withPercentages(todayTotals) },
      weekToDate: {
        from: toIsoDate(weekStart),
        to: toIsoDate(today),
        ...withPercentages(weekTotals),
      },
      monthToDate: {
        from: toIsoDate(monthStart),
        to: toIsoDate(today),
        ...withPercentages(monthTotals),
      },
    },
  };
}

export async function getTodayProduction() {
  const today = startOfUtcDay(new Date());
  const yesterday = addUtcDays(today, -1);

  const [houses, collections] = await Promise.all([
    prisma.house.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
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
    }),
    prisma.eggCollection.findMany({
      where: { collectedDate: { gte: yesterday, lt: addUtcDays(today, 1) } },
      include: {
        flock: { select: { id: true, batchCode: true } },
      },
    }),
  ]);

  const todayRecords = collections.filter(
    (record) => record.collectedDate.getTime() === today.getTime(),
  );
  const yesterdayRecords = collections.filter(
    (record) => record.collectedDate.getTime() === yesterday.getTime(),
  );

  const totals: EggTotals = {
    totalEggs: todayRecords.reduce((sum, record) => sum + record.totalEggs, 0),
    fertileEggs: todayRecords.reduce((sum, record) => sum + record.fertileEggs, 0),
    brokenEggs: todayRecords.reduce((sum, record) => sum + record.brokenEggs, 0),
    collectionCount: todayRecords.length,
  };

  const houseRows = houses.map((house) => {
    const todayRecord = todayRecords.find((record) => record.houseId === house.id) ?? null;
    const yesterdayTotal = yesterdayRecords
      .filter((record) => record.houseId === house.id)
      .reduce((sum, record) => sum + record.totalEggs, 0);
    const occupancy = house.flocks.reduce((sum, flock) => sum + flock.currentCount, 0);

    return {
      houseId: house.id,
      code: house.code,
      name: house.name,
      type: house.type,
      isActive: house.isActive,
      occupancy,
      activeFlocks: house.flocks,
      today: todayRecord
        ? {
            id: todayRecord.id,
            flockId: todayRecord.flockId,
            flockBatchCode: todayRecord.flock?.batchCode ?? null,
            totalEggs: todayRecord.totalEggs,
            fertileEggs: todayRecord.fertileEggs,
            brokenEggs: todayRecord.brokenEggs,
            notes: todayRecord.notes,
          }
        : null,
      yesterdayTotal: yesterdayRecords.some((record) => record.houseId === house.id)
        ? yesterdayTotal
        : null,
    };
  });

  return {
    date: toIsoDate(today),
    yesterday: toIsoDate(yesterday),
    totals: withPercentages(totals),
    houses: houseRows,
    missingHouseIds: houseRows
      .filter((house) => house.type !== HouseType.CHICKS && house.today === null)
      .map((house) => house.houseId),
    collectionCount: todayRecords.length,
  };
}
