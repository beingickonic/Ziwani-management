import { FlockCategory, FlockStatus, Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  createFlock,
  getFlockById,
  listFlocks,
  recordMortality,
  recordWeight,
  updateFlock,
} from '../services/flockService.js';

const BATCH_CODE_REGEX = /^[A-Za-z0-9_-]{2,24}$/;

const createFlockSchema = z.object({
  batchCode: z
    .string()
    .trim()
    .regex(BATCH_CODE_REGEX, 'Batch code must be 2–24 letters, numbers, dashes, or underscores.'),
  breed: z.string().trim().min(2, 'Enter a breed.').max(80),
  category: z.nativeEnum(FlockCategory),
  dateOfBirth: z.coerce.date(),
  initialCount: z.coerce.number().int('Enter a whole number.').min(1, 'Initial count must be at least 1.'),
  houseId: z.string().trim().min(1).nullable().optional(),
  notes: z.string().trim().max(500).optional(),
});

const updateFlockSchema = z
  .object({
    breed: z.string().trim().min(2).max(80).optional(),
    category: z.nativeEnum(FlockCategory).optional(),
    houseId: z.string().trim().min(1).nullable().optional(),
    status: z.nativeEnum(FlockStatus).optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update.',
  });

const mortalitySchema = z.object({
  count: z.coerce.number().int('Enter a whole number.').min(1, 'Mortality count must be at least 1.'),
  recordedAt: z.coerce.date().optional(),
  cause: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
});

const weightSchema = z.object({
  avgWeightGrams: z.coerce
    .number()
    .int('Enter a whole number in grams.')
    .min(1, 'Average weight must be greater than 0.'),
  sampleSize: z.coerce
    .number()
    .int('Enter a whole number.')
    .min(1, 'Sample size must be at least 1.'),
  recordedAt: z.coerce.date().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const flocksRouter = Router();

flocksRouter.use(requireAuth);

flocksRouter.get(
  '/',
  requireRole(Role.ADMIN, Role.MANAGER, Role.WORKER, Role.DISPATCHER),
  async (req, res, next) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const houseId = typeof req.query.houseId === 'string' ? req.query.houseId : undefined;
      const category =
        typeof req.query.category === 'string' &&
        (Object.values(FlockCategory) as string[]).includes(req.query.category)
          ? (req.query.category as FlockCategory)
          : undefined;
      const status =
        typeof req.query.status === 'string' &&
        (Object.values(FlockStatus) as string[]).includes(req.query.status)
          ? (req.query.status as FlockStatus)
          : undefined;

      const flocks = await listFlocks({ search, houseId, category, status });
      res.status(200).json({ flocks });
    } catch (error) {
      next(error);
    }
  },
);

flocksRouter.get(
  '/:id',
  requireRole(Role.ADMIN, Role.MANAGER, Role.WORKER, Role.DISPATCHER),
  async (req, res, next) => {
    try {
      const flock = await getFlockById(String(req.params.id));
      res.status(200).json({ flock });
    } catch (error) {
      next(error);
    }
  },
);

flocksRouter.post(
  '/',
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res, next) => {
    try {
      const parsed = createFlockSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid flock data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const flock = await createFlock(parsed.data, req.user!.id);
      res.status(201).json({ flock });
    } catch (error) {
      next(error);
    }
  },
);

flocksRouter.patch(
  '/:id',
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res, next) => {
    try {
      const parsed = updateFlockSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid flock update data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const flock = await updateFlock(String(req.params.id), parsed.data, req.user!.id);
      res.status(200).json({ flock });
    } catch (error) {
      next(error);
    }
  },
);

flocksRouter.post(
  '/:id/mortality',
  requireRole(Role.ADMIN, Role.MANAGER, Role.WORKER),
  async (req, res, next) => {
    try {
      const parsed = mortalitySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid mortality data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const result = await recordMortality(String(req.params.id), parsed.data, req.user!.id);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  },
);

flocksRouter.post(
  '/:id/weights',
  requireRole(Role.ADMIN, Role.MANAGER, Role.WORKER),
  async (req, res, next) => {
    try {
      const parsed = weightSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid weight data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const weightRecord = await recordWeight(String(req.params.id), parsed.data, req.user!.id);
      res.status(201).json({ weightRecord });
    } catch (error) {
      next(error);
    }
  },
);
