import type { FeedToday } from '../api/feed';
import type { HealthToday } from '../api/health';

export type VaccinationStatus = 'due-today' | 'overdue' | 'upcoming';

export interface NextVaccination {
  label: string;
  date: string;
  status: VaccinationStatus;
}

export interface HouseRow {
  id: string;
  code: string;
  type: string;
  flockLabel: string;
  birds: number;
  isChicks?: boolean;
  eggsToday: number | null;
  eggsYesterday: number | null;
  feedDaysLeft: number | null;
  nextVaccination: NextVaccination | null;
}

export interface Todo {
  id: string;
  label: string;
  actionType: 'record-eggs' | 'link';
  houseCode?: string;
  to?: string;
}

export interface Approval {
  id: string;
  kind: string;
  description: string;
  submittedBy: string;
  amount?: string;
}

export interface DailyEggs {
  date: string;
  eggs: number;
}

export interface RecentCollection {
  id: string;
  collectedDate: string;
  houseCode: string;
  totalEggs: number;
  fertileEggs: number;
  brokenEggs: number;
}

export interface MonthRow {
  month: string;
  eggs: number;
  income: number | null;
  expenses: number | null;
  net: number | null;
}

export interface TodayData {
  date: string;
  houses: HouseRow[];
  todos: Todo[];
  approvals: Approval[];
  dailyEggs: DailyEggs[];
  monthly: MonthRow[];
  recentCollections: RecentCollection[];
  feed: FeedToday | null;
  health: HealthToday | null;
}
