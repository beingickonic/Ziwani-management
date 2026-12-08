import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  createFlock,
  fetchFlockDetail,
  fetchFlocks,
  recordMortality,
  recordWeight,
  type FlockCategory,
  type FlockDetailRecord,
  type FlockRecord,
  type FlockStatus,
} from '../api/flocks';
import { ApiError, fetchHouses, type HouseRecord } from '../api/houses';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/TextField';
import { AppShell } from '../layouts/AppShell';

const numberFormatter = new Intl.NumberFormat('en-KE');
const dateFormatter = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const CATEGORY_LABELS: Record<FlockCategory, string> = {
  CHICKS: 'Chicks',
  LAYERS: 'Layers',
  BROILERS: 'Broilers',
  BREEDERS: 'Breeders',
};

const STATUS_LABELS: Record<FlockStatus, { label: string; dotClass: string }> = {
  ACTIVE: { label: 'Active', dotClass: 'bg-pine' },
  SOLD: { label: 'Sold', dotClass: 'bg-muted' },
  CULLED: { label: 'Culled', dotClass: 'bg-critical' },
  COMPLETED: { label: 'Completed', dotClass: 'bg-muted' },
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return dateFormatter.format(d);
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const createFlockSchema = z.object({
  batchCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{2,24}$/, 'Use 2–24 letters, numbers, dashes, or underscores.'),
  breed: z.string().trim().min(2, 'Enter the breed.'),
  category: z.enum(['CHICKS', 'LAYERS', 'BROILERS', 'BREEDERS']),
  dateOfBirth: z.string().min(1, 'Enter placement date.'),
  initialCount: z.coerce.number().int('Enter a whole number.').min(1, 'Must be at least 1 bird.'),
  houseId: z.string(),
  notes: z.string().trim().max(500).optional(),
});

type CreateFlockInput = z.input<typeof createFlockSchema>;
type CreateFlockValues = z.infer<typeof createFlockSchema>;

function AddFlockDialog({
  open,
  houses,
  openerRef,
  onClose,
  onCreated,
}: {
  open: boolean;
  houses: HouseRecord[];
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onCreated: (message: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const categoryId = useId();
  const houseId = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const activeHouses = houses.filter((h) => h.isActive);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateFlockInput, unknown, CreateFlockValues>({
    resolver: zodResolver(createFlockSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      batchCode: '',
      breed: '',
      category: 'LAYERS',
      dateOfBirth: todayIso(),
      initialCount: 500,
      houseId: '',
      notes: '',
    },
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setServerError(null);
      reset({
        batchCode: '',
        breed: '',
        category: 'LAYERS',
        dateOfBirth: todayIso(),
        initialCount: 500,
        houseId: activeHouses[0]?.id ?? '',
        notes: '',
      });
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [open, reset, openerRef]);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const onSubmit = async (values: CreateFlockValues) => {
    setServerError(null);
    try {
      const created = await createFlock({
        batchCode: values.batchCode,
        breed: values.breed,
        category: values.category,
        dateOfBirth: values.dateOfBirth,
        initialCount: values.initialCount,
        houseId: values.houseId || null,
        notes: values.notes,
      });
      onCreated(`Registered flock ${created.batchCode}.`);
      handleClose();
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : 'Could not register flock.');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      className="w-full max-w-[420px] rounded-dialog border border-rule bg-surface p-6 text-ink backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-section-title text-ink">
        Add flock
      </h2>

      {serverError ? (
        <div className="mt-4">
          <Alert status="critical">{serverError}</Alert>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 flex flex-col gap-4">
        <TextField
          label="Batch code"
          placeholder="BATCH-19"
          error={errors.batchCode?.message}
          {...register('batchCode')}
        />

        <TextField
          label="Breed"
          placeholder="ISA Brown"
          error={errors.breed?.message}
          {...register('breed')}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={categoryId} className="text-label text-muted">
              Category
            </label>
            <select
              id={categoryId}
              {...register('category')}
              className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-surface"
            >
              <option value="LAYERS">Layers</option>
              <option value="CHICKS">Chicks</option>
              <option value="BROILERS">Broilers</option>
              <option value="BREEDERS">Breeders</option>
            </select>
          </div>

          <TextField
            label="Placement date"
            type="date"
            error={errors.dateOfBirth?.message}
            {...register('dateOfBirth')}
          />
        </div>

        <TextField
          label="Opening population (birds)"
          type="number"
          inputMode="numeric"
          min={1}
          className="tabular-nums"
          error={errors.initialCount?.message}
          {...register('initialCount')}
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor={houseId} className="text-label text-muted">
            House
          </label>
          <select
            id={houseId}
            {...register('houseId')}
            className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-surface"
          >
            <option value="">Unassigned</option>
            {activeHouses.map((house) => {
              const remaining = Math.max(0, house.capacity - house.occupancy);
              return (
                <option key={house.id} value={house.id}>
                  {house.code} · {house.name} ({numberFormatter.format(remaining)} spaces left)
                </option>
              );
            })}
          </select>
        </div>

        <TextField
          label="Source / notes (optional)"
          placeholder="Supplier or batch notes"
          error={errors.notes?.message}
          {...register('notes')}
        />

        <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
          <Button variant="text" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving' : 'Register flock'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

const mortalitySchema = z.object({
  count: z.coerce.number().int('Enter a whole number.').min(1, 'Enter at least 1 bird.'),
  recordedAt: z.string().min(1, 'Enter a date.'),
  cause: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
});

type MortalityInput = z.input<typeof mortalitySchema>;
type MortalityValues = z.infer<typeof mortalitySchema>;

function RecordMortalityDialog({
  flock,
  openerRef,
  onClose,
  onSaved,
}: {
  flock: FlockRecord | null;
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<MortalityInput, unknown, MortalityValues>({
    resolver: zodResolver(mortalitySchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (flock) {
      setServerError(null);
      reset({ count: 1, recordedAt: todayIso(), cause: '', notes: '' });
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [flock, reset, openerRef]);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const onSubmit = async (values: MortalityValues) => {
    if (!flock) return;
    setServerError(null);
    if (values.count > flock.currentCount) {
      setServerError(
        `Cannot record ${values.count} deaths when only ${flock.currentCount} birds remain.`,
      );
      return;
    }

    try {
      await recordMortality(flock.id, values);
      onSaved(`Recorded ${values.count} mortality for ${flock.batchCode}.`);
      handleClose();
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : 'Could not record mortality.');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      className="w-full max-w-[400px] rounded-dialog border border-rule bg-surface p-6 text-ink backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-section-title text-ink">
        Record mortality {flock ? `· ${flock.batchCode}` : ''}
      </h2>
      {flock ? (
        <p className="mt-1 text-label text-muted tabular-nums">
          Current population: {numberFormatter.format(flock.currentCount)} birds
        </p>
      ) : null}

      {serverError ? (
        <div className="mt-4">
          <Alert status="critical">{serverError}</Alert>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 flex flex-col gap-4">
        <TextField
          label="Birds lost"
          type="number"
          inputMode="numeric"
          min={1}
          className="tabular-nums"
          error={errors.count?.message}
          {...register('count')}
        />

        <TextField
          label="Date"
          type="date"
          error={errors.recordedAt?.message}
          {...register('recordedAt')}
        />

        <TextField
          label="Cause (optional)"
          placeholder="Heat stress, predator, illness"
          error={errors.cause?.message}
          {...register('cause')}
        />

        <TextField
          label="Notes (optional)"
          error={errors.notes?.message}
          {...register('notes')}
        />

        <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
          <Button variant="text" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving' : 'Save mortality'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

const weightSchema = z.object({
  avgWeightGrams: z.coerce
    .number()
    .int('Enter a whole number in grams.')
    .min(1, 'Average weight must be greater than 0.'),
  sampleSize: z.coerce.number().int('Enter a whole number.').min(1, 'Sample at least 1 bird.'),
  recordedAt: z.string().min(1, 'Enter a date.'),
  notes: z.string().trim().max(500).optional(),
});

type WeightInput = z.input<typeof weightSchema>;
type WeightValues = z.infer<typeof weightSchema>;

function RecordWeightDialog({
  flock,
  openerRef,
  onClose,
  onSaved,
}: {
  flock: FlockRecord | null;
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<WeightInput, unknown, WeightValues>({
    resolver: zodResolver(weightSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (flock) {
      setServerError(null);
      reset({ avgWeightGrams: '', sampleSize: 20, recordedAt: todayIso(), notes: '' });
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [flock, reset, openerRef]);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const onSubmit = async (values: WeightValues) => {
    if (!flock) return;
    setServerError(null);
    try {
      await recordWeight(flock.id, values);
      onSaved(
        `Recorded ${numberFormatter.format(values.avgWeightGrams)} g average weight for ${flock.batchCode}.`,
      );
      handleClose();
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : 'Could not record weight.');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      className="w-full max-w-[400px] rounded-dialog border border-rule bg-surface p-6 text-ink backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-section-title text-ink">
        Record weight {flock ? `· ${flock.batchCode}` : ''}
      </h2>

      {serverError ? (
        <div className="mt-4">
          <Alert status="critical">{serverError}</Alert>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 flex flex-col gap-4">
        <TextField
          label="Average weight (grams)"
          type="number"
          inputMode="numeric"
          min={1}
          className="tabular-nums"
          error={errors.avgWeightGrams?.message}
          {...register('avgWeightGrams')}
        />

        <TextField
          label="Sample size (birds)"
          type="number"
          inputMode="numeric"
          min={1}
          className="tabular-nums"
          error={errors.sampleSize?.message}
          {...register('sampleSize')}
        />

        <TextField
          label="Date"
          type="date"
          error={errors.recordedAt?.message}
          {...register('recordedAt')}
        />

        <TextField
          label="Notes (optional)"
          error={errors.notes?.message}
          {...register('notes')}
        />

        <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
          <Button variant="text" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving' : 'Save weight'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

export function FlocksPage() {
  const { user } = useAuth();
  const canCreate = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const canRecordEvents =
    user?.role === 'ADMIN' || user?.role === 'MANAGER' || user?.role === 'WORKER';

  const [flocks, setFlocks] = useState<FlockRecord[]>([]);
  const [houses, setHouses] = useState<HouseRecord[]>([]);
  const [selectedDetail, setSelectedDetail] = useState<FlockDetailRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [houseFilter, setHouseFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<FlockCategory | ''>('');
  const [statusFilter, setStatusFilter] = useState<FlockStatus | ''>('');

  const [addOpen, setAddOpen] = useState(false);
  const [mortalityFlock, setMortalityFlock] = useState<FlockRecord | null>(null);
  const [weightFlock, setWeightFlock] = useState<FlockRecord | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [flocksData, housesData] = await Promise.all([
        fetchFlocks({
          search,
          houseId: houseFilter,
          category: categoryFilter,
          status: statusFilter,
        }),
        fetchHouses(true),
      ]);
      setFlocks(flocksData);
      setHouses(housesData);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load flocks.');
    } finally {
      setLoading(false);
    }
  }, [search, houseFilter, categoryFilter, statusFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleOpenDetail = async (id: string) => {
    setError(null);
    try {
      const detail = await fetchFlockDetail(id);
      setSelectedDetail(detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load flock details.');
    }
  };

  const refreshAfterMutation = async (message: string) => {
    setFeedback(message);
    await loadAll();
    if (selectedDetail) {
      try {
        const refreshed = await fetchFlockDetail(selectedDetail.id);
        setSelectedDetail(refreshed);
      } catch {
        setSelectedDetail(null);
      }
    }
  };

  return (
    <AppShell title="Flocks">
      <div className="flex max-w-5xl flex-col gap-6">
        {error ? <Alert status="critical">{error}</Alert> : null}
        {feedback ? <Alert status="info">{feedback}</Alert> : null}

        {selectedDetail ? (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-4">
              <div>
                <Button
                  variant="text"
                  onClick={() => setSelectedDetail(null)}
                  className="text-pine hover:text-pine"
                >
                  All flocks
                </Button>
                <h2 className="mt-1 text-page-title text-ink tabular-nums">
                  {selectedDetail.batchCode} · {selectedDetail.breed}
                </h2>
                <p className="mt-0.5 text-body text-muted">
                  {CATEGORY_LABELS[selectedDetail.category]} ·{' '}
                  {selectedDetail.house
                    ? `${selectedDetail.house.code} (${selectedDetail.house.name})`
                    : 'Unassigned'}{' '}
                  · Placed {formatDate(selectedDetail.dateOfBirth)}
                </p>
              </div>

              {canRecordEvents && selectedDetail.status === 'ACTIVE' ? (
                <div className="flex items-center gap-4">
                  <Button
                    variant="text"
                    onClick={(e) => {
                      openerRef.current = e.currentTarget;
                      setMortalityFlock(selectedDetail);
                    }}
                    className="text-critical hover:text-critical"
                  >
                    Record mortality
                  </Button>
                  <Button
                    onClick={(e) => {
                      openerRef.current = e.currentTarget;
                      setWeightFlock(selectedDetail);
                    }}
                  >
                    Record weight
                  </Button>
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-4 border-b border-rule pb-4 sm:grid-cols-4">
              <div>
                <p className="text-label text-muted">Current population</p>
                <p className="mt-1 text-section-title text-ink tabular-nums">
                  {numberFormatter.format(selectedDetail.currentCount)}
                </p>
              </div>
              <div>
                <p className="text-label text-muted">Opening population</p>
                <p className="mt-1 text-section-title text-ink tabular-nums">
                  {numberFormatter.format(selectedDetail.initialCount)}
                </p>
              </div>
              <div>
                <p className="text-label text-muted">Total mortality</p>
                <p className="mt-1 text-section-title text-ink tabular-nums">
                  {numberFormatter.format(selectedDetail.summary.totalMortality)}
                </p>
              </div>
              <div>
                <p className="text-label text-muted">Latest average weight</p>
                <p className="mt-1 text-section-title text-ink tabular-nums">
                  {selectedDetail.summary.latestAvgGrams !== null
                    ? `${numberFormatter.format(selectedDetail.summary.latestAvgGrams)} g`
                    : 'Not recorded'}
                </p>
                {selectedDetail.summary.changeGrams !== null ? (
                  <p className="text-label text-muted tabular-nums">
                    {selectedDetail.summary.changeGrams >= 0 ? '+' : ''}
                    {numberFormatter.format(selectedDetail.summary.changeGrams)} g since previous
                  </p>
                ) : null}
              </div>
            </div>

            {selectedDetail.notes ? (
              <p className="text-body text-muted">Notes: {selectedDetail.notes}</p>
            ) : null}

            <section aria-labelledby="mortality-history-heading">
              <h3 id="mortality-history-heading" className="text-section-title text-ink">
                Mortality history
              </h3>
              {selectedDetail.mortalityRecords.length === 0 ? (
                <p className="mt-2 border-t border-b border-rule py-4 text-body text-muted">
                  No mortality recorded.
                </p>
              ) : (
                <table className="mt-2 w-full border-collapse rounded-none text-left">
                  <thead>
                    <tr className="border-b border-rule">
                      <th className="py-2 pr-4 text-label font-medium text-muted">Date</th>
                      <th className="py-2 pr-4 text-label font-medium text-muted">Birds lost</th>
                      <th className="py-2 pr-4 text-label font-medium text-muted">Cause</th>
                      <th className="py-2 text-label font-medium text-muted">Recorded by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedDetail.mortalityRecords.map((rec) => (
                      <tr key={rec.id} className="border-b border-rule">
                        <td className="py-2.5 pr-4 text-body text-ink tabular-nums">
                          {formatDate(rec.recordedAt)}
                        </td>
                        <td className="py-2.5 pr-4 text-body font-medium text-ink tabular-nums">
                          {numberFormatter.format(rec.count)}
                        </td>
                        <td className="py-2.5 pr-4 text-body text-muted">
                          {rec.cause || '—'}
                        </td>
                        <td className="py-2.5 text-body text-muted">{rec.recordedBy.fullName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section aria-labelledby="weight-history-heading">
              <h3 id="weight-history-heading" className="text-section-title text-ink">
                Weight history
              </h3>
              {selectedDetail.weightRecords.length === 0 ? (
                <p className="mt-2 border-t border-b border-rule py-4 text-body text-muted">
                  No weight measurements recorded.
                </p>
              ) : (
                <table className="mt-2 w-full border-collapse rounded-none text-left">
                  <thead>
                    <tr className="border-b border-rule">
                      <th className="py-2 pr-4 text-label font-medium text-muted">Date</th>
                      <th className="py-2 pr-4 text-label font-medium text-muted">
                        Avg weight (g)
                      </th>
                      <th className="py-2 pr-4 text-label font-medium text-muted">Sample size</th>
                      <th className="py-2 text-label font-medium text-muted">Recorded by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedDetail.weightRecords.map((rec) => (
                      <tr key={rec.id} className="border-b border-rule">
                        <td className="py-2.5 pr-4 text-body text-ink tabular-nums">
                          {formatDate(rec.recordedAt)}
                        </td>
                        <td className="py-2.5 pr-4 text-body font-medium text-ink tabular-nums">
                          {numberFormatter.format(rec.avgWeightGrams)} g
                        </td>
                        <td className="py-2.5 pr-4 text-body text-ink tabular-nums">
                          {numberFormatter.format(rec.sampleSize)} birds
                        </td>
                        <td className="py-2.5 text-body text-muted">{rec.recordedBy.fullName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-4">
                <TextField
                  label="Search"
                  placeholder="Batch or breed"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="filter-house" className="text-label text-muted">
                    House
                  </label>
                  <select
                    id="filter-house"
                    value={houseFilter}
                    onChange={(e) => setHouseFilter(e.target.value)}
                    className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper"
                  >
                    <option value="">All houses</option>
                    {houses.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.code} · {h.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="filter-category" className="text-label text-muted">
                    Category
                  </label>
                  <select
                    id="filter-category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value as FlockCategory | '')}
                    className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper"
                  >
                    <option value="">All categories</option>
                    <option value="LAYERS">Layers</option>
                    <option value="CHICKS">Chicks</option>
                    <option value="BROILERS">Broilers</option>
                    <option value="BREEDERS">Breeders</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="filter-status" className="text-label text-muted">
                    Status
                  </label>
                  <select
                    id="filter-status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as FlockStatus | '')}
                    className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper"
                  >
                    <option value="">All statuses</option>
                    <option value="ACTIVE">Active</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="SOLD">Sold</option>
                    <option value="CULLED">Culled</option>
                  </select>
                </div>
              </div>

              {canCreate ? (
                <Button
                  onClick={(e) => {
                    openerRef.current = e.currentTarget;
                    setAddOpen(true);
                  }}
                  className="self-start sm:self-auto"
                >
                  Add flock
                </Button>
              ) : null}
            </div>

            {loading ? (
              <p className="text-body text-muted">Loading flocks...</p>
            ) : flocks.length === 0 ? (
              <p className="border-t border-b border-rule py-6 text-body text-muted">
                No flocks recorded yet.
              </p>
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse rounded-none text-left">
                    <thead>
                      <tr className="border-b border-rule">
                        <th className="py-2.5 pr-4 text-label font-medium text-muted">Batch</th>
                        <th className="py-2.5 pr-4 text-label font-medium text-muted">Breed</th>
                        <th className="py-2.5 pr-4 text-label font-medium text-muted">Category</th>
                        <th className="py-2.5 pr-4 text-label font-medium text-muted">House</th>
                        <th className="py-2.5 pr-4 text-label font-medium text-muted">Placed</th>
                        <th className="py-2.5 pr-4 text-label font-medium text-muted">
                          Population
                        </th>
                        <th className="py-2.5 pr-4 text-label font-medium text-muted">Status</th>
                        <th className="py-2.5 text-label font-medium text-muted">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {flocks.map((flock) => {
                        const statusMeta = STATUS_LABELS[flock.status];
                        return (
                          <tr key={flock.id} className="border-b border-rule">
                            <td className="py-3 pr-4 text-body font-medium text-ink tabular-nums">
                              {flock.batchCode}
                            </td>
                            <td className="py-3 pr-4 text-body text-ink">{flock.breed}</td>
                            <td className="py-3 pr-4 text-body text-ink">
                              {CATEGORY_LABELS[flock.category]}
                            </td>
                            <td className="py-3 pr-4 text-body text-ink tabular-nums">
                              {flock.house ? flock.house.code : '—'}
                            </td>
                            <td className="py-3 pr-4 text-body text-muted tabular-nums">
                              {formatDate(flock.dateOfBirth)}
                            </td>
                            <td className="py-3 pr-4 text-body text-ink tabular-nums">
                              {numberFormatter.format(flock.currentCount)} /{' '}
                              {numberFormatter.format(flock.initialCount)}
                            </td>
                            <td className="py-3 pr-4 text-body text-ink">
                              <span className="inline-flex items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className={`h-2 w-2 shrink-0 rounded-full ${statusMeta.dotClass}`}
                                />
                                <span>{statusMeta.label}</span>
                              </span>
                            </td>
                            <td className="py-3">
                              <div className="flex items-center gap-3">
                                <Button
                                  variant="text"
                                  onClick={() => void handleOpenDetail(flock.id)}
                                  className="py-0 text-pine hover:text-pine"
                                >
                                  Open
                                </Button>
                                {canRecordEvents && flock.status === 'ACTIVE' ? (
                                  <>
                                    <Button
                                      variant="text"
                                      onClick={(e) => {
                                        openerRef.current = e.currentTarget;
                                        setMortalityFlock(flock);
                                      }}
                                      className="py-0 text-critical hover:text-critical"
                                    >
                                      Mortality
                                    </Button>
                                    <Button
                                      variant="text"
                                      onClick={(e) => {
                                        openerRef.current = e.currentTarget;
                                        setWeightFlock(flock);
                                      }}
                                      className="py-0 text-pine hover:text-pine"
                                    >
                                      Weight
                                    </Button>
                                  </>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <ul className="divide-y divide-rule border-t border-b border-rule md:hidden">
                  {flocks.map((flock) => {
                    const statusMeta = STATUS_LABELS[flock.status];
                    return (
                      <li key={flock.id} className="py-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-body font-medium text-ink tabular-nums">
                              {flock.batchCode} · {flock.breed}
                            </p>
                            <p className="mt-0.5 text-label text-muted tabular-nums">
                              {CATEGORY_LABELS[flock.category]} ·{' '}
                              {flock.house ? flock.house.code : 'Unassigned'} ·{' '}
                              {numberFormatter.format(flock.currentCount)} /{' '}
                              {numberFormatter.format(flock.initialCount)} birds
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1.5 text-label text-ink">
                            <span
                              aria-hidden="true"
                              className={`h-2 w-2 shrink-0 rounded-full ${statusMeta.dotClass}`}
                            />
                            <span>{statusMeta.label}</span>
                          </span>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-4">
                          <Button
                            variant="text"
                            onClick={() => void handleOpenDetail(flock.id)}
                            className="text-pine hover:text-pine"
                          >
                            Open
                          </Button>
                          {canRecordEvents && flock.status === 'ACTIVE' ? (
                            <>
                              <Button
                                variant="text"
                                onClick={(e) => {
                                  openerRef.current = e.currentTarget;
                                  setMortalityFlock(flock);
                                }}
                                className="text-critical hover:text-critical"
                              >
                                Mortality
                              </Button>
                              <Button
                                variant="text"
                                onClick={(e) => {
                                  openerRef.current = e.currentTarget;
                                  setWeightFlock(flock);
                                }}
                                className="text-pine hover:text-pine"
                              >
                                Weight
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </>
        )}
      </div>

      <AddFlockDialog
        open={addOpen}
        houses={houses}
        openerRef={openerRef}
        onClose={() => setAddOpen(false)}
        onCreated={(msg) => void refreshAfterMutation(msg)}
      />

      <RecordMortalityDialog
        flock={mortalityFlock}
        openerRef={openerRef}
        onClose={() => setMortalityFlock(null)}
        onSaved={(msg) => void refreshAfterMutation(msg)}
      />

      <RecordWeightDialog
        flock={weightFlock}
        openerRef={openerRef}
        onClose={() => setWeightFlock(null)}
        onSaved={(msg) => void refreshAfterMutation(msg)}
      />
    </AppShell>
  );
}
