import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { createFeedItem, updateFeedItem, type FeedStockRecord } from '../../api/feed';
import { ApiError } from '../../api/houses';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';

const kgFormatter = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 3 });

const feedItemSchema = z.object({
  name: z.string().trim().min(2, 'Enter a feed name.').max(80),
  feedType: z.string().trim().min(2, 'Enter a feed type.').max(50),
  openingQuantityKg: z.coerce.number().min(0, 'Opening stock cannot be negative.'),
  reorderLevelKg: z.coerce.number().min(0, 'Reorder level cannot be negative.'),
  unitCostKes: z.coerce
    .number()
    .int('Enter a whole number.')
    .min(0, 'Unit cost cannot be negative.'),
});

type FeedItemInput = z.input<typeof feedItemSchema>;
type FeedItemValues = z.infer<typeof feedItemSchema>;

interface FeedItemDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial: FeedStockRecord | null;
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function FeedItemDialog({
  open,
  mode,
  initial,
  openerRef,
  onClose,
  onSaved,
}: FeedItemDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FeedItemInput, unknown, FeedItemValues>({
    resolver: zodResolver(feedItemSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      name: '',
      feedType: '',
      openingQuantityKg: 0,
      reorderLevelKg: 0,
      unitCostKes: 0,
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
              feedType: initial.feedType,
              openingQuantityKg: initial.quantityKg,
              reorderLevelKg: initial.reorderLevelKg,
              unitCostKes: initial.unitCostKes,
            }
          : {
              name: '',
              feedType: '',
              openingQuantityKg: 0,
              reorderLevelKg: 0,
              unitCostKes: 0,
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

  const onSubmit = async (values: FeedItemValues) => {
    setServerError(null);
    try {
      if (mode === 'edit' && initial) {
        const saved = await updateFeedItem(initial.id, {
          name: values.name,
          feedType: values.feedType,
          reorderLevelKg: values.reorderLevelKg,
          unitCostKes: values.unitCostKes,
        });
        onSaved(`Saved changes to ${saved.name}.`);
      } else {
        const saved = await createFeedItem({
          name: values.name,
          feedType: values.feedType,
          openingQuantityKg: values.openingQuantityKg,
          reorderLevelKg: values.reorderLevelKg,
          unitCostKes: values.unitCostKes,
        });
        onSaved(
          `Added ${saved.name} with ${kgFormatter.format(saved.quantityKg)} kg opening stock.`,
        );
      }
      handleClose();
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : 'Could not save the feed item.');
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
        {mode === 'edit' ? 'Edit feed item' : 'Add feed item'}
      </h2>

      {serverError ? (
        <div className="mt-4">
          <Alert status="critical">{serverError}</Alert>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 flex flex-col gap-4">
        <TextField
          label="Feed name"
          placeholder="Layer mash"
          error={errors.name?.message}
          {...register('name')}
        />

        <TextField
          label="Feed type"
          placeholder="Layers, broilers, chicks"
          error={errors.feedType?.message}
          {...register('feedType')}
        />

        {mode === 'create' ? (
          <TextField
            label="Opening stock (kg)"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.001"
            className="tabular-nums"
            error={errors.openingQuantityKg?.message}
            {...register('openingQuantityKg')}
          />
        ) : (
          <div className="border border-rule px-3 py-2.5">
            <p className="text-label text-muted">Current stock</p>
            <p className="text-body text-ink tabular-nums">
              {initial ? `${kgFormatter.format(initial.quantityKg)} kg` : '—'}
            </p>
            <p className="mt-1 text-label text-muted">
              Stock changes only through restocks and usage records.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Reorder level (kg)"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.001"
            className="tabular-nums"
            error={errors.reorderLevelKg?.message}
            {...register('reorderLevelKg')}
          />
          <TextField
            label="Unit cost (KSh/kg)"
            type="number"
            inputMode="numeric"
            min={0}
            className="tabular-nums"
            error={errors.unitCostKes?.message}
            {...register('unitCostKes')}
          />
        </div>

        <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
          <Button variant="text" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving' : mode === 'edit' ? 'Save changes' : 'Add feed'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
