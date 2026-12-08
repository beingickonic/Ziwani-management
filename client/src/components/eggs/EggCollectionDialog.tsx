import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  createEggCollection,
  updateEggCollection,
  type EggCollectionRecord,
} from '../../api/eggs';
import { ApiError, type HouseRecord } from '../../api/houses';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';

const numberFormatter = new Intl.NumberFormat('en-KE');
const dateFormatter = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function formatDateOnly(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return dateFormatter.format(new Date(y, m - 1, d));
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const eggCollectionSchema = z
  .object({
    houseId: z.string().min(1, 'Select a house.'),
    flockId: z.string(),
    collectedDate: z.string().min(1, 'Enter the collection date.'),
    totalEggs: z.coerce
      .number()
      .int('Enter a whole number.')
      .min(0, 'Total eggs cannot be negative.'),
    fertileEggs: z.coerce
      .number()
      .int('Enter a whole number.')
      .min(0, 'Fertile eggs cannot be negative.'),
    brokenEggs: z.coerce
      .number()
      .int('Enter a whole number.')
      .min(0, 'Broken eggs cannot be negative.'),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((values) => values.fertileEggs + values.brokenEggs <= values.totalEggs, {
    message: 'Fertile and broken eggs cannot be more than the total eggs collected.',
    path: ['brokenEggs'],
  });

type EggCollectionInput = z.input<typeof eggCollectionSchema>;
type EggCollectionValues = z.infer<typeof eggCollectionSchema>;

export interface EggCollectionDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  houses: HouseRecord[];
  initial: EggCollectionRecord | null;
  defaultHouseId: string;
  defaultDate: string;
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function EggCollectionDialog({
  open,
  mode,
  houses,
  initial,
  defaultHouseId,
  defaultDate,
  openerRef,
  onClose,
  onSaved,
}: EggCollectionDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const houseSelectId = useId();
  const flockSelectId = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const activeHouses = houses.filter((house) => house.isActive);
  const activeEggHouses = activeHouses.filter((house) => house.type !== 'CHICKS');
  const houseOptions =
    mode === 'edit' && initial
      ? houses.filter(
          (house) => (house.isActive && house.type !== 'CHICKS') || house.id === initial.houseId,
        )
      : activeEggHouses;

  const {
    register,
    handleSubmit,
    watch,
    getValues,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EggCollectionInput, unknown, EggCollectionValues>({
    resolver: zodResolver(eggCollectionSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      houseId: defaultHouseId,
      flockId: '',
      collectedDate: defaultDate || todayIso(),
      totalEggs: '',
      fertileEggs: 0,
      brokenEggs: 0,
      notes: '',
    },
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setServerError(null);
      if (mode === 'edit' && initial) {
        reset({
          houseId: initial.houseId,
          flockId: initial.flockId ?? '',
          collectedDate: initial.collectedDate.slice(0, 10),
          totalEggs: initial.totalEggs,
          fertileEggs: initial.fertileEggs,
          brokenEggs: initial.brokenEggs,
          notes: initial.notes ?? '',
        });
      } else {
        const firstActiveHouse =
          houses.find((house) => house.isActive && house.type !== 'CHICKS') ??
          houses.find((house) => house.isActive);
        reset({
          houseId: defaultHouseId || firstActiveHouse?.id || '',
          flockId: '',
          collectedDate: defaultDate || todayIso(),
          totalEggs: '',
          fertileEggs: 0,
          brokenEggs: 0,
          notes: '',
        });
      }
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [open, mode, initial, defaultHouseId, defaultDate, houses, reset, openerRef]);

  const selectedHouseId = watch('houseId');
  const selectedHouse = houseOptions.find((house) => house.id === selectedHouseId);
  const flockOptions = selectedHouse?.activeFlocks ?? [];

  useEffect(() => {
    const house = houses.find((candidate) => candidate.id === selectedHouseId);
    const current = getValues('flockId');
    if (current && !(house?.activeFlocks ?? []).some((flock) => flock.id === current)) {
      setValue('flockId', '');
    }
  }, [selectedHouseId, houses, getValues, setValue]);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const onSubmit = async (values: EggCollectionValues) => {
    setServerError(null);
    try {
      const base = {
        houseId: values.houseId,
        flockId: values.flockId ? values.flockId : null,
        collectedDate: values.collectedDate,
        totalEggs: values.totalEggs,
        fertileEggs: values.fertileEggs,
        brokenEggs: values.brokenEggs,
      };

      if (mode === 'edit' && initial) {
        const saved = await updateEggCollection(initial.id, {
          ...base,
          notes: values.notes?.trim() ? values.notes.trim() : null,
        });
        onSaved(
          `Updated the ${formatDateOnly(saved.collectedDate)} collection for ${saved.house.code}.`,
        );
      } else {
        const saved = await createEggCollection({
          ...base,
          notes: values.notes?.trim() || undefined,
        });
        onSaved(
          `Recorded ${numberFormatter.format(saved.totalEggs)} eggs for ${saved.house.code} on ${formatDateOnly(saved.collectedDate)}.`,
        );
      }
      handleClose();
    } catch (error) {
      setServerError(
        error instanceof ApiError ? error.message : 'Could not save the egg collection.',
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
      className="w-full max-w-[440px] rounded-dialog border border-rule bg-surface p-6 text-ink backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-section-title text-ink">
        {mode === 'edit' ? 'Correct collection' : 'Record eggs'}
      </h2>

      {serverError ? (
        <div className="mt-4">
          <Alert status="critical">{serverError}</Alert>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={houseSelectId} className="text-label text-muted">
            House
          </label>
          <select
            id={houseSelectId}
            {...register('houseId')}
            className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-surface"
          >
            {houseOptions.length === 0 ? <option value="">No houses available</option> : null}
            {houseOptions.map((house) => (
              <option key={house.id} value={house.id}>
                {house.code} · {house.name}
                {house.isActive ? '' : ' (inactive)'}
              </option>
            ))}
          </select>
          {errors.houseId ? (
            <p className="text-label text-critical">{errors.houseId.message}</p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={flockSelectId} className="text-label text-muted">
            Flock (optional)
          </label>
          <select
            id={flockSelectId}
            {...register('flockId')}
            className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-surface"
          >
            <option value="">No flock / unassigned</option>
            {flockOptions.map((flock) => (
              <option key={flock.id} value={flock.id}>
                {flock.batchCode} · {flock.breed}
              </option>
            ))}
          </select>
        </div>

        <TextField
          label="Collection date"
          type="date"
          error={errors.collectedDate?.message}
          {...register('collectedDate')}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <TextField
            label="Total eggs"
            type="number"
            inputMode="numeric"
            min={0}
            className="tabular-nums"
            error={errors.totalEggs?.message}
            {...register('totalEggs')}
          />
          <TextField
            label="Fertile"
            type="number"
            inputMode="numeric"
            min={0}
            className="tabular-nums"
            error={errors.fertileEggs?.message}
            {...register('fertileEggs')}
          />
          <TextField
            label="Broken"
            type="number"
            inputMode="numeric"
            min={0}
            className="tabular-nums"
            error={errors.brokenEggs?.message}
            {...register('brokenEggs')}
          />
        </div>

        <TextField
          label="Notes (optional)"
          placeholder="Weather, feed change, handling notes"
          error={errors.notes?.message}
          {...register('notes')}
        />

        <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
          <Button variant="text" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving' : mode === 'edit' ? 'Save changes' : 'Record collection'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
