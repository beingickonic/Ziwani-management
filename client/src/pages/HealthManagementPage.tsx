import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchDiseases,
  fetchHealthSummary,
  fetchMedicines,
  fetchVaccinations,
  updateVaccination,
  type DiseaseRecord,
  type HealthPagination,
  type HealthSummary,
  type MedicineRecord,
  type MedicineStockStatus,
  type VaccinationRecord,
  type VaccinationStatus,
} from '../api/health';
import { fetchFlocks, type FlockRecord } from '../api/flocks';
import { ApiError } from '../api/houses';
import { useAuth } from '../auth/AuthContext';
import { DiseaseRecordDialog } from '../components/health/DiseaseRecordDialog';
import { MedicineItemDialog } from '../components/health/MedicineItemDialog';
import { VaccinationCompleteDialog } from '../components/health/VaccinationCompleteDialog';
import { VaccinationDialog } from '../components/health/VaccinationDialog';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/TextField';
import { AppShell } from '../layouts/AppShell';

const numberFormatter = new Intl.NumberFormat('en-KE');
const quantityFormatter = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 3 });
const shortDateFormatter = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric',
  month: 'short',
});
const dateTimeFormatter = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const MEDICINE_STATUS_LABELS: Record<MedicineStockStatus, string> = {
  OK: 'In stock',
  LOW: 'Low stock',
  OUT: 'Out of stock',
};

const MEDICINE_STATUS_DOT_CLASSES: Record<MedicineStockStatus, string> = {
  OK: 'bg-pine',
  LOW: 'bg-warning',
  OUT: 'bg-critical',
};

const VACCINATION_STATUS_LABELS: Record<VaccinationStatus, string> = {
  UPCOMING: 'Upcoming',
  COMPLETED: 'Completed',
  OVERDUE: 'Overdue',
  SKIPPED: 'Skipped',
};

const VACCINATION_STATUS_DOT_CLASSES: Record<VaccinationStatus, string> = {
  UPCOMING: 'bg-pine',
  COMPLETED: 'bg-pine',
  OVERDUE: 'bg-critical',
  SKIPPED: 'bg-warning',
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return iso;
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return iso;
  return shortDateFormatter.format(new Date(year, month - 1, day));
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return dateTimeFormatter.format(date);
}

function formatQuantity(value: number, unit: string): string {
  return `${quantityFormatter.format(value)} ${unit}`;
}

function StatusDot({
  label,
  dotClass,
}: {
  label: string;
  dotClass: string;
}) {
  return (
    <span className="inline-flex items-center gap-2 text-body text-ink">
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
      <span>{label}</span>
    </span>
  );
}

function SummaryCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <p className="text-label text-muted">{label}</p>
      <p className="mt-1 text-section-title text-ink tabular-nums">{value}</p>
      {hint ? <p className="text-label text-muted tabular-nums">{hint}</p> : null}
    </div>
  );
}

function EmptyState({ children }: { children: string }) {
  return (
    <p className="mt-3 border-t border-b border-rule py-4 text-body text-muted">{children}</p>
  );
}

export function HealthManagementPage() {
  const { user } = useAuth();
  const canManage = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const canUse = canManage || user?.role === 'WORKER';

  const [medicines, setMedicines] = useState<MedicineRecord[]>([]);
  const [medicineOptions, setMedicineOptions] = useState<MedicineRecord[]>([]);
  const [summary, setSummary] = useState<HealthSummary | null>(null);
  const [vaccinations, setVaccinations] = useState<VaccinationRecord[]>([]);
  const [vaccinationPagination, setVaccinationPagination] = useState<HealthPagination>({
    page: 1,
    pageSize: 10,
    total: 0,
    totalPages: 1,
  });
  const [diseases, setDiseases] = useState<DiseaseRecord[]>([]);
  const [diseasePagination, setDiseasePagination] = useState<HealthPagination>({
    page: 1,
    pageSize: 10,
    total: 0,
    totalPages: 1,
  });
  const [flocks, setFlocks] = useState<FlockRecord[]>([]);

  const [loadingMedicines, setLoadingMedicines] = useState(true);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingVaccinations, setLoadingVaccinations] = useState(true);
  const [loadingDiseases, setLoadingDiseases] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [from, setFrom] = useState(() => addDaysIso(todayIso(), -29));
  const [to, setTo] = useState(() => todayIso());
  const [medicineSearch, setMedicineSearch] = useState('');
  const [medicineStatus, setMedicineStatus] = useState<MedicineStockStatus | ''>('');
  const [medicineExpiry, setMedicineExpiry] = useState<'' | 'EXPIRING' | 'EXPIRED'>('');
  const [vaccinationSearch, setVaccinationSearch] = useState('');
  const [vaccinationStatus, setVaccinationStatus] = useState<VaccinationStatus | ''>('');
  const [diseaseSearch, setDiseaseSearch] = useState('');
  const [vaccinationPage, setVaccinationPage] = useState(1);
  const [diseasePage, setDiseasePage] = useState(1);
  const pageSize = 10;

  const [medicineDialogMode, setMedicineDialogMode] = useState<'create' | 'edit' | null>(null);
  const [editingMedicine, setEditingMedicine] = useState<MedicineRecord | null>(null);
  const [vaccinationDialogMode, setVaccinationDialogMode] = useState<'create' | 'edit' | null>(
    null,
  );
  const [editingVaccination, setEditingVaccination] = useState<VaccinationRecord | null>(null);
  const [completingVaccination, setCompletingVaccination] =
    useState<VaccinationRecord | null>(null);
  const [diseaseDialogMode, setDiseaseDialogMode] = useState<'create' | 'edit' | null>(null);
  const [editingDisease, setEditingDisease] = useState<DiseaseRecord | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const loadMedicines = useCallback(async () => {
    setLoadingMedicines(true);
    setError(null);
    try {
      const [filtered, all] = await Promise.all([
        fetchMedicines({
          search: medicineSearch.trim() || undefined,
          status: medicineStatus || undefined,
          expiry: medicineExpiry || undefined,
        }),
        fetchMedicines(),
      ]);
      setMedicines(filtered);
      setMedicineOptions(all);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load medicine inventory.');
      setMedicines([]);
    } finally {
      setLoadingMedicines(false);
    }
  }, [medicineSearch, medicineStatus, medicineExpiry]);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    setError(null);
    try {
      setSummary(await fetchHealthSummary({ from, to }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the health summary.');
      setSummary(null);
    } finally {
      setLoadingSummary(false);
    }
  }, [from, to]);

  const loadVaccinations = useCallback(async () => {
    setLoadingVaccinations(true);
    setError(null);
    try {
      const data = await fetchVaccinations({
        search: vaccinationSearch.trim() || undefined,
        status: vaccinationStatus || undefined,
        page: vaccinationPage,
        pageSize,
      });
      setVaccinations(data.items);
      setVaccinationPagination(data.pagination);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load vaccinations.');
      setVaccinations([]);
    } finally {
      setLoadingVaccinations(false);
    }
  }, [vaccinationSearch, vaccinationStatus, vaccinationPage, pageSize]);

  const loadDiseases = useCallback(async () => {
    setLoadingDiseases(true);
    setError(null);
    try {
      const data = await fetchDiseases({
        search: diseaseSearch.trim() || undefined,
        from,
        to,
        page: diseasePage,
        pageSize,
      });
      setDiseases(data.items);
      setDiseasePagination(data.pagination);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load disease records.');
      setDiseases([]);
    } finally {
      setLoadingDiseases(false);
    }
  }, [diseaseSearch, from, to, diseasePage, pageSize]);

  const loadFlocks = useCallback(async () => {
    try {
      setFlocks(await fetchFlocks({ status: 'ACTIVE' }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load active flocks.');
    }
  }, []);

  useEffect(() => {
    void loadMedicines();
  }, [loadMedicines]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    void loadVaccinations();
  }, [loadVaccinations]);

  useEffect(() => {
    void loadDiseases();
  }, [loadDiseases]);

  useEffect(() => {
    void loadFlocks();
  }, [loadFlocks]);

  const refreshAfterMutation = async (message: string) => {
    setFeedback(message);
    await Promise.all([loadMedicines(), loadSummary(), loadVaccinations(), loadDiseases()]);
  };

  const handleOpenMedicineCreate = (opener: HTMLElement | null) => {
    openerRef.current = opener;
    setEditingMedicine(null);
    setMedicineDialogMode('create');
  };

  const handleOpenMedicineEdit = (medicine: MedicineRecord, opener: HTMLElement | null) => {
    openerRef.current = opener;
    setEditingMedicine(medicine);
    setMedicineDialogMode('edit');
  };

  const handleOpenVaccinationCreate = (opener: HTMLElement | null) => {
    openerRef.current = opener;
    setEditingVaccination(null);
    setVaccinationDialogMode('create');
  };

  const handleOpenVaccinationEdit = (
    vaccination: VaccinationRecord,
    opener: HTMLElement | null,
  ) => {
    openerRef.current = opener;
    setEditingVaccination(vaccination);
    setVaccinationDialogMode('edit');
  };

  const handleOpenComplete = (vaccination: VaccinationRecord, opener: HTMLElement | null) => {
    openerRef.current = opener;
    setCompletingVaccination(vaccination);
  };

  const handleOpenDiseaseCreate = (opener: HTMLElement | null) => {
    openerRef.current = opener;
    setEditingDisease(null);
    setDiseaseDialogMode('create');
  };

  const handleOpenDiseaseEdit = (disease: DiseaseRecord, opener: HTMLElement | null) => {
    openerRef.current = opener;
    setEditingDisease(disease);
    setDiseaseDialogMode('edit');
  };

  const handleSkipVaccination = async (vaccination: VaccinationRecord) => {
    setError(null);
    try {
      await updateVaccination(vaccination.id, { status: 'SKIPPED' });
      await refreshAfterMutation(`Skipped ${vaccination.vaccineName} for ${vaccination.flock.batchCode}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not skip the vaccination.');
    }
  };

  const handleReopenVaccination = async (vaccination: VaccinationRecord) => {
    setError(null);
    try {
      await updateVaccination(vaccination.id, { status: 'UPCOMING' });
      await refreshAfterMutation(
        `Reopened ${vaccination.vaccineName} for ${vaccination.flock.batchCode}.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reopen the vaccination.');
    }
  };

  const medicineWarningHint =
    summary && summary.inventory.itemCount > 0
      ? `${summary.inventory.lowStockCount} low · ${summary.inventory.outOfStockCount} out`
      : undefined;

  return (
    <AppShell title="Health">
      <div className="flex max-w-5xl flex-col gap-6">
        {error ? <Alert status="critical">{error}</Alert> : null}
        {feedback ? <Alert status="info">{feedback}</Alert> : null}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              label="From"
              type="date"
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                setVaccinationPage(1);
                setDiseasePage(1);
              }}
            />
            <TextField
              label="To"
              type="date"
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                setVaccinationPage(1);
                setDiseasePage(1);
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 border-b border-rule pb-4 sm:grid-cols-4">
          <SummaryCard
            label="Medicine items"
            value={summary ? numberFormatter.format(summary.inventory.itemCount) : loadingSummary ? '…' : '—'}
            hint={medicineWarningHint}
          />
          <SummaryCard
            label="Expiring soon"
            value={
              summary
                ? numberFormatter.format(summary.inventory.expiringSoonCount)
                : loadingSummary
                  ? '…'
                  : '—'
            }
            hint={
              summary
                ? `${numberFormatter.format(summary.inventory.expiredCount)} already expired`
                : undefined
            }
          />
          <SummaryCard
            label="Vaccinations due"
            value={
              summary
                ? numberFormatter.format(summary.vaccinations.dueTodayCount)
                : loadingSummary
                  ? '…'
                  : '—'
            }
            hint={
              summary
                ? `${numberFormatter.format(summary.vaccinations.overdueCount)} overdue · ${numberFormatter.format(summary.vaccinations.upcomingCount)} upcoming`
                : undefined
            }
          />
          <SummaryCard
            label="Disease cases"
            value={
              summary
                ? numberFormatter.format(summary.diseases.recordCount)
                : loadingSummary
                  ? '…'
                  : '—'
            }
            hint={
              summary
                ? `${numberFormatter.format(summary.diseases.affectedCount)} birds affected`
                : undefined
            }
          />
        </div>

        <section aria-labelledby="medicine-heading">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 id="medicine-heading" className="text-section-title text-ink">
                Medicine inventory
              </h2>
              <p className="mt-1 text-label text-muted">
                Stock is updated directly. Treatment records do not deduct medicine automatically.
              </p>
            </div>
            {canManage ? (
              <Button
                onClick={(event) => handleOpenMedicineCreate(event.currentTarget)}
                className="self-start sm:self-auto"
              >
                Add medicine
              </Button>
            ) : null}
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <TextField
              label="Search"
              placeholder="Medicine name or unit"
              value={medicineSearch}
              onChange={(event) => setMedicineSearch(event.target.value)}
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="medicine-status-filter" className="text-label text-muted">
                Stock status
              </label>
              <select
                id="medicine-status-filter"
                value={medicineStatus}
                onChange={(event) =>
                  setMedicineStatus(event.target.value as MedicineStockStatus | '')
                }
                className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper"
              >
                <option value="">All stock statuses</option>
                <option value="OK">In stock</option>
                <option value="LOW">Low stock</option>
                <option value="OUT">Out of stock</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="medicine-expiry-filter" className="text-label text-muted">
                Expiry
              </label>
              <select
                id="medicine-expiry-filter"
                value={medicineExpiry}
                onChange={(event) =>
                  setMedicineExpiry(event.target.value as '' | 'EXPIRING' | 'EXPIRED')
                }
                className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper"
              >
                <option value="">All expiry states</option>
                <option value="EXPIRING">Expiring soon</option>
                <option value="EXPIRED">Expired</option>
              </select>
            </div>
          </div>

          {loadingMedicines ? (
            <p className="mt-3 text-body text-muted">Loading medicine inventory...</p>
          ) : medicines.length === 0 ? (
            <EmptyState>No medicine items match these filters.</EmptyState>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse rounded-none text-left">
                <thead>
                  <tr className="border-b border-rule">
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Medicine</th>
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">On hand</th>
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Reorder</th>
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Expiry</th>
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Status</th>
                    <th className="py-2.5 text-label font-medium text-muted">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {medicines.map((medicine) => (
                    <tr key={medicine.id} className="border-b border-rule">
                      <td className="py-3 pr-4 text-body font-medium text-ink">{medicine.name}</td>
                      <td className="py-3 pr-4 text-body text-ink tabular-nums">
                        {formatQuantity(medicine.quantity, medicine.unit)}
                      </td>
                      <td className="py-3 pr-4 text-body text-ink tabular-nums">
                        {formatQuantity(medicine.reorderLevel, medicine.unit)}
                      </td>
                      <td className="py-3 pr-4 text-body text-muted tabular-nums">
                        {medicine.expiryDate ? formatDate(medicine.expiryDate) : '—'}
                        {medicine.expiryStatus === 'EXPIRING' ? ' · Expiring' : ''}
                        {medicine.expiryStatus === 'EXPIRED' ? ' · Expired' : ''}
                      </td>
                      <td className="py-3 pr-4 text-body">
                        <StatusDot
                          label={MEDICINE_STATUS_LABELS[medicine.status]}
                          dotClass={MEDICINE_STATUS_DOT_CLASSES[medicine.status]}
                        />
                      </td>
                      <td className="py-3">
                        {canManage ? (
                          <Button
                            variant="text"
                            onClick={(event) =>
                              handleOpenMedicineEdit(medicine, event.currentTarget)
                            }
                            className="py-0 text-pine hover:text-pine"
                          >
                            Edit
                          </Button>
                        ) : (
                          <span className="text-body text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section aria-labelledby="vaccination-heading">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 id="vaccination-heading" className="text-section-title text-ink">
                Vaccinations
              </h2>
              <p className="mt-1 text-label text-muted">
                All scheduled vaccinations, including upcoming dates.
              </p>
            </div>
            {canUse ? (
              <Button
                onClick={(event) => handleOpenVaccinationCreate(event.currentTarget)}
                className="self-start sm:self-auto"
              >
                Schedule vaccination
              </Button>
            ) : null}
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              label="Search"
              placeholder="Vaccine, flock, medicine"
              value={vaccinationSearch}
              onChange={(event) => {
                setVaccinationSearch(event.target.value);
                setVaccinationPage(1);
              }}
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="vaccination-status-filter" className="text-label text-muted">
                Status
              </label>
              <select
                id="vaccination-status-filter"
                value={vaccinationStatus}
                onChange={(event) => {
                  setVaccinationStatus(event.target.value as VaccinationStatus | '');
                  setVaccinationPage(1);
                }}
                className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper"
              >
                <option value="">All statuses</option>
                <option value="UPCOMING">Upcoming</option>
                <option value="OVERDUE">Overdue</option>
                <option value="COMPLETED">Completed</option>
                <option value="SKIPPED">Skipped</option>
              </select>
            </div>
          </div>

          {loadingVaccinations ? (
            <p className="mt-3 text-body text-muted">Loading vaccinations...</p>
          ) : vaccinations.length === 0 ? (
            <EmptyState>No vaccinations match these filters.</EmptyState>
          ) : (
            <>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse rounded-none text-left">
                  <thead>
                    <tr className="border-b border-rule">
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Scheduled</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Flock</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Vaccine</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Medicine</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Status</th>
                      <th className="py-2.5 text-label font-medium text-muted">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vaccinations.map((vaccination) => {
                      const houseCode = vaccination.flock.house?.code ?? vaccination.house?.code;
                      const canComplete =
                        canUse &&
                        vaccination.status !== 'COMPLETED' &&
                        vaccination.status !== 'SKIPPED';
                      return (
                        <tr key={vaccination.id} className="border-b border-rule">
                          <td className="py-3 pr-4 text-body text-muted tabular-nums">
                            {formatDate(vaccination.scheduledDate)}
                          </td>
                          <td className="py-3 pr-4 text-body text-ink">
                            {vaccination.flock.batchCode}
                            {houseCode ? ` · ${houseCode}` : ''}
                          </td>
                          <td className="py-3 pr-4 text-body text-ink">{vaccination.vaccineName}</td>
                          <td className="py-3 pr-4 text-body text-muted">
                            {vaccination.medicine?.name ?? '—'}
                          </td>
                          <td className="py-3 pr-4 text-body">
                            <StatusDot
                              label={VACCINATION_STATUS_LABELS[vaccination.status]}
                              dotClass={VACCINATION_STATUS_DOT_CLASSES[vaccination.status]}
                            />
                          </td>
                          <td className="py-3">
                            <div className="flex flex-wrap items-center gap-3">
                              {canComplete ? (
                                <Button
                                  variant="text"
                                  onClick={(event) =>
                                    handleOpenComplete(vaccination, event.currentTarget)
                                  }
                                  className="py-0 text-pine hover:text-pine"
                                >
                                  Complete
                                </Button>
                              ) : null}
                              {canUse && vaccination.status !== 'COMPLETED' ? (
                                <Button
                                  variant="text"
                                  onClick={(event) =>
                                    handleOpenVaccinationEdit(vaccination, event.currentTarget)
                                  }
                                  className="py-0 text-pine hover:text-pine"
                                >
                                  Edit
                                </Button>
                              ) : null}
                              {canUse &&
                              (vaccination.status === 'UPCOMING' ||
                                vaccination.status === 'OVERDUE') ? (
                                <Button
                                  variant="text"
                                  onClick={() => void handleSkipVaccination(vaccination)}
                                  className="py-0 text-muted hover:text-ink"
                                >
                                  Skip
                                </Button>
                              ) : null}
                              {canUse && vaccination.status === 'SKIPPED' ? (
                                <Button
                                  variant="text"
                                  onClick={() => void handleReopenVaccination(vaccination)}
                                  className="py-0 text-pine hover:text-pine"
                                >
                                  Reopen
                                </Button>
                              ) : null}
                              {!canUse ? <span className="text-body text-muted">—</span> : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3">
                <p className="text-label text-muted tabular-nums">
                  Page {vaccinationPagination.page} of {vaccinationPagination.totalPages}
                </p>
                <div className="flex items-center gap-4">
                  <Button
                    variant="text"
                    disabled={vaccinationPagination.page <= 1 || loadingVaccinations}
                    onClick={() => setVaccinationPage((current) => Math.max(1, current - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="text"
                    disabled={
                      vaccinationPagination.page >= vaccinationPagination.totalPages ||
                      loadingVaccinations
                    }
                    onClick={() => setVaccinationPage((current) => current + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </section>

        <section aria-labelledby="disease-heading">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <h2 id="disease-heading" className="text-section-title text-ink">
              Disease and treatment records
            </h2>
            {canUse ? (
              <Button
                onClick={(event) => handleOpenDiseaseCreate(event.currentTarget)}
                className="self-start sm:self-auto"
              >
                Record disease case
              </Button>
            ) : null}
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              label="Search"
              placeholder="Diagnosis, flock, medicine"
              value={diseaseSearch}
              onChange={(event) => {
                setDiseaseSearch(event.target.value);
                setDiseasePage(1);
              }}
            />
          </div>

          {loadingDiseases ? (
            <p className="mt-3 text-body text-muted">Loading disease records...</p>
          ) : diseases.length === 0 ? (
            <EmptyState>No disease records match these filters.</EmptyState>
          ) : (
            <>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse rounded-none text-left">
                  <thead>
                    <tr className="border-b border-rule">
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Recorded</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Flock</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Diagnosis</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Affected</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Medicine</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Recorded by</th>
                      <th className="py-2.5 text-label font-medium text-muted">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diseases.map((disease) => {
                      const houseCode = disease.flock.house?.code;
                      return (
                        <tr key={disease.id} className="border-b border-rule">
                          <td className="py-3 pr-4 text-body text-muted tabular-nums">
                            {formatDateTime(disease.recordedAt)}
                          </td>
                          <td className="py-3 pr-4 text-body text-ink">
                            {disease.flock.batchCode}
                            {houseCode ? ` · ${houseCode}` : ''}
                          </td>
                          <td className="py-3 pr-4 text-body text-ink">{disease.diagnosis}</td>
                          <td className="py-3 pr-4 text-body text-ink tabular-nums">
                            {numberFormatter.format(disease.affectedCount)}
                          </td>
                          <td className="py-3 pr-4 text-body text-muted">
                            {disease.medicine?.name ?? '—'}
                          </td>
                          <td className="py-3 pr-4 text-body text-muted">
                            {disease.recordedBy.fullName}
                          </td>
                          <td className="py-3">
                            {canUse ? (
                              <Button
                                variant="text"
                                onClick={(event) =>
                                  handleOpenDiseaseEdit(disease, event.currentTarget)
                                }
                                className="py-0 text-pine hover:text-pine"
                              >
                                Edit
                              </Button>
                            ) : (
                              <span className="text-body text-muted">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3">
                <p className="text-label text-muted tabular-nums">
                  Page {diseasePagination.page} of {diseasePagination.totalPages}
                </p>
                <div className="flex items-center gap-4">
                  <Button
                    variant="text"
                    disabled={diseasePagination.page <= 1 || loadingDiseases}
                    onClick={() => setDiseasePage((current) => Math.max(1, current - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="text"
                    disabled={
                      diseasePagination.page >= diseasePagination.totalPages ||
                      loadingDiseases
                    }
                    onClick={() => setDiseasePage((current) => current + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      <MedicineItemDialog
        open={medicineDialogMode !== null}
        mode={medicineDialogMode ?? 'create'}
        initial={editingMedicine}
        openerRef={openerRef}
        onClose={() => {
          setMedicineDialogMode(null);
          setEditingMedicine(null);
        }}
        onSaved={(message) => void refreshAfterMutation(message)}
      />

      <VaccinationDialog
        open={vaccinationDialogMode !== null}
        mode={vaccinationDialogMode ?? 'create'}
        initial={editingVaccination}
        flocks={flocks}
        medicines={medicineOptions}
        openerRef={openerRef}
        onClose={() => {
          setVaccinationDialogMode(null);
          setEditingVaccination(null);
        }}
        onSaved={(message) => void refreshAfterMutation(message)}
      />

      <VaccinationCompleteDialog
        open={completingVaccination !== null}
        vaccination={completingVaccination}
        openerRef={openerRef}
        onClose={() => setCompletingVaccination(null)}
        onSaved={(message) => void refreshAfterMutation(message)}
      />

      <DiseaseRecordDialog
        open={diseaseDialogMode !== null}
        mode={diseaseDialogMode ?? 'create'}
        initial={editingDisease}
        flocks={flocks}
        medicines={medicineOptions}
        openerRef={openerRef}
        onClose={() => {
          setDiseaseDialogMode(null);
          setEditingDisease(null);
        }}
        onSaved={(message) => void refreshAfterMutation(message)}
      />
    </AppShell>
  );
}
