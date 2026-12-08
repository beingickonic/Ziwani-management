import { Role, VaccinationStatus } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  completeVaccination,
  createDisease,
  createMedicine,
  createVaccination,
  getHealthSummary,
  getTodayHealth,
  listDiseases,
  listMedicines,
  listVaccinations,
  updateDisease,
  updateMedicine,
  updateVaccination,
} from '../services/healthService.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const dateOnly = z.string().trim().regex(DATE_ONLY, 'Use the YYYY-MM-DD format.');
const nullableDateOnly = dateOnly.nullable();

const listMedicinesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(['OK', 'LOW', 'OUT']).optional(),
  expiry: z.enum(['EXPIRING', 'EXPIRED']).optional(),
});

const createMedicineSchema = z.object({
  name: z.string().trim().min(2, 'Medicine name must be at least 2 characters.').max(80),
  unit: z.string().trim().min(1, 'Enter the medicine unit.').max(30),
  openingQuantity: z.coerce.number().min(0, 'Opening quantity cannot be negative.').default(0),
  reorderLevel: z.coerce.number().min(0, 'Reorder level cannot be negative.').default(0),
  expiryDate: nullableDateOnly.optional(),
});

const updateMedicineSchema = z
  .object({
    name: z.string().trim().min(2, 'Medicine name must be at least 2 characters.').max(80).optional(),
    unit: z.string().trim().min(1, 'Enter the medicine unit.').max(30).optional(),
    quantity: z.coerce.number().min(0, 'Quantity cannot be negative.').optional(),
    reorderLevel: z.coerce.number().min(0, 'Reorder level cannot be negative.').optional(),
    expiryDate: nullableDateOnly.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update.',
  });

const listVaccinationsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.nativeEnum(VaccinationStatus).optional(),
  flockId: z.string().trim().min(1).optional(),
  houseId: z.string().trim().min(1).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const createVaccinationSchema = z.object({
  flockId: z.string().trim().min(1, 'Select a flock.'),
  medicineId: z.string().trim().min(1).nullable().optional(),
  vaccineName: z.string().trim().min(2, 'Enter the vaccine name.').max(120),
  scheduledDate: dateOnly,
  notes: z.string().trim().max(500).optional(),
});

const updateVaccinationSchema = z
  .object({
    vaccineName: z.string().trim().min(2, 'Enter the vaccine name.').max(120).optional(),
    scheduledDate: dateOnly.optional(),
    medicineId: z.string().trim().min(1).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    status: z.enum(['UPCOMING', 'SKIPPED']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update.',
  });

const completeVaccinationSchema = z.object({
  administeredAt: dateOnly.optional(),
  notes: z.string().trim().max(500).optional(),
});

const listDiseasesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  flockId: z.string().trim().min(1).optional(),
  houseId: z.string().trim().min(1).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const createDiseaseSchema = z.object({
  flockId: z.string().trim().min(1, 'Select a flock.'),
  medicineId: z.string().trim().min(1).nullable().optional(),
  diagnosis: z.string().trim().min(2, 'Enter the diagnosis.').max(200),
  affectedCount: z.coerce
    .number()
    .int('Enter a whole number.')
    .min(1, 'Affected count must be at least 1.'),
  treatmentNotes: z.string().trim().max(1000).optional(),
  recordedAt: dateOnly.optional(),
});

const updateDiseaseSchema = z
  .object({
    medicineId: z.string().trim().min(1).nullable().optional(),
    diagnosis: z.string().trim().min(2, 'Enter the diagnosis.').max(200).optional(),
    affectedCount: z.coerce
      .number()
      .int('Enter a whole number.')
      .min(1, 'Affected count must be at least 1.')
      .optional(),
    treatmentNotes: z.string().trim().max(1000).nullable().optional(),
    recordedAt: dateOnly.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update.',
  });

const summaryQuerySchema = z.object({
  from: dateOnly.optional(),
  to: dateOnly.optional(),
});

const READ_ROLES = [Role.ADMIN, Role.MANAGER, Role.WORKER, Role.DISPATCHER];
const HEALTH_WRITE_ROLES = [Role.ADMIN, Role.MANAGER, Role.WORKER];

export const healthRouter = Router();

healthRouter.use(requireAuth);

healthRouter.get('/today', requireRole(...READ_ROLES), async (_req, res, next) => {
  try {
    const health = await getTodayHealth();
    res.status(200).json({ health });
  } catch (error) {
    next(error);
  }
});

healthRouter.get('/summary', requireRole(...READ_ROLES), async (req, res, next) => {
  try {
    const parsed = summaryQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION',
        message: 'Invalid health summary query.',
        fields: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const summary = await getHealthSummary(parsed.data);
    res.status(200).json({ summary });
  } catch (error) {
    next(error);
  }
});

healthRouter.get('/medicines', requireRole(...READ_ROLES), async (req, res, next) => {
  try {
    const parsed = listMedicinesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION',
        message: 'Invalid medicine query.',
        fields: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const medicines = await listMedicines(parsed.data);
    res.status(200).json({ medicines });
  } catch (error) {
    next(error);
  }
});

healthRouter.post(
  '/medicines',
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res, next) => {
    try {
      const parsed = createMedicineSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid medicine data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const medicine = await createMedicine(parsed.data, req.user!.id);
      res.status(201).json({ medicine });
    } catch (error) {
      next(error);
    }
  },
);

healthRouter.patch(
  '/medicines/:id',
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res, next) => {
    try {
      const parsed = updateMedicineSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid medicine update.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const medicine = await updateMedicine(String(req.params.id), parsed.data, req.user!.id);
      res.status(200).json({ medicine });
    } catch (error) {
      next(error);
    }
  },
);

healthRouter.get('/vaccinations', requireRole(...READ_ROLES), async (req, res, next) => {
  try {
    const parsed = listVaccinationsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION',
        message: 'Invalid vaccination query.',
        fields: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const result = await listVaccinations(parsed.data);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

healthRouter.post(
  '/vaccinations',
  requireRole(...HEALTH_WRITE_ROLES),
  async (req, res, next) => {
    try {
      const parsed = createVaccinationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid vaccination data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const vaccination = await createVaccination(parsed.data, req.user!.id);
      res.status(201).json({ vaccination });
    } catch (error) {
      next(error);
    }
  },
);

healthRouter.patch(
  '/vaccinations/:id',
  requireRole(...HEALTH_WRITE_ROLES),
  async (req, res, next) => {
    try {
      const parsed = updateVaccinationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid vaccination update.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const vaccination = await updateVaccination(
        String(req.params.id),
        parsed.data,
        req.user!.id,
      );
      res.status(200).json({ vaccination });
    } catch (error) {
      next(error);
    }
  },
);

healthRouter.post(
  '/vaccinations/:id/complete',
  requireRole(...HEALTH_WRITE_ROLES),
  async (req, res, next) => {
    try {
      const parsed = completeVaccinationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid vaccination completion data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const vaccination = await completeVaccination(
        String(req.params.id),
        parsed.data,
        req.user!.id,
      );
      res.status(200).json({ vaccination });
    } catch (error) {
      next(error);
    }
  },
);

healthRouter.get('/diseases', requireRole(...READ_ROLES), async (req, res, next) => {
  try {
    const parsed = listDiseasesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION',
        message: 'Invalid disease query.',
        fields: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const result = await listDiseases(parsed.data);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

healthRouter.post(
  '/diseases',
  requireRole(...HEALTH_WRITE_ROLES),
  async (req, res, next) => {
    try {
      const parsed = createDiseaseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid disease record data.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const disease = await createDisease(parsed.data, req.user!.id);
      res.status(201).json({ disease });
    } catch (error) {
      next(error);
    }
  },
);

healthRouter.patch(
  '/diseases/:id',
  requireRole(...HEALTH_WRITE_ROLES),
  async (req, res, next) => {
    try {
      const parsed = updateDiseaseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION',
          message: 'Invalid disease record update.',
          fields: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const disease = await updateDisease(String(req.params.id), parsed.data, req.user!.id);
      res.status(200).json({ disease });
    } catch (error) {
      next(error);
    }
  },
);
