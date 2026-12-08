import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  createFeedRestock,
  fetchFeedSuppliers,
  type FeedStockRecord,
  type FeedSupplierOption,
} from '../../api/feed';
import { ApiError } from '../../api/houses';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';

const kgFormatter = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 3 });
const kesFormatter = new Intl.NumberFormat('en-KE');

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const restockSchema = z.object({
  supplierId: z.string(),
  quantityKg: z.coerce.number().positive('Enter a quantity greater than zero.'),
  totalCostKes: z.coerce
    .number()
    .int('Enter a whole number.')
    .min(0, 'Total cost cannot be negative.'),
  restockedAt: z.string().min(1, 'Enter the restock date.'),
  reference: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(500).optional(),
});

type RestockInput = z.input<typeof restockSchema>;
type RestockValues = z.infer<typeof restockSchema>;

interface FeedRestockDialogProps {
  open: boolean;
  item: FeedStockRecord | null;
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function FeedRestockDialog({
  open,
  item,
  openerRef,
  onClose,
  onSaved,
}: FeedRestockDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const supplierSelectId = useId();
  const [serverError, setServerError] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<FeedSupplierOption[]>([]);
  const [loadingSuppliers, setLoadingSuppliers] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RestockInput, unknown, RestockValues>({
    resolver: zodResolver(restockSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      supplierId: '',
      quantityKg: '',
      totalCostKes: '',
      restockedAt: todayIso(),
      reference: '',
      notes: '',
    },
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setServerError(null);
      reset({
        supplierId: '',
        quantityKg: '',
        totalCostKes: '',
        restockedAt: todayIso(),
        reference: '',
        notes: '',
      });
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [open, reset, openerRef]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingSuppliers(true);
    fetchFeedSuppliers()
      .then((rows) => {
        if (!cancelled) setSuppliers(rows);
      })
      .catch((error) => {
        if (!cancelled) {
          setServerError(
            error instanceof ApiError ? error.message : 'Could not load suppliers.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSuppliers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const onSubmit = async (values: RestockValues) => {
    if (!item) return;
    setServerError(null);
    try {
      await createFeedRestock({
        feedStockId: item.id,
        supplierId: values.supplierId || null,
        quantityKg: values.quantityKg,
        totalCostKes: values.totalCostKes,
        restockedAt: values.restockedAt,
        reference: values.reference?.trim() || undefined,
        notes: values.notes?.trim() || undefined,
      });
      onSaved(
        `Restocked ${kgFormatter.format(values.quantityKg)} kg of ${item.name} for ${kesFormatter.format(values.totalCostKes)} KSh.`,
      );
      handleClose();
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : 'Could not record the restock.');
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
        Restock feed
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
          <label htmlFor={supplierSelectId} className="text-label text-muted">
            Supplier (optional)
          </label>
          <select
            id={supplierSelectId}
            {...register('supplierId')}
            className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-surface"
          >
            <option value="">
              {loadingSuppliers ? 'Loading suppliers...' : 'No supplier / unknown'}
            </option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.name} · {supplier.category}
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
            label="Total cost (KSh)"
            type="number"
            inputMode="numeric"
            min={0}
            className="tabular-nums"
            error={errors.totalCostKes?.message}
            {...register('totalCostKes')}
          />
        </div>

        <TextField
          label="Restock date"
          type="date"
          error={errors.restockedAt?.message}
          {...register('restockedAt')}
        />

        <TextField
          label="Delivery reference (optional)"
          placeholder="Invoice or delivery note"
          error={errors.reference?.message}
          {...register('reference')}
        />

        <TextField
          label="Notes (optional)"
          placeholder="Supplier, vehicle, condition notes"
          error={errors.notes?.message}
          {...register('notes')}
        />

        <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
          <Button variant="text" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving' : 'Record restock'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
