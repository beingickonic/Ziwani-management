import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { createFeedUsage, type FeedStockRecord } from '../../api/feed';
import { ApiError, type HouseRecord } from '../../api/houses';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';

const kgFormatter = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 3 });

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const usageSchema = z.object({
  houseId: z.string().min(1, 'Select a house.'),
  flockId: z.string(),
  quantityKg: z.coerce.number().positive('Enter a quantity greater than zero.'),
  usedAt: z.string().min(1, 'Enter the usage date.'),
  notes: z.string().trim().max(500).optional(),
});

type UsageInput = z.input<typeof usageSchema>;
type UsageValues = z.infer<typeof usageSchema>;

interface FeedUsageDialogProps {
  open: boolean;
  item: FeedStockRecord | null;
  houses: HouseRecord[];
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function FeedUsageDialog({
  open,
  item,
  houses,
  openerRef,
  onClose,
  onSaved,
}: FeedUsageDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const houseSelectId = useId();
  const flockSelectId = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const activeHouses = houses.filter((house) => house.isActive);
  const defaultHouseId = activeHouses[0]?.id ?? '';

  const {
    register,
    handleSubmit,
    watch,
    getValues,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<UsageInput, unknown, UsageValues>({
    resolver: zodResolver(usageSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      houseId: defaultHouseId,
      flockId: '',
      quantityKg: '',
      usedAt: todayIso(),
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
        flockId: '',
        quantityKg: '',
        usedAt: todayIso(),
        notes: '',
      });
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [open, defaultHouseId, reset, openerRef]);

  const selectedHouseId = watch('houseId');
  const selectedHouse = activeHouses.find((house) => house.id === selectedHouseId);
  const flockOptions = selectedHouse?.activeFlocks ?? [];

  useEffect(() => {
    const house = activeHouses.find((candidate) => candidate.id === selectedHouseId);
    const current = getValues('flockId');
    if (current && !(house?.activeFlocks ?? []).some((flock) => flock.id === current)) {
      setValue('flockId', '');
    }
  }, [selectedHouseId, activeHouses, getValues, setValue]);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const onSubmit = async (values: UsageValues) => {
    if (!item) return;
    setServerError(null);
    try {
      const house = activeHouses.find((candidate) => candidate.id === values.houseId);
      await createFeedUsage({
        feedStockId: item.id,
        houseId: values.houseId,
        flockId: values.flockId || null,
        quantityKg: values.quantityKg,
        usedAt: values.usedAt,
        notes: values.notes?.trim() || undefined,
      });
      onSaved(
        `Recorded ${kgFormatter.format(values.quantityKg)} kg of ${item.name} for ${house?.code ?? 'the house'}.`,
      );
      handleClose();
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : 'Could not record feed usage.');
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
        Record feed use
      </h2>
      {item ? (
        <p className="mt-1 text-body text-muted tabular-nums">
          {item.name} · {kgFormatter.format(item.quantityKg)} kg available
        </p>
      ) : null}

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
            {activeHouses.length === 0 ? <option value="">No active houses available</option> : null}
            {activeHouses.map((house) => (
              <option key={house.id} value={house.id}>
                {house.code} · {house.name}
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
            <option value="">No flock / house-wide</option>
            {flockOptions.map((flock) => (
              <option key={flock.id} value={flock.id}>
                {flock.batchCode} · {flock.breed}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Quantity (kg)"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.001"
            className="tabular-nums"
            error={errors.quantityKg?.message}
            {...register('quantityKg')}
          />
          <TextField
            label="Usage date"
            type="date"
            error={errors.usedAt?.message}
            {...register('usedAt')}
          />
        </div>

        <TextField
          label="Notes (optional)"
          placeholder="Feeding round, house notes"
          error={errors.notes?.message}
          {...register('notes')}
        />

        <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
          <Button variant="text" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving' : 'Record use'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
