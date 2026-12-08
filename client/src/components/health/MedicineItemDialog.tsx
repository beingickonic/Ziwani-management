import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  createMedicine,
  updateMedicine,
  type MedicineRecord,
} from '../../api/health';
import { ApiError } from '../../api/houses';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';

const quantityFormatter = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 3 });

const medicineSchema = z.object({
  name: z.string().trim().min(2, 'Enter a medicine name.').max(80),
  unit: z.string().trim().min(1, 'Enter the medicine unit.').max(30),
  quantity: z.coerce.number().min(0, 'Quantity cannot be negative.'),
  reorderLevel: z.coerce.number().min(0, 'Reorder level cannot be negative.'),
  expiryDate: z.string(),
});

type MedicineInput = z.input<typeof medicineSchema>;
type MedicineValues = z.infer<typeof medicineSchema>;

interface MedicineItemDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial: MedicineRecord | null;
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function MedicineItemDialog({
  open,
  mode,
  initial,
  openerRef,
  onClose,
  onSaved,
}: MedicineItemDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<MedicineInput, unknown, MedicineValues>({
    resolver: zodResolver(medicineSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      name: '',
      unit: '',
      quantity: 0,
      reorderLevel: 0,
      expiryDate: '',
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
              name: initial.name,
              unit: initial.unit,
              quantity: initial.quantity,
              reorderLevel: initial.reorderLevel,
              expiryDate: initial.expiryDate ? initial.expiryDate.slice(0, 10) : '',
            }
          : {
              name: '',
              unit: '',
              quantity: 0,
              reorderLevel: 0,
              expiryDate: '',
            },
      );
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [open, mode, initial, reset, openerRef]);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const onSubmit = async (values: MedicineValues) => {
    setServerError(null);
    const expiryDate = values.expiryDate.trim() || null;
    try {
      if (mode === 'edit' && initial) {
        const saved = await updateMedicine(initial.id, {
          name: values.name,
          unit: values.unit,
          quantity: values.quantity,
          reorderLevel: values.reorderLevel,
          expiryDate,
        });
        onSaved(`Saved changes to ${saved.name}.`);
      } else {
        const saved = await createMedicine({
          name: values.name,
          unit: values.unit,
          openingQuantity: values.quantity,
          reorderLevel: values.reorderLevel,
          expiryDate,
        });
        onSaved(
          `Added ${saved.name} with ${quantityFormatter.format(saved.quantity)} ${saved.unit} in stock.`,
        );
      }
      handleClose();
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : 'Could not save the medicine.');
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
        {mode === 'edit' ? 'Edit medicine' : 'Add medicine'}
      </h2>
      {mode === 'edit' ? (
        <p className="mt-1 text-body text-muted">
          Stock is updated directly here. Medicine used in treatments is not deducted
          automatically.
        </p>
      ) : null}

      {serverError ? (
        <div className="mt-4">
          <Alert status="critical">{serverError}</Alert>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 flex flex-col gap-4">
        <TextField
          label="Medicine name"
          placeholder="Amprolium"
          error={errors.name?.message}
          {...register('name')}
        />

        <TextField
          label="Unit"
          placeholder="ml, g, sachet, vial"
          error={errors.unit?.message}
          {...register('unit')}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label={mode === 'edit' ? 'Quantity on hand' : 'Opening quantity'}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.001"
            className="tabular-nums"
            error={errors.quantity?.message}
            {...register('quantity')}
          />
          <TextField
            label="Reorder level"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.001"
            className="tabular-nums"
            error={errors.reorderLevel?.message}
            {...register('reorderLevel')}
          />
        </div>

        <TextField
          label="Expiry date (optional)"
          type="date"
          error={errors.expiryDate?.message}
          {...register('expiryDate')}
        />

        <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
          <Button variant="text" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving' : mode === 'edit' ? 'Save changes' : 'Add medicine'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
