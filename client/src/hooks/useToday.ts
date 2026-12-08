import { useCallback, useEffect, useState } from 'react';
import {
  createEggCollection,
  fetchEggCollections,
  fetchProductionSummary,
  fetchTodayProduction,
  type EggCollectionRecord,
  type EggProductionSummary,
  type EggTodayProduction,
} from '../api/eggs';
import { fetchFeedToday, type FeedToday } from '../api/feed';
import { fetchHealthToday, type HealthToday } from '../api/health';
import { ApiError } from '../api/houses';
import type {
  DailyEggs,
  HouseRow,
  MonthRow,
  RecentCollection,
  Todo,
  TodayData,
} from '../types/today';

const CATEGORY_LABELS: Record<string, string> = {
  CHICKS: 'Chicks',
  LAYERS: 'Layers',
  BROILERS: 'Broilers',
  BREEDERS: 'Breeders',
};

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

function formatMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  if (!year || !monthNumber) return month;
  return monthFormatter.format(new Date(year, monthNumber - 1, 1));
}

function flockLabel(flocks: EggTodayProduction['houses'][number]['activeFlocks']): string {
  if (flocks.length === 0) return 'No active flock';
  return flocks
    .map((flock) => `${CATEGORY_LABELS[flock.category] ?? flock.category} · ${flock.batchCode}`)
    .join(', ');
}

function toRecentCollections(records: EggCollectionRecord[]): RecentCollection[] {
  return records.map((record) => ({
    id: record.id,
    collectedDate: record.collectedDate.slice(0, 10),
    houseCode: record.house.code,
    totalEggs: record.totalEggs,
    fertileEggs: record.fertileEggs,
    brokenEggs: record.brokenEggs,
  }));
}

function buildTodayData(
  today: EggTodayProduction,
  summary: EggProductionSummary,
  recent: EggCollectionRecord[],
  feed: FeedToday | null,
  health: HealthToday | null,
): TodayData {
  const vaccinationByHouse = new Map(
    (health?.houses ?? []).map((vaccination) => [vaccination.houseId, vaccination]),
  );

  const houses: HouseRow[] = today.houses.map((house) => {
    const vaccination = vaccinationByHouse.get(house.houseId);
    return {
      id: house.houseId,
      code: house.code,
      type: house.type,
      flockLabel: flockLabel(house.activeFlocks),
      birds: house.occupancy,
      isChicks: house.type === 'CHICKS',
      eggsToday: house.today ? house.today.totalEggs : null,
      eggsYesterday: house.yesterdayTotal,
      feedDaysLeft: null,
      nextVaccination: vaccination
        ? {
            label: vaccination.vaccineName,
            date: vaccination.scheduledDate,
            status: vaccination.status,
          }
        : null,
    };
  });

  const eggTodos: Todo[] = today.houses
    .filter((house) => house.type !== 'CHICKS' && house.today === null)
    .map((house): Todo => ({
      id: `record-eggs-${house.houseId}`,
      label: `Record eggs for ${house.code}`,
      actionType: 'record-eggs',
      houseCode: house.code,
    }));

  const feedTodos: Todo[] = feed
    ? feed.lowStock.slice(0, 5).map((stock): Todo => ({
        id: `feed-${stock.id}`,
        label:
          stock.status === 'OUT'
            ? `${stock.name} is out of stock`
            : `${stock.name} is low on stock`,
        actionType: 'link',
        to: '/feed',
      }))
    : [];

  const healthTodos: Todo[] = health
    ? [
        ...health.overdue.slice(0, 2).map((vaccination): Todo => ({
          id: `vaccination-overdue-${vaccination.id}`,
          label: `${vaccination.vaccineName} for ${vaccination.flock.batchCode} is overdue`,
          actionType: 'link',
          to: '/health',
        })),
        ...health.dueToday.slice(0, 2).map((vaccination): Todo => ({
          id: `vaccination-due-${vaccination.id}`,
          label: `Vaccinate ${vaccination.flock.batchCode} for ${vaccination.vaccineName}`,
          actionType: 'link',
          to: '/health',
        })),
        ...health.medicineWarnings.lowStock.slice(0, 2).map((medicine): Todo => ({
          id: `medicine-${medicine.id}`,
          label:
            medicine.status === 'OUT'
              ? `${medicine.name} is out of stock`
              : `${medicine.name} is low on stock`,
          actionType: 'link',
          to: '/health',
        })),
        ...health.medicineWarnings.expiring.slice(0, 1).map((medicine): Todo => ({
          id: `medicine-expiry-${medicine.id}`,
          label:
            medicine.expiryStatus === 'EXPIRED'
              ? `${medicine.name} has expired`
              : `${medicine.name} expires soon`,
          actionType: 'link',
          to: '/health',
        })),
      ]
    : [];

  const todos: Todo[] = [...eggTodos, ...feedTodos, ...healthTodos];

  const dailyEggs: DailyEggs[] = summary.hasData
    ? summary.daily.map((day) => ({ date: day.date, eggs: day.totalEggs }))
    : [];

  const monthly: MonthRow[] = summary.monthly.map((month) => ({
    month: formatMonth(month.month),
    eggs: month.totalEggs,
    income: null,
    expenses: null,
    net: null,
  }));

  return {
    date: today.date,
    houses,
    todos,
    approvals: [],
    dailyEggs,
    monthly,
    recentCollections: toRecentCollections(recent),
    feed,
    health,
  };
}

export interface RecordEggsInput {
  houseId: string;
  totalEggs: number;
  fertileEggs: number;
  brokenEggs: number;
  notes?: string;
}

export interface UseTodayResult {
  data: TodayData | null;
  loading: boolean;
  error: string | null;
  recordEggs: (input: RecordEggsInput) => Promise<void>;
  resolveApproval: (approvalId: string) => void;
  refresh: () => Promise<void>;
}

export function useToday(): UseTodayResult {
  const [data, setData] = useState<TodayData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async (): Promise<TodayData> => {
    const to = todayIso();
    const from = addDaysIso(to, -29);
    const [today, summary, recent, feed, health] = await Promise.all([
      fetchTodayProduction(),
      fetchProductionSummary({ from, to }),
      fetchEggCollections({ page: 1, pageSize: 5 }),
      fetchFeedToday().catch(() => null),
      fetchHealthToday().catch(() => null),
    ]);
    return buildTodayData(today, summary, recent.items, feed, health);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchAll());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load today's farm summary.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [fetchAll]);

  useEffect(() => {
    void load();
  }, [load]);

  const recordEggs = useCallback(
    async (input: RecordEggsInput) => {
      const collectedDate = data?.date ?? todayIso();
      await createEggCollection({ ...input, collectedDate });
      try {
        setData(await fetchAll());
        setError(null);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'The collection was saved, but the dashboard could not refresh.',
        );
      }
    },
    [data?.date, fetchAll],
  );

  const resolveApproval = useCallback((approvalId: string) => {
    setData((prev) =>
      prev
        ? { ...prev, approvals: prev.approvals.filter((item) => item.id !== approvalId) }
        : prev,
    );
  }, []);

  return {
    data,
    loading,
    error,
    recordEggs,
    resolveApproval,
    refresh: load,
  };
}
