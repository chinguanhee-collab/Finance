import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ExternalLink, Loader2, LocateFixed, MapPin, RotateCcw, Sparkles, X } from 'lucide-react';
import { appendMathOperator, evaluateAmountExpression } from '../lib/amountMath';
import {
  applyPlaceSelection,
  buildGoogleMapsSearchUrl,
  extractSavedPlaces,
  formatDistance,
  parseAtPlaceQuery,
  requestUserLocation,
  searchNearbyPlaces,
  type PlaceResult,
  type UserCoords,
} from '../lib/placesSearch';
import {
  formatMoney,
  formatMonthKeyLabel,
  getCategoryMeta,
  getCurrentMonthKey,
  getLocalIsoDate,
  getPayCycleKey,
  round2,
} from '../lib/constants';
import {
  loadLearnedItems,
  mergeSuggestions,
  rankItemSuggestions,
  rememberItem,
  type RankedSuggestion,
} from '../lib/fuzzyMatch';
import {
  CATEGORIES,
  type Category,
  type ItemSuggestion,
  type LogSpendingPayload,
  type Person,
  type SheetState,
  type SpendingMode,
} from '../types';

export interface LogMoneyInPayload {
  person: Person;
  monthKey: string;
  moneyIn: number;
  addedAmount?: number;
  monthLabel: string;
}

export interface PrefillSpendingEntry {
  id: number;
  item: string;
  category: string;
  individual: number | null;
  shared: number | null;
}

interface QuickLogFormProps {
  state: SheetState;
  submitting: boolean;
  switchingProfile?: boolean;
  googlePlacesApiKey?: string;
  prefill?: PrefillSpendingEntry | null;
  onPrefillConsumed?: () => void;
  onSubmit: (payload: LogSpendingPayload) => Promise<void>;
  onLogMoneyIn: (payload: LogMoneyInPayload) => Promise<void>;
}

type FormMode = SpendingMode | 'money_in';

export function QuickLogForm({
  state,
  submitting,
  switchingProfile = false,
  googlePlacesApiKey,
  prefill,
  onPrefillConsumed,
  onSubmit,
  onLogMoneyIn,
}: QuickLogFormProps) {
  const [mode, setMode] = useState<FormMode>('individual');
  const [individualStr, setIndividualStr] = useState('');
  const [sharedStr, setSharedStr] = useState('');
  const [category, setCategory] = useState<Category | string>('Food & Beverage');
  const [item, setItem] = useState('');
  const [date, setDate] = useState(getLocalIsoDate(0));
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSugIdx, setActiveSugIdx] = useState(-1);
  const [learnedItems, setLearnedItems] = useState<ItemSuggestion[]>(() =>
    loadLearnedItems(state.person)
  );
  const [coords, setCoords] = useState<UserCoords | null>(null);
  const [locStatus, setLocStatus] = useState<
    'idle' | 'locating' | 'ready' | 'denied' | 'unsupported'
  >('idle');
  const [remotePlaces, setRemotePlaces] = useState<PlaceResult[]>([]);
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placesProvider, setPlacesProvider] = useState<'google' | 'nearby'>(
    googlePlacesApiKey ? 'google' : 'nearby'
  );
  const [placesWarning, setPlacesWarning] = useState<string | null>(null);

  const [startNewCycle, setStartNewCycle] = useState(false);
  const [showCycleOptions, setShowCycleOptions] = useState(false);
  const [syncOverall, setSyncOverall] = useState(true);
  const [closeMonthKey, setCloseMonthKey] = useState(getCurrentMonthKey());

  // Money In state
  const [moneyInMonthKey, setMoneyInMonthKey] = useState(getCurrentMonthKey());
  const [moneyInStr, setMoneyInStr] = useState('');
  const [moneyInAction, setMoneyInAction] = useState<'add' | 'set'>('add');

  const [formError, setFormError] = useState<string | null>(null);

  const amountRef = useRef<HTMLInputElement>(null);
  const itemInputRef = useRef<HTMLInputElement>(null);
  const blurTimerRef = useRef<number | null>(null);
  const lastAutoDateRef = useRef<string>(getLocalIsoDate(0));

  useEffect(() => {
    setLearnedItems(loadLearnedItems(state.person));
  }, [state.person]);

  useEffect(() => {
    setPlacesProvider(googlePlacesApiKey?.trim() ? 'google' : 'nearby');
  }, [googlePlacesApiKey]);

  useEffect(() => {
    const syncDateIfMidnightPassed = () => {
      if (document.visibilityState === 'hidden') return;
      const today = getLocalIsoDate(0);
      if (today !== lastAutoDateRef.current) {
        const prevAuto = lastAutoDateRef.current;
        lastAutoDateRef.current = today;
        setDate((prev) => (prev === prevAuto ? today : prev));
      }
    };
    window.addEventListener('focus', syncDateIfMidnightPassed);
    document.addEventListener('visibilitychange', syncDateIfMidnightPassed);
    return () => {
      window.removeEventListener('focus', syncDateIfMidnightPassed);
      document.removeEventListener('visibilitychange', syncDateIfMidnightPassed);
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!prefill) return;
    setFormError(null);
    setItem(prefill.item);
    setCategory(prefill.category);
    const today = getLocalIsoDate(0);
    lastAutoDateRef.current = today;
    setDate(today);
    setShowSuggestions(false);
    setStartNewCycle(false);
    if (prefill.individual !== null && prefill.individual > 0 && prefill.shared !== null && prefill.shared > 0) {
      setMode('both');
      setIndividualStr(String(prefill.individual));
      setSharedStr(String(prefill.shared));
    } else if (prefill.shared !== null && prefill.shared > 0) {
      setMode('shared');
      setSharedStr(String(prefill.shared));
      setIndividualStr('');
    } else {
      setMode('individual');
      setIndividualStr(prefill.individual !== null ? String(prefill.individual) : '');
      setSharedStr('');
    }
    onPrefillConsumed?.();
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches) {
      window.setTimeout(() => {
        amountRef.current?.focus();
      }, 60);
    }
  }, [prefill, onPrefillConsumed]);

  useEffect(() => {
    const unclosed = state.overallMonths.find(
      (m) => m.moneyIn !== null && (m.actualIndividual === null || m.actualShared === null)
    );
    if (unclosed) {
      setCloseMonthKey(unclosed.monthKey);
    } else if (state.overallMonths.length > 0) {
      setCloseMonthKey(state.overallMonths[state.overallMonths.length - 1].monthKey);
    }

    const currentKey = getCurrentMonthKey();
    const hasCurrent = state.overallMonths.some((m) => m.monthKey === currentKey);
    if (hasCurrent) {
      setMoneyInMonthKey(currentKey);
    } else if (state.overallMonths.length > 0) {
      setMoneyInMonthKey(state.overallMonths[state.overallMonths.length - 1].monthKey);
    }
  }, [state.person, state.overallMonths]);

  const selectedMoneyInMonth = useMemo(
    () =>
      state.overallMonths.find((m) => m.monthKey === moneyInMonthKey) ??
      state.overallMonths[state.overallMonths.length - 1],
    [state.overallMonths, moneyInMonthKey]
  );

  // Default to '+ Add to month' if the selected month already has Money In > 0, else 'Set exact total'
  useEffect(() => {
    if ((selectedMoneyInMonth?.moneyIn ?? 0) > 0) {
      setMoneyInAction('add');
    } else {
      setMoneyInAction('set');
    }
  }, [selectedMoneyInMonth?.monthKey, selectedMoneyInMonth?.moneyIn]);

  const allSuggestions = useMemo(
    () => mergeSuggestions(state.itemSuggestions, state.recentEntries, learnedItems),
    [state.itemSuggestions, state.recentEntries, learnedItems]
  );

  const frequentChips = useMemo(() => allSuggestions.slice(0, 5), [allSuggestions]);

  const atParse = useMemo(() => parseAtPlaceQuery(item), [item]);
  const savedPlaces = useMemo(() => extractSavedPlaces(allSuggestions), [allSuggestions]);

  const handleRequestLocation = async (forceRefresh = false) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocStatus('unsupported');
      return;
    }
    setLocStatus('locating');
    try {
      const nextCoords = await requestUserLocation(forceRefresh);
      setCoords(nextCoords);
      setLocStatus('ready');
    } catch {
      setLocStatus('denied');
    }
  };

  useEffect(() => {
    if (atParse.active && locStatus === 'idle') {
      void handleRequestLocation(false);
    }
  }, [atParse.active, locStatus]);

  useEffect(() => {
    if (!atParse.active) {
      setRemotePlaces([]);
      setPlacesLoading(false);
      setPlacesWarning(null);
      return;
    }

    const controller = new AbortController();
    setPlacesLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchNearbyPlaces({
          query: atParse.placeQuery,
          coords,
          googleApiKey: googlePlacesApiKey,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setRemotePlaces(res.places);
          setPlacesProvider(res.provider);
          setPlacesWarning(res.warning || null);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setRemotePlaces([]);
          setPlacesWarning('Could not reach nearby place search right now.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setPlacesLoading(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [atParse.active, atParse.placeQuery, coords, googlePlacesApiKey]);

  const placeOptions = useMemo(() => {
    if (!atParse.active) return [];
    const q = atParse.placeQuery.toLowerCase();
    const matchedSaved = savedPlaces
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .slice(0, 3);
    const seen = new Set<string>();
    const combined: PlaceResult[] = [];
    for (const p of [...matchedSaved, ...remotePlaces]) {
      const key = p.name.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      combined.push(p);
      if (combined.length >= 6) break;
    }
    return combined;
  }, [atParse.active, atParse.placeQuery, savedPlaces, remotePlaces]);

  const filteredSuggestions = useMemo(
    () => (atParse.active ? [] : rankItemSuggestions(item, allSuggestions, 6)),
    [atParse.active, item, allSuggestions]
  );

  const topSuggestion = filteredSuggestions[0] ?? null;
  const trimmedItem = item.trim();
  const showAutocorrectPill =
    !atParse.active &&
    trimmedItem.length >= 3 &&
    topSuggestion !== null &&
    topSuggestion.matchKind !== 'exact' &&
    topSuggestion.item.toLowerCase() !== trimmedItem.toLowerCase();

  useEffect(() => {
    setActiveSugIdx(-1);
  }, [item]);

  const applyPlace = (place: PlaceResult) => {
    const nextItem = applyPlaceSelection(item, place.name);
    setItem(nextItem);
    setShowSuggestions(false);
    setActiveSugIdx(-1);
  };

  const applySuggestion = (s: RankedSuggestion | ItemSuggestion, overwriteAmount = false) => {
    setItem(s.item);
    setCategory(s.category);

    // Fill amount when tapping a 1-tap frequent chip, or if the user hasn't already typed one
    const hasTypedAmount = Boolean(individualStr.trim() || sharedStr.trim());
    if ((overwriteAmount || !hasTypedAmount) && s.lastAmount !== null) {
      if (s.lastMode === 'shared') {
        setMode('shared');
        setSharedStr(String(s.lastAmount));
        setIndividualStr('');
      } else {
        setMode('individual');
        setIndividualStr(String(s.lastAmount));
        setSharedStr('');
      }
    }
    setFormError(null);
    setShowSuggestions(false);
    setActiveSugIdx(-1);
  };

  const triggerAtPlaceSearch = () => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setFormError(null);
    const nextValue = item.includes('@')
      ? item
      : item.trim()
        ? `${item.trim()} @`
        : '@';
    setItem(nextValue);
    setShowSuggestions(true);
    window.setTimeout(() => {
      itemInputRef.current?.focus();
    }, 0);
  };

  const handleItemKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const activeCount = atParse.active ? placeOptions.length : filteredSuggestions.length;

    if (e.key === 'ArrowDown' && activeCount > 0) {
      e.preventDefault();
      setShowSuggestions(true);
      setActiveSugIdx((prev) => (prev + 1) % activeCount);
      return;
    }
    if (e.key === 'ArrowUp' && activeCount > 0) {
      e.preventDefault();
      setShowSuggestions(true);
      setActiveSugIdx((prev) => (prev <= 0 ? activeCount - 1 : prev - 1));
      return;
    }
    if (e.key === 'Escape') {
      setShowSuggestions(false);
      setActiveSugIdx(-1);
      return;
    }
    if (e.key === 'Tab') {
      if (atParse.active && placeOptions.length > 0) {
        e.preventDefault();
        applyPlace(placeOptions[activeSugIdx >= 0 ? activeSugIdx : 0]);
        return;
      }
      if (showAutocorrectPill && topSuggestion) {
        e.preventDefault();
        applySuggestion(topSuggestion);
        return;
      }
    }
    if (e.key === 'Enter' && showSuggestions && activeSugIdx >= 0) {
      if (atParse.active && placeOptions[activeSugIdx]) {
        e.preventDefault();
        applyPlace(placeOptions[activeSugIdx]);
        return;
      }
      if (!atParse.active && filteredSuggestions[activeSugIdx]) {
        e.preventDefault();
        applySuggestion(filteredSuggestions[activeSugIdx]);
      }
    }
  };

  const indEval = useMemo(() => evaluateAmountExpression(individualStr), [individualStr]);
  const shaEval = useMemo(() => evaluateAmountExpression(sharedStr), [sharedStr]);
  const moneyInEval = useMemo(() => evaluateAmountExpression(moneyInStr), [moneyInStr]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || switchingProfile) return;
    setFormError(null);

    if (mode === 'money_in') {
      if (moneyInEval.error) {
        setFormError('Check the amount math expression.');
        amountRef.current?.focus();
        return;
      }
      const amt = moneyInEval.value;
      if (amt === null || amt <= 0) {
        setFormError('Enter an amount greater than $0.00.');
        amountRef.current?.focus();
        return;
      }
      if (!selectedMoneyInMonth) {
        setFormError('No target month found in Overall sheet.');
        return;
      }
      const currentVal = selectedMoneyInMonth.moneyIn ?? 0;
      const finalTotal = moneyInAction === 'add' ? round2(currentVal + amt) : round2(amt);

      try {
        await onLogMoneyIn({
          person: state.person,
          monthKey: selectedMoneyInMonth.monthKey,
          moneyIn: finalTotal,
          addedAmount: moneyInAction === 'add' ? round2(amt) : undefined,
          monthLabel: selectedMoneyInMonth.label,
        });
        setMoneyInStr('');
        if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches) {
          amountRef.current?.focus();
        }
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Failed to log Money In.');
      }
      return;
    }

    if ((mode !== 'shared' && indEval.error) || (mode !== 'individual' && shaEval.error)) {
      setFormError('Check the amount math expression (e.g. 18.50/2 or 6.5+1.8).');
      amountRef.current?.focus();
      return;
    }

    const ind = mode === 'shared' ? null : indEval.value;
    const sha = mode === 'individual' ? null : shaEval.value;

    const validInd = ind !== null && !Number.isNaN(ind) && ind > 0 ? ind : null;
    const validSha = sha !== null && !Number.isNaN(sha) && sha > 0 ? sha : null;

    if (!validInd && !validSha) {
      setFormError('Enter an amount greater than $0.00.');
      amountRef.current?.focus();
      return;
    }
    if (!item.trim()) {
      setFormError('Enter an item or place.');
      return;
    }
    if (!date) {
      setFormError('Pick a date.');
      return;
    }

    const cleanItem = item.trim();
    const usedMode: SpendingMode =
      validInd !== null && validSha !== null
        ? 'both'
        : validSha !== null
          ? 'shared'
          : 'individual';

    try {
      await onSubmit({
        person: state.person,
        date,
        category,
        item: cleanItem,
        individual: validInd,
        shared: validSha,
        startNewCycle: startNewCycle || isAutoReset,
        closeOverallMonth:
          startNewCycle || isAutoReset
            ? syncOverall
              ? isAutoReset && currentCycleKey
                ? currentCycleKey
                : closeMonthKey
              : undefined
            : undefined,
      });
      const updatedLearned = rememberItem(
        state.person,
        cleanItem,
        category,
        validInd ?? validSha,
        usedMode
      );
      setLearnedItems(updatedLearned);
      setIndividualStr('');
      setSharedStr('');
      setItem('');
      setStartNewCycle(false);
      setShowCycleOptions(false);
      setShowSuggestions(false);
      if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches) {
        amountRef.current?.focus();
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to log spending.');
    }
  };

  const nextRow = state.nextRow;
  const latestDate = state.recentEntries[0]?.date || '';
  const currentCycleKey = getPayCycleKey(state.currentCycle.startDate);
  const selectedCycleKey = getPayCycleKey(date);
  const isAutoReset = Boolean(
    currentCycleKey && selectedCycleKey && selectedCycleKey > currentCycleKey
  );
  const isBackdated = Boolean(!isAutoReset && latestDate && date && date < latestDate);

  const typedMoneyIn = !moneyInEval.error && moneyInEval.value !== null ? moneyInEval.value : NaN;
  const hasTypedMoneyIn = !Number.isNaN(typedMoneyIn) && typedMoneyIn > 0;
  const currentMonthMoneyIn = selectedMoneyInMonth?.moneyIn ?? 0;
  const previewMoneyInTotal = hasTypedMoneyIn
    ? moneyInAction === 'add'
      ? round2(currentMonthMoneyIn + typedMoneyIn)
      : round2(typedMoneyIn)
    : currentMonthMoneyIn;

  return (
    <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-2xs sm:p-6">
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Clean 3-tab pill (Individual | Shared | Money In) + quiet Split toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setMode('individual');
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                mode === 'individual' || mode === 'both'
                  ? 'bg-white text-zinc-900 shadow-2xs'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              Individual
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setMode('shared');
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                mode === 'shared'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              Shared
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setMode('money_in');
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                mode === 'money_in'
                  ? 'bg-white text-emerald-700 shadow-2xs'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              Money In
            </button>
          </div>

          {mode !== 'money_in' && (
            <button
              type="button"
              onClick={() => setMode((m) => (m === 'both' ? 'individual' : 'both'))}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                mode === 'both'
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-400 hover:bg-stone-100 hover:text-zinc-700'
              }`}
            >
              {mode === 'both' ? 'Splitting Both' : '+ Split'}
            </button>
          )}
        </div>

        {mode === 'money_in' ? (
          <>
            {/* Money In Amount */}
            <div>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-xl font-medium text-emerald-600">
                  $
                </span>
                <input
                  ref={amountRef}
                  id="money-in-amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  aria-label="Money In amount"
                  value={moneyInStr}
                  onChange={(e) => setMoneyInStr(e.target.value)}
                  className="font-mono-num w-full rounded-xl bg-emerald-50/50 py-3.5 pr-24 pl-9 text-3xl font-semibold tracking-tight text-zinc-900 transition placeholder:text-zinc-300 focus:bg-white focus:ring-2 focus:ring-emerald-500/25 focus:outline-none"
                />
                {moneyInEval.isExpression && !moneyInEval.error && moneyInEval.value !== null && (
                  <span className="font-mono-num pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-emerald-700">
                    = ${moneyInEval.value.toFixed(2)}
                  </span>
                )}
              </div>
            </div>

            {/* Target Month + Add/Set Toggle */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="money-in-month" className="font-medium text-zinc-500">
                  Target Month
                </label>
                <span className="font-mono-num text-zinc-400">
                  Current: {formatMoney(currentMonthMoneyIn, true)}
                </span>
              </div>

              <select
                id="money-in-month"
                value={selectedMoneyInMonth?.monthKey || ''}
                onChange={(e) => setMoneyInMonthKey(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-stone-200/90 bg-white px-3.5 py-2.5 text-base font-medium text-zinc-900 focus:border-zinc-900 focus:outline-none sm:min-h-0 sm:text-sm"
              >
                {state.overallMonths.map((m) => (
                  <option key={m.monthKey} value={m.monthKey}>
                    {m.label}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100 p-1">
                <button
                  type="button"
                  onClick={() => setMoneyInAction('add')}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    moneyInAction === 'add'
                      ? 'bg-white text-zinc-900 shadow-2xs'
                      : 'text-zinc-500 hover:text-zinc-800'
                  }`}
                >
                  + Add to month
                </button>
                <button
                  type="button"
                  onClick={() => setMoneyInAction('set')}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    moneyInAction === 'set'
                      ? 'bg-white text-zinc-900 shadow-2xs'
                      : 'text-zinc-500 hover:text-zinc-800'
                  }`}
                >
                  Set exact total
                </button>
              </div>
            </div>

            {/* Live Preview of Total & 30/30/30/10 Split */}
            {hasTypedMoneyIn && (
              <div className="space-y-1.5 rounded-xl bg-stone-50 px-3.5 py-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500">
                    {moneyInAction === 'add' ? 'New month total' : 'Month total'}
                  </span>
                  <span className="font-mono-num font-semibold text-emerald-700">
                    {moneyInAction === 'add'
                      ? `${formatMoney(currentMonthMoneyIn, true)} + ${formatMoney(typedMoneyIn, true)} = ${formatMoney(previewMoneyInTotal, true)}`
                      : formatMoney(previewMoneyInTotal, true)}
                  </span>
                </div>
                <div className="font-mono-num text-[11px] text-zinc-400">
                  30% Save {formatMoney(round2(previewMoneyInTotal * 0.3), true)} · 30% Indiv{' '}
                  {formatMoney(round2(previewMoneyInTotal * 0.3), true)} · 30% Shared{' '}
                  {formatMoney(round2(previewMoneyInTotal * 0.3), true)} · 10% Invest{' '}
                  {formatMoney(round2(previewMoneyInTotal * 0.1), true)}
                </div>
              </div>
            )}

            {formError && (
              <div className="rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
                {formError}
              </div>
            )}

            <div className="space-y-2">
              <button
                type="submit"
                disabled={submitting || switchingProfile}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {switchingProfile
                  ? 'Switching profile...'
                  : submitting
                    ? 'Saving...'
                    : moneyInAction === 'add'
                      ? 'Add Money In'
                      : 'Save Money In'}
              </button>
              <p className="font-mono-num text-center text-[11px] text-zinc-400">
                {selectedMoneyInMonth
                  ? `Saves to Row ${selectedMoneyInMonth.row} · ${state.overallSheet}`
                  : state.overallSheet}
              </p>
            </div>
          </>
        ) : (
          <>
            {/* 1-Tap Frequent Items */}
            {frequentChips.length > 0 && (
              <div className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                {frequentChips.map((chip) => (
                  <button
                    key={chip.item}
                    type="button"
                    onClick={() => applySuggestion(chip, true)}
                    className="fl-tactile inline-flex max-w-[190px] shrink-0 items-center gap-1 rounded-full border border-stone-200/80 bg-stone-50/90 px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:border-stone-300 hover:bg-stone-100"
                  >
                    <span className="truncate">{chip.item}</span>
                    {chip.lastAmount !== null && (
                      <span className="font-mono-num shrink-0 text-zinc-400">
                        ${chip.lastAmount.toFixed(2)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* Spending Amount Input(s) + Inline Math */}
            <div
              className={`grid gap-3 ${
                mode === 'both' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {mode !== 'shared' && (
                <div>
                  {mode === 'both' && (
                    <label
                      htmlFor="individual-amount"
                      className="mb-1 block text-[11px] font-medium text-zinc-500"
                    >
                      Individual
                    </label>
                  )}
                  <div className="relative">
                    <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-xl font-medium text-zinc-400">
                      $
                    </span>
                    <input
                      ref={amountRef}
                      id="individual-amount"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      aria-label="Individual amount"
                      value={individualStr}
                      onChange={(e) => setIndividualStr(e.target.value)}
                      className={`font-mono-num w-full rounded-xl bg-stone-100/75 py-3.5 pr-20 pl-9 font-semibold tracking-tight text-zinc-900 transition placeholder:text-zinc-300 focus:bg-white focus:ring-2 focus:ring-zinc-900/15 focus:outline-none ${
                        individualStr.length > 7 ? 'text-xl' : 'text-3xl'
                      }`}
                    />
                    {individualStr.trim() && (
                      <div className="absolute inset-y-0 right-2.5 flex items-center gap-1">
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setIndividualStr((s) => appendMathOperator(s, '+'))}
                          title="Add another amount (+)"
                          aria-label="Add to individual amount"
                          className="rounded-lg bg-white/90 px-2 py-1 text-xs font-semibold text-zinc-600 ring-1 ring-stone-200/80 transition hover:bg-stone-50 hover:text-zinc-900"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setIndividualStr((s) => appendMathOperator(s, '/2'))}
                          title="Split in half (÷2)"
                          aria-label="Halve individual amount"
                          className="rounded-lg bg-white/90 px-2 py-1 text-xs font-semibold text-zinc-600 ring-1 ring-stone-200/80 transition hover:bg-stone-50 hover:text-zinc-900"
                        >
                          ÷2
                        </button>
                      </div>
                    )}
                  </div>
                  {indEval.isExpression && !indEval.error && indEval.value !== null && (
                    <div className="mt-1 flex justify-end">
                      <span className="font-mono-num rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        = ${indEval.value.toFixed(2)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {mode !== 'individual' && (
                <div>
                  {mode === 'both' && (
                    <label
                      htmlFor="shared-amount"
                      className="mb-1 block text-[11px] font-medium text-indigo-600"
                    >
                      Shared
                    </label>
                  )}
                  <div className="relative">
                    <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-xl font-medium text-zinc-400">
                      $
                    </span>
                    <input
                      ref={mode === 'shared' ? amountRef : undefined}
                      id="shared-amount"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      aria-label="Shared amount"
                      value={sharedStr}
                      onChange={(e) => setSharedStr(e.target.value)}
                      className={`font-mono-num w-full rounded-xl bg-stone-100/75 py-3.5 pr-20 pl-9 font-semibold tracking-tight text-zinc-900 transition placeholder:text-zinc-300 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none ${
                        sharedStr.length > 7 ? 'text-xl' : 'text-3xl'
                      }`}
                    />
                    {sharedStr.trim() && (
                      <div className="absolute inset-y-0 right-2.5 flex items-center gap-1">
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setSharedStr((s) => appendMathOperator(s, '+'))}
                          title="Add another amount (+)"
                          aria-label="Add to shared amount"
                          className="rounded-lg bg-white/90 px-2 py-1 text-xs font-semibold text-zinc-600 ring-1 ring-stone-200/80 transition hover:bg-stone-50 hover:text-zinc-900"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setSharedStr((s) => appendMathOperator(s, '/2'))}
                          title="Split in half (÷2)"
                          aria-label="Halve shared amount"
                          className="rounded-lg bg-white/90 px-2 py-1 text-xs font-semibold text-zinc-600 ring-1 ring-stone-200/80 transition hover:bg-stone-50 hover:text-zinc-900"
                        >
                          ÷2
                        </button>
                      </div>
                    )}
                  </div>
                  {shaEval.isExpression && !shaEval.error && shaEval.value !== null && (
                    <div className="mt-1 flex justify-end">
                      <span className="font-mono-num rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        = ${shaEval.value.toFixed(2)}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Item / place + Smart Fuzzy Search & @ Nearby Pin */}
            <div className="space-y-1.5">
              <div className="relative">
                <input
                  ref={itemInputRef}
                  id="item-place"
                  type="text"
                  autoComplete="off"
                  aria-label="Item or place"
                  value={item}
                  onFocus={() => {
                    if (blurTimerRef.current !== null) {
                      window.clearTimeout(blurTimerRef.current);
                      blurTimerRef.current = null;
                    }
                    setShowSuggestions(true);
                  }}
                  onBlur={() => {
                    if (blurTimerRef.current !== null) {
                      window.clearTimeout(blurTimerRef.current);
                    }
                    blurTimerRef.current = window.setTimeout(() => {
                      setShowSuggestions(false);
                      blurTimerRef.current = null;
                    }, 150);
                  }}
                  onKeyDown={handleItemKeyDown}
                  onChange={(e) => {
                    if (blurTimerRef.current !== null) {
                      window.clearTimeout(blurTimerRef.current);
                      blurTimerRef.current = null;
                    }
                    setItem(e.target.value);
                    setShowSuggestions(true);
                  }}
                  placeholder="Item or place (tap @ for nearby)"
                  className="min-h-[44px] w-full rounded-xl border border-stone-200/90 bg-white py-2.5 pr-20 pl-3.5 text-base text-zinc-900 transition placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none sm:min-h-0 sm:text-sm"
                />
                <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
                  {item.length > 0 && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setItem('');
                        itemInputRef.current?.focus();
                      }}
                      title="Clear item"
                      aria-label="Clear item"
                      className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-stone-100 hover:text-zinc-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={triggerAtPlaceSearch}
                    title="Find nearby shop (@)"
                    aria-label="Find nearby shop"
                    className={`fl-tactile inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-semibold ${
                      atParse.active
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-stone-100 text-zinc-600 hover:bg-emerald-50 hover:text-emerald-700'
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    <span>@</span>
                  </button>
                </div>
              </div>

              {atParse.active && showSuggestions && (
                <div className="relative">
                  <div className="fl-expand-in absolute z-20 mt-0.5 max-h-64 w-full overflow-x-hidden overflow-y-auto rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-stone-100 px-2 pb-1.5 text-[11px] text-zinc-500">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {locStatus === 'ready' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                            <LocateFixed className="h-3 w-3 shrink-0" />
                            Near you
                          </span>
                        ) : locStatus === 'locating' ? (
                          <span className="inline-flex items-center gap-1 text-zinc-500">
                            <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                            Finding location...
                          </span>
                        ) : (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleRequestLocation(true)}
                            className="inline-flex items-center gap-1 rounded-md bg-stone-100 px-1.5 py-0.5 font-medium text-zinc-700 transition hover:bg-stone-200"
                          >
                            <LocateFixed className="h-3 w-3 shrink-0" />
                            {locStatus === 'denied' ? 'Enable GPS' : 'Use GPS'}
                          </button>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-[10px] font-medium text-zinc-400">
                          {placesProvider === 'google' ? 'Google Places' : 'Nearby'}
                        </span>
                        <a
                          href={buildGoogleMapsSearchUrl(
                            atParse.placeQuery || atParse.foodPrefix || 'food near me',
                            coords
                          )}
                          target="_blank"
                          rel="noreferrer"
                          onMouseDown={(e) => e.preventDefault()}
                          className="inline-flex items-center gap-0.5 font-medium text-emerald-700 hover:underline"
                        >
                          Maps
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      </div>
                    </div>

                    {placesWarning && (
                      <div className="mx-1 mt-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                        {placesWarning}
                      </div>
                    )}

                    {placesLoading && placeOptions.length === 0 ? (
                      <div className="flex items-center gap-2 px-2.5 py-3 text-xs text-zinc-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                        <span>Searching nearby places...</span>
                      </div>
                    ) : placeOptions.length === 0 ? (
                      <div className="px-2.5 py-3 text-xs text-zinc-500">
                        {atParse.placeQuery.length < 2
                          ? 'Type a shop or mall name after @ (e.g. @Northpoint)'
                          : 'No nearby shops found — keep typing or open Maps'}
                      </div>
                    ) : (
                      <div className="mt-1 space-y-0.5">
                        {placeOptions.map((place, idx) => {
                          const isActive = idx === activeSugIdx;
                          const distLabel = formatDistance(place.distanceMeters);
                          return (
                            <button
                              key={place.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => applyPlace(place)}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                                isActive ? 'bg-stone-100' : 'hover:bg-stone-100'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <MapPin
                                  className={`h-3.5 w-3.5 shrink-0 ${
                                    place.source === 'saved' ? 'text-zinc-400' : 'text-emerald-600'
                                  }`}
                                />
                                <div className="min-w-0">
                                  <div className="truncate font-medium text-zinc-900">
                                    {place.name}
                                  </div>
                                  {place.subtitle && (
                                    <div className="truncate text-[11px] text-zinc-400">
                                      {place.subtitle}
                                    </div>
                                  )}
                                </div>
                              </div>
                              {distLabel ? (
                                <span className="font-mono-num shrink-0 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                                  {distLabel}
                                </span>
                              ) : place.source === 'saved' ? (
                                <span className="shrink-0 rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500">
                                  Saved
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {showAutocorrectPill && topSuggestion && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applySuggestion(topSuggestion)}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/70 px-3 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100"
                >
                  <Sparkles className="h-3 w-3 shrink-0 text-emerald-600" />
                  <span className="truncate">
                    {topSuggestion.matchKind === 'typo' || topSuggestion.matchKind === 'fuzzy'
                      ? 'Autocorrect to'
                      : 'Complete'}{' '}
                    &ldquo;{topSuggestion.item}&rdquo;
                  </span>
                  <kbd className="hidden rounded bg-white/80 px-1 py-0.2 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70 sm:inline-block">
                    Tab
                  </kbd>
                </button>
              )}

              {showSuggestions && filteredSuggestions.length > 0 && (
                <div className="relative">
                  <div className="fl-expand-in absolute z-20 mt-0.5 max-h-56 w-full overflow-y-auto rounded-xl border border-stone-200 bg-white p-1 shadow-lg">
                    {filteredSuggestions.map((s, idx) => {
                      const isActive = idx === activeSugIdx;
                      const isTypoOrFuzzy = s.matchKind === 'typo' || s.matchKind === 'fuzzy';
                      return (
                        <button
                          key={s.item}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => applySuggestion(s)}
                          className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs transition ${
                            isActive ? 'bg-stone-100' : 'hover:bg-stone-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-medium text-zinc-900">{s.item}</span>
                              {isTypoOrFuzzy && (
                                <span className="shrink-0 rounded-full bg-emerald-50 px-1.5 py-0.2 text-[10px] font-medium text-emerald-700">
                                  Closest
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-400">
                              {s.category}
                              {s.count > 1 ? ` · ${s.count}×` : ''}
                            </div>
                          </div>
                          {s.lastAmount !== null && (
                            <span className="font-mono-num ml-2 shrink-0 text-xs font-medium text-zinc-500">
                              ${s.lastAmount.toFixed(2)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Compact Color-Coded Category Pills */}
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => {
                const selected = category === cat;
                const meta = getCategoryMeta(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`fl-tactile inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                      selected
                        ? 'bg-zinc-900 text-white'
                        : 'bg-stone-100 text-zinc-700 hover:bg-stone-200/70 hover:text-zinc-900'
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${meta.dotColor}`} />
                    <span>{meta.short}</span>
                  </button>
                );
              })}
            </div>

            {/* Compact Date Row */}
            <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap sm:gap-2">
              <div className="relative min-w-[148px] flex-1">
                <Calendar className="pointer-events-none absolute top-1/2 left-3 hidden h-3.5 w-3.5 -translate-y-1/2 text-zinc-400 sm:block" />
                <input
                  id="spend-date"
                  type="date"
                  aria-label="Date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="font-mono-num min-h-[42px] w-full min-w-0 rounded-xl border border-stone-200/90 bg-white py-2 pr-2 pl-2.5 text-sm font-medium text-zinc-800 focus:border-zinc-900 focus:outline-none sm:pl-8.5 sm:text-xs"
                />
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDate(getLocalIsoDate(0))}
                  className={`shrink-0 rounded-xl px-2.5 py-2.5 text-xs font-medium transition sm:px-3 sm:py-2 ${
                    date === getLocalIsoDate(0)
                      ? 'bg-stone-200/80 text-zinc-900'
                      : 'text-zinc-500 hover:bg-stone-100'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setDate(getLocalIsoDate(-1))}
                  className={`shrink-0 rounded-xl px-2.5 py-2.5 text-xs font-medium transition sm:px-3 sm:py-2 ${
                    date === getLocalIsoDate(-1)
                      ? 'bg-stone-200/80 text-zinc-900'
                      : 'text-zinc-500 hover:bg-stone-100'
                  }`}
                >
                  Yesterday
                </button>
              </div>
            </div>

            {/* Auto 27th Reset Notice */}
            {isAutoReset && (
              <div className="space-y-2 rounded-xl border border-indigo-200/80 bg-indigo-50/60 p-3 text-xs text-indigo-950">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-800">
                    <RotateCcw className="h-3.5 w-3.5" />
                    27th auto-reset
                  </span>
                  <span className="font-mono-num text-[11px] font-medium text-indigo-700">
                    {formatMonthKeyLabel(selectedCycleKey)} cycle
                  </span>
                </div>
                <p className="text-[11px] text-indigo-900/80">
                  Closes <strong>{formatMonthKeyLabel(currentCycleKey)}</strong> (
                  <span className="font-mono-num">
                    {formatMoney(state.currentCycle.totalIndividual, true)} /{' '}
                    {formatMoney(state.currentCycle.totalShared, true)}
                  </span>
                  ) and starts fresh on Row {nextRow}.
                </p>
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-indigo-900">
                  <input
                    type="checkbox"
                    checked={syncOverall}
                    onChange={(e) => setSyncOverall(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-indigo-300 text-indigo-700"
                  />
                  <span>
                    Save {formatMonthKeyLabel(currentCycleKey)} totals to {state.overallSheet}
                  </span>
                </label>
              </div>
            )}

            {formError && (
              <div className="rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
                {formError}
              </div>
            )}

            <div className="space-y-2">
              <button
                type="submit"
                disabled={submitting || switchingProfile}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {switchingProfile
                  ? 'Switching profile...'
                  : submitting
                    ? 'Saving...'
                    : startNewCycle || isAutoReset
                      ? 'Start New Cycle & Add'
                      : 'Add Spending'}
              </button>
              <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] text-zinc-400">
                <span className="font-mono-num">
                  {isBackdated
                    ? `Sorts by date into ${state.spendingsSheet}`
                    : `Saves to Row ${nextRow} · ${state.spendingsSheet}`}
                </span>
                {!isAutoReset && (
                  <>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={() => setShowCycleOptions((v) => !v)}
                      className={`font-medium transition ${
                        startNewCycle || showCycleOptions
                          ? 'text-indigo-700'
                          : 'text-zinc-500 hover:text-zinc-800'
                      }`}
                    >
                      {startNewCycle ? 'Cycle reset on' : 'More options'}
                    </button>
                  </>
                )}
              </div>

              {!isAutoReset && (showCycleOptions || startNewCycle) && (
                <div className="space-y-2 rounded-xl bg-stone-50 p-3 text-xs text-zinc-600">
                  <label className="flex cursor-pointer items-center justify-between gap-2 font-medium text-zinc-800">
                    <span className="inline-flex items-center gap-1.5">
                      <RotateCcw className="h-3.5 w-3.5 text-indigo-600" />
                      <span>Start new pay cycle on this entry</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={startNewCycle}
                      onChange={(e) => setStartNewCycle(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-stone-300 text-indigo-700"
                    />
                  </label>

                  {startNewCycle && (
                    <div className="space-y-2 border-t border-stone-200/70 pt-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span>Closing totals:</span>
                        <span className="font-mono-num font-medium text-zinc-900">
                          {formatMoney(state.currentCycle.totalIndividual, true)} /{' '}
                          {formatMoney(state.currentCycle.totalShared, true)}
                        </span>
                      </div>

                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={syncOverall}
                          onChange={(e) => setSyncOverall(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-stone-300 text-zinc-900"
                        />
                        <span>Sync closing totals to {state.overallSheet}</span>
                      </label>

                      {syncOverall && (
                        <select
                          value={closeMonthKey}
                          onChange={(e) => setCloseMonthKey(e.target.value)}
                          className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900"
                        >
                          {state.overallMonths.map((m) => (
                            <option key={m.monthKey} value={m.monthKey}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </form>
    </section>
  );
}
