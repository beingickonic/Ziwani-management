import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchEggCollections,
  fetchProductionSummary,
  type EggCollectionRecord,
  type EggPagination,
  type EggProductionSummary,
} from '../api/eggs';
import { ApiError, fetchHouses, type HouseRecord } from '../api/houses';
import { useAuth } from '../auth/AuthContext';
import { EggCollectionDetailDialog } from '../components/eggs/EggCollectionDetailDialog';
import { EggCollectionDialog } from '../components/eggs/EggCollectionDialog';
import { EggsChart } from '../components/today/EggsChart';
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
const shortDateFormatter = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric',
  month: 'short',
});
const monthFormatter = new Intl.DateTimeFormat('en-KE', {
  month: 'long',
  year: 'numeric',
});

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

function formatDateOnly(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return iso;
  return dateFormatter.format(new Date(year, month - 1, day));
}

function formatShortDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return iso;
  return shortDateFormatter.format(new Date(year, month - 1, day));
}

function formatMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  if (!year || !monthNumber) return month;
  return monthFormatter.format(new Date(year, monthNumber - 1, 1));
}

function formatPercent(value: number | null): string {
  return value === null ? '—' : `${value}%`;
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

export function EggProductionPage() {
  const { user } = useAuth();
  const canCreate =
    user?.role === 'ADMIN' || user?.role === 'MANAGER' || user?.role === 'WORKER';
  const canEdit = user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const [houses, setHouses] = useState<HouseRecord[]>([]);
  const [collections, setCollections] = useState<EggCollectionRecord[]>([]);
  const [pagination, setPagination] = useState<EggPagination>({
    page: 1,
    pageSize: 10,
    total: 0,
    totalPages: 1,
  });
  const [summary, setSummary] = useState<EggProductionSummary | null>(null);

  const [loadingCollections, setLoadingCollections] = useState(true);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [from, setFrom] = useState(() => addDaysIso(todayIso(), -29));
  const [to, setTo] = useState(() => todayIso());
  const [houseFilter, setHouseFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [dialogMode, setDialogMode] = useState<'create' | 'edit' | null>(null);
  const [editing, setEditing] = useState<EggCollectionRecord | null>(null);
  const [detail, setDetail] = useState<EggCollectionRecord | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const loadHouses = useCallback(async () => {
    try {
      setHouses(await fetchHouses(true));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load houses.');
    }
  }, []);

  useEffect(() => {
    void loadHouses();
  }, [loadHouses]);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    setError(null);
    try {
      setSummary(
        await fetchProductionSummary({
          from,
          to,
          houseId: houseFilter || undefined,
        }),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the production summary.');
      setSummary(null);
    } finally {
      setLoadingSummary(false);
    }
  }, [from, to, houseFilter]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const loadCollections = useCallback(async () => {
    setLoadingCollections(true);
    setError(null);
    try {
      const data = await fetchEggCollections({
        from,
        to,
        houseId: houseFilter || undefined,
        search: search.trim() || undefined,
        page,
        pageSize,
      });
      setCollections(data.items);
      setPagination(data.pagination);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load egg collections.');
      setCollections([]);
    } finally {
      setLoadingCollections(false);
    }
  }, [from, to, houseFilter, search, page, pageSize]);

  useEffect(() => {
    void loadCollections();
  }, [loadCollections]);

  const refreshAfterMutation = async (message: string) => {
    setFeedback(message);
    await Promise.all([loadSummary(), loadCollections()]);
  };

  const handleOpenCreate = (opener: HTMLElement | null) => {
    openerRef.current = opener;
    setEditing(null);
    setDialogMode('create');
  };

  const handleOpenEdit = (record: EggCollectionRecord, opener: HTMLElement | null) => {
    openerRef.current = opener;
    setEditing(record);
    setDialogMode('edit');
  };

  const handleOpenDetail = (record: EggCollectionRecord, opener: HTMLElement | null) => {
    openerRef.current = opener;
    setDetail(record);
  };

  const preferredHouseId =
    houseFilter && houses.find((house) => house.id === houseFilter)?.isActive ? houseFilter : '';
  const defaultHouseId =
    preferredHouseId ||
    houses.find((house) => house.isActive && house.type !== 'CHICKS')?.id ||
    houses.find((house) => house.isActive)?.id ||
    '';
  const defaultDate = to || todayIso();

  const dailyChartData = summary ? summary.daily.map((day) => ({ date: day.date, eggs: day.totalEggs })) : [];
  const rangeHint =
    summary && summary.totals.totalEggs > 0
      ? `Broken ${formatPercent(summary.totals.brokenPercentage)} · Fertile ${formatPercent(summary.totals.fertilePercentage)}`
      : undefined;

  return (
    <AppShell title="Egg production">
      <div className="flex max-w-5xl flex-col gap-6">
        {error ? <Alert status="critical">{error}</Alert> : null}
        {feedback ? <Alert status="info">{feedback}</Alert> : null}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="egg-house-filter" className="text-label text-muted">
                House
              </label>
              <select
                id="egg-house-filter"
                value={houseFilter}
                onChange={(event) => {
                  setHouseFilter(event.target.value);
                  setPage(1);
                }}
                className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper"
              >
                <option value="">All houses</option>
                {houses.map((house) => (
                  <option key={house.id} value={house.id}>
                    {house.code} · {house.name}
                    {house.isActive ? '' : ' (inactive)'}
                  </option>
                ))}
              </select>
            </div>

            <TextField
              label="From"
              type="date"
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                setPage(1);
              }}
            />

            <TextField
              label="To"
              type="date"
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                setPage(1);
              }}
            />

            <TextField
              label="Search"
              placeholder="House, batch, notes"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>

          {canCreate ? (
            <Button
              onClick={(event) => handleOpenCreate(event.currentTarget)}
              className="self-start sm:self-auto"
            >
              Add collection
            </Button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-4 border-b border-rule pb-4 sm:grid-cols-4">
          <SummaryCard
            label="Today"
            value={summary ? numberFormatter.format(summary.periods.today.totalEggs) : loadingSummary ? '…' : '—'}
          />
          <SummaryCard
            label="Week to date"
            value={
              summary ? numberFormatter.format(summary.periods.weekToDate.totalEggs) : loadingSummary ? '…' : '—'
            }
          />
          <SummaryCard
            label="Month to date"
            value={
              summary
                ? numberFormatter.format(summary.periods.monthToDate.totalEggs)
                : loadingSummary
                  ? '…'
                  : '—'
            }
          />
          <SummaryCard
            label="Selected period"
            value={summary ? numberFormatter.format(summary.totals.totalEggs) : loadingSummary ? '…' : '—'}
            hint={rangeHint}
          />
        </div>

        <section aria-labelledby="by-house-heading">
          <h2 id="by-house-heading" className="text-section-title text-ink">
            Production by house
          </h2>
          {loadingSummary ? (
            <p className="mt-3 text-body text-muted">Loading summary...</p>
          ) : summary && summary.hasData ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse rounded-none text-left">
                <thead>
                  <tr className="border-b border-rule">
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">House</th>
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Eggs</th>
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Fertile</th>
                    <th className="py-2.5 pr-4 text-label font-medium text-muted">Broken</th>
                    <th className="py-2.5 text-label font-medium text-muted">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.byHouse.map((house) => (
                    <tr key={house.houseId} className="border-b border-rule">
                      <td className="py-3 pr-4 text-body font-medium text-ink tabular-nums">
                        {house.code} · {house.name}
                      </td>
                      <td className="py-3 pr-4 text-body text-ink tabular-nums">
                        {numberFormatter.format(house.totalEggs)}
                      </td>
                      <td className="py-3 pr-4 text-body text-ink tabular-nums">
                        {numberFormatter.format(house.fertileEggs)}
                      </td>
                      <td className="py-3 pr-4 text-body text-ink tabular-nums">
                        {numberFormatter.format(house.brokenEggs)}
                      </td>
                      <td className="py-3 text-body text-ink tabular-nums">
                        {formatPercent(house.sharePercentage)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : summary ? (
            <p className="mt-3 border-t border-b border-rule py-4 text-body text-muted">
              No egg collections were recorded in this period.
            </p>
          ) : null}
        </section>

        {summary && summary.hasData ? (
          <EggsChart
            data={dailyChartData}
            title="Daily production"
            note="Eggs collected each day in the selected period."
            ariaLabel="Daily egg collection for the selected period"
          />
        ) : null}

        {summary && summary.hasData ? (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            <section aria-labelledby="weekly-heading">
              <h2 id="weekly-heading" className="text-section-title text-ink">
                Weekly production
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse rounded-none text-left">
                  <thead>
                    <tr className="border-b border-rule">
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Week</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Eggs</th>
                      <th className="py-2.5 text-label font-medium text-muted">Broken</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.weekly.map((week) => (
                      <tr key={week.weekStart} className="border-b border-rule">
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {formatShortDate(week.weekStart)} – {formatShortDate(week.weekEnd)}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {numberFormatter.format(week.totalEggs)}
                        </td>
                        <td className="py-3 text-body text-ink tabular-nums">
                          {numberFormatter.format(week.brokenEggs)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section aria-labelledby="monthly-production-heading">
              <h2 id="monthly-production-heading" className="text-section-title text-ink">
                Monthly production
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse rounded-none text-left">
                  <thead>
                    <tr className="border-b border-rule">
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Month</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Eggs</th>
                      <th className="py-2.5 text-label font-medium text-muted">Broken</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.monthly.map((month) => (
                      <tr key={month.month} className="border-b border-rule">
                        <td className="py-3 pr-4 text-body text-ink">
                          {formatMonth(month.month)}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {numberFormatter.format(month.totalEggs)}
                        </td>
                        <td className="py-3 text-body text-ink tabular-nums">
                          {numberFormatter.format(month.brokenEggs)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        ) : null}

        <section aria-labelledby="collection-history-heading">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="collection-history-heading" className="text-section-title text-ink">
              Collection history
            </h2>
            <p className="text-label text-muted tabular-nums">
              {pagination.total} {pagination.total === 1 ? 'record' : 'records'}
            </p>
          </div>

          {loadingCollections ? (
            <p className="mt-3 text-body text-muted">Loading collections...</p>
          ) : collections.length === 0 ? (
            <p className="mt-3 border-t border-b border-rule py-4 text-body text-muted">
              No collections match these filters.
            </p>
          ) : (
            <>
              <div className="mt-3 hidden overflow-x-auto md:block">
                <table className="w-full border-collapse rounded-none text-left">
                  <thead>
                    <tr className="border-b border-rule">
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Date</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">House</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Flock</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Total</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Fertile</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Broken</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Recorded by</th>
                      <th className="py-2.5 text-label font-medium text-muted">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {collections.map((record) => (
                      <tr key={record.id} className="border-b border-rule">
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {formatDateOnly(record.collectedDate)}
                        </td>
                        <td className="py-3 pr-4 text-body font-medium text-ink tabular-nums">
                          {record.house.code}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {record.flock ? record.flock.batchCode : '—'}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {numberFormatter.format(record.totalEggs)}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {numberFormatter.format(record.fertileEggs)}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {numberFormatter.format(record.brokenEggs)}
                        </td>
                        <td className="py-3 pr-4 text-body text-muted">
                          {record.recordedBy.fullName}
                        </td>
                        <td className="py-3">
                          <div className="flex items-center gap-3">
                            <Button
                              variant="text"
                              onClick={(event) => handleOpenDetail(record, event.currentTarget)}
                              className="py-0 text-pine hover:text-pine"
                            >
                              View
                            </Button>
                            {canEdit ? (
                              <Button
                                variant="text"
                                onClick={(event) => handleOpenEdit(record, event.currentTarget)}
                                className="py-0 text-pine hover:text-pine"
                              >
                                Edit
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="mt-3 divide-y divide-rule border-t border-b border-rule md:hidden">
                {collections.map((record) => (
                  <li key={record.id} className="py-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-body font-medium text-ink tabular-nums">
                          {formatDateOnly(record.collectedDate)} · {record.house.code}
                        </p>
                        <p className="mt-0.5 text-label text-muted tabular-nums">
                          {record.flock ? record.flock.batchCode : 'Unassigned'} ·{' '}
                          {numberFormatter.format(record.totalEggs)} eggs ·{' '}
                          {numberFormatter.format(record.brokenEggs)} broken
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-4">
                      <Button
                        variant="text"
                        onClick={(event) => handleOpenDetail(record, event.currentTarget)}
                        className="text-pine hover:text-pine"
                      >
                        View
                      </Button>
                      {canEdit ? (
                        <Button
                          variant="text"
                          onClick={(event) => handleOpenEdit(record, event.currentTarget)}
                          className="text-pine hover:text-pine"
                        >
                          Edit
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          {pagination.total > 0 ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3">
              <p className="text-label text-muted tabular-nums">
                Page {pagination.page} of {pagination.totalPages}
              </p>
              <div className="flex items-center gap-4">
                <Button
                  variant="text"
                  disabled={pagination.page <= 1 || loadingCollections}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="text"
                  disabled={pagination.page >= pagination.totalPages || loadingCollections}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <EggCollectionDialog
        open={dialogMode !== null}
        mode={dialogMode ?? 'create'}
        houses={houses}
        initial={editing}
        defaultHouseId={defaultHouseId}
        defaultDate={defaultDate}
        openerRef={openerRef}
        onClose={() => {
          setDialogMode(null);
          setEditing(null);
        }}
        onSaved={(message) => void refreshAfterMutation(message)}
      />

      <EggCollectionDetailDialog
        record={detail}
        openerRef={openerRef}
        onClose={() => setDetail(null)}
      />
    </AppShell>
  );
}
