import { ApiError } from './houses';

export type MedicineStockStatus = 'OUT' | 'LOW' | 'OK';
export type MedicineExpiryStatus = 'NONE' | 'OK' | 'EXPIRING' | 'EXPIRED';
export type VaccinationStatus = 'UPCOMING' | 'COMPLETED' | 'OVERDUE' | 'SKIPPED';

export interface MedicineRecord {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  reorderLevel: number;
  expiryDate: string | null;
  status: MedicineStockStatus;
  expiryStatus: MedicineExpiryStatus;
  createdAt: string;
  updatedAt: string;
}

export interface HealthFlockSummary {
  id: string;
  batchCode: string;
  breed: string;
  status: string;
  houseId: string | null;
  house: { id: string; code: string; name: string } | null;
}

export interface HealthHouseSummary {
  id: string;
  code: string;
  name: string;
}

export interface HealthMedicineSummary {
  id: string;
  name: string;
  unit: string;
}

export interface VaccinationRecord {
  id: string;
  flockId: string;
  houseId: string | null;
  medicineId: string | null;
  vaccineName: string;
  scheduledDate: string;
  administeredAt: string | null;
  status: VaccinationStatus;
  notes: string | null;
  recordedById: string;
  createdAt: string;
  updatedAt: string;
  flock: HealthFlockSummary;
  house: HealthHouseSummary | null;
  medicine: HealthMedicineSummary | null;
  recordedBy: { id: string; fullName: string };
}

export interface DiseaseRecord {
  id: string;
  flockId: string;
  medicineId: string | null;
  diagnosis: string;
  affectedCount: number;
  treatmentNotes: string | null;
  recordedAt: string;
  recordedById: string;
  createdAt: string;
  flock: HealthFlockSummary;
  medicine: HealthMedicineSummary | null;
  recordedBy: { id: string; fullName: string };
}

export interface HealthPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface HealthInventorySummary {
  itemCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  expiringSoonCount: number;
  expiredCount: number;
}

export interface HealthVaccinationSummary {
  dueTodayCount: number;
  overdueCount: number;
  upcomingCount: number;
  completedCount: number;
  skippedCount: number;
}

export interface HealthDiseaseSummary {
  recordCount: number;
  affectedCount: number;
  byHouse: Array<{
    houseId: string | null;
    code: string;
    name: string;
    recordCount: number;
    affectedCount: number;
  }>;
  topDiagnoses: Array<{
    diagnosis: string;
    recordCount: number;
    affectedCount: number;
  }>;
  recent: DiseaseRecord[];
}

export interface HealthNextVaccination {
  id: string;
  flockId: string;
  vaccineName: string;
  scheduledDate: string;
  status: VaccinationStatus;
  flock: {
    id: string;
    batchCode: string;
    houseId: string | null;
    house: HealthHouseSummary | null;
  };
  medicine: HealthMedicineSummary | null;
}

export interface HealthSummary {
  range: { from: string; to: string };
  inventory: HealthInventorySummary;
  vaccinations: HealthVaccinationSummary;
  diseases: HealthDiseaseSummary;
  nextVaccinations: HealthNextVaccination[];
}

export interface HealthHouseVaccination {
  houseId: string;
  houseCode: string;
  vaccineName: string;
  scheduledDate: string;
  status: 'due-today' | 'overdue' | 'upcoming';
  flockBatchCode: string;
}

export interface HealthToday {
  date: string;
  inventory: HealthInventorySummary;
  dueToday: VaccinationRecord[];
  overdue: VaccinationRecord[];
  upcoming: VaccinationRecord[];
  medicineWarnings: {
    lowStock: MedicineRecord[];
    expiring: MedicineRecord[];
  };
  diseasesToday: {
    recordCount: number;
    affectedCount: number;
    records: DiseaseRecord[];
  };
  houses: HealthHouseVaccination[];
}

export interface ListMedicinesQuery {
  search?: string;
  status?: MedicineStockStatus;
  expiry?: Extract<MedicineExpiryStatus, 'EXPIRING' | 'EXPIRED'>;
}

export interface CreateMedicinePayload {
  name: string;
  unit: string;
  openingQuantity?: number;
  reorderLevel?: number;
  expiryDate?: string | null;
}

export interface UpdateMedicinePayload {
  name?: string;
  unit?: string;
  quantity?: number;
  reorderLevel?: number;
  expiryDate?: string | null;
}

export interface ListVaccinationsQuery {
  search?: string;
  status?: VaccinationStatus;
  flockId?: string;
  houseId?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface CreateVaccinationPayload {
  flockId: string;
  medicineId?: string | null;
  vaccineName: string;
  scheduledDate: string;
  notes?: string;
}

export interface UpdateVaccinationPayload {
  vaccineName?: string;
  scheduledDate?: string;
  medicineId?: string | null;
  notes?: string | null;
  status?: 'UPCOMING' | 'SKIPPED';
}

export interface CompleteVaccinationPayload {
  administeredAt?: string;
  notes?: string;
}

export interface ListDiseasesQuery {
  search?: string;
  flockId?: string;
  houseId?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface CreateDiseasePayload {
  flockId: string;
  medicineId?: string | null;
  diagnosis: string;
  affectedCount: number;
  treatmentNotes?: string;
  recordedAt?: string;
}

export interface UpdateDiseasePayload {
  medicineId?: string | null;
  diagnosis?: string;
  affectedCount?: number;
  treatmentNotes?: string | null;
  recordedAt?: string;
}

export interface HealthSummaryQuery {
  from?: string;
  to?: string;
}

async function parseError(response: Response, fallback: string): Promise<ApiError> {
  try {
    const body = (await response.json()) as { code?: string; message?: string };
    return new ApiError(body.code ?? 'REQUEST_FAILED', body.message ?? fallback);
  } catch {
    return new ApiError('REQUEST_FAILED', fallback);
  }
}

export async function fetchMedicines(query: ListMedicinesQuery = {}): Promise<MedicineRecord[]> {
  const params = new URLSearchParams();
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.status) params.set('status', query.status);
  if (query.expiry) params.set('expiry', query.expiry);

  const qs = params.toString();
  const response = await fetch(`/api/health/medicines${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load medicine inventory.');
  }
  const body = (await response.json()) as { medicines: MedicineRecord[] };
  return body.medicines;
}

export async function createMedicine(payload: CreateMedicinePayload): Promise<MedicineRecord> {
  const response = await fetch('/api/health/medicines', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not add the medicine.');
  }
  const body = (await response.json()) as { medicine: MedicineRecord };
  return body.medicine;
}

export async function updateMedicine(
  id: string,
  payload: UpdateMedicinePayload,
): Promise<MedicineRecord> {
  const response = await fetch(`/api/health/medicines/${id}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not update the medicine.');
  }
  const body = (await response.json()) as { medicine: MedicineRecord };
  return body.medicine;
}

export async function fetchVaccinations(
  query: ListVaccinationsQuery = {},
): Promise<{ items: VaccinationRecord[]; pagination: HealthPagination }> {
  const params = new URLSearchParams();
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.status) params.set('status', query.status);
  if (query.flockId) params.set('flockId', query.flockId);
  if (query.houseId) params.set('houseId', query.houseId);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));

  const qs = params.toString();
  const response = await fetch(`/api/health/vaccinations${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load vaccinations.');
  }
  return (await response.json()) as {
    items: VaccinationRecord[];
    pagination: HealthPagination;
  };
}

export async function createVaccination(
  payload: CreateVaccinationPayload,
): Promise<VaccinationRecord> {
  const response = await fetch('/api/health/vaccinations', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not schedule the vaccination.');
  }
  const body = (await response.json()) as { vaccination: VaccinationRecord };
  return body.vaccination;
}

export async function updateVaccination(
  id: string,
  payload: UpdateVaccinationPayload,
): Promise<VaccinationRecord> {
  const response = await fetch(`/api/health/vaccinations/${id}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not update the vaccination.');
  }
  const body = (await response.json()) as { vaccination: VaccinationRecord };
  return body.vaccination;
}

export async function completeVaccination(
  id: string,
  payload: CompleteVaccinationPayload = {},
): Promise<VaccinationRecord> {
  const response = await fetch(`/api/health/vaccinations/${id}/complete`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not complete the vaccination.');
  }
  const body = (await response.json()) as { vaccination: VaccinationRecord };
  return body.vaccination;
}

export async function fetchDiseases(
  query: ListDiseasesQuery = {},
): Promise<{ items: DiseaseRecord[]; pagination: HealthPagination }> {
  const params = new URLSearchParams();
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.flockId) params.set('flockId', query.flockId);
  if (query.houseId) params.set('houseId', query.houseId);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));

  const qs = params.toString();
  const response = await fetch(`/api/health/diseases${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load disease records.');
  }
  return (await response.json()) as {
    items: DiseaseRecord[];
    pagination: HealthPagination;
  };
}

export async function createDisease(payload: CreateDiseasePayload): Promise<DiseaseRecord> {
  const response = await fetch('/api/health/diseases', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not record the disease case.');
  }
  const body = (await response.json()) as { disease: DiseaseRecord };
  return body.disease;
}

export async function updateDisease(
  id: string,
  payload: UpdateDiseasePayload,
): Promise<DiseaseRecord> {
  const response = await fetch(`/api/health/diseases/${id}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not update the disease record.');
  }
  const body = (await response.json()) as { disease: DiseaseRecord };
  return body.disease;
}

export async function fetchHealthSummary(
  query: HealthSummaryQuery = {},
): Promise<HealthSummary> {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);

  const qs = params.toString();
  const response = await fetch(`/api/health/summary${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, 'Could not load the health summary.');
  }
  const body = (await response.json()) as { summary: HealthSummary };
  return body.summary;
}

export async function fetchHealthToday(): Promise<HealthToday> {
  const response = await fetch('/api/health/today', {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw await parseError(response, "Could not load today's health status.");
  }
  const body = (await response.json()) as { health: HealthToday };
  return body.health;
}
