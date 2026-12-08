import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ApiError } from '../../api/houses';
import type { RecordEggsInput } from '../../hooks/useToday';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';
import type { HouseRow } from '../../types/today';

const numberFormatter = new Intl.NumberFormat('en-KE');

const recordEggsSchema = z
  .object({
    houseId: z.string().min(1, 'Select a house.'),
    eggsCollected: z.coerce
      .number()
      .int('Enter a whole number.')
      .min(0, 'Cannot be negative.'),
    fertile: z.coerce.number().int('Enter a whole number.').min(0, 'Cannot be negative.'),
    broken: z.coerce.number().int('Enter a whole number.').min(0, 'Cannot be negative.'),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((vals) => vals.fertile + vals.broken <= vals.eggsCollected, {
    message: "Fertile and broken eggs can't be more than the eggs collected.",
    path: ['broken'],
  });

type RecordEggsValues = z.infer<typeof recordEggsSchema>;
type RecordEggsInputValues = z.input<typeof recordEggsSchema>;

interface RecordEggsDialogProps {
  open: boolean;
  houses: HouseRow[];
  initialHouseCode: string;
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSave: (input: RecordEggsInput) => Promise<void>;
}

export function RecordEggsDialog({
  open,
  houses,
  initialHouseCode,
  openerRef,
  onClose,
  onSave,
}: RecordEggsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const houseSelectId = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const layerHouses = houses.filter((house) => !house.isChicks);
  const defaultHouseId =
    layerHouses.find((house) => house.code === initialHouseCode)?.id ??
    layerHouses[0]?.id ??
    '';

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RecordEggsInputValues, unknown, RecordEggsValues>({
    resolver: zodResolver(recordEggsSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      houseId: defaultHouseId,
      eggsCollected: '',
      fertile: 0,
      broken: 0,
      notes: '',
    },
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setServerError(null);
      reset({
        houseId: defaultHouseId,
        eggsCollected: '',
        fertile: 0,
        broken: 0,
        notes: '',
      });
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [open, initialHouseCode, defaultHouseId, reset, openerRef]);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const selectedHouseId = watch('houseId');
  const selectedHouse = layerHouses.find((house) => house.id === selectedHouseId);
  const yesterdayCount = selectedHouse?.eggsYesterday;

  const onSubmit = async (values: RecordEggsValues) => {
    setServerError(null);
    try {
      await onSave({
        houseId: values.houseId,
        totalEggs: values.eggsCollected,
        fertileEggs: values.fertile,
        brokenEggs: values.broken,
        notes: values.notes?.trim() || undefined,
      });
      handleClose();
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : 'Could not record eggs.');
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
      className="w-full max-w-[400px] rounded-dialog border border-rule bg-surface p-6 text-ink backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-section-title text-ink">
        Record eggs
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
            {layerHouses.length === 0 ? <option value="">No layer houses available</option> : null}
            {layerHouses.map((house) => (
              <option key={house.id} value={house.id}>
                {house.code} · {house.flockLabel}
              </option>
            ))}
          </select>
          {errors.houseId ? (
            <p className="text-label text-critical">{errors.houseId.message}</p>
          ) : null}
        </div>

        <div>
          <TextField
            label="Eggs collected"
            type="number"
            inputMode="numeric"
            min={0}
            className="tabular-nums"
            error={errors.eggsCollected?.message}
            {...register('eggsCollected')}
          />
          {yesterdayCount !== null && yesterdayCount !== undefined ? (
            <p className="mt-1 text-label text-muted tabular-nums">
              Yesterday: {numberFormatter.format(yesterdayCount)}
            </p>
          ) : null}
        </div>

        <TextField
          label="Of which fertile"
          type="number"
          inputMode="numeric"
          min={0}
          className="tabular-nums"
          error={errors.fertile?.message}
          {...register('fertile')}
        />

        <TextField
          label="Broken"
          type="number"
          inputMode="numeric"
          min={0}
          className="tabular-nums"
          error={errors.broken?.message}
          {...register('broken')}
        />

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
            {isSubmitting ? 'Saving' : 'Save'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
