import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { completeVaccination, type VaccinationRecord } from '../../api/health';
import { ApiError } from '../../api/houses';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const completeSchema = z.object({
  administeredAt: z.string().min(1, 'Enter the completion date.'),
  notes: z.string().trim().max(500).optional(),
});

type CompleteInput = z.input<typeof completeSchema>;
type CompleteValues = z.infer<typeof completeSchema>;

interface VaccinationCompleteDialogProps {
  open: boolean;
  vaccination: VaccinationRecord | null;
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function VaccinationCompleteDialog({
  open,
  vaccination,
  openerRef,
  onClose,
  onSaved,
}: VaccinationCompleteDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CompleteInput, unknown, CompleteValues>({
    resolver: zodResolver(completeSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      administeredAt: todayIso(),
      notes: '',
    },
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setServerError(null);
      reset({
        administeredAt: todayIso(),
        notes: vaccination?.notes ?? '',
      });
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [open, vaccination, reset, openerRef]);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const onSubmit = async (values: CompleteValues) => {
    if (!vaccination) return;
    setServerError(null);
    try {
      const saved = await completeVaccination(vaccination.id, {
        administeredAt: values.administeredAt,
        notes: values.notes?.trim() || undefined,
      });
      onSaved(`Completed ${saved.vaccineName} for ${saved.flock.batchCode}.`);
      handleClose();
    } catch (error) {
      setServerError(
        error instanceof ApiError ? error.message : 'Could not complete the vaccination.',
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
        Complete vaccination
      </h2>
      {vaccination ? (
        <p className="mt-1 text-body text-muted">
          {vaccination.vaccineName} · {vaccination.flock.batchCode} · scheduled{' '}
          {vaccination.scheduledDate.slice(0, 10)}
        </p>
      ) : null}

      {serverError ? (
        <div className="mt-4">
          <Alert status="critical">{serverError}</Alert>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 flex flex-col gap-4">
        <TextField
          label="Administered on"
          type="date"
          error={errors.administeredAt?.message}
          {...register('administeredAt')}
        />

        <TextField
          label="Notes (optional)"
          placeholder="Batch number, reactions, who administered"
          error={errors.notes?.message}
          {...register('notes')}
        />

        <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
          <Button variant="text" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting || !vaccination}>
            {isSubmitting ? 'Saving' : 'Mark completed'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
