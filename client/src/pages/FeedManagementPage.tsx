import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchFeedItems,
  fetchFeedMovements,
  fetchFeedSummary,
  type FeedMovement,
  type FeedMovementType,
  type FeedPagination,
  type FeedStockRecord,
  type FeedStockStatus,
  type FeedSummary,
} from '../api/feed';
import { ApiError, fetchHouses, type HouseRecord } from '../api/houses';
import { useAuth } from '../auth/AuthContext';
import { FeedItemDialog } from '../components/feed/FeedItemDialog';
import { FeedRestockDialog } from '../components/feed/FeedRestockDialog';
import { FeedUsageDialog } from '../components/feed/FeedUsageDialog';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/TextField';
import { AppShell } from '../layouts/AppShell';

const numberFormatter = new Intl.NumberFormat('en-KE');
const kgFormatter = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 3 });
const kesFormatter = new Intl.NumberFormat('en-KE');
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
const monthFormatter = new Intl.DateTimeFormat('en-KE', {
  month: 'long',
  year: 'numeric',
});

const STATUS_LABELS: Record<FeedStockStatus, string> = {
  OK: 'In stock',
  LOW: 'Low stock',
  OUT: 'Out of stock',
};

const STATUS_DOT_CLASSES: Record<FeedStockStatus, string> = {
  OK: 'bg-pine',
  LOW: 'bg-warning',
  OUT: 'bg-critical',
};

const MOVEMENT_LABELS: Record<FeedMovementType, string> = {
  INITIAL: 'Opening stock',
  RESTOCK: 'Restock',
  USAGE: 'Usage',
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

function formatShortDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return iso;
  return shortDateFormatter.format(new Date(year, month - 1, day));
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return dateTimeFormatter.format(date);
}

function formatMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  if (!year || !monthNumber) return month;
  return monthFormatter.format(new Date(year, monthNumber - 1, 1));
}

function formatKg(value: number): string {
  return `${kgFormatter.format(value)} kg`;
}

function formatKes(value: number): string {
  return `KSh ${kesFormatter.format(value)}`;
}

function StatusBadge({ status }: { status: FeedStockStatus }) {
  return (
    <span className="inline-flex items-center gap-2 text-body text-ink">
      <span
        aria-hidden="true"
        className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT_CLASSES[status]}`}
      />
      <span>{STATUS_LABELS[status]}</span>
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

function lastMovementLabel(item: FeedStockRecord): string {
  const restocked = item.lastRestockedAt ? new Date(item.lastRestockedAt).getTime() : 0;
  const used = item.lastUsedAt ? new Date(item.lastUsedAt).getTime() : 0;
  if (!restocked && !used) return '—';
  if (restocked >= used && item.lastRestockedAt) {
    return `Restocked ${formatShortDate(item.lastRestockedAt)}`;
  }
  return item.lastUsedAt ? `Used ${formatShortDate(item.lastUsedAt)}` : '—';
}

export function FeedManagementPage() {
  const { user } = useAuth();
  const canManage = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const canUse = canManage || user?.role === 'WORKER';

  const [items, setItems] = useState<FeedStockRecord[]>([]);
  const [feedOptions, setFeedOptions] = useState<FeedStockRecord[]>([]);
  const [summary, setSummary] = useState<FeedSummary | null>(null);
  const [movements, setMovements] = useState<FeedMovement[]>([]);
  const [pagination, setPagination] = useState<FeedPagination>({
    page: 1,
    pageSize: 10,
    total: 0,
    totalPages: 1,
  });
  const [houses, setHouses] = useState<HouseRecord[]>([]);

  const [loadingItems, setLoadingItems] = useState(true);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingMovements, setLoadingMovements] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [from, setFrom] = useState(() => addDaysIso(todayIso(), -29));
  const [to, setTo] = useState(() => todayIso());
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<FeedStockStatus | ''>('');
  const [feedFilter, setFeedFilter] = useState('');
  const [movementType, setMovementType] = useState<FeedMovementType | ''>('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [itemDialogMode, setItemDialogMode] = useState<'create' | 'edit' | null>(null);
  const [editingItem, setEditingItem] = useState<FeedStockRecord | null>(null);
  const [restockItem, setRestockItem] = useState<FeedStockRecord | null>(null);
  const [usageItem, setUsageItem] = useState<FeedStockRecord | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const loadItems = useCallback(async () => {
    setLoadingItems(true);
    setError(null);
    try {
      const [filtered, all] = await Promise.all([
        fetchFeedItems({
          search: search.trim() || undefined,
          status: statusFilter || undefined,
        }),
        fetchFeedItems(),
      ]);
      setItems(filtered);
      setFeedOptions(all);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load feed inventory.');
      setItems([]);
    } finally {
      setLoadingItems(false);
    }
  }, [search, statusFilter]);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    setError(null);
    try {
      setSummary(
        await fetchFeedSummary({
          from,
          to,
          feedStockId: feedFilter || undefined,
        }),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the feed summary.');
      setSummary(null);
    } finally {
      setLoadingSummary(false);
    }
  }, [from, to, feedFilter]);

  const loadMovements = useCallback(async () => {
    setLoadingMovements(true);
    setError(null);
    try {
      const data = await fetchFeedMovements({
        feedStockId: feedFilter || undefined,
        type: movementType || undefined,
        from,
        to,
        page,
        pageSize,
      });
      setMovements(data.items);
      setPagination(data.pagination);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load feed movements.');
      setMovements([]);
    } finally {
      setLoadingMovements(false);
    }
  }, [feedFilter, movementType, from, to, page, pageSize]);

  const loadHouses = useCallback(async () => {
    try {
      setHouses(await fetchHouses(true));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load houses.');
    }
  }, []);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    void loadMovements();
  }, [loadMovements]);

  useEffect(() => {
    void loadHouses();
  }, [loadHouses]);

  const refreshAfterMutation = async (message: string) => {
    setFeedback(message);
    await Promise.all([loadItems(), loadSummary(), loadMovements()]);
  };

  const handleOpenCreate = (opener: HTMLElement | null) => {
    openerRef.current = opener;
    setEditingItem(null);
    setItemDialogMode('create');
  };

  const handleOpenEdit = (item: FeedStockRecord, opener: HTMLElement | null) => {
    openerRef.current = opener;
    setEditingItem(item);
    setItemDialogMode('edit');
  };

  const handleOpenRestock = (item: FeedStockRecord, opener: HTMLElement | null) => {
    openerRef.current = opener;
    setRestockItem(item);
  };

  const handleOpenUsage = (item: FeedStockRecord, opener: HTMLElement | null) => {
    openerRef.current = opener;
    setUsageItem(item);
  };

  const resetPage = () => setPage(1);

  const inventoryHint =
    summary && summary.inventory.itemCount > 0
      ? `${summary.inventory.lowStockCount} low · ${summary.inventory.outOfStockCount} out`
      : undefined;

  const periodHint =
    summary && summary.totals.restockCount + summary.totals.usageCount > 0
      ? `Restocked ${formatKg(summary.totals.restockedKg)} · ${formatKes(summary.totals.restockCostKes)}`
      : undefined;

  return (
    <AppShell title="Feed">
      <div className="flex max-w-5xl flex-col gap-6">
        {error ? <Alert status="critical">{error}</Alert> : null}
        {feedback ? <Alert status="info">{feedback}</Alert> : null}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <TextField
              label="From"
              type="date"
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                resetPage();
              }}
            />

            <TextField
              label="To"
              type="date"
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                resetPage();
              }}
            />

            <TextField
              label="Search"
              placeholder="Feed name or type"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                resetPage();
              }}
            />

            <div className="flex flex-col gap-1.5">
              <label htmlFor="feed-status-filter" className="text-label text-muted">
                Status
              </label>
              <select
                id="feed-status-filter"
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value as FeedStockStatus | '');
                  resetPage();
                }}
                className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper"
              >
                <option value="">All statuses</option>
                <option value="OK">In stock</option>
                <option value="LOW">Low stock</option>
                <option value="OUT">Out of stock</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="feed-item-filter" className="text-label text-muted">
                Feed item
              </label>
              <select
                id="feed-item-filter"
                value={feedFilter}
                onChange={(event) => {
                  setFeedFilter(event.target.value);
                  resetPage();
                }}
                className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper"
              >
                <option value="">All feed items</option>
                {feedOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {canManage ? (
            <Button
              onClick={(event) => handleOpenCreate(event.currentTarget)}
              className="self-start sm:self-auto"
            >
              Add feed
            </Button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-4 border-b border-rule pb-4 sm:grid-cols-4">
          <SummaryCard
            label="Available stock"
            value={summary ? formatKg(summary.inventory.totalQuantityKg) : loadingSummary ? '…' : '—'}
            hint={
              summary
                ? `${numberFormatter.format(summary.inventory.itemCount)} ${summary.inventory.itemCount === 1 ? 'feed item' : 'feed items'}`
                : undefined
            }
          />
          <SummaryCard
            label="Stock value"
            value={
              summary ? formatKes(summary.inventory.totalValueKes) : loadingSummary ? '…' : '—'
            }
          />
          <SummaryCard
            label="Stock warnings"
            value={
              summary
                ? `${numberFormatter.format(summary.inventory.lowStockCount)} low · ${numberFormatter.format(summary.inventory.outOfStockCount)} out`
                : loadingSummary
                  ? '…'
                  : '—'
            }
            hint={inventoryHint}
          />
          <SummaryCard
            label="Used in period"
            value={summary ? formatKg(summary.totals.usedKg) : loadingSummary ? '…' : '—'}
            hint={periodHint}
          />
        </div>

        <section aria-labelledby="feed-inventory-heading">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="feed-inventory-heading" className="text-section-title text-ink">
              Feed inventory
            </h2>
            <p className="text-label text-muted tabular-nums">
              {items.length} {items.length === 1 ? 'item' : 'items'}
            </p>
          </div>

          {loadingItems ? (
            <p className="mt-3 text-body text-muted">Loading feed inventory...</p>
          ) : items.length === 0 ? (
            <p className="mt-3 border-t border-b border-rule py-4 text-body text-muted">
              No feed items match these filters.
            </p>
          ) : (
            <>
              <div className="mt-3 hidden overflow-x-auto md:block">
                <table className="w-full border-collapse rounded-none text-left">
                  <thead>
                    <tr className="border-b border-rule">
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Feed</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Type</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Stock</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Reorder</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Unit cost</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Value</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Status</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Last movement</th>
                      <th className="py-2.5 text-label font-medium text-muted">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id} className="border-b border-rule">
                        <td className="py-3 pr-4 text-body font-medium text-ink">{item.name}</td>
                        <td className="py-3 pr-4 text-body text-ink">{item.feedType}</td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {formatKg(item.quantityKg)}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {formatKg(item.reorderLevelKg)}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {formatKes(item.unitCostKes)}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {formatKes(Math.round(item.quantityKg * item.unitCostKes))}
                        </td>
                        <td className="py-3 pr-4 text-body">
                          <StatusBadge status={item.status} />
                        </td>
                        <td className="py-3 pr-4 text-body text-muted tabular-nums">
                          {lastMovementLabel(item)}
                        </td>
                        <td className="py-3">
                          <div className="flex flex-wrap items-center gap-3">
                            {canManage ? (
                              <Button
                                variant="text"
                                onClick={(event) => handleOpenRestock(item, event.currentTarget)}
                                className="py-0 text-pine hover:text-pine"
                              >
                                Restock
                              </Button>
                            ) : null}
                            {canUse ? (
                              <Button
                                variant="text"
                                onClick={(event) => handleOpenUsage(item, event.currentTarget)}
                                className="py-0 text-pine hover:text-pine"
                              >
                                Use
                              </Button>
                            ) : null}
                            {canManage ? (
                              <Button
                                variant="text"
                                onClick={(event) => handleOpenEdit(item, event.currentTarget)}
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
                {items.map((item) => (
                  <li key={item.id} className="py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-body font-medium text-ink">{item.name}</p>
                        <p className="mt-0.5 text-label text-muted tabular-nums">
                          {item.feedType} · {formatKg(item.quantityKg)} · reorder at{' '}
                          {formatKg(item.reorderLevelKg)}
                        </p>
                      </div>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="mt-2 text-label text-muted tabular-nums">
                      {formatKes(item.unitCostKes)}/kg · {lastMovementLabel(item)}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-4">
                      {canManage ? (
                        <Button
                          variant="text"
                          onClick={(event) => handleOpenRestock(item, event.currentTarget)}
                          className="text-pine hover:text-pine"
                        >
                          Restock
                        </Button>
                      ) : null}
                      {canUse ? (
                        <Button
                          variant="text"
                          onClick={(event) => handleOpenUsage(item, event.currentTarget)}
                          className="text-pine hover:text-pine"
                        >
                          Use
                        </Button>
                      ) : null}
                      {canManage ? (
                        <Button
                          variant="text"
                          onClick={(event) => handleOpenEdit(item, event.currentTarget)}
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
        </section>

        <section aria-labelledby="feed-reports-heading">
          <h2 id="feed-reports-heading" className="text-section-title text-ink">
            Period summary
          </h2>
          {loadingSummary ? (
            <p className="mt-3 text-body text-muted">Loading feed summary...</p>
          ) : summary && summary.hasData ? (
            <div className="mt-3 flex flex-col gap-8">
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                <section aria-labelledby="feed-by-feed-heading">
                  <h3 id="feed-by-feed-heading" className="text-body font-medium text-ink">
                    By feed item
                  </h3>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full border-collapse rounded-none text-left">
                      <thead>
                        <tr className="border-b border-rule">
                          <th className="py-2.5 pr-4 text-label font-medium text-muted">Feed</th>
                          <th className="py-2.5 pr-4 text-label font-medium text-muted">Restocked</th>
                          <th className="py-2.5 pr-4 text-label font-medium text-muted">Used</th>
                          <th className="py-2.5 text-label font-medium text-muted">Cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.byFeed.map((row) => (
                          <tr key={row.feedStockId} className="border-b border-rule">
                            <td className="py-3 pr-4 text-body text-ink">{row.name}</td>
                            <td className="py-3 pr-4 text-body text-ink tabular-nums">
                              {formatKg(row.restockedKg)}
                            </td>
                            <td className="py-3 pr-4 text-body text-ink tabular-nums">
                              {formatKg(row.usedKg)}
                            </td>
                            <td className="py-3 text-body text-ink tabular-nums">
                              {formatKes(row.restockCostKes)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section aria-labelledby="feed-by-house-heading">
                  <h3 id="feed-by-house-heading" className="text-body font-medium text-ink">
                    Use by house
                  </h3>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full border-collapse rounded-none text-left">
                      <thead>
                        <tr className="border-b border-rule">
                          <th className="py-2.5 pr-4 text-label font-medium text-muted">House</th>
                          <th className="py-2.5 pr-4 text-label font-medium text-muted">Used</th>
                          <th className="py-2.5 text-label font-medium text-muted">Records</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.byHouse.map((row) => (
                          <tr key={row.houseId ?? 'unassigned'} className="border-b border-rule">
                            <td className="py-3 pr-4 text-body text-ink">
                              {row.code} · {row.name}
                            </td>
                            <td className="py-3 pr-4 text-body text-ink tabular-nums">
                              {formatKg(row.usedKg)}
                            </td>
                            <td className="py-3 text-body text-ink tabular-nums">
                              {numberFormatter.format(row.usageCount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                <section aria-labelledby="feed-by-supplier-heading">
                  <h3 id="feed-by-supplier-heading" className="text-body font-medium text-ink">
                    Restocks by supplier
                  </h3>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full border-collapse rounded-none text-left">
                      <thead>
                        <tr className="border-b border-rule">
                          <th className="py-2.5 pr-4 text-label font-medium text-muted">Supplier</th>
                          <th className="py-2.5 pr-4 text-label font-medium text-muted">Restocked</th>
                          <th className="py-2.5 pr-4 text-label font-medium text-muted">Cost</th>
                          <th className="py-2.5 text-label font-medium text-muted">Records</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.bySupplier.map((row) => (
                          <tr key={row.supplierId ?? 'unassigned'} className="border-b border-rule">
                            <td className="py-3 pr-4 text-body text-ink">{row.name}</td>
                            <td className="py-3 pr-4 text-body text-ink tabular-nums">
                              {formatKg(row.restockedKg)}
                            </td>
                            <td className="py-3 pr-4 text-body text-ink tabular-nums">
                              {formatKes(row.restockCostKes)}
                            </td>
                            <td className="py-3 text-body text-ink tabular-nums">
                              {numberFormatter.format(row.restockCount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section aria-labelledby="feed-monthly-heading">
                  <h3 id="feed-monthly-heading" className="text-body font-medium text-ink">
                    Monthly movement
                  </h3>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full border-collapse rounded-none text-left">
                      <thead>
                        <tr className="border-b border-rule">
                          <th className="py-2.5 pr-4 text-label font-medium text-muted">Month</th>
                          <th className="py-2.5 pr-4 text-label font-medium text-muted">Restocked</th>
                          <th className="py-2.5 pr-4 text-label font-medium text-muted">Used</th>
                          <th className="py-2.5 text-label font-medium text-muted">Cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.monthly.map((row) => (
                          <tr key={row.month} className="border-b border-rule">
                            <td className="py-3 pr-4 text-body text-ink">{formatMonth(row.month)}</td>
                            <td className="py-3 pr-4 text-body text-ink tabular-nums">
                              {formatKg(row.restockedKg)}
                            </td>
                            <td className="py-3 pr-4 text-body text-ink tabular-nums">
                              {formatKg(row.usedKg)}
                            </td>
                            <td className="py-3 text-body text-ink tabular-nums">
                              {formatKes(row.restockCostKes)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </div>
          ) : summary ? (
            <p className="mt-3 border-t border-b border-rule py-4 text-body text-muted">
              No feed movements were recorded in this period.
            </p>
          ) : null}
        </section>

        <section aria-labelledby="feed-history-heading">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-baseline gap-3">
              <h2 id="feed-history-heading" className="text-section-title text-ink">
                Movement history
              </h2>
              <p className="text-label text-muted tabular-nums">
                {pagination.total} {pagination.total === 1 ? 'record' : 'records'}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="feed-movement-type" className="text-label text-muted">
                Movement type
              </label>
              <select
                id="feed-movement-type"
                value={movementType}
                onChange={(event) => {
                  setMovementType(event.target.value as FeedMovementType | '');
                  resetPage();
                }}
                className="min-h-[44px] rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper"
              >
                <option value="">All movements</option>
                <option value="INITIAL">Opening stock</option>
                <option value="RESTOCK">Restocks</option>
                <option value="USAGE">Usage</option>
              </select>
            </div>
          </div>

          {loadingMovements ? (
            <p className="mt-3 text-body text-muted">Loading feed movements...</p>
          ) : movements.length === 0 ? (
            <p className="mt-3 border-t border-b border-rule py-4 text-body text-muted">
              No feed movements match these filters.
            </p>
          ) : (
            <>
              <div className="mt-3 hidden overflow-x-auto md:block">
                <table className="w-full border-collapse rounded-none text-left">
                  <thead>
                    <tr className="border-b border-rule">
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Date</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Feed</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Movement</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Quantity</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Balance</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">House / supplier</th>
                      <th className="py-2.5 pr-4 text-label font-medium text-muted">Cost</th>
                      <th className="py-2.5 text-label font-medium text-muted">Recorded by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map((movement) => (
                      <tr key={`${movement.type}-${movement.id}`} className="border-b border-rule">
                        <td className="py-3 pr-4 text-body text-muted tabular-nums">
                          {formatDateTime(movement.occurredAt)}
                        </td>
                        <td className="py-3 pr-4 text-body font-medium text-ink">
                          {movement.feedStockName}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink">
                          {MOVEMENT_LABELS[movement.type]}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {movement.direction === 'IN' ? '+' : '−'}
                          {formatKg(movement.quantityKg)}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {formatKg(movement.balanceKg)}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink">
                          {movement.houseCode
                            ? `${movement.houseCode}${movement.flockBatchCode ? ` · ${movement.flockBatchCode}` : ''}`
                            : movement.supplierName ?? movement.reference ?? '—'}
                        </td>
                        <td className="py-3 pr-4 text-body text-ink tabular-nums">
                          {movement.totalCostKes === null ? '—' : formatKes(movement.totalCostKes)}
                        </td>
                        <td className="py-3 text-body text-muted">
                          {movement.recordedBy?.fullName ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="mt-3 divide-y divide-rule border-t border-b border-rule md:hidden">
                {movements.map((movement) => (
                  <li key={`${movement.type}-${movement.id}`} className="py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-body font-medium text-ink">{movement.feedStockName}</p>
                        <p className="mt-0.5 text-label text-muted tabular-nums">
                          {formatDateTime(movement.occurredAt)} · {MOVEMENT_LABELS[movement.type]}
                        </p>
                      </div>
                      <p className="text-body font-medium text-ink tabular-nums">
                        {movement.direction === 'IN' ? '+' : '−'}
                        {formatKg(movement.quantityKg)}
                      </p>
                    </div>
                    <p className="mt-2 text-label text-muted tabular-nums">
                      Balance {formatKg(movement.balanceKg)}
                      {movement.houseCode
                        ? ` · ${movement.houseCode}${movement.flockBatchCode ? ` · ${movement.flockBatchCode}` : ''}`
                        : movement.supplierName
                          ? ` · ${movement.supplierName}`
                          : movement.reference
                            ? ` · ${movement.reference}`
                            : ''}
                      {movement.totalCostKes === null ? '' : ` · ${formatKes(movement.totalCostKes)}`}
                    </p>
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
                  disabled={pagination.page <= 1 || loadingMovements}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="text"
                  disabled={pagination.page >= pagination.totalPages || loadingMovements}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <FeedItemDialog
        open={itemDialogMode !== null}
        mode={itemDialogMode ?? 'create'}
        initial={editingItem}
        openerRef={openerRef}
        onClose={() => {
          setItemDialogMode(null);
          setEditingItem(null);
        }}
        onSaved={(message) => void refreshAfterMutation(message)}
      />

      <FeedRestockDialog
        open={restockItem !== null}
        item={restockItem}
        openerRef={openerRef}
        onClose={() => setRestockItem(null)}
        onSaved={(message) => void refreshAfterMutation(message)}
      />

      <FeedUsageDialog
        open={usageItem !== null}
        item={usageItem}
        houses={houses}
        openerRef={openerRef}
        onClose={() => setUsageItem(null)}
        onSaved={(message) => void refreshAfterMutation(message)}
      />
    </AppShell>
  );
}
