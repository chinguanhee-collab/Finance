import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, RotateCcw } from 'lucide-react';
import { formatMoney, getCurrentMonthKey, getLocalIsoDate } from '../lib/constants';
import {
  CATEGORIES,
  type Category,
  type LogSpendingPayload,
  type SheetState,
  type SpendingMode,
} from '../types';

interface QuickLogFormProps {
  state: SheetState;
  submitting: boolean;
  onSubmit: (payload: LogSpendingPayload) => Promise<void>;
}

export function QuickLogForm({ state, submitting, onSubmit }: QuickLogFormProps) {
  const [mode, setMode] = useState<SpendingMode>('individual');
  const [individualStr, setIndividualStr] = useState('');
  const [sharedStr, setSharedStr] = useState('');
  const [category, setCategory] = useState<Category | string>('Food & Beverage');
  const [item, setItem] = useState('');
  const [date, setDate] = useState(getLocalIsoDate(0));
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [startNewCycle, setStartNewCycle] = useState(false);
  const [syncOverall, setSyncOverall] = useState(true);
  const [closeMonthKey, setCloseMonthKey] = useState(getCurrentMonthKey());
  const [formError, setFormError] = useState<string | null>(null);

  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const unclosed = state.overallMonths.find(
      (m) => m.moneyIn !== null && (m.actualIndividual === null || m.actualShared === null)
    );
    if (unclosed) {
      setCloseMonthKey(unclosed.monthKey);
    } else if (state.overallMonths.length > 0) {
      setCloseMonthKey(state.overallMonths[state.overallMonths.length - 1].monthKey);
    }
  }, [state.person, state.overallMonths]);

  const filteredSuggestions = useMemo(() => {
    const q = item.trim().toLowerCase();
    if (!q) return state.itemSuggestions.slice(0, 6);
    return state.itemSuggestions
      .filter((s) => s.item.toLowerCase().includes(q))
      .slice(0, 6);
  }, [item, state.itemSuggestions]);

  const handleSelectSuggestion = (s: (typeof state.itemSuggestions)[number]) => {
    setItem(s.item);
    setCategory(s.category);
    if (s.lastAmount !== null) {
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
    setShowSuggestions(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const ind = mode === 'shared' ? null : parseFloat(individualStr);
    const sha = mode === 'individual' ? null : parseFloat(sharedStr);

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

    try {
      await onSubmit({
        person: state.person,
        date,
        category,
        item: item.trim(),
        individual: validInd,
        shared: validSha,
        startNewCycle,
        closeOverallMonth: startNewCycle && syncOverall ? closeMonthKey : undefined,
      });
      setIndividualStr('');
      setSharedStr('');
      setItem('');
      setStartNewCycle(false);
      amountRef.current?.focus();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to log spending.');
    }
  };

  const nextRow = state.nextRow;
  const latestDate = state.recentEntries[0]?.date || '';
  const isBackdated = Boolean(latestDate && date && date < latestDate);

  return (
    <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-2xs sm:p-6">
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Clean 2-tab pill + quiet Split toggle */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => setMode('individual')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                mode === 'individual'
                  ? 'bg-white text-zinc-900 shadow-2xs'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              Individual
            </button>
            <button
              type="button"
              onClick={() => setMode('shared')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                mode === 'shared'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              Shared
            </button>
          </div>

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
        </div>

        {/* Amount Input(s) */}
        <div className={`grid gap-3 ${mode === 'both' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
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
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="0.00"
                  aria-label="Individual amount"
                  value={individualStr}
                  onChange={(e) => setIndividualStr(e.target.value)}
                  className="font-mono-num w-full rounded-xl bg-stone-100/75 py-3.5 pr-4 pl-9 text-3xl font-semibold tracking-tight text-zinc-900 transition placeholder:text-zinc-300 focus:bg-white focus:ring-2 focus:ring-zinc-900/15 focus:outline-none"
                />
              </div>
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
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="0.00"
                  aria-label="Shared amount"
                  value={sharedStr}
                  onChange={(e) => setSharedStr(e.target.value)}
                  className="font-mono-num w-full rounded-xl bg-stone-100/75 py-3.5 pr-4 pl-9 text-3xl font-semibold tracking-tight text-zinc-900 transition placeholder:text-zinc-300 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>

        {/* Item / place + silent autocomplete */}
        <div className="relative">
          <input
            id="item-place"
            type="text"
            aria-label="Item or place"
            value={item}
            onFocus={() => setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
            onChange={(e) => {
              setItem(e.target.value);
              setShowSuggestions(true);
            }}
            placeholder="Item or place (e.g. Kopitiam, Simply Go)"
            className="w-full rounded-xl border border-stone-200/90 bg-white px-3.5 py-2.5 text-sm text-zinc-900 transition placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
          />

          {showSuggestions && filteredSuggestions.length > 0 && (
            <div className="absolute z-20 mt-1.5 max-h-52 w-full overflow-y-auto rounded-xl border border-stone-200 bg-white p-1 shadow-lg">
              {filteredSuggestions.map((s) => (
                <button
                  key={s.item}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelectSuggestion(s);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition hover:bg-stone-100"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-zinc-900">{s.item}</div>
                    <div className="text-[11px] text-zinc-400">{s.category}</div>
                  </div>
                  {s.lastAmount !== null && (
                    <span className="font-mono-num ml-2 shrink-0 text-xs font-medium text-zinc-500">
                      ${s.lastAmount.toFixed(2)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Monochrome Category Pills */}
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => {
            const selected = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  selected
                    ? 'bg-zinc-900 text-white'
                    : 'bg-stone-100 text-zinc-600 hover:bg-stone-200/70 hover:text-zinc-900'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Compact Date Row */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Calendar className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              id="spend-date"
              type="date"
              aria-label="Date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="font-mono-num w-full rounded-xl border border-stone-200/90 bg-white py-2 pr-3 pl-8.5 text-xs font-medium text-zinc-800 focus:border-zinc-900 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setDate(getLocalIsoDate(0))}
            className={`rounded-xl px-3 py-2 text-xs font-medium transition ${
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
            className={`rounded-xl px-3 py-2 text-xs font-medium transition ${
              date === getLocalIsoDate(-1)
                ? 'bg-stone-200/80 text-zinc-900'
                : 'text-zinc-500 hover:bg-stone-100'
            }`}
          >
            Yesterday
          </button>
        </div>

        {/* Quiet Cycle Reset Toggle */}
        <div>
          <button
            type="button"
            onClick={() => setStartNewCycle((v) => !v)}
            className={`inline-flex items-center gap-1.5 text-xs font-medium transition ${
              startNewCycle ? 'text-indigo-700' : 'text-zinc-400 hover:text-zinc-700'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{startNewCycle ? 'Starting new pay cycle on this entry' : 'Start new pay cycle'}</span>
          </button>

          {startNewCycle && (
            <div className="mt-2.5 space-y-2 rounded-xl bg-stone-50 p-3 text-xs text-zinc-600">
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

        {formError && (
          <div className="rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
            {formError}
          </div>
        )}

        <div className="space-y-2">
          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting
              ? 'Saving...'
              : startNewCycle
                ? 'Start New Cycle & Add'
                : 'Add Spending'}
          </button>
          <p className="font-mono-num text-center text-[11px] text-zinc-400">
            {isBackdated
              ? `Sorts by date into ${state.spendingsSheet}`
              : `Saves to Row ${nextRow} · ${state.spendingsSheet}`}
          </p>
        </div>
      </form>
    </section>
  );
}
