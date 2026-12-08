import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  createDisease,
  updateDisease,
  type DiseaseRecord,
  type MedicineRecord,
} from '../../api/health';
import type { FlockRecord } from '../../api/flocks';
import { ApiError } from '../../api/houses';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const diseaseSchema = z.object({
  flockId: z.string().min(1, 'Select a flock.'),
  medicineId: z.string(),
  diagnosis: z.string().trim().min(2, 'Enter the diagnosis.').max(200),
  affectedCount: z.coerce
    .number()
    .int('Enter a whole number.')
    .min(1, 'Affected count must be at least 1.'),
  treatmentNotes: z.string().trim().max(1000).optional(),
  recordedAt: z.string().min(1, 'Enter the record date.'),
});

type DiseaseInput = z.input<typeof diseaseSchema>;
type DiseaseValues = z.infer<typeof diseaseSchema>;

interface DiseaseRecordDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial: DiseaseRecord | null;
  flocks: FlockRecord[];
  medicines: MedicineRecord[];
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function DiseaseRecordDialog({
  open,
  mode,
  initial,
  flocks,
  medicines,
  openerRef,
  onClose,
  onSaved,
}: DiseaseRecordDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const flockSelectId = useId();
  const medicineSelectId = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const activeFlocks = flocks.filter((flock) => flock.status === 'ACTIVE');
  const flockOptions: Array<{
    id: string;
    batchCode: string;
    breed: string;
    currentCount: number;
  }> =
    mode === 'edit' && initial && !activeFlocks.some((flock) => flock.id === initial.flock.id)
      ? [
          {
            id: initial.flock.id,
            batchCode: initial.flock.batchCode,
            breed: initial.flock.breed,
            currentCount: 0,
          },
          ...activeFlocks,
        ]
      : activeFlocks;
  const defaultFlockId = activeFlocks[0]?.id ?? '';

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<DiseaseInput, unknown, DiseaseValues>({
    resolver: zodResolver(diseaseSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      flockId: defaultFlockId,
      medicineId: '',
      diagnosis: '',
      affectedCount: 1,
      treatmentNotes: '',
      recordedAt: todayIso(),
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
              medicineId: initial.medicineId ?? '',
              diagnosis: initial.diagnosis,
              affectedCount: initial.affectedCount,
              treatmentNotes: initial.treatmentNotes ?? '',
              recordedAt: initial.recordedAt.slice(0, 10),
            }
          : {
              flockId: defaultFlockId,
              medicineId: '',
              diagnosis: '',
              affectedCount: 1,
              treatmentNotes: '',
              recordedAt: todayIso(),
            },
      );
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [open, mode, initial, defaultFlockId, reset, openerRef]);

  const selectedFlockId = watch('flockId');
  const selectedFlock = flockOptions.find((flock) => flock.id === selectedFlockId);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const onSubmit = async (values: DiseaseValues) => {
    setServerError(null);
    const medicineId = values.medicineId || null;
    try {
      if (mode === 'edit' && initial) {
        const saved = await updateDisease(initial.id, {
          medicineId,
          diagnosis: values.diagnosis,
          affectedCount: values.affectedCount,
          treatmentNotes: values.treatmentNotes?.trim() || null,
          recordedAt: values.recordedAt,
        });
        onSaved(`Saved changes to the ${saved.diagnosis} record.`);
      } else {
        const saved = await createDisease({
          flockId: values.flockId,
          medicineId,
          diagnosis: values.diagnosis,
          affectedCount: values.affectedCount,
          treatmentNotes: values.treatmentNotes?.trim() || undefined,
          recordedAt: values.recordedAt,
        });
        onSaved(`Recorded ${saved.diagnosis} for ${saved.flock.batchCode}.`);
      }
      handleClose();
    } catch (error) {
      setServerError(
        error instanceof ApiError ? error.message : 'Could not save the disease record.',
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
      className="w-full max-w-[520px] rounded-dialog border border-rule bg-surface p-6 text-ink backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-section-title text-ink">
        {mode === 'edit' ? 'Edit disease record' : 'Record disease case'}
      </h2>
      {mode === 'edit' && initial ? (
        <p className="mt-1 text-body text-muted">{initial.flock.batchCode}</p>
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
          label="Diagnosis"
          placeholder="Coccidiosis, respiratory infection"
          error={errors.diagnosis?.message}
          {...register('diagnosis')}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Affected birds"
            type="number"
            inputMode="numeric"
            min={1}
            className="tabular-nums"
            error={errors.affectedCount?.message}
            {...register('affectedCount')}
          />
          <TextField
            label="Record date"
            type="date"
            error={errors.recordedAt?.message}
            {...register('recordedAt')}
          />
        </div>

        {selectedFlock && selectedFlock.currentCount > 0 ? (
          <p className="-mt-2 text-label text-muted tabular-nums">
            {selectedFlock.currentCount} birds currently in this flock.
          </p>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label htmlFor={medicineSelectId} className="text-label text-muted">
            Medicine used (optional)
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

        <TextField
          label="Treatment notes (optional)"
          placeholder="Symptoms, treatment plan, isolation notes"
          error={errors.treatmentNotes?.message}
          {...register('treatmentNotes')}
        />

        <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
          <Button variant="text" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving' : mode === 'edit' ? 'Save changes' : 'Record case'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
