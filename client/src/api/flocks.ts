import { ApiError } from './houses';

export type FlockCategory = 'CHICKS' | 'LAYERS' | 'BROILERS' | 'BREEDERS';
export type FlockStatus = 'ACTIVE' | 'SOLD' | 'CULLED' | 'COMPLETED';

export interface FlockHouseSummary {
  id: string;
  code: string;
  name: string;
  capacity: number;
  isActive: boolean;
}

export interface FlockRecord {
  id: string;
  batchCode: string;
  breed: string;
  category: FlockCategory;
  dateOfBirth: string;
  initialCount: number;
  currentCount: number;
  status: FlockStatus;
  houseId: string | null;
  notes: string | null;
  house: FlockHouseSummary | null;
}

export interface MortalityRecordItem {
  id: string;
  flockId: string;
  recordedAt: string;
  count: number;
  cause: string | null;
  notes: string | null;
  recordedBy: { id: string; fullName: string };
}

export interface WeightRecordItem {
  id: string;
  flockId: string;
  recordedAt: string;
  avgWeightGrams: number;
  sampleSize: number;
  notes: string | null;
  recordedBy: { id: string; fullName: string };
}

export interface FlockDetailRecord extends FlockRecord {
  mortalityRecords: MortalityRecordItem[];
  weightRecords: WeightRecordItem[];
  summary: {
    totalMortality: number;
    measurementCount: number;
    latestAvgGrams: number | null;
    previousAvgGrams: number | null;
    changeGrams: number | null;
  };
}

export interface ListFlocksQuery {
  search?: string;
  houseId?: string;
  category?: FlockCategory | '';
  status?: FlockStatus | '';
}

export interface CreateFlockPayload {
  batchCode: string;
  breed: string;
  category: FlockCategory;
  dateOfBirth: string;
  initialCount: number;
  houseId?: string | null;
  notes?: string;
}

export interface RecordMortalityPayload {
  count: number;
  recordedAt?: string;
  cause?: string;
  notes?: string;
}

export interface RecordWeightPayload {
  avgWeightGrams: number;
  sampleSize: number;
  recordedAt?: string;
  notes?: string;
}

async function parseError(response: Response, fallback: string): Promise<ApiError> {
  try {
    const body = (await response.json()) as { code?: string; message?: string };
    return new ApiError(body.code ?? 'REQUEST_FAILED', body.message ?? fallback);
  } catch {
    return new ApiError('REQUEST_FAILED', fallback);
  }
}

export async function fetchFlocks(query: ListFlocksQuery = {}): Promise<FlockRecord[]> {
  const params = new URLSearchParams();
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.houseId) params.set('houseId', query.houseId);
  if (query.category) params.set('category', query.category);
  if (query.status) params.set('status', query.status);

  const qs = params.toString();
  const response = await fetch(`/api/flocks${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load flocks.');
  }
  const body = (await response.json()) as { flocks: FlockRecord[] };
  return body.flocks;
}

export async function fetchFlockDetail(id: string): Promise<FlockDetailRecord> {
  const response = await fetch(`/api/flocks/${id}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load flock details.');
  }
  const body = (await response.json()) as { flock: FlockDetailRecord };
  return body.flock;
}

export async function createFlock(payload: CreateFlockPayload): Promise<FlockRecord> {
  const response = await fetch('/api/flocks', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not register flock.');
  }
  const body = (await response.json()) as { flock: FlockRecord };
  return body.flock;
}

export async function recordMortality(
  flockId: string,
  payload: RecordMortalityPayload,
): Promise<void> {
  const response = await fetch(`/api/flocks/${flockId}/mortality`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not record mortality.');
  }
}

export async function recordWeight(
  flockId: string,
  payload: RecordWeightPayload,
): Promise<void> {
  const response = await fetch(`/api/flocks/${flockId}/weights`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not record weight.');
  }
}
