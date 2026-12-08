import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ApiError,
  createHouse,
  fetchHouses,
  setHouseStatus,
  updateHouse,
  type HouseRecord,
  type HouseType,
} from '../api/houses';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/TextField';
import { AppShell } from '../layouts/AppShell';

const numberFormatter = new Intl.NumberFormat('en-KE');

const HOUSE_TYPE_LABELS: Record<HouseType, string> = {
  LAYERS: 'Layers',
  BROILERS: 'Broilers',
  CHICKS: 'Chicks',
  BREEDERS: 'Breeders',
};

const houseSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{2,16}$/, 'Use 2–16 letters, numbers, dashes, or underscores.'),
  name: z.string().trim().min(2, 'Enter a house name.'),
  type: z.enum(['LAYERS', 'BROILERS', 'CHICKS', 'BREEDERS']),
  capacity: z.coerce.number().int('Enter a whole number.').min(1, 'Capacity must be at least 1.'),
});

type HouseFormInput = z.input<typeof houseSchema>;
type HouseFormValues = z.infer<typeof houseSchema>;

interface HouseDialogProps {
  open: boolean;
  editingHouse: HouseRecord | null;
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

function HouseFormDialog({
  open,
  editingHouse,
  openerRef,
  onClose,
  onSaved,
}: HouseDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const typeFieldId = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<HouseFormInput, unknown, HouseFormValues>({
    resolver: zodResolver(houseSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      code: '',
      name: '',
      type: 'LAYERS',
      capacity: 1000,
    },
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setServerError(null);
      reset(
        editingHouse
          ? {
              code: editingHouse.code,
              name: editingHouse.name,
              type: editingHouse.type,
              capacity: editingHouse.capacity,
            }
          : {
              code: '',
              name: '',
              type: 'LAYERS',
              capacity: 1000,
            },
      );
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [open, editingHouse, reset, openerRef]);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const onSubmit = async (values: HouseFormValues) => {
    setServerError(null);
    try {
      if (editingHouse) {
        const updated = await updateHouse(editingHouse.id, values);
        onSaved(`Saved changes to ${updated.code}.`);
      } else {
        const created = await createHouse(values);
        onSaved(`Added house ${created.code}.`);
      }
      handleClose();
    } catch (error) {
      setServerError(
        error instanceof ApiError ? error.message : 'Could not save house. Try again.',
      );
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
        {editingHouse ? `Edit ${editingHouse.code}` : 'Add house'}
      </h2>

      {serverError ? (
        <div className="mt-4">
          <Alert status="critical">{serverError}</Alert>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 flex flex-col gap-4">
        <TextField
          label="House code"
          placeholder="H7"
          error={errors.code?.message}
          {...register('code')}
        />

        <TextField
          label="House name"
          placeholder="House 7 — Layers"
          error={errors.name?.message}
          {...register('name')}
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor={typeFieldId} className="text-label text-muted">
            House type
          </label>
          <select
            id={typeFieldId}
            {...register('type')}
            className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-surface"
          >
            <option value="LAYERS">Layers</option>
            <option value="BROILERS">Broilers</option>
            <option value="CHICKS">Chicks</option>
            <option value="BREEDERS">Breeders</option>
          </select>
        </div>

        <TextField
          label="Capacity (birds)"
          type="number"
          inputMode="numeric"
          min={1}
          className="tabular-nums"
          error={errors.capacity?.message}
          {...register('capacity')}
        />

        <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
          <Button variant="text" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving' : 'Save house'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

export function HousesPage() {
  const { user } = useAuth();
  const canManage = user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const [houses, setHouses] = useState<HouseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [filter, setFilter] = useState<'active' | 'all'>('active');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingHouse, setEditingHouse] = useState<HouseRecord | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const loadHouses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchHouses(true);
      setHouses(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load houses.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHouses();
  }, [loadHouses]);

  const handleOpenCreate = (opener: HTMLElement | null) => {
    openerRef.current = opener;
    setEditingHouse(null);
    setDialogOpen(true);
  };

  const handleOpenEdit = (house: HouseRecord, opener: HTMLElement | null) => {
    openerRef.current = opener;
    setEditingHouse(house);
    setDialogOpen(true);
  };

  const handleToggleActive = async (house: HouseRecord) => {
    setError(null);
    setFeedback(null);
    try {
      const updated = await setHouseStatus(house.id, !house.isActive);
      setFeedback(
        updated.isActive
          ? `Activated house ${updated.code}.`
          : `Deactivated house ${updated.code}.`,
      );
      await loadHouses();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update house status.');
    }
  };

  const visibleHouses = filter === 'active' ? houses.filter((h) => h.isActive) : houses;

  return (
    <AppShell title="Houses">
      <div className="flex max-w-5xl flex-col gap-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <nav aria-label="House filter" className="flex gap-6 border-b border-rule sm:border-b-0">
            <button
              type="button"
              onClick={() => setFilter('active')}
              className={`border-b-2 pb-2 text-body transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-paper ${
                filter === 'active'
                  ? 'border-pine font-medium text-ink'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`border-b-2 pb-2 text-body transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-paper ${
                filter === 'all'
                  ? 'border-pine font-medium text-ink'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              All houses
            </button>
          </nav>

          {canManage ? (
            <Button
              onClick={(e) => handleOpenCreate(e.currentTarget)}
              className="self-start sm:self-auto"
            >
              Add house
            </Button>
          ) : null}
        </div>

        {error ? <Alert status="critical">{error}</Alert> : null}
        {feedback ? <Alert status="info">{feedback}</Alert> : null}

        {loading ? (
          <p className="text-body text-muted">Loading houses...</p>
        ) : visibleHouses.length === 0 ? (
          <p className="border-t border-b border-rule py-6 text-body text-muted">
            No houses match this filter.
          </p>
        ) : (
          <>
            {/* Desktop ruled table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse rounded-none text-left">
                <thead>
                  <tr className="border-b border-rule">
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Code</th>
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Name</th>
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Type</th>
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Occupancy</th>
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Current flock</th>
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Status</th>
                    {canManage ? (
                      <th className="py-2.5 text-label font-medium text-muted">Actions</th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {visibleHouses.map((house) => {
                    const flockSummary =
                      house.activeFlocks.length > 0
                        ? house.activeFlocks
                            .map((f) => `${f.batchCode} (${f.breed})`)
                            .join(', ')
                        : 'Empty';

                    return (
                      <tr key={house.id} className="border-b border-rule">
                        <td className="py-3 pr-4 text-body font-medium text-ink tabular-nums">
                          {house.code}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink">{house.name}</td>
                        <td className="py-3 pr-4 text-body text-ink">
                          {HOUSE_TYPE_LABELS[house.type]}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {numberFormatter.format(house.occupancy)} /{' '}
                          {numberFormatter.format(house.capacity)}
                        </td>
                        <td className="py-3 pr-4 text-body text-muted">{flockSummary}</td>
                        <td className="py-3 pr-4 text-body text-ink">
                          <span className="inline-flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                house.isActive ? 'bg-pine' : 'bg-muted'
                              }`}
                            />
                            <span>{house.isActive ? 'Active' : 'Inactive'}</span>
                          </span>
                        </td>
                        {canManage ? (
                          <td className="py-3">
                            <div className="flex items-center gap-3">
                              <Button
                                variant="text"
                                onClick={(e) => handleOpenEdit(house, e.currentTarget)}
                                className="py-0 text-pine hover:text-pine"
                              >
                                Edit
                              </Button>
                              <Button
                                variant="text"
                                onClick={() => void handleToggleActive(house)}
                                className={`py-0 ${
                                  house.isActive
                                    ? 'text-critical hover:text-critical'
                                    : 'text-pine hover:text-pine'
                                }`}
                              >
                                {house.isActive ? 'Deactivate' : 'Activate'}
                              </Button>
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile ruled list */}
            <ul className="divide-y divide-rule border-t border-b border-rule md:hidden">
              {visibleHouses.map((house) => {
                const flockSummary =
                  house.activeFlocks.length > 0
                    ? house.activeFlocks.map((f) => `${f.batchCode} (${f.breed})`).join(', ')
                    : 'Empty';

                return (
                  <li key={house.id} className="py-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-body font-medium text-ink tabular-nums">
                          {house.code} · {house.name}
                        </p>
                        <p className="mt-0.5 text-label text-muted">
                          {HOUSE_TYPE_LABELS[house.type]} ·{' '}
                          <span className="tabular-nums">
                            {numberFormatter.format(house.occupancy)} /{' '}
                            {numberFormatter.format(house.capacity)} birds
                          </span>
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-label text-ink">
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            house.isActive ? 'bg-pine' : 'bg-muted'
                          }`}
                        />
                        <span>{house.isActive ? 'Active' : 'Inactive'}</span>
                      </span>
                    </div>

                    <p className="mt-2 text-label text-muted">Flock: {flockSummary}</p>

                    {canManage ? (
                      <div className="mt-3 flex items-center gap-4">
                        <Button
                          variant="text"
                          onClick={(e) => handleOpenEdit(house, e.currentTarget)}
                          className="text-pine hover:text-pine"
                        >
                          Edit
                        </Button>
                        <Button
                          variant="text"
                          onClick={() => void handleToggleActive(house)}
                          className={
                            house.isActive
                              ? 'text-critical hover:text-critical'
                              : 'text-pine hover:text-pine'
                          }
                        >
                          {house.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      <HouseFormDialog
        open={dialogOpen}
        editingHouse={editingHouse}
        openerRef={openerRef}
        onClose={() => setDialogOpen(false)}
        onSaved={(message) => {
          setFeedback(message);
          void loadHouses();
        }}
      />
    </AppShell>
  );
}
