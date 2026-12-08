import { ApiError } from './houses';

export type EggHouseType = 'LAYERS' | 'BROILERS' | 'CHICKS' | 'BREEDERS';

export interface EggHouseRef {
  id: string;
  code: string;
  name: string;
  type: EggHouseType;
  isActive: boolean;
}

export interface EggFlockRef {
  id: string;
  batchCode: string;
  breed: string;
  category: string;
}

export interface EggCollectionRecord {
  id: string;
  houseId: string;
  flockId: string | null;
  collectedDate: string;
  totalEggs: number;
  fertileEggs: number;
  brokenEggs: number;
  notes: string | null;
  recordedById: string;
  createdAt: string;
  updatedAt: string;
  house: EggHouseRef;
  flock: EggFlockRef | null;
  recordedBy: { id: string; fullName: string };
}

export interface EggPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface EggCollectionList {
  items: EggCollectionRecord[];
  pagination: EggPagination;
}

export interface EggTotals {
  totalEggs: number;
  fertileEggs: number;
  brokenEggs: number;
  collectionCount: number;
  brokenPercentage: number | null;
  fertilePercentage: number | null;
}

export interface EggHouseSummary {
  houseId: string;
  code: string;
  name: string;
  type: EggHouseType;
  totalEggs: number;
  fertileEggs: number;
  brokenEggs: number;
  collectionCount: number;
  sharePercentage: number | null;
  brokenPercentage: number | null;
  fertilePercentage: number | null;
}

export interface EggDailyPoint extends EggTotals {
  date: string;
}

export interface EggWeeklyPoint extends EggTotals {
  weekStart: string;
  weekEnd: string;
}

export interface EggMonthlyPoint extends EggTotals {
  month: string;
}

export interface EggPeriodTotals extends EggTotals {
  from: string;
  to: string;
}

export interface EggProductionSummary {
  range: { from: string; to: string; houseId: string | null };
  hasData: boolean;
  totals: EggTotals;
  byHouse: EggHouseSummary[];
  daily: EggDailyPoint[];
  weekly: EggWeeklyPoint[];
  monthly: EggMonthlyPoint[];
  periods: {
    today: EggPeriodTotals;
    weekToDate: EggPeriodTotals;
    monthToDate: EggPeriodTotals;
  };
}

export interface EggTodayHouse {
  houseId: string;
  code: string;
  name: string;
  type: EggHouseType;
  isActive: boolean;
  occupancy: number;
  activeFlocks: {
    id: string;
    batchCode: string;
    breed: string;
    category: string;
    currentCount: number;
  }[];
  today: {
    id: string;
    flockId: string | null;
    flockBatchCode: string | null;
    totalEggs: number;
    fertileEggs: number;
    brokenEggs: number;
    notes: string | null;
  } | null;
  yesterdayTotal: number | null;
}

export interface EggTodayProduction {
  date: string;
  yesterday: string;
  totals: EggTotals;
  houses: EggTodayHouse[];
  missingHouseIds: string[];
  collectionCount: number;
}

export interface ListEggCollectionsQuery {
  houseId?: string;
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface ProductionSummaryQuery {
  from?: string;
  to?: string;
  houseId?: string;
}

export interface CreateEggCollectionPayload {
  houseId: string;
  flockId?: string | null;
  collectedDate: string;
  totalEggs: number;
  fertileEggs: number;
  brokenEggs: number;
  notes?: string;
}

export interface UpdateEggCollectionPayload {
  houseId?: string;
  flockId?: string | null;
  collectedDate?: string;
  totalEggs?: number;
  fertileEggs?: number;
  brokenEggs?: number;
  notes?: string | null;
}

async function parseError(response: Response, fallback: string): Promise<ApiError> {
  try {
    const body = (await response.json()) as { code?: string; message?: string };
    return new ApiError(body.code ?? 'REQUEST_FAILED', body.message ?? fallback);
  } catch {
    return new ApiError('REQUEST_FAILED', fallback);
  }
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      searchParams.set(key, String(value));
    }
  }
  const query = searchParams.toString();
  return query ? `?${query}` : '';
}

export async function fetchEggCollections(
  query: ListEggCollectionsQuery = {},
): Promise<EggCollectionList> {
  const response = await fetch(
    `/api/eggs${buildQuery({
      houseId: query.houseId,
      from: query.from,
      to: query.to,
      search: query.search,
      page: query.page,
      pageSize: query.pageSize,
    })}`,
    { method: 'GET', credentials: 'include' },
  );
  if (!response.ok) {
    throw await parseError(response, 'Could not load egg collections.');
  }
  return (await response.json()) as EggCollectionList;
}

export async function fetchEggCollection(id: string): Promise<EggCollectionRecord> {
  const response = await fetch(`/api/eggs/${id}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load the egg collection.');
  }
  const body = (await response.json()) as { collection: EggCollectionRecord };
  return body.collection;
}

export async function createEggCollection(
  payload: CreateEggCollectionPayload,
): Promise<EggCollectionRecord> {
  const response = await fetch('/api/eggs', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not record the egg collection.');
  }
  const body = (await response.json()) as { collection: EggCollectionRecord };
  return body.collection;
}

export async function updateEggCollection(
  id: string,
  payload: UpdateEggCollectionPayload,
): Promise<EggCollectionRecord> {
  const response = await fetch(`/api/eggs/${id}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not update the egg collection.');
  }
  const body = (await response.json()) as { collection: EggCollectionRecord };
  return body.collection;
}

export async function fetchProductionSummary(
  query: ProductionSummaryQuery = {},
): Promise<EggProductionSummary> {
  const response = await fetch(
    `/api/eggs/summary${buildQuery({
      from: query.from,
      to: query.to,
      houseId: query.houseId,
    })}`,
    { method: 'GET', credentials: 'include' },
  );
  if (!response.ok) {
    throw await parseError(response, 'Could not load the production summary.');
  }
  const body = (await response.json()) as { summary: EggProductionSummary };
  return body.summary;
}

export async function fetchTodayProduction(): Promise<EggTodayProduction> {
  const response = await fetch('/api/eggs/today', {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, "Could not load today's production.");
  }
  const body = (await response.json()) as { production: EggTodayProduction };
  return body.production;
}
