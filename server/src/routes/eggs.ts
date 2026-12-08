import { Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  createEggCollection,
  getEggCollectionById,
  getProductionSummary,
  getTodayProduction,
  listEggCollections,
  updateEggCollection,
} from '../services/eggService.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const dateOnly = z.string().trim().regex(DATE_ONLY, 'Use the YYYY-MM-DD format.');

const listQuerySchema = z.object({
  houseId: z.string().trim().min(1).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const summaryQuerySchema = z.object({
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  houseId: z.string().trim().min(1).optional(),
});

const createEggCollectionSchema = z
  .object({
    houseId: z.string().trim().min(1, 'Select a house.'),
    flockId: z.string().trim().min(1).nullable().optional(),
    collectedDate: dateOnly,
    totalEggs: z.coerce
      .number()
      .int('Enter a whole number.')
      .min(0, 'Total eggs cannot be negative.'),
    fertileEggs: z.coerce
      .number()
      .int('Enter a whole number.')
      .min(0, 'Fertile eggs cannot be negative.')
      .default(0),
    brokenEggs: z.coerce
      .number()
      .int('Enter a whole number.')
      .min(0, 'Broken eggs cannot be negative.')
      .default(0),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((data) => data.fertileEggs + data.brokenEggs <= data.totalEggs, {
    message: 'Fertile and broken eggs cannot be more than the total eggs collected.',
    path: ['brokenEggs'],
  });

const updateEggCollectionSchema = z
  .object({
    houseId: z.string().trim().min(1).optional(),
    flockId: z.string().trim().min(1).nullable().optional(),
    collectedDate: dateOnly.optional(),
    totalEggs: z.coerce.number().int('Enter a whole number.').min(0).optional(),
    fertileEggs: z.coerce.number().int('Enter a whole number.').min(0).optional(),
    brokenEggs: z.coerce.number().int('Enter a whole number.').min(0).optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update.',
  });

export const eggsRouter = Router();

eggsRouter.use(requireAuth);

eggsRouter.get(
  '/today',
  requireRole(Role.ADMIN, Role.MANAGER, Role.WORKER, Role.DISPATCHER),
  async (_req, res, next) => {
    try {
      const production = await getTodayProduction();
      res.status(200).json({ production });
    } catch (error) {
      next(error);
    }
  },
);

eggsRouter.get(
  '/summary',
  requireRole(Role.ADMIN, Role.MANAGER, Role.WORKER, Role.DISPATCHER),
  async (req, res, next) => {
    try {
      const parsed = summaryQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid summary query.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const summary = await getProductionSummary(parsed.data);
      res.status(200).json({ summary });
    } catch (error) {
      next(error);
    }
  },
);

eggsRouter.get(
  '/',
  requireRole(Role.ADMIN, Role.MANAGER, Role.WORKER, Role.DISPATCHER),
  async (req, res, next) => {
    try {
      const parsed = listQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid collection query.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const result = await listEggCollections(parsed.data);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  },
);

eggsRouter.get(
  '/:id',
  requireRole(Role.ADMIN, Role.MANAGER, Role.WORKER, Role.DISPATCHER),
  async (req, res, next) => {
    try {
      const collection = await getEggCollectionById(String(req.params.id));
      res.status(200).json({ collection });
    } catch (error) {
      next(error);
    }
  },
);

eggsRouter.post(
  '/',
  requireRole(Role.ADMIN, Role.MANAGER, Role.WORKER),
  async (req, res, next) => {
    try {
      const parsed = createEggCollectionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid egg collection data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const collection = await createEggCollection(parsed.data, req.user!.id);
      res.status(201).json({ collection });
    } catch (error) {
      next(error);
    }
  },
);

eggsRouter.patch(
  '/:id',
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res, next) => {
    try {
      const parsed = updateEggCollectionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid egg collection update.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const collection = await updateEggCollection(
        String(req.params.id),
        parsed.data,
        req.user!.id,
      );
      res.status(200).json({ collection });
    } catch (error) {
      next(error);
    }
  },
);
