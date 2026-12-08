import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  createVaccination,
  updateVaccination,
  type MedicineRecord,
  type VaccinationRecord,
} from '../../api/health';
import type { FlockRecord } from '../../api/flocks';
import { ApiError } from '../../api/houses';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const vaccinationSchema = z.object({
  flockId: z.string().min(1, 'Select a flock.'),
  vaccineName: z.string().trim().min(2, 'Enter the vaccine name.').max(120),
  scheduledDate: z.string().min(1, 'Enter the scheduled date.'),
  medicineId: z.string(),
  notes: z.string().trim().max(500).optional(),
});

type VaccinationInput = z.input<typeof vaccinationSchema>;
type VaccinationValues = z.infer<typeof vaccinationSchema>;

interface VaccinationDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial: VaccinationRecord | null;
  flocks: FlockRecord[];
  medicines: MedicineRecord[];
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function VaccinationDialog({
  open,
  mode,
  initial,
  flocks,
  medicines,
  openerRef,
  onClose,
  onSaved,
}: VaccinationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const flockSelectId = useId();
  const medicineSelectId = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const activeFlocks = flocks.filter((flock) => flock.status === 'ACTIVE');
  const flockOptions: Array<{ id: string; batchCode: string; breed: string }> =
    mode === 'edit' && initial && !activeFlocks.some((flock) => flock.id === initial.flock.id)
      ? [
          {
            id: initial.flock.id,
            batchCode: initial.flock.batchCode,
            breed: initial.flock.breed,
          },
          ...activeFlocks,
        ]
      : activeFlocks;
  const defaultFlockId = activeFlocks[0]?.id ?? '';

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<VaccinationInput, unknown, VaccinationValues>({
    resolver: zodResolver(vaccinationSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      flockId: defaultFlockId,
      vaccineName: '',
      scheduledDate: todayIso(),
      medicineId: '',
      notes: '',
    },
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setServerError(null);
      reset(
        mode === 'edit' && initial
          ? {
              flockId: initial.flockId,
              vaccineName: initial.vaccineName,
              scheduledDate: initial.scheduledDate.slice(0, 10),
              medicineId: initial.medicineId ?? '',
              notes: initial.notes ?? '',
            }
          : {
              flockId: defaultFlockId,
              vaccineName: '',
              scheduledDate: todayIso(),
              medicineId: '',
              notes: '',
            },
      );
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [open, mode, initial, defaultFlockId, reset, openerRef]);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const onSubmit = async (values: VaccinationValues) => {
    setServerError(null);
    const medicineId = values.medicineId || null;
    try {
      if (mode === 'edit' && initial) {
        const saved = await updateVaccination(initial.id, {
          vaccineName: values.vaccineName,
          scheduledDate: values.scheduledDate,
          medicineId,
          notes: values.notes?.trim() || null,
        });
        onSaved(`Saved changes to ${saved.vaccineName}.`);
      } else {
        const saved = await createVaccination({
          flockId: values.flockId,
          medicineId,
          vaccineName: values.vaccineName,
          scheduledDate: values.scheduledDate,
          notes: values.notes?.trim() || undefined,
        });
        onSaved(
          `Scheduled ${saved.vaccineName} for ${saved.flock.batchCode} on ${saved.scheduledDate.slice(0, 10)}.`,
        );
      }
      handleClose();
    } catch (error) {
      setServerError(
        error instanceof ApiError ? error.message : 'Could not save the vaccination.',
      );
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      className="w-full max-w-[480px] rounded-dialog border border-rule bg-surface p-6 text-ink backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-section-title text-ink">
        {mode === 'edit' ? 'Edit vaccination' : 'Schedule vaccination'}
      </h2>
      {mode === 'edit' && initial ? (
        <p className="mt-1 text-body text-muted">
          {initial.flock.batchCode} · {initial.status.toLowerCase()}
        </p>
      ) : null}

      {serverError ? (
        <div className="mt-4">
          <Alert status="critical">{serverError}</Alert>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={flockSelectId} className="text-label text-muted">
            Flock
          </label>
          <select
            id={flockSelectId}
            {...register('flockId')}
            disabled={mode === 'edit'}
            className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-surface disabled:opacity-70"
          >
            {flockOptions.length === 0 ? (
              <option value="">No active flocks available</option>
            ) : null}
            {flockOptions.map((flock) => (
              <option key={flock.id} value={flock.id}>
                {flock.batchCode} · {flock.breed}
              </option>
            ))}
          </select>
          {errors.flockId ? (
            <p className="text-label text-critical">{errors.flockId.message}</p>
          ) : null}
        </div>

        <TextField
          label="Vaccine name"
          placeholder="Newcastle, Gumboro, Fowl Pox"
          error={errors.vaccineName?.message}
          {...register('vaccineName')}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Scheduled date"
            type="date"
            error={errors.scheduledDate?.message}
            {...register('scheduledDate')}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor={medicineSelectId} className="text-label text-muted">
              Medicine (optional)
            </label>
            <select
              id={medicineSelectId}
              {...register('medicineId')}
              className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-surface"
            >
              <option value="">No medicine linked</option>
              {medicines.map((medicine) => (
                <option key={medicine.id} value={medicine.id}>
                  {medicine.name} · {medicine.unit}
                </option>
              ))}
            </select>
          </div>
        </div>

        <TextField
          label="Notes (optional)"
          placeholder="Dosage, route, vet instructions"
          error={errors.notes?.message}
          {...register('notes')}
        />

        <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
          <Button variant="text" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting
              ? 'Saving'
              : mode === 'edit'
                ? 'Save changes'
                : 'Schedule vaccination'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
