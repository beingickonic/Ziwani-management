import { ApiError } from './houses';

export type FeedStockStatus = 'OUT' | 'LOW' | 'OK';
export type FeedMovementType = 'INITIAL' | 'RESTOCK' | 'USAGE';

export interface FeedStockBase {
  id: string;
  name: string;
  feedType: string;
  quantityKg: number;
  reorderLevelKg: number;
  unitCostKes: number;
  status: FeedStockStatus;
  createdAt: string;
  updatedAt: string;
}

export interface FeedStockRecord extends FeedStockBase {
  totalRestockedKg: number;
  totalRestockCostKes: number;
  totalUsedKg: number;
  lastRestockedAt: string | null;
  lastUsedAt: string | null;
  restockCount: number;
  usageCount: number;
}

export interface FeedRestockRecord {
  id: string;
  feedStockId: string;
  supplierId: string | null;
  quantityKg: number;
  totalCostKes: number;
  restockedAt: string;
  financeEntryId: string | null;
  notes: string | null;
  recordedById: string;
  createdAt: string;
  feedStock: { id: string; name: string; feedType: string };
  supplier: { id: string; name: string } | null;
  recordedBy: { id: string; fullName: string };
}

export interface FeedUsageRecord {
  id: string;
  feedStockId: string;
  houseId: string | null;
  flockId: string | null;
  quantityKg: number;
  usedAt: string;
  notes: string | null;
  recordedById: string;
  createdAt: string;
  feedStock: { id: string; name: string; feedType: string };
  house: { id: string; code: string; name: string } | null;
  flock: { id: string; batchCode: string } | null;
  recordedBy: { id: string; fullName: string };
}

export interface FeedItemDetail extends FeedStockBase {
  restocks: FeedRestockRecord[];
  usages: FeedUsageRecord[];
  summary: {
    totalRestockedKg: number;
    totalRestockCostKes: number;
    totalUsedKg: number;
    restockCount: number;
    usageCount: number;
  };
}

export interface FeedMovement {
  id: string;
  type: FeedMovementType;
  feedStockId: string;
  feedStockName: string;
  feedType: string;
  direction: 'IN' | 'OUT';
  quantityKg: number;
  balanceKg: number;
  occurredAt: string;
  houseId: string | null;
  houseCode: string | null;
  flockId: string | null;
  flockBatchCode: string | null;
  supplierId: string | null;
  supplierName: string | null;
  reference: string | null;
  totalCostKes: number | null;
  notes: string | null;
  recordedBy: { id: string; fullName: string } | null;
}

export interface FeedPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface FeedInventorySummary {
  itemCount: number;
  totalQuantityKg: number;
  totalValueKes: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface FeedPeriodTotals {
  restockedKg: number;
  restockCostKes: number;
  usedKg: number;
  restockCount: number;
  usageCount: number;
}

export interface FeedByFeedRow {
  feedStockId: string;
  name: string;
  feedType: string;
  currentQuantityKg: number;
  reorderLevelKg: number;
  unitCostKes: number;
  status: FeedStockStatus;
  restockedKg: number;
  restockCostKes: number;
  usedKg: number;
  restockCount: number;
  usageCount: number;
}

export interface FeedByHouseRow {
  houseId: string | null;
  code: string;
  name: string;
  usedKg: number;
  usageCount: number;
}

export interface FeedBySupplierRow {
  supplierId: string | null;
  name: string;
  restockedKg: number;
  restockCostKes: number;
  restockCount: number;
}

export interface FeedDailyRow {
  date: string;
  restockedKg: number;
  restockCostKes: number;
  usedKg: number;
  restockCount: number;
  usageCount: number;
}

export interface FeedMonthlyRow {
  month: string;
  restockedKg: number;
  restockCostKes: number;
  usedKg: number;
  restockCount: number;
  usageCount: number;
}

export interface FeedSummary {
  range: { from: string; to: string; feedStockId: string | null };
  hasData: boolean;
  inventory: FeedInventorySummary;
  totals: FeedPeriodTotals;
  byFeed: FeedByFeedRow[];
  byHouse: FeedByHouseRow[];
  bySupplier: FeedBySupplierRow[];
  daily: FeedDailyRow[];
  monthly: FeedMonthlyRow[];
}

export interface FeedLowStockRow {
  id: string;
  name: string;
  feedType: string;
  quantityKg: number;
  reorderLevelKg: number;
  status: FeedStockStatus;
}

export interface FeedToday {
  date: string;
  yesterday: string;
  inventory: FeedInventorySummary;
  today: FeedPeriodTotals;
  yesterdayTotals: FeedPeriodTotals;
  lowStock: FeedLowStockRow[];
  recentMovements: FeedMovement[];
}

export interface FeedSupplierOption {
  id: string;
  name: string;
  category: string;
  phone: string;
}

export interface ListFeedItemsQuery {
  search?: string;
  feedType?: string;
  status?: FeedStockStatus | '';
}

export interface CreateFeedItemPayload {
  name: string;
  feedType: string;
  openingQuantityKg?: number;
  reorderLevelKg?: number;
  unitCostKes?: number;
}

export interface UpdateFeedItemPayload {
  name?: string;
  feedType?: string;
  reorderLevelKg?: number;
  unitCostKes?: number;
}

export interface CreateFeedRestockPayload {
  feedStockId: string;
  supplierId?: string | null;
  quantityKg: number;
  totalCostKes: number;
  restockedAt?: string;
  reference?: string;
  notes?: string;
}

export interface CreateFeedUsagePayload {
  feedStockId: string;
  houseId: string;
  flockId?: string | null;
  quantityKg: number;
  usedAt?: string;
  notes?: string;
}

export interface ListFeedMovementsQuery {
  feedStockId?: string;
  houseId?: string;
  type?: FeedMovementType | '';
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface FeedSummaryQuery {
  from?: string;
  to?: string;
  feedStockId?: string;
}

async function parseError(response: Response, fallback: string): Promise<ApiError> {
  try {
    const body = (await response.json()) as { code?: string; message?: string };
    return new ApiError(body.code ?? 'REQUEST_FAILED', body.message ?? fallback);
  } catch {
    return new ApiError('REQUEST_FAILED', fallback);
  }
}

export async function fetchFeedItems(query: ListFeedItemsQuery = {}): Promise<FeedStockRecord[]> {
  const params = new URLSearchParams();
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.feedType?.trim()) params.set('feedType', query.feedType.trim());
  if (query.status) params.set('status', query.status);

  const qs = params.toString();
  const response = await fetch(`/api/feed/items${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load feed items.');
  }
  const body = (await response.json()) as { items: FeedStockRecord[] };
  return body.items;
}

export async function fetchFeedItemDetail(id: string): Promise<FeedItemDetail> {
  const response = await fetch(`/api/feed/items/${id}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load feed item details.');
  }
  const body = (await response.json()) as { item: FeedItemDetail };
  return body.item;
}

export async function createFeedItem(payload: CreateFeedItemPayload): Promise<FeedStockBase> {
  const response = await fetch('/api/feed/items', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not create feed item.');
  }
  const body = (await response.json()) as { item: FeedStockBase };
  return body.item;
}

export async function updateFeedItem(
  id: string,
  payload: UpdateFeedItemPayload,
): Promise<FeedStockBase> {
  const response = await fetch(`/api/feed/items/${id}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not update feed item.');
  }
  const body = (await response.json()) as { item: FeedStockBase };
  return body.item;
}

export async function createFeedRestock(
  payload: CreateFeedRestockPayload,
): Promise<{ restock: FeedRestockRecord; feedStock: FeedStockBase }> {
  const response = await fetch('/api/feed/restocks', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not record feed restock.');
  }
  return (await response.json()) as { restock: FeedRestockRecord; feedStock: FeedStockBase };
}

export async function createFeedUsage(
  payload: CreateFeedUsagePayload,
): Promise<{ usage: FeedUsageRecord; feedStock: FeedStockBase }> {
  const response = await fetch('/api/feed/usages', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not record feed usage.');
  }
  return (await response.json()) as { usage: FeedUsageRecord; feedStock: FeedStockBase };
}

export async function fetchFeedMovements(
  query: ListFeedMovementsQuery = {},
): Promise<{ items: FeedMovement[]; pagination: FeedPagination }> {
  const params = new URLSearchParams();
  if (query.feedStockId) params.set('feedStockId', query.feedStockId);
  if (query.houseId) params.set('houseId', query.houseId);
  if (query.type) params.set('type', query.type);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));

  const qs = params.toString();
  const response = await fetch(`/api/feed/movements${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load feed movements.');
  }
  return (await response.json()) as { items: FeedMovement[]; pagination: FeedPagination };
}

export async function fetchFeedSummary(query: FeedSummaryQuery = {}): Promise<FeedSummary> {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.feedStockId) params.set('feedStockId', query.feedStockId);

  const qs = params.toString();
  const response = await fetch(`/api/feed/summary${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load feed summary.');
  }
  const body = (await response.json()) as { summary: FeedSummary };
  return body.summary;
}

export async function fetchFeedToday(): Promise<FeedToday> {
  const response = await fetch('/api/feed/today', {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, "Could not load today's feed status.");
  }
  const body = (await response.json()) as { feed: FeedToday };
  return body.feed;
}

export async function fetchFeedSuppliers(): Promise<FeedSupplierOption[]> {
  const response = await fetch('/api/feed/suppliers', {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load feed suppliers.');
  }
  const body = (await response.json()) as { suppliers: FeedSupplierOption[] };
  return body.suppliers;
}
