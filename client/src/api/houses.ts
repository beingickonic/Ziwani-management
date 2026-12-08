export type HouseType = 'LAYERS' | 'BROILERS' | 'CHICKS' | 'BREEDERS';

export interface ActiveFlockSummary {
  id: string;
  batchCode: string;
  breed: string;
  category: string;
  currentCount: number;
}

export interface HouseRecord {
  id: string;
  code: string;
  name: string;
  type: HouseType;
  capacity: number;
  isActive: boolean;
  occupancy: number;
  activeFlocks: ActiveFlockSummary[];
}

export interface CreateHousePayload {
  code: string;
  name: string;
  type: HouseType;
  capacity: number;
}

export interface UpdateHousePayload {
  code?: string;
  name?: string;
  type?: HouseType;
  capacity?: number;
}

export class ApiError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

async function parseError(response: Response, fallback: string): Promise<ApiError> {
  try {
    const body = (await response.json()) as { code?: string; message?: string };
    return new ApiError(body.code ?? 'REQUEST_FAILED', body.message ?? fallback);
  } catch {
    return new ApiError('REQUEST_FAILED', fallback);
  }
}

export async function fetchHouses(includeInactive = true): Promise<HouseRecord[]> {
  const response = await fetch(`/api/houses?includeInactive=${includeInactive ? 'true' : 'false'}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load houses.');
  }
  const body = (await response.json()) as { houses: HouseRecord[] };
  return body.houses;
}

export async function createHouse(payload: CreateHousePayload): Promise<HouseRecord> {
  const response = await fetch('/api/houses', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not create house.');
  }
  const body = (await response.json()) as { house: HouseRecord };
  return body.house;
}

export async function updateHouse(id: string, payload: UpdateHousePayload): Promise<HouseRecord> {
  const response = await fetch(`/api/houses/${id}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not update house.');
  }
  const body = (await response.json()) as { house: HouseRecord };
  return body.house;
}

export async function setHouseStatus(id: string, isActive: boolean): Promise<HouseRecord> {
  const response = await fetch(`/api/houses/${id}/status`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isActive }),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not update house status.');
  }
  const body = (await response.json()) as { house: HouseRecord };
  return body.house;
}
