import type {
  CategoryTotal,
  ItemSuggestion,
  LogResult,
  LogSpendingPayload,
  OverallMonth,
  Person,
  SheetState,
  SpendingEntry,
  UpdateEntryPayload,
  UpdateOverallPayload,
} from '../types';
import { getPayCycleKey, round2, SHEET_NAMES } from './constants';

const DEMO_STORAGE_KEY = 'finance_logger_demo_v2';

interface DemoPersonData {
  entries: SpendingEntry[];
  overall: OverallMonth[];
}

type DemoDb = Record<Person, DemoPersonData>;

function recomputeOverallChain(rows: OverallMonth[]): OverallMonth[] {
  let prevSavings = 0;
  let prevInd = 0;
  let prevShared = 0;
  let prevInvest = 0;

  return rows.map((r, idx) => {
    const moneyIn = r.moneyIn ?? 0;
    const actInd = r.actualIndividual ?? 0;
    const actSha = r.actualShared ?? 0;
    const hasIn = r.moneyIn !== null;
    const hasOut = r.actualIndividual !== null || r.actualShared !== null;

    const moneyOut = hasIn || hasOut ? round2(actInd + actSha) : null;
    const totalBalance = moneyOut !== null ? round2(moneyIn - moneyOut) : null;

    const savingBudget = hasIn ? round2(moneyIn * 0.3) : 0;
    const indBudget = hasIn ? round2(moneyIn * 0.3) : 0;
    const shaBudget = hasIn ? round2(moneyIn * 0.3) : 0;
    const invBudget = hasIn ? round2(moneyIn * 0.1) : 0;

    const balInd = round2(indBudget - actInd);
    const balSha = round2(shaBudget - actSha);

    const totalSavings = idx === 0 ? savingBudget : round2(prevSavings + savingBudget);
    const totalIndividual = idx === 0 ? round2(balInd) : round2(prevInd + balInd);
    const totalShared = idx === 0 ? round2(balSha) : round2(prevShared + balSha);
    const totalInvest = idx === 0 ? invBudget : round2(prevInvest + invBudget);

    prevSavings = totalSavings;
    prevInd = totalIndividual;
    prevShared = totalShared;
    prevInvest = totalInvest;

    return {
      ...r,
      moneyOut,
      totalBalance,
      savingBudget: hasIn ? savingBudget : 0,
      totalSavings,
      individualBudget: hasIn ? indBudget : 0,
      balanceIndividual: balInd,
      totalIndividual,
      sharedBudget: hasIn ? shaBudget : 0,
      balanceShared: balSha,
      totalShared,
      investBudget: hasIn ? invBudget : 0,
      totalInvest,
    };
  });
}

function recomputeRunningTotals(entries: SpendingEntry[]): SpendingEntry[] {
  let runInd = 0;
  let runSha = 0;
  return entries.map((e, i) => {
    const ind = e.individual ?? 0;
    const sha = e.shared ?? 0;
    if (i === 0 || e.isCycleStart) {
      runInd = round2(ind);
      runSha = round2(sha);
    } else {
      runInd = round2(runInd + ind);
      runSha = round2(runSha + sha);
    }
    return {
      ...e,
      runningIndividual: runInd,
      runningShared: runSha,
    };
  });
}

function createInitialDb(): DemoDb {
  const ghEntries = recomputeRunningTotals([
    {
      row: 10,
      date: '2026-11-18',
      category: 'Health',
      item: 'Pharmacy & Clinic',
      individual: 34.5,
      shared: null,
      runningIndividual: 34.5,
      runningShared: 0,
      isCycleStart: true,
    },
    {
      row: 11,
      date: '2026-11-22',
      category: 'Gifts',
      item: 'Birthday Gift',
      individual: 45,
      shared: null,
      runningIndividual: 79.5,
      runningShared: 0,
      isCycleStart: false,
    },
    {
      row: 12,
      date: '2026-11-28',
      category: 'Transportation',
      item: 'MRT Top-up',
      individual: 20,
      shared: null,
      runningIndividual: 20,
      runningShared: 0,
      isCycleStart: true,
    },
    {
      row: 13,
      date: '2026-11-30',
      category: 'Food & Beverage',
      item: 'Hawker Chicken Rice',
      individual: 6.5,
      shared: null,
      runningIndividual: 26.5,
      runningShared: 0,
      isCycleStart: false,
    },
    {
      row: 14,
      date: '2026-12-02',
      category: 'Food & Beverage',
      item: 'Kopi & Toast',
      individual: 4.2,
      shared: null,
      runningIndividual: 30.7,
      runningShared: 0,
      isCycleStart: false,
    },
    {
      row: 15,
      date: '2026-12-03',
      category: 'Entertainment & Leisure',
      item: 'Weekend Cinema',
      individual: null,
      shared: 28,
      runningIndividual: 30.7,
      runningShared: 28,
      isCycleStart: false,
    },
    {
      row: 16,
      date: '2026-12-04',
      category: 'Food & Beverage',
      item: 'Supermarket Groceries',
      individual: null,
      shared: 36.8,
      runningIndividual: 30.7,
      runningShared: 64.8,
      isCycleStart: false,
    },
    {
      row: 17,
      date: '2026-12-06',
      category: 'Shopping',
      item: 'Household Essentials',
      individual: 29.9,
      shared: null,
      runningIndividual: 60.6,
      runningShared: 64.8,
      isCycleStart: false,
    },
  ]);

  const yzEntries = recomputeRunningTotals([
    {
      row: 16,
      date: '2026-11-15',
      category: 'Shopping',
      item: 'Everyday Apparel',
      individual: 48,
      shared: null,
      runningIndividual: 48,
      runningShared: 0,
      isCycleStart: true,
    },
    {
      row: 17,
      date: '2026-11-20',
      category: 'Health',
      item: 'Dental Checkup',
      individual: 65,
      shared: null,
      runningIndividual: 113,
      runningShared: 0,
      isCycleStart: false,
    },
    {
      row: 18,
      date: '2026-11-27',
      category: 'Food & Beverage',
      item: 'Lunch Bowl',
      individual: 14.5,
      shared: null,
      runningIndividual: 14.5,
      runningShared: 0,
      isCycleStart: true,
    },
    {
      row: 19,
      date: '2026-12-01',
      category: 'Transportation',
      item: 'Bus & Train',
      individual: 20,
      shared: null,
      runningIndividual: 34.5,
      runningShared: 0,
      isCycleStart: false,
    },
    {
      row: 20,
      date: '2026-12-03',
      category: 'Food & Beverage',
      item: 'Iced Latte',
      individual: 6.2,
      shared: null,
      runningIndividual: 40.7,
      runningShared: 0,
      isCycleStart: false,
    },
    {
      row: 21,
      date: '2026-12-04',
      category: 'Gifts',
      item: 'Greeting Card & Chocolates',
      individual: 18.5,
      shared: null,
      runningIndividual: 59.2,
      runningShared: 0,
      isCycleStart: false,
    },
    {
      row: 22,
      date: '2026-12-05',
      category: 'Entertainment & Leisure',
      item: 'Weekend Movie',
      individual: null,
      shared: 32,
      runningIndividual: 59.2,
      runningShared: 32,
      isCycleStart: false,
    },
  ]);

  const makeOverall = (
    rows: Array<{
      row: number;
      monthKey: string;
      label: string;
      rawLabel: string;
      moneyIn: number | null;
      actualIndividual: number | null;
      actualShared: number | null;
    }>
  ): OverallMonth[] =>
    recomputeOverallChain(
      rows.map((r) => ({
        ...r,
        moneyOut: null,
        totalBalance: null,
        savingBudget: null,
        totalSavings: null,
        individualBudget: null,
        balanceIndividual: null,
        totalIndividual: null,
        sharedBudget: null,
        balanceShared: null,
        totalShared: null,
        investBudget: null,
        totalInvest: null,
      }))
    );

  const ghOverall = makeOverall([
    { row: 16, monthKey: '2026-07', label: 'July 2026', rawLabel: 'July 2026', moneyIn: 1150, actualIndividual: 380, actualShared: 120 },
    { row: 17, monthKey: '2026-08', label: 'August 2026', rawLabel: 'August 2026', moneyIn: 1180, actualIndividual: 310, actualShared: 95 },
    { row: 18, monthKey: '2026-09', label: 'September 2026', rawLabel: 'September 2026', moneyIn: 1200, actualIndividual: 290, actualShared: 80 },
    { row: 19, monthKey: '2026-10', label: 'October 2026', rawLabel: 'October 2026', moneyIn: 1250, actualIndividual: 410, actualShared: 65 },
    { row: 20, monthKey: '2026-11', label: 'November 2026', rawLabel: 'Novemeber 2026', moneyIn: 1200, actualIndividual: 280, actualShared: 95 },
    { row: 21, monthKey: '2026-12', label: 'December 2026', rawLabel: 'December 2026', moneyIn: 1300, actualIndividual: 185, actualShared: 110 },
    { row: 22, monthKey: '2027-01', label: 'January 2027', rawLabel: 'Januaray 2027', moneyIn: null, actualIndividual: null, actualShared: null },
  ]);

  const yzOverall = makeOverall([
    { row: 16, monthKey: '2026-07', label: 'July 2026', rawLabel: 'July 2026', moneyIn: 1220, actualIndividual: 340, actualShared: 140 },
    { row: 17, monthKey: '2026-08', label: 'August 2026', rawLabel: 'August 2026', moneyIn: 1180, actualIndividual: 295, actualShared: 105 },
    { row: 18, monthKey: '2026-09', label: 'September 2026', rawLabel: 'September 2026', moneyIn: 1200, actualIndividual: 260, actualShared: 90 },
    { row: 19, monthKey: '2026-10', label: 'October 2026', rawLabel: 'October 2026', moneyIn: 1300, actualIndividual: 420, actualShared: 110 },
    { row: 20, monthKey: '2026-11', label: 'November 2026', rawLabel: 'Novemeber 2026', moneyIn: 1250, actualIndividual: 275, actualShared: 120 },
    { row: 21, monthKey: '2026-12', label: 'December 2026', rawLabel: 'December 2026', moneyIn: 1300, actualIndividual: 210, actualShared: 85 },
    { row: 22, monthKey: '2027-01', label: 'January 2027', rawLabel: 'Januaray 2027', moneyIn: null, actualIndividual: null, actualShared: null },
  ]);

  return {
    gh: { entries: ghEntries, overall: ghOverall },
    yz: { entries: yzEntries, overall: yzOverall },
  };
}

function loadDb(): DemoDb {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as DemoDb;
  } catch {
    // ignore storage errors
  }
  const initial = createInitialDb();
  saveDb(initial);
  return initial;
}

function saveDb(db: DemoDb) {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(db));
  } catch {
    // ignore storage errors
  }
}

function buildSuggestions(entries: SpendingEntry[]): ItemSuggestion[] {
  const map = new Map<string, ItemSuggestion>();
  for (const e of entries) {
    const key = e.item.trim().toLowerCase();
    if (!key) continue;
    const mode =
      e.individual !== null && e.shared !== null
        ? 'both'
        : e.shared !== null
          ? 'shared'
          : 'individual';
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        item: e.item,
        category: e.category,
        count: 1,
        lastAmount: e.individual ?? e.shared,
        lastMode: mode,
      });
    } else {
      existing.item = e.item;
      existing.category = e.category;
      existing.count += 1;
      existing.lastAmount = e.individual ?? e.shared;
      existing.lastMode = mode;
    }
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

export function getDemoState(person: Person): SheetState {
  const db = loadDb();
  const data = db[person];
  const entries = recomputeRunningTotals(data.entries);
  const lastEntry = entries[entries.length - 1];
  const lastFilledRow = lastEntry ? lastEntry.row : 1;
  const nextRow = lastFilledRow + 1;

  let cycleStartIdx = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].isCycleStart) {
      cycleStartIdx = i;
      break;
    }
  }

  const breakdown: Record<string, CategoryTotal> = {};
  let entryCount = 0;
  for (let i = cycleStartIdx; i < entries.length; i++) {
    const e = entries[i];
    entryCount++;
    const ind = e.individual ?? 0;
    const sha = e.shared ?? 0;
    if (!breakdown[e.category]) {
      breakdown[e.category] = { individual: 0, shared: 0, total: 0, count: 0 };
    }
    breakdown[e.category].individual = round2(breakdown[e.category].individual + ind);
    breakdown[e.category].shared = round2(breakdown[e.category].shared + sha);
    breakdown[e.category].total = round2(breakdown[e.category].total + ind + sha);
    breakdown[e.category].count += 1;
  }

  const allTimeBreakdown: Record<string, CategoryTotal> = {};
  for (const e of entries) {
    const ind = e.individual ?? 0;
    const sha = e.shared ?? 0;
    if (ind <= 0 && sha <= 0) continue;
    if (!allTimeBreakdown[e.category]) {
      allTimeBreakdown[e.category] = { individual: 0, shared: 0, total: 0, count: 0 };
    }
    allTimeBreakdown[e.category].individual = round2(allTimeBreakdown[e.category].individual + ind);
    allTimeBreakdown[e.category].shared = round2(allTimeBreakdown[e.category].shared + sha);
    allTimeBreakdown[e.category].total = round2(allTimeBreakdown[e.category].total + ind + sha);
    allTimeBreakdown[e.category].count += 1;
  }

  const totalInd = lastEntry ? lastEntry.runningIndividual : 0;
  const totalSha = lastEntry ? lastEntry.runningShared : 0;

  return {
    person,
    spendingsSheet: SHEET_NAMES[person].spendings,
    overallSheet: SHEET_NAMES[person].overall,
    lastFilledRow,
    nextRow,
    currentCycle: {
      startRow: entries[cycleStartIdx]?.row ?? 2,
      startDate: entries[cycleStartIdx]?.date ?? '',
      totalIndividual: totalInd,
      totalShared: totalSha,
      combinedTotal: round2(totalInd + totalSha),
      entryCount,
      categoryBreakdown: breakdown,
    },
    allTimeCategoryBreakdown: allTimeBreakdown,
    recentEntries: [...entries].reverse(),
    itemSuggestions: buildSuggestions(entries),
    overallMonths: data.overall,
    fetchedAt: new Date().toISOString(),
  };
}

export function demoLogSpending(payload: LogSpendingPayload): LogResult {
  const db = loadDb();
  const data = db[payload.person];
  const entries = recomputeRunningTotals(data.entries);
  const baseRow = entries.length > 0 ? entries[0].row : 2;

  let cycleStartIdx = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].isCycleStart) {
      cycleStartIdx = i;
      break;
    }
  }
  const currentCycleKey = entries[cycleStartIdx]
    ? getPayCycleKey(entries[cycleStartIdx].date)
    : null;
  const newCycleKey = getPayCycleKey(payload.date);
  const autoReset =
    !payload.startNewCycle &&
    !payload.skipAutoReset &&
    Boolean(currentCycleKey && newCycleKey && newCycleKey > currentCycleKey);
  const effectiveStartNewCycle = Boolean(payload.startNewCycle || autoReset);
  const effectiveCloseMonth = payload.closeOverallMonth
    ? payload.closeOverallMonth
    : autoReset && currentCycleKey
      ? currentCycleKey
      : undefined;

  let insertIdx = entries.length;
  if (!effectiveStartNewCycle) {
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].date > payload.date) {
        insertIdx = i;
      } else {
        break;
      }
    }
  }
  const writtenRow = baseRow + insertIdx;
  const insertedMidSheet = !effectiveStartNewCycle && insertIdx < entries.length;
  const moveCycleStartHere =
    !effectiveStartNewCycle &&
    Boolean(currentCycleKey && newCycleKey && newCycleKey === currentCycleKey) &&
    insertIdx === cycleStartIdx &&
    Boolean(entries[cycleStartIdx]?.isCycleStart);

  let closedTotals: { individual: number; shared: number } | null = null;
  let closedMonthKey: string | null = null;
  if (effectiveStartNewCycle && insertIdx > 0) {
    const prevEntry = entries[insertIdx - 1];
    closedTotals = {
      individual: prevEntry.runningIndividual,
      shared: prevEntry.runningShared,
    };
    if (effectiveCloseMonth) {
      const hasMonth = data.overall.some((m) => m.monthKey === effectiveCloseMonth);
      if (hasMonth) {
        data.overall = recomputeOverallChain(
          data.overall.map((m) =>
            m.monthKey === effectiveCloseMonth
              ? {
                  ...m,
                  actualIndividual: closedTotals!.individual,
                  actualShared: closedTotals!.shared,
                }
              : m
          )
        );
        closedMonthKey = effectiveCloseMonth;
      }
    }
  }

  const newEntry: SpendingEntry = {
    row: writtenRow,
    date: payload.date,
    category: payload.category,
    item: payload.item.trim(),
    individual: payload.individual && payload.individual > 0 ? round2(payload.individual) : null,
    shared: payload.shared && payload.shared > 0 ? round2(payload.shared) : null,
    runningIndividual: 0,
    runningShared: 0,
    isCycleStart: effectiveStartNewCycle || moveCycleStartHere,
  };

  const beforeInsert = entries.slice(0, insertIdx);
  const afterInsert = entries.slice(insertIdx).map((e, idx) =>
    moveCycleStartHere && idx === 0 ? { ...e, isCycleStart: false } : e
  );

  const combined = [...beforeInsert, newEntry, ...afterInsert].map((e, idx) => ({
    ...e,
    row: baseRow + idx,
  }));

  data.entries = recomputeRunningTotals(combined);
  saveDb(db);

  const sheetName = SHEET_NAMES[payload.person].spendings;
  return {
    ok: true,
    writtenRow,
    insertedMidSheet,
    writtenRange: `'${sheetName}'!A${writtenRow}:E${writtenRow}`,
    sheetName,
    autoReset,
    closedMonthKey,
    closedTotals,
    state: getDemoState(payload.person),
  };
}

export function demoUpdateEntry(payload: UpdateEntryPayload): SheetState {
  const db = loadDb();
  const data = db[payload.person];
  const entries = data.entries;
  const baseRow = entries.length > 0 ? entries[0].row : 2;

  let cycleStartIdx = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].isCycleStart) {
      cycleStartIdx = i;
      break;
    }
  }
  const targetIdx = entries.findIndex((e) => e.row === payload.row);

  let updated = entries.map((e) =>
    e.row === payload.row
      ? {
          ...e,
          date: payload.date,
          category: payload.category,
          item: payload.item.trim(),
          individual:
            payload.individual && payload.individual > 0 ? round2(payload.individual) : null,
          shared: payload.shared && payload.shared > 0 ? round2(payload.shared) : null,
        }
      : e
  );

  if (targetIdx >= cycleStartIdx) {
    const before = updated.slice(0, cycleStartIdx);
    const cycle = updated.slice(cycleStartIdx).map((e) => ({ ...e, isCycleStart: false }));
    cycle.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    if (cycle.length > 0 && cycleStartIdx > 0) {
      cycle[0].isCycleStart = true;
    } else if (cycle.length > 0 && entries[0]?.isCycleStart) {
      cycle[0].isCycleStart = true;
    }
    updated = [...before, ...cycle].map((e, i) => ({ ...e, row: baseRow + i }));
  }

  data.entries = recomputeRunningTotals(updated);
  saveDb(db);
  return getDemoState(payload.person);
}

export function demoSortCurrentCycle(person: Person): { changed: boolean; state: SheetState } {
  const db = loadDb();
  const data = db[person];
  const entries = data.entries;
  if (entries.length <= 1) {
    return { changed: false, state: getDemoState(person) };
  }

  const baseRow = entries[0].row;
  let cycleStartIdx = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].isCycleStart) {
      cycleStartIdx = i;
      break;
    }
  }

  const before = entries.slice(0, cycleStartIdx);
  const cycle = entries.slice(cycleStartIdx);
  const sorted = cycle
    .map((e, idx) => ({ e, idx }))
    .sort((a, b) => {
      if (a.e.date < b.e.date) return -1;
      if (a.e.date > b.e.date) return 1;
      return a.idx - b.idx;
    });

  const changed = sorted.some((item, i) => item.idx !== i);
  if (changed) {
    const wasReset = cycle[0]?.isCycleStart ?? false;
    const rebuiltCycle = sorted.map((item, i) => ({
      ...item.e,
      isCycleStart: i === 0 ? wasReset : false,
    }));
    data.entries = recomputeRunningTotals(
      [...before, ...rebuiltCycle].map((e, i) => ({ ...e, row: baseRow + i }))
    );
    saveDb(db);
  }

  return { changed, state: getDemoState(person) };
}

export function demoDeleteLastEntry(person: Person, row: number): SheetState {
  const db = loadDb();
  const data = db[person];
  const entries = data.entries;
  const idx = entries.findIndex((e) => e.row === row);
  if (idx === -1) {
    throw new Error(`Row ${row} not found.`);
  }
  const baseRow = entries.length > 0 ? entries[0].row : 2;
  const wasReset = entries[idx].isCycleStart;
  const remaining = entries.filter((e) => e.row !== row).map((e, i) => ({
    ...e,
    row: baseRow + i,
    isCycleStart: i === idx && wasReset ? true : e.isCycleStart,
  }));
  data.entries = recomputeRunningTotals(remaining);
  saveDb(db);
  return getDemoState(person);
}

export function demoUpdateOverall(payload: UpdateOverallPayload): SheetState {
  const db = loadDb();
  const data = db[payload.person];
  data.overall = recomputeOverallChain(
    data.overall.map((m) => {
      if (m.monthKey !== payload.monthKey) return m;
      return {
        ...m,
        moneyIn: payload.moneyIn !== undefined ? payload.moneyIn : m.moneyIn,
        actualIndividual:
          payload.actualIndividual !== undefined ? payload.actualIndividual : m.actualIndividual,
        actualShared:
          payload.actualShared !== undefined ? payload.actualShared : m.actualShared,
      };
    })
  );
  saveDb(db);
  return getDemoState(payload.person);
}

export function resetDemoDb() {
  const fresh = createInitialDb();
  saveDb(fresh);
}
