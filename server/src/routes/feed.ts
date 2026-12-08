import { Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  createFeedRestock,
  createFeedStock,
  createFeedUsage,
  getFeedItemById,
  getFeedSummary,
  getTodayFeed,
  listFeedItems,
  listFeedMovements,
  listFeedSuppliers,
  updateFeedStock,
} from '../services/feedService.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const dateOnly = z.string().trim().regex(DATE_ONLY, 'Use the YYYY-MM-DD format.');

const listItemsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  feedType: z.string().trim().max(50).optional(),
  status: z.enum(['OK', 'LOW', 'OUT']).optional(),
});

const createFeedItemSchema = z.object({
  name: z.string().trim().min(2, 'Feed name must be at least 2 characters.').max(80),
  feedType: z.string().trim().min(2, 'Feed type must be at least 2 characters.').max(50),
  openingQuantityKg: z.coerce.number().min(0, 'Opening stock cannot be negative.').default(0),
  reorderLevelKg: z.coerce.number().min(0, 'Reorder level cannot be negative.').default(0),
  unitCostKes: z.coerce
    .number()
    .int('Unit cost must be a whole number.')
    .min(0, 'Unit cost cannot be negative.')
    .default(0),
});

const updateFeedItemSchema = z
  .object({
    name: z.string().trim().min(2, 'Feed name must be at least 2 characters.').max(80).optional(),
    feedType: z.string().trim().min(2, 'Feed type must be at least 2 characters.').max(50).optional(),
    reorderLevelKg: z.coerce.number().min(0, 'Reorder level cannot be negative.').optional(),
    unitCostKes: z.coerce
      .number()
      .int('Unit cost must be a whole number.')
      .min(0, 'Unit cost cannot be negative.')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update.',
  });

const createRestockSchema = z.object({
  feedStockId: z.string().trim().min(1, 'Select a feed item.'),
  supplierId: z.string().trim().min(1).nullable().optional(),
  quantityKg: z.coerce.number().positive('Restock quantity must be greater than zero.'),
  totalCostKes: z.coerce
    .number()
    .int('Total cost must be a whole number.')
    .min(0, 'Total cost cannot be negative.'),
  restockedAt: dateOnly.optional(),
  reference: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(500).optional(),
});

const createUsageSchema = z.object({
  feedStockId: z.string().trim().min(1, 'Select a feed item.'),
  houseId: z.string().trim().min(1, 'Select a house.'),
  flockId: z.string().trim().min(1).nullable().optional(),
  quantityKg: z.coerce.number().positive('Usage quantity must be greater than zero.'),
  usedAt: dateOnly.optional(),
  notes: z.string().trim().max(500).optional(),
});

const movementsQuerySchema = z.object({
  feedStockId: z.string().trim().min(1).optional(),
  houseId: z.string().trim().min(1).optional(),
  type: z.enum(['INITIAL', 'RESTOCK', 'USAGE']).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

const summaryQuerySchema = z.object({
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  feedStockId: z.string().trim().min(1).optional(),
});

const READ_ROLES = [Role.ADMIN, Role.MANAGER, Role.WORKER, Role.DISPATCHER];

export const feedRouter = Router();

feedRouter.use(requireAuth);

feedRouter.get('/today', requireRole(...READ_ROLES), async (_req, res, next) => {
  try {
    const feed = await getTodayFeed();
    res.status(200).json({ feed });
  } catch (error) {
    next(error);
  }
});

feedRouter.get('/summary', requireRole(...READ_ROLES), async (req, res, next) => {
  try {
    const parsed = summaryQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION',
        message: 'Invalid feed summary query.',
        fields: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const summary = await getFeedSummary(parsed.data);
    res.status(200).json({ summary });
  } catch (error) {
    next(error);
  }
});

feedRouter.get('/suppliers', requireRole(...READ_ROLES), async (_req, res, next) => {
  try {
    const suppliers = await listFeedSuppliers();
    res.status(200).json({ suppliers });
  } catch (error) {
    next(error);
  }
});

feedRouter.get('/movements', requireRole(...READ_ROLES), async (req, res, next) => {
  try {
    const parsed = movementsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION',
        message: 'Invalid feed movement query.',
        fields: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const result = await listFeedMovements(parsed.data);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

feedRouter.get('/items', requireRole(...READ_ROLES), async (req, res, next) => {
  try {
    const parsed = listItemsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION',
        message: 'Invalid feed item query.',
        fields: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const items = await listFeedItems(parsed.data);
    res.status(200).json({ items });
  } catch (error) {
    next(error);
  }
});

feedRouter.get('/items/:id', requireRole(...READ_ROLES), async (req, res, next) => {
  try {
    const item = await getFeedItemById(String(req.params.id));
    res.status(200).json({ item });
  } catch (error) {
    next(error);
  }
});

feedRouter.post(
  '/items',
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res, next) => {
    try {
      const parsed = createFeedItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid feed item data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const item = await createFeedStock(parsed.data, req.user!.id);
      res.status(201).json({ item });
    } catch (error) {
      next(error);
    }
  },
);

feedRouter.patch(
  '/items/:id',
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res, next) => {
    try {
      const parsed = updateFeedItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid feed item update.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const item = await updateFeedStock(String(req.params.id), parsed.data, req.user!.id);
      res.status(200).json({ item });
    } catch (error) {
      next(error);
    }
  },
);

feedRouter.post(
  '/restocks',
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res, next) => {
    try {
      const parsed = createRestockSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid feed restock data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const result = await createFeedRestock(parsed.data, req.user!.id);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  },
);

feedRouter.post(
  '/usages',
  requireRole(Role.ADMIN, Role.MANAGER, Role.WORKER),
  async (req, res, next) => {
    try {
      const parsed = createUsageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid feed usage data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const result = await createFeedUsage(parsed.data, req.user!.id);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  },
);
