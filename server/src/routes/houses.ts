import { HouseType, Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  createHouse,
  listHouses,
  setHouseActive,
  updateHouse,
} from '../services/houseService.js';

const HOUSE_CODE_REGEX = /^[A-Za-z0-9_-]{2,16}$/;

const createHouseSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(HOUSE_CODE_REGEX, 'House code must be 2–16 alphanumeric, dash, or underscore characters.'),
  name: z.string().trim().min(2, 'House name must be at least 2 characters.').max(80),
  type: z.nativeEnum(HouseType),
  capacity: z.coerce.number().int('Capacity must be a whole number.').min(1, 'Capacity must be at least 1.'),
});

const updateHouseSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(HOUSE_CODE_REGEX, 'House code must be 2–16 alphanumeric, dash, or underscore characters.')
      .optional(),
    name: z.string().trim().min(2, 'House name must be at least 2 characters.').max(80).optional(),
    type: z.nativeEnum(HouseType).optional(),
    capacity: z.coerce
      .number()
      .int('Capacity must be a whole number.')
      .min(1, 'Capacity must be at least 1.')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update.',
  });

const statusSchema = z.object({
  isActive: z.boolean(),
});

export const housesRouter = Router();

housesRouter.use(requireAuth);

housesRouter.get(
  '/',
  requireRole(Role.ADMIN, Role.MANAGER, Role.WORKER, Role.DISPATCHER),
  async (req, res, next) => {
    try {
      const includeInactive = req.query.includeInactive !== 'false';
      const houses = await listHouses(includeInactive);
      res.status(200).json({ houses });
    } catch (error) {
      next(error);
    }
  },
);

housesRouter.post(
  '/',
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res, next) => {
    try {
      const parsed = createHouseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid house data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const house = await createHouse(parsed.data, req.user!.id);
      res.status(201).json({ house });
    } catch (error) {
      next(error);
    }
  },
);

housesRouter.patch(
  '/:id',
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res, next) => {
    try {
      const parsed = updateHouseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid house update data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const house = await updateHouse(String(req.params.id), parsed.data, req.user!.id);
      res.status(200).json({ house });
    } catch (error) {
      next(error);
    }
  },
);

housesRouter.patch(
  '/:id/status',
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res, next) => {
    try {
      const parsed = statusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid house status payload.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const house = await setHouseActive(String(req.params.id), parsed.data.isActive, req.user!.id);
      res.status(200).json({ house });
    } catch (error) {
      next(error);
    }
  },
);
