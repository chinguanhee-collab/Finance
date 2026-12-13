export type Person = 'gh' | 'yz';

export const CATEGORIES = [
  'Food & Beverage',
  'Shopping',
  'Entertainment & Leisure',
  'Transportation',
  'Gifts',
  'Health',
  'Others',
] as const;

export type Category = (typeof CATEGORIES)[number];

export type SpendingMode = 'individual' | 'shared' | 'both';

export interface SpendingEntry {
  row: number;
  date: string; // YYYY-MM-DD
  category: Category | string;
  item: string;
  individual: number | null;
  shared: number | null;
  runningIndividual: number;
  runningShared: number;
  isCycleStart: boolean;
}

export interface CategoryTotal {
  individual: number;
  shared: number;
  total: number;
  count: number;
}

export interface CycleSummary {
  startRow: number;
  startDate: string;
  totalIndividual: number;
  totalShared: number;
  combinedTotal: number;
  entryCount: number;
  categoryBreakdown: Record<string, CategoryTotal>;
}

export interface ItemSuggestion {
  item: string;
  category: Category | string;
  count: number;
  lastAmount: number | null;
  lastMode: SpendingMode;
}

export interface OverallMonth {
  row: number;
  monthKey: string; // YYYY-MM
  label: string; // e.g. "November 2026"
  rawLabel: string;
  moneyIn: number | null;
  moneyOut: number | null;
  totalBalance: number | null;
  savingBudget: number | null;
  totalSavings: number | null;
  individualBudget: number | null;
  actualIndividual: number | null;
  balanceIndividual: number | null;
  totalIndividual: number | null;
  sharedBudget: number | null;
  actualShared: number | null;
  balanceShared: number | null;
  totalShared: number | null;
  investBudget: number | null;
  totalInvest: number | null;
}

export interface SheetState {
  person: Person;
  spendingsSheet: string;
  overallSheet: string;
  lastFilledRow: number;
  nextRow: number;
  currentCycle: CycleSummary;
  allTimeCategoryBreakdown?: Record<string, CategoryTotal>;
  recentEntries: SpendingEntry[];
  itemSuggestions: ItemSuggestion[];
  overallMonths: OverallMonth[];
  fetchedAt: string;
}

export interface ConnectionConfig {
  mode: 'demo' | 'live';
  scriptUrl: string;
  secret: string;
  sheetUrl?: string;
  googlePlacesApiKey?: string;
  defaultPerson: Person;
}

export interface LogSpendingPayload {
  person: Person;
  date: string; // YYYY-MM-DD
  category: Category | string;
  item: string;
  individual: number | null;
  shared: number | null;
  startNewCycle: boolean;
  skipAutoReset?: boolean;
  closeOverallMonth?: string; // YYYY-MM
}

export interface UpdateEntryPayload {
  person: Person;
  row: number;
  date: string;
  category: Category | string;
  item: string;
  individual: number | null;
  shared: number | null;
}

export interface UpdateOverallPayload {
  person: Person;
  monthKey: string; // YYYY-MM
  moneyIn?: number | null;
  actualIndividual?: number | null;
  actualShared?: number | null;
}

export interface LogResult {
  ok: boolean;
  writtenRow: number;
  insertedMidSheet?: boolean;
  writtenRange: string;
  sheetName: string;
  autoReset?: boolean;
  closedMonthKey?: string | null;
  closedTotals?: { individual: number; shared: number } | null;
  state: SheetState;
}

export interface PingResult {
  ok: boolean;
  spreadsheetName?: string;
  spreadsheetId?: string;
  missingSheets?: string[];
  error?: string;
}
