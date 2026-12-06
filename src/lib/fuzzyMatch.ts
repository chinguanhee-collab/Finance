import type { ItemSuggestion, Person, SpendingEntry, SpendingMode } from '../types';

export type MatchKind = 'exact' | 'prefix' | 'contains' | 'fuzzy' | 'typo' | 'recent';

export interface RankedSuggestion extends ItemSuggestion {
  score: number;
  matchKind: MatchKind;
}

const LEARNED_ITEMS_KEY = 'finance_logger_learned_items_v1';

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[@\-_/()&.,'+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text: string): string[] {
  const norm = normalizeText(text);
  return norm ? norm.split(' ') : [];
}

/**
 * Optimal string alignment / Damerau-Levenshtein distance
 * (handles insertions, deletions, substitutions, and adjacent transpositions).
 */
export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

function similarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - damerauLevenshtein(a, b) / maxLen;
}

function scoreCandidate(query: string, candidate: ItemSuggestion): { score: number; matchKind: MatchKind } | null {
  const qRaw = query.trim().toLowerCase();
  const cRaw = candidate.item.trim().toLowerCase();
  if (!qRaw || !cRaw) return null;

  const qNorm = normalizeText(qRaw);
  const cNorm = normalizeText(cRaw);
  const qCompact = qNorm.replace(/\s+/g, '');
  const cCompact = cNorm.replace(/\s+/g, '');

  const freqBoost = Math.min(0.04, 0.012 * Math.log2(candidate.count + 1));

  if (qRaw === cRaw || (qNorm && qNorm === cNorm)) {
    return { score: 1.0 + freqBoost, matchKind: 'exact' };
  }

  if (cRaw.startsWith(qRaw) || (qNorm && cNorm.startsWith(qNorm))) {
    return { score: 0.95 + freqBoost, matchKind: 'prefix' };
  }

  if (cRaw.includes(qRaw) || (qNorm && cNorm.includes(qNorm))) {
    return { score: 0.89 + freqBoost, matchKind: 'contains' };
  }

  if (qCompact.length >= 3 && cCompact.includes(qCompact)) {
    return { score: 0.87 + freqBoost, matchKind: 'fuzzy' };
  }

  const qTokens = tokenize(qRaw);
  const cTokens = tokenize(cRaw);

  if (qTokens.length > 0 && cTokens.length > 0) {
    // Acronym / initials match (e.g. "bkt" -> "Bak Kut Teh")
    if (qTokens.length === 1 && qCompact.length >= 2 && qCompact.length <= 6 && cTokens.length >= qCompact.length) {
      const initials = cTokens.map((t) => t[0]).join('');
      if (initials.startsWith(qCompact)) {
        return { score: 0.83 + freqBoost, matchKind: 'fuzzy' };
      }
    }

    // Score each query token against the best matching candidate token (in any word order)
    let tokenSum = 0;
    let allTokensMatched = true;
    let usedTypo = false;

    for (const qt of qTokens) {
      let bestTok = 0;
      let bestWasTypo = false;

      for (const ct of cTokens) {
        if (ct === qt) {
          bestTok = 1.0;
          bestWasTypo = false;
          break;
        }
        if (ct.startsWith(qt)) {
          const s = 0.92;
          if (s > bestTok) {
            bestTok = s;
            bestWasTypo = false;
          }
        } else if (qt.length >= 3 && ct.includes(qt)) {
          const s = 0.84;
          if (s > bestTok) {
            bestTok = s;
            bestWasTypo = false;
          }
        } else if (qt.length >= 3 && ct.length >= 3) {
          const sim = similarity(qt, ct);
          const prefixSim = ct.length > qt.length ? similarity(qt, ct.slice(0, qt.length)) : 0;
          const s = Math.max(sim, prefixSim * 0.94);
          if (s >= 0.62 && s > bestTok) {
            bestTok = s;
            bestWasTypo = true;
          }
        }
      }

      if (bestTok < 0.62) {
        allTokensMatched = false;
        break;
      }
      if (bestWasTypo) usedTypo = true;
      tokenSum += bestTok;
    }

    if (allTokensMatched) {
      const avg = tokenSum / qTokens.length;
      const base = usedTypo ? 0.68 + avg * 0.17 : 0.75 + avg * 0.15;
      return {
        score: base + freqBoost,
        matchKind: usedTypo ? 'typo' : 'fuzzy',
      };
    }
  }

  // Whole-string typo similarity for queries >= 4 chars (handles missing/extra spaces & misspellings)
  if (qCompact.length >= 4 && cCompact.length >= 4) {
    const wholeSim = similarity(qCompact, cCompact);
    const prefixSlice = cCompact.slice(0, Math.min(cCompact.length, qCompact.length + 1));
    const prefixSim = similarity(qCompact, prefixSlice);
    const best = Math.max(wholeSim, prefixSim * 0.92);
    if (best >= 0.62) {
      return { score: best * 0.92 + freqBoost, matchKind: 'typo' };
    }
  }

  return null;
}

export function rankItemSuggestions(
  query: string,
  suggestions: ItemSuggestion[],
  limit = 6
): RankedSuggestion[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return suggestions.slice(0, limit).map((s, idx) => ({
      ...s,
      score: Math.max(0.5, 0.9 - idx * 0.02),
      matchKind: 'recent',
    }));
  }

  const ranked: RankedSuggestion[] = [];
  for (const cand of suggestions) {
    const res = scoreCandidate(trimmed, cand);
    if (res && res.score >= 0.58) {
      ranked.push({
        ...cand,
        score: res.score,
        matchKind: res.matchKind,
      });
    }
  }

  return ranked.sort((a, b) => b.score - a.score || b.count - a.count).slice(0, limit);
}

type LearnedMap = Record<Person, ItemSuggestion[]>;

export function loadLearnedItems(person: Person): ItemSuggestion[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LEARNED_ITEMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<LearnedMap>;
    return Array.isArray(parsed[person]) ? parsed[person] : [];
  } catch {
    return [];
  }
}

export function rememberItem(
  person: Person,
  item: string,
  category: string,
  amount: number | null,
  mode: SpendingMode
): ItemSuggestion[] {
  const trimmed = item.trim();
  if (!trimmed) return loadLearnedItems(person);

  let db: LearnedMap = { gh: [], yz: [] };
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LEARNED_ITEMS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LearnedMap>;
        db = {
          gh: Array.isArray(parsed.gh) ? parsed.gh : [],
          yz: Array.isArray(parsed.yz) ? parsed.yz : [],
        };
      }
    }
  } catch {
    // ignore storage errors
  }

  const key = trimmed.toLowerCase();
  const list = [...db[person]];
  const existingIdx = list.findIndex((s) => s.item.trim().toLowerCase() === key);

  if (existingIdx >= 0) {
    const prev = list[existingIdx];
    list.splice(existingIdx, 1);
    list.unshift({
      item: trimmed,
      category,
      count: prev.count + 1,
      lastAmount: amount ?? prev.lastAmount,
      lastMode: mode,
    });
  } else {
    list.unshift({
      item: trimmed,
      category,
      count: 1,
      lastAmount: amount,
      lastMode: mode,
    });
  }

  db[person] = list.slice(0, 250);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LEARNED_ITEMS_KEY, JSON.stringify(db));
    }
  } catch {
    // ignore storage errors
  }
  return db[person];
}

export function mergeSuggestions(
  sheetSuggestions: ItemSuggestion[],
  recentEntries: SpendingEntry[],
  learnedItems: ItemSuggestion[]
): ItemSuggestion[] {
  const map = new Map<string, ItemSuggestion>();

  const upsert = (s: ItemSuggestion, preferNewerCasing: boolean) => {
    const trimmed = s.item.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...s, item: trimmed });
    } else {
      map.set(key, {
        item: preferNewerCasing ? trimmed : existing.item,
        category: preferNewerCasing ? s.category : existing.category,
        count: Math.max(existing.count, s.count),
        lastAmount: preferNewerCasing ? (s.lastAmount ?? existing.lastAmount) : (existing.lastAmount ?? s.lastAmount),
        lastMode: preferNewerCasing ? s.lastMode : existing.lastMode,
      });
    }
  };

  for (const s of sheetSuggestions) {
    upsert(s, true);
  }

  // Ensure all recent entries (oldest -> newest) are present even if sheetSuggestions was truncated
  for (let i = recentEntries.length - 1; i >= 0; i--) {
    const e = recentEntries[i];
    if (!e.item.trim()) continue;
    const mode: SpendingMode =
      e.individual !== null && e.shared !== null
        ? 'both'
        : e.shared !== null
          ? 'shared'
          : 'individual';
    upsert(
      {
        item: e.item,
        category: e.category,
        count: 1,
        lastAmount: e.individual ?? e.shared,
        lastMode: mode,
      },
      true
    );
  }

  // Learned items from this browser session take highest recency priority
  for (let i = learnedItems.length - 1; i >= 0; i--) {
    upsert(learnedItems[i], true);
  }

  return Array.from(map.values());
}
