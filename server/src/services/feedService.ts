import { FlockStatus, Prisma } from '@prisma/client';
import { recordAuditLog } from '../lib/audit.js';
import { AppError } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_SUMMARY_DAYS = 366;
const EPSILON = 0.0005;

export type FeedStockStatus = 'OUT' | 'LOW' | 'OK';
export type FeedMovementType = 'INITIAL' | 'RESTOCK' | 'USAGE';

export interface ListFeedItemsFilters {
  search?: string;
  feedType?: string;
  status?: FeedStockStatus;
}

export interface CreateFeedStockInput {
  name: string;
  feedType: string;
  openingQuantityKg?: number;
  reorderLevelKg?: number;
  unitCostKes?: number;
}

export interface UpdateFeedStockInput {
  name?: string;
  feedType?: string;
  reorderLevelKg?: number;
  unitCostKes?: number;
}

export interface CreateFeedRestockInput {
  feedStockId: string;
  supplierId?: string | null;
  quantityKg: number;
  totalCostKes: number;
  restockedAt?: string;
  reference?: string;
  notes?: string;
}

export interface CreateFeedUsageInput {
  feedStockId: string;
  houseId: string;
  flockId?: string | null;
  quantityKg: number;
  usedAt?: string;
  notes?: string;
}

export interface ListFeedMovementsFilters {
  feedStockId?: string;
  houseId?: string;
  type?: FeedMovementType;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface FeedSummaryQuery {
  from?: string;
  to?: string;
  feedStockId?: string;
}

export interface FeedMovement {
  id: string;
  type: FeedMovementType;
  feedStockId: string;
  feedStockName: string;
  feedType: string;
  direction: 'IN' | 'OUT';
  quantityKg: number;
  balanceKg: number;
  occurredAt: string;
  houseId: string | null;
  houseCode: string | null;
  flockId: string | null;
  flockBatchCode: string | null;
  supplierId: string | null;
  supplierName: string | null;
  reference: string | null;
  totalCostKes: number | null;
  notes: string | null;
  recordedBy: { id: string; fullName: string } | null;
}

interface MovementInternal extends Omit<FeedMovement, 'balanceKg' | 'occurredAt'> {
  occurredAt: Date;
  createdAt: Date;
  sortPriority: number;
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

function monthKey(date: Date): string {
  return date.toISOString().slice(0, 7);
}

function roundKg(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function feedStatus(quantityKg: number, reorderLevelKg: number): FeedStockStatus {
  if (quantityKg <= EPSILON) return 'OUT';
  if (reorderLevelKg > 0 && quantityKg <= reorderLevelKg) return 'LOW';
  return 'OK';
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function combineRestockNotes(reference: string | null, notes: string | null): string | null {
  if (!reference && !notes) return null;
  if (!reference) return notes;
  const referenceNote = `Ref: ${reference}`;
  return notes ? `${referenceNote} · ${notes}` : referenceNote;
}

function extractReference(notes: string | null): string | null {
  if (!notes) return null;
  const match = /^Ref:\s*(.+?)(?:\s+·|$)/.exec(notes);
  return match ? match[1].trim() : null;
}

function inventorySnapshot(
  stocks: Array<{ quantityKg: number; reorderLevelKg: number; unitCostKes: number }>,
) {
  let totalQuantityKg = 0;
  let totalValueKes = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  for (const stock of stocks) {
    totalQuantityKg += stock.quantityKg;
    totalValueKes += stock.quantityKg * stock.unitCostKes;
    const status = feedStatus(stock.quantityKg, stock.reorderLevelKg);
    if (status === 'LOW') lowStockCount += 1;
    if (status === 'OUT') outOfStockCount += 1;
  }

  return {
    itemCount: stocks.length,
    totalQuantityKg: roundKg(totalQuantityKg),
    totalValueKes: Math.round(totalValueKes),
    lowStockCount,
    outOfStockCount,
  };
}

export async function listFeedItems(filters: ListFeedItemsFilters = {}) {
  const search = filters.search?.trim();

  const stocks = await prisma.feedStock.findMany({
    where: {
      feedType: filters.feedType || undefined,
      OR: search
        ? [{ name: { contains: search } }, { feedType: { contains: search } }]
        : undefined,
    },
    orderBy: { name: 'asc' },
    include: {
      _count: { select: { restocks: true, usages: true } },
      restocks: {
        orderBy: [{ restockedAt: 'desc' }, { createdAt: 'desc' }],
        take: 1,
        select: { restockedAt: true },
      },
      usages: {
        orderBy: [{ usedAt: 'desc' }, { createdAt: 'desc' }],
        take: 1,
        select: { usedAt: true },
      },
    },
  });

  const ids = stocks.map((stock) => stock.id);
  const [restockTotals, usageTotals] = await Promise.all([
    prisma.feedRestock.groupBy({
      by: ['feedStockId'],
      where: { feedStockId: { in: ids } },
      _sum: { quantityKg: true, totalCostKes: true },
    }),
    prisma.feedUsage.groupBy({
      by: ['feedStockId'],
      where: { feedStockId: { in: ids } },
      _sum: { quantityKg: true },
    }),
  ]);

  const restockMap = new Map(restockTotals.map((row) => [row.feedStockId, row]));
  const usageMap = new Map(usageTotals.map((row) => [row.feedStockId, row]));

  const items = stocks
    .map((stock) => {
      const { restocks, usages, _count, ...base } = stock;
      const restockTotal = restockMap.get(stock.id);
      const usageTotal = usageMap.get(stock.id);
      return {
        ...base,
        status: feedStatus(stock.quantityKg, stock.reorderLevelKg),
        totalRestockedKg: roundKg(restockTotal?._sum.quantityKg ?? 0),
        totalRestockCostKes: restockTotal?._sum.totalCostKes ?? 0,
        totalUsedKg: roundKg(usageTotal?._sum.quantityKg ?? 0),
        lastRestockedAt: restocks[0]?.restockedAt ?? null,
        lastUsedAt: usages[0]?.usedAt ?? null,
        restockCount: _count.restocks,
        usageCount: _count.usages,
      };
    })
    .filter((item) => (filters.status ? item.status === filters.status : true));

  return items;
}

export async function getFeedItemById(id: string) {
  const stock = await prisma.feedStock.findUnique({
    where: { id },
    include: {
      _count: { select: { restocks: true, usages: true } },
      restocks: {
        orderBy: [{ restockedAt: 'desc' }, { createdAt: 'desc' }],
        take: 10,
        include: {
          supplier: { select: { id: true, name: true } },
          recordedBy: { select: { id: true, fullName: true } },
        },
      },
      usages: {
        orderBy: [{ usedAt: 'desc' }, { createdAt: 'desc' }],
        take: 10,
        include: {
          house: { select: { id: true, code: true, name: true } },
          flock: { select: { id: true, batchCode: true } },
          recordedBy: { select: { id: true, fullName: true } },
        },
      },
    },
  });

  if (!stock) {
    throw new AppError(404, 'FEED_ITEM_NOT_FOUND', 'Feed item not found.');
  }

  const [restockTotals, usageTotals] = await Promise.all([
    prisma.feedRestock.aggregate({
      where: { feedStockId: id },
      _sum: { quantityKg: true, totalCostKes: true },
    }),
    prisma.feedUsage.aggregate({
      where: { feedStockId: id },
      _sum: { quantityKg: true },
    }),
  ]);

  return {
    ...stock,
    status: feedStatus(stock.quantityKg, stock.reorderLevelKg),
    summary: {
      totalRestockedKg: roundKg(restockTotals._sum.quantityKg ?? 0),
      totalRestockCostKes: restockTotals._sum.totalCostKes ?? 0,
      totalUsedKg: roundKg(usageTotals._sum.quantityKg ?? 0),
      restockCount: stock._count.restocks,
      usageCount: stock._count.usages,
    },
  };
}

export async function createFeedStock(input: CreateFeedStockInput, actorId: string) {
  const name = input.name.trim();
  const feedType = input.feedType.trim();

  if (!name || !feedType) {
    throw new AppError(400, 'VALIDATION', 'Feed name and type are required.');
  }

  const existing = await prisma.feedStock.findUnique({ where: { name } });
  if (existing) {
    throw new AppError(409, 'DUPLICATE_FEED_ITEM', `Feed item ${name} already exists.`);
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const stock = await tx.feedStock.create({
        data: {
          name,
          feedType,
          quantityKg: roundKg(input.openingQuantityKg ?? 0),
          reorderLevelKg: roundKg(input.reorderLevelKg ?? 0),
          unitCostKes: input.unitCostKes ?? 0,
        },
      });

      await recordAuditLog(tx, {
        actorId,
        action: 'FEED_ITEM_CREATED',
        entityType: 'FeedStock',
        entityId: stock.id,
        details: {
          name: stock.name,
          feedType: stock.feedType,
          openingQuantityKg: stock.quantityKg,
          reorderLevelKg: stock.reorderLevelKg,
          unitCostKes: stock.unitCostKes,
        },
      });

      return {
        ...stock,
        status: feedStatus(stock.quantityKg, stock.reorderLevelKg),
      };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, 'DUPLICATE_FEED_ITEM', `Feed item ${name} already exists.`);
    }
    throw error;
  }
}

export async function updateFeedStock(
  id: string,
  input: UpdateFeedStockInput,
  actorId: string,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.feedStock.findUnique({ where: { id } });
      if (!existing) {
        throw new AppError(404, 'FEED_ITEM_NOT_FOUND', 'Feed item not found.');
      }

      const nextName = input.name !== undefined ? input.name.trim() : existing.name;
      const nextFeedType =
        input.feedType !== undefined ? input.feedType.trim() : existing.feedType;

      if (!nextName || !nextFeedType) {
        throw new AppError(400, 'VALIDATION', 'Feed name and type are required.');
      }

      if (nextName !== existing.name) {
        const duplicate = await tx.feedStock.findUnique({ where: { name: nextName } });
        if (duplicate) {
          throw new AppError(409, 'DUPLICATE_FEED_ITEM', `Feed item ${nextName} already exists.`);
        }
      }

      const updated = await tx.feedStock.update({
        where: { id },
        data: {
          name: nextName,
          feedType: nextFeedType,
          reorderLevelKg:
            input.reorderLevelKg !== undefined
              ? roundKg(input.reorderLevelKg)
              : existing.reorderLevelKg,
          unitCostKes: input.unitCostKes ?? existing.unitCostKes,
        },
      });

      const changes: Record<string, { from: unknown; to: unknown }> = {};
      if (updated.name !== existing.name) changes.name = { from: existing.name, to: updated.name };
      if (updated.feedType !== existing.feedType) {
        changes.feedType = { from: existing.feedType, to: updated.feedType };
      }
      if (updated.reorderLevelKg !== existing.reorderLevelKg) {
        changes.reorderLevelKg = {
          from: existing.reorderLevelKg,
          to: updated.reorderLevelKg,
        };
      }
      if (updated.unitCostKes !== existing.unitCostKes) {
        changes.unitCostKes = { from: existing.unitCostKes, to: updated.unitCostKes };
      }

      await recordAuditLog(tx, {
        actorId,
        action: 'FEED_ITEM_UPDATED',
        entityType: 'FeedStock',
        entityId: updated.id,
        details: {
          name: updated.name,
          changes,
        },
      });

      return {
        ...updated,
        status: feedStatus(updated.quantityKg, updated.reorderLevelKg),
      };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, 'DUPLICATE_FEED_ITEM', 'A feed item with that name already exists.');
    }
    throw error;
  }
}

export async function createFeedRestock(
  input: CreateFeedRestockInput,
  actorId: string,
) {
  const quantityKg = roundKg(input.quantityKg);
  const totalCostKes = input.totalCostKes;
  const reference = input.reference?.trim() || null;
  const notes = combineRestockNotes(reference, input.notes?.trim() || null);
  const restockedAt = input.restockedAt
    ? parseDateOnly(input.restockedAt, 'restockedAt')
    : new Date();
  const supplierId = input.supplierId || null;

  if (!Number.isFinite(quantityKg) || quantityKg <= 0) {
    throw new AppError(400, 'INVALID_QUANTITY', 'Restock quantity must be greater than zero.');
  }
  if (!Number.isInteger(totalCostKes) || totalCostKes < 0) {
    throw new AppError(400, 'INVALID_COST', 'Restock cost must be a non-negative whole number.');
  }

  return prisma.$transaction(async (tx) => {
    const feedStock = await tx.feedStock.findUnique({ where: { id: input.feedStockId } });
    if (!feedStock) {
      throw new AppError(404, 'FEED_ITEM_NOT_FOUND', 'Feed item not found.');
    }

    if (supplierId) {
      const supplier = await tx.supplier.findUnique({ where: { id: supplierId } });
      if (!supplier) {
        throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Selected supplier does not exist.');
      }
      if (!supplier.isActive) {
        throw new AppError(400, 'SUPPLIER_INACTIVE', `Supplier ${supplier.name} is inactive.`);
      }
    }

    if (reference) {
      const duplicate = await tx.feedRestock.findFirst({
        where: {
          feedStockId: input.feedStockId,
          OR: [
            { notes: `Ref: ${reference}` },
            { notes: { startsWith: `Ref: ${reference} ·` } },
          ],
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppError(
          409,
          'DUPLICATE_RESTOCK_REFERENCE',
          `A restock for ${feedStock.name} with reference ${reference} already exists.`,
        );
      }
    }

    const restock = await tx.feedRestock.create({
      data: {
        feedStockId: input.feedStockId,
        supplierId,
        quantityKg,
        totalCostKes,
        restockedAt,
        notes,
        recordedById: actorId,
      },
      include: {
        feedStock: { select: { id: true, name: true, feedType: true } },
        supplier: { select: { id: true, name: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
    });

    const updatedStock = await tx.feedStock.update({
      where: { id: input.feedStockId },
      data: { quantityKg: { increment: quantityKg } },
    });

    await recordAuditLog(tx, {
      actorId,
      action: 'FEED_RESTOCKED',
      entityType: 'FeedRestock',
      entityId: restock.id,
      details: {
        feedStockId: restock.feedStockId,
        feedStockName: restock.feedStock.name,
        quantityKg,
        totalCostKes,
        supplierId,
        reference,
        restockedAt: toIsoDate(restockedAt),
        previousQuantityKg: feedStock.quantityKg,
        newQuantityKg: updatedStock.quantityKg,
      },
    });

    return {
      restock,
      feedStock: {
        ...updatedStock,
        status: feedStatus(updatedStock.quantityKg, updatedStock.reorderLevelKg),
      },
    };
  });
}

export async function createFeedUsage(input: CreateFeedUsageInput, actorId: string) {
  const quantityKg = roundKg(input.quantityKg);
  const usedAt = input.usedAt ? parseDateOnly(input.usedAt, 'usedAt') : new Date();

  if (!Number.isFinite(quantityKg) || quantityKg <= 0) {
    throw new AppError(400, 'INVALID_QUANTITY', 'Usage quantity must be greater than zero.');
  }

  return prisma.$transaction(async (tx) => {
    const feedStock = await tx.feedStock.findUnique({ where: { id: input.feedStockId } });
    if (!feedStock) {
      throw new AppError(404, 'FEED_ITEM_NOT_FOUND', 'Feed item not found.');
    }

    const house = await tx.house.findUnique({ where: { id: input.houseId } });
    if (!house) {
      throw new AppError(404, 'HOUSE_NOT_FOUND', 'Selected house does not exist.');
    }
    if (!house.isActive) {
      throw new AppError(400, 'HOUSE_INACTIVE', `House ${house.code} is inactive.`);
    }

    let flockBatchCode: string | null = null;
    if (input.flockId) {
      const flock = await tx.flock.findUnique({
        where: { id: input.flockId },
        select: { id: true, batchCode: true, houseId: true, status: true },
      });
      if (!flock) {
        throw new AppError(404, 'FLOCK_NOT_FOUND', 'Selected flock does not exist.');
      }
      if (flock.houseId !== input.houseId || flock.status !== FlockStatus.ACTIVE) {
        throw new AppError(
          400,
          'FLOCK_NOT_IN_HOUSE',
          'The selected flock is not an active flock in this house.',
        );
      }
      flockBatchCode = flock.batchCode;
    }

    const updateResult = await tx.feedStock.updateMany({
      where: {
        id: input.feedStockId,
        quantityKg: { gte: quantityKg },
      },
      data: { quantityKg: { decrement: quantityKg } },
    });

    if (updateResult.count === 0) {
      throw new AppError(
        400,
        'INSUFFICIENT_FEED',
        `Only ${roundKg(feedStock.quantityKg)} kg of ${feedStock.name} is available.`,
      );
    }

    const usage = await tx.feedUsage.create({
      data: {
        feedStockId: input.feedStockId,
        houseId: input.houseId,
        flockId: input.flockId ?? null,
        quantityKg,
        usedAt,
        notes: input.notes?.trim() || null,
        recordedById: actorId,
      },
      include: {
        feedStock: { select: { id: true, name: true, feedType: true } },
        house: { select: { id: true, code: true, name: true } },
        flock: { select: { id: true, batchCode: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
    });

    const updatedStock = await tx.feedStock.findUniqueOrThrow({
      where: { id: input.feedStockId },
    });

    await recordAuditLog(tx, {
      actorId,
      action: 'FEED_USAGE_RECORDED',
      entityType: 'FeedUsage',
      entityId: usage.id,
      details: {
        feedStockId: usage.feedStockId,
        feedStockName: usage.feedStock.name,
        houseId: usage.houseId,
        houseCode: house.code,
        flockId: usage.flockId,
        flockBatchCode,
        quantityKg,
        usedAt: toIsoDate(usedAt),
        previousQuantityKg: feedStock.quantityKg,
        newQuantityKg: updatedStock.quantityKg,
      },
    });

    return {
      usage,
      feedStock: {
        ...updatedStock,
        status: feedStatus(updatedStock.quantityKg, updatedStock.reorderLevelKg),
      },
    };
  });
}

export async function listFeedMovements(filters: ListFeedMovementsFilters = {}) {
  const page = filters.page && filters.page > 0 ? filters.page : 1;
  const pageSize =
    filters.pageSize && filters.pageSize > 0 ? Math.min(filters.pageSize, 100) : 50;

  const from = filters.from ? parseDateOnly(filters.from, 'from') : undefined;
  const to = filters.to ? parseDateOnly(filters.to, 'to') : undefined;
  if (from && to && from > to) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'The start date must be on or before the end date.');
  }

  const stocks = await prisma.feedStock.findMany({
    where: filters.feedStockId ? { id: filters.feedStockId } : undefined,
    orderBy: { name: 'asc' },
    include: {
      restocks: {
        include: {
          supplier: { select: { id: true, name: true } },
          recordedBy: { select: { id: true, fullName: true } },
        },
      },
      usages: {
        include: {
          house: { select: { id: true, code: true } },
          flock: { select: { id: true, batchCode: true } },
          recordedBy: { select: { id: true, fullName: true } },
        },
      },
    },
  });

  if (filters.feedStockId && stocks.length === 0) {
    throw new AppError(404, 'FEED_ITEM_NOT_FOUND', 'Feed item not found.');
  }

  const allMovements: Array<MovementInternal & { balanceKg: number }> = [];

  for (const stock of stocks) {
    const totalRestocked = stock.restocks.reduce((sum, row) => sum + row.quantityKg, 0);
    const totalUsed = stock.usages.reduce((sum, row) => sum + row.quantityKg, 0);
    const openingQuantityKg = roundKg(stock.quantityKg - totalRestocked + totalUsed);

    const entries: MovementInternal[] = [];

    if (Math.abs(openingQuantityKg) > EPSILON) {
      entries.push({
        id: `initial-${stock.id}`,
        type: 'INITIAL',
        feedStockId: stock.id,
        feedStockName: stock.name,
        feedType: stock.feedType,
        direction: openingQuantityKg >= 0 ? 'IN' : 'OUT',
        quantityKg: Math.abs(openingQuantityKg),
        occurredAt: startOfUtcDay(stock.createdAt),
        houseId: null,
        houseCode: null,
        flockId: null,
        flockBatchCode: null,
        supplierId: null,
        supplierName: null,
        reference: null,
        totalCostKes: null,
        notes: 'Opening stock',
        recordedBy: null,
        createdAt: stock.createdAt,
        sortPriority: 0,
      });
    }

    for (const restock of stock.restocks) {
      entries.push({
        id: restock.id,
        type: 'RESTOCK',
        feedStockId: stock.id,
        feedStockName: stock.name,
        feedType: stock.feedType,
        direction: 'IN',
        quantityKg: restock.quantityKg,
        occurredAt: restock.restockedAt,
        houseId: null,
        houseCode: null,
        flockId: null,
        flockBatchCode: null,
        supplierId: restock.supplierId,
        supplierName: restock.supplier?.name ?? null,
        reference: extractReference(restock.notes),
        totalCostKes: restock.totalCostKes,
        notes: restock.notes,
        recordedBy: restock.recordedBy,
        createdAt: restock.createdAt,
        sortPriority: 1,
      });
    }

    for (const usage of stock.usages) {
      entries.push({
        id: usage.id,
        type: 'USAGE',
        feedStockId: stock.id,
        feedStockName: stock.name,
        feedType: stock.feedType,
        direction: 'OUT',
        quantityKg: usage.quantityKg,
        occurredAt: usage.usedAt,
        houseId: usage.houseId,
        houseCode: usage.house?.code ?? null,
        flockId: usage.flockId,
        flockBatchCode: usage.flock?.batchCode ?? null,
        supplierId: null,
        supplierName: null,
        reference: null,
        totalCostKes: null,
        notes: usage.notes,
        recordedBy: usage.recordedBy,
        createdAt: usage.createdAt,
        sortPriority: 2,
      });
    }

    entries.sort(
      (a, b) =>
        a.occurredAt.getTime() - b.occurredAt.getTime() ||
        a.sortPriority - b.sortPriority ||
        a.createdAt.getTime() - b.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    );

    let balance = 0;
    for (const entry of entries) {
      balance = roundKg(
        balance + (entry.direction === 'IN' ? entry.quantityKg : -entry.quantityKg),
      );
      allMovements.push({ ...entry, balanceKg: balance });
    }
  }

  const fromTime = from ? from.getTime() : Number.NEGATIVE_INFINITY;
  const toTime = to ? addUtcDays(to, 1).getTime() : Number.POSITIVE_INFINITY;

  const filtered = allMovements
    .filter((movement) => {
      if (filters.houseId && movement.houseId !== filters.houseId) return false;
      if (filters.type && movement.type !== filters.type) return false;
      const time = movement.occurredAt.getTime();
      return time >= fromTime && time < toTime;
    })
    .sort(
      (a, b) =>
        b.occurredAt.getTime() - a.occurredAt.getTime() ||
        b.sortPriority - a.sortPriority ||
        b.createdAt.getTime() - a.createdAt.getTime() ||
        b.id.localeCompare(a.id),
    );

  const total = filtered.length;
  const items = filtered.slice((page - 1) * pageSize, page * pageSize).map((movement) => {
    const { createdAt, sortPriority, occurredAt, ...rest } = movement;
    return {
      ...rest,
      occurredAt: occurredAt.toISOString(),
    };
  });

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

export async function getFeedSummary(query: FeedSummaryQuery = {}) {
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

  const feedStockId = query.feedStockId || undefined;
  const stocks = await prisma.feedStock.findMany({
    where: feedStockId ? { id: feedStockId } : undefined,
    orderBy: { name: 'asc' },
  });

  if (feedStockId && stocks.length === 0) {
    throw new AppError(404, 'FEED_ITEM_NOT_FOUND', 'Feed item not found.');
  }

  const [restocks, usages] = await Promise.all([
    prisma.feedRestock.findMany({
      where: {
        feedStockId,
        restockedAt: { gte: from, lt: addUtcDays(to, 1) },
      },
      orderBy: [{ restockedAt: 'asc' }, { createdAt: 'asc' }],
      include: {
        supplier: { select: { id: true, name: true } },
        feedStock: { select: { id: true, name: true, feedType: true } },
      },
    }),
    prisma.feedUsage.findMany({
      where: {
        feedStockId,
        usedAt: { gte: from, lt: addUtcDays(to, 1) },
      },
      orderBy: [{ usedAt: 'asc' }, { createdAt: 'asc' }],
      include: {
        house: { select: { id: true, code: true, name: true } },
        feedStock: { select: { id: true, name: true, feedType: true } },
      },
    }),
  ]);

  const inventory = inventorySnapshot(stocks);
  const restockedKg = roundKg(restocks.reduce((sum, row) => sum + row.quantityKg, 0));
  const usedKg = roundKg(usages.reduce((sum, row) => sum + row.quantityKg, 0));
  const restockCostKes = restocks.reduce((sum, row) => sum + row.totalCostKes, 0);

  const dailyMap = new Map<
    string,
    {
      date: string;
      restockedKg: number;
      restockCostKes: number;
      usedKg: number;
      restockCount: number;
      usageCount: number;
    }
  >();

  for (let cursor = from; cursor <= to; cursor = addUtcDays(cursor, 1)) {
    const date = toIsoDate(cursor);
    dailyMap.set(date, {
      date,
      restockedKg: 0,
      restockCostKes: 0,
      usedKg: 0,
      restockCount: 0,
      usageCount: 0,
    });
  }

  const monthlyMap = new Map<
    string,
    {
      month: string;
      restockedKg: number;
      restockCostKes: number;
      usedKg: number;
      restockCount: number;
      usageCount: number;
    }
  >();

  const houseMap = new Map<
    string,
    { houseId: string | null; code: string; name: string; usedKg: number; usageCount: number }
  >();
  const supplierMap = new Map<
    string,
    {
      supplierId: string | null;
      name: string;
      restockedKg: number;
      restockCostKes: number;
      restockCount: number;
    }
  >();

  for (const restock of restocks) {
    const dateKey = toIsoDate(restock.restockedAt);
    const day = dailyMap.get(dateKey);
    if (day) {
      day.restockedKg = roundKg(day.restockedKg + restock.quantityKg);
      day.restockCostKes += restock.totalCostKes;
      day.restockCount += 1;
    }

    const month = monthKey(restock.restockedAt);
    const monthRow = monthlyMap.get(month);
    if (monthRow) {
      monthRow.restockedKg = roundKg(monthRow.restockedKg + restock.quantityKg);
      monthRow.restockCostKes += restock.totalCostKes;
      monthRow.restockCount += 1;
    } else {
      monthlyMap.set(month, {
        month,
        restockedKg: roundKg(restock.quantityKg),
        restockCostKes: restock.totalCostKes,
        usedKg: 0,
        restockCount: 1,
        usageCount: 0,
      });
    }

    const supplierKey = restock.supplierId ?? 'unassigned';
    const supplierRow = supplierMap.get(supplierKey);
    if (supplierRow) {
      supplierRow.restockedKg = roundKg(supplierRow.restockedKg + restock.quantityKg);
      supplierRow.restockCostKes += restock.totalCostKes;
      supplierRow.restockCount += 1;
    } else {
      supplierMap.set(supplierKey, {
        supplierId: restock.supplierId,
        name: restock.supplier?.name ?? 'No supplier',
        restockedKg: roundKg(restock.quantityKg),
        restockCostKes: restock.totalCostKes,
        restockCount: 1,
      });
    }
  }

  for (const usage of usages) {
    const dateKey = toIsoDate(usage.usedAt);
    const day = dailyMap.get(dateKey);
    if (day) {
      day.usedKg = roundKg(day.usedKg + usage.quantityKg);
      day.usageCount += 1;
    }

    const month = monthKey(usage.usedAt);
    const monthRow = monthlyMap.get(month);
    if (monthRow) {
      monthRow.usedKg = roundKg(monthRow.usedKg + usage.quantityKg);
      monthRow.usageCount += 1;
    } else {
      monthlyMap.set(month, {
        month,
        restockedKg: 0,
        restockCostKes: 0,
        usedKg: roundKg(usage.quantityKg),
        restockCount: 0,
        usageCount: 1,
      });
    }

    const houseKey = usage.houseId ?? 'unassigned';
    const houseRow = houseMap.get(houseKey);
    if (houseRow) {
      houseRow.usedKg = roundKg(houseRow.usedKg + usage.quantityKg);
      houseRow.usageCount += 1;
    } else {
      houseMap.set(houseKey, {
        houseId: usage.houseId,
        code: usage.house?.code ?? '—',
        name: usage.house?.name ?? 'Unassigned',
        usedKg: roundKg(usage.quantityKg),
        usageCount: 1,
      });
    }
  }

  const restocksByFeed = new Map<string, typeof restocks>();
  for (const restock of restocks) {
    const current = restocksByFeed.get(restock.feedStockId) ?? [];
    current.push(restock);
    restocksByFeed.set(restock.feedStockId, current);
  }

  const usagesByFeed = new Map<string, typeof usages>();
  for (const usage of usages) {
    const current = usagesByFeed.get(usage.feedStockId) ?? [];
    current.push(usage);
    usagesByFeed.set(usage.feedStockId, current);
  }

  const byFeed = stocks.map((stock) => {
    const feedRestocks = restocksByFeed.get(stock.id) ?? [];
    const feedUsages = usagesByFeed.get(stock.id) ?? [];
    return {
      feedStockId: stock.id,
      name: stock.name,
      feedType: stock.feedType,
      currentQuantityKg: roundKg(stock.quantityKg),
      reorderLevelKg: stock.reorderLevelKg,
      unitCostKes: stock.unitCostKes,
      status: feedStatus(stock.quantityKg, stock.reorderLevelKg),
      restockedKg: roundKg(feedRestocks.reduce((sum, row) => sum + row.quantityKg, 0)),
      restockCostKes: feedRestocks.reduce((sum, row) => sum + row.totalCostKes, 0),
      usedKg: roundKg(feedUsages.reduce((sum, row) => sum + row.quantityKg, 0)),
      restockCount: feedRestocks.length,
      usageCount: feedUsages.length,
    };
  });

  const byHouse = Array.from(houseMap.values()).sort((a, b) => b.usedKg - a.usedKg);
  const bySupplier = Array.from(supplierMap.values()).sort(
    (a, b) => b.restockedKg - a.restockedKg,
  );

  return {
    range: { from: toIsoDate(from), to: toIsoDate(to), feedStockId: feedStockId ?? null },
    hasData: restocks.length + usages.length > 0,
    inventory,
    totals: {
      restockedKg,
      restockCostKes,
      usedKg,
      restockCount: restocks.length,
      usageCount: usages.length,
    },
    byFeed,
    byHouse,
    bySupplier,
    daily: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    monthly: Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
  };
}

export async function getTodayFeed() {
  const today = startOfUtcDay(new Date());
  const yesterday = addUtcDays(today, -1);

  const [stocks, restocks, usages, movements] = await Promise.all([
    prisma.feedStock.findMany({ orderBy: { name: 'asc' } }),
    prisma.feedRestock.findMany({
      where: { restockedAt: { gte: yesterday, lt: addUtcDays(today, 1) } },
    }),
    prisma.feedUsage.findMany({
      where: { usedAt: { gte: yesterday, lt: addUtcDays(today, 1) } },
    }),
    listFeedMovements({ page: 1, pageSize: 5 }),
  ]);

  const todayRestocks = restocks.filter(
    (row) => row.restockedAt.getTime() >= today.getTime(),
  );
  const yesterdayRestocks = restocks.filter(
    (row) => row.restockedAt.getTime() < today.getTime(),
  );
  const todayUsages = usages.filter((row) => row.usedAt.getTime() >= today.getTime());
  const yesterdayUsages = usages.filter((row) => row.usedAt.getTime() < today.getTime());

  const lowStock = stocks
    .filter((stock) => feedStatus(stock.quantityKg, stock.reorderLevelKg) !== 'OK')
    .sort((a, b) => a.quantityKg - b.quantityKg)
    .map((stock) => ({
      id: stock.id,
      name: stock.name,
      feedType: stock.feedType,
      quantityKg: roundKg(stock.quantityKg),
      reorderLevelKg: stock.reorderLevelKg,
      status: feedStatus(stock.quantityKg, stock.reorderLevelKg),
    }));

  return {
    date: toIsoDate(today),
    yesterday: toIsoDate(yesterday),
    inventory: inventorySnapshot(stocks),
    today: {
      restockedKg: roundKg(todayRestocks.reduce((sum, row) => sum + row.quantityKg, 0)),
      restockCostKes: todayRestocks.reduce((sum, row) => sum + row.totalCostKes, 0),
      usedKg: roundKg(todayUsages.reduce((sum, row) => sum + row.quantityKg, 0)),
      restockCount: todayRestocks.length,
      usageCount: todayUsages.length,
    },
    yesterdayTotals: {
      restockedKg: roundKg(yesterdayRestocks.reduce((sum, row) => sum + row.quantityKg, 0)),
      restockCostKes: yesterdayRestocks.reduce((sum, row) => sum + row.totalCostKes, 0),
      usedKg: roundKg(yesterdayUsages.reduce((sum, row) => sum + row.quantityKg, 0)),
      restockCount: yesterdayRestocks.length,
      usageCount: yesterdayUsages.length,
    },
    lowStock,
    recentMovements: movements.items,
  };
}

export async function listFeedSuppliers() {
  return prisma.supplier.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, category: true, phone: true },
  });
}
