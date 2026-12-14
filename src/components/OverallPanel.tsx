import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Pencil, X } from 'lucide-react';
import { formatMoney, getCurrentMonthKey } from '../lib/constants';
import { OverallCharts } from './OverallCharts';
import type { SheetState, UpdateOverallPayload } from '../types';

interface OverallPanelProps {
  state: SheetState;
  submitting: boolean;
  onUpdateOverall: (payload: UpdateOverallPayload) => Promise<boolean>;
}

export function OverallPanel({ state, submitting, onUpdateOverall }: OverallPanelProps) {
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [moneyInStr, setMoneyInStr] = useState('');
  const [actIndStr, setActIndStr] = useState('');
  const [actShaStr, setActShaStr] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [showActuals, setShowActuals] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const current =
      state.overallMonths.find((m) => m.monthKey === selectedMonth) ??
      state.overallMonths[state.overallMonths.length - 1];
    if (current) {
      if (current.monthKey !== selectedMonth) {
        setSelectedMonth(current.monthKey);
      }
      setMoneyInStr(current.moneyIn !== null ? String(current.moneyIn) : '');
      setActIndStr(current.actualIndividual !== null ? String(current.actualIndividual) : '');
      setActShaStr(current.actualShared !== null ? String(current.actualShared) : '');
      setFormError(null);
    }
  }, [state.person, state.overallMonths, selectedMonth]);

  const activeMonthObj = state.overallMonths.find((m) => m.monthKey === selectedMonth);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    setFormError(null);

    const parseOpt = (s: string, label: string): { valid: boolean; val?: number } => {
      const trimmed = s.trim();
      if (!trimmed) return { valid: true, val: undefined };
      const n = Number(trimmed);
      if (!Number.isFinite(n) || n < 0) {
        setFormError(`${label} must be 0 or greater.`);
        return { valid: false };
      }
      return { valid: true, val: n };
    };

    const parsedIn = parseOpt(moneyInStr, 'Money In');
    if (!parsedIn.valid) return;
    const parsedInd = showActuals ? parseOpt(actIndStr, 'Actual Individual') : { valid: true, val: undefined };
    if (!parsedInd.valid) return;
    const parsedSha = showActuals ? parseOpt(actShaStr, 'Actual Shared') : { valid: true, val: undefined };
    if (!parsedSha.valid) return;

    if (
      parsedIn.val === undefined &&
      parsedInd.val === undefined &&
      parsedSha.val === undefined
    ) {
      setFormError('Enter Money In or an actual spending amount to save.');
      return;
    }

    const ok = await onUpdateOverall({
      person: state.person,
      monthKey: selectedMonth,
      moneyIn: parsedIn.val,
      actualIndividual: parsedInd.val,
      actualShared: parsedSha.val,
    });
    if (ok) {
      setSavedMsg(`Saved ${activeMonthObj?.label ?? selectedMonth}`);
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
      savedTimerRef.current = window.setTimeout(() => {
        setSavedMsg(null);
      }, 3000);
    }
  };

  return (
    <div className="space-y-5">
      {/* Spending & Cashflow Analytics First */}
      <OverallCharts state={state} />

      {/* Clean Monthly Table + Collapsible Month Editor */}
      <section className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-4 py-3 sm:px-5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Monthly Summary</h2>
            <p className="text-[11px] text-zinc-400">Tap any month row to edit</p>
          </div>
          <div className="flex items-center gap-2">
            {savedMsg && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="h-3.5 w-3.5" />
                {savedMsg}
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowEditor((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-stone-50 hover:text-zinc-900"
            >
              {showEditor ? (
                <>
                  <X className="h-3.5 w-3.5" />
                  <span>Close</span>
                </>
              ) : (
                <>
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit Month</span>
                </>
              )}
            </button>
          </div>
        </div>

        {showEditor && (
          <form onSubmit={handleSave} className="fl-expand-in space-y-3 border-b border-stone-100 bg-stone-50/70 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className="mb-1 block text-xs font-medium text-zinc-500">Month</label>
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-stone-200/90 bg-white px-3 py-2 text-base font-medium text-zinc-900 focus:border-zinc-900 focus:outline-none sm:min-h-0 sm:text-sm"
                >
                  {state.overallMonths.map((m) => (
                    <option key={m.monthKey} value={m.monthKey}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex-1">
                <label className="mb-1 block text-xs font-medium text-zinc-500">Money In ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={moneyInStr}
                  onChange={(e) => {
                    setMoneyInStr(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="0.00"
                  className="font-mono-num min-h-[42px] w-full rounded-xl border border-stone-200/90 bg-white px-3 py-2 text-base font-semibold text-zinc-900 focus:border-zinc-900 focus:outline-none sm:min-h-0 sm:text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-zinc-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save'}
              </button>
            </div>

            {formError && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {formError}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowActuals((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-800"
            >
              <span>Edit actual spendings</span>
              {showActuals ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>

            {showActuals && (
              <div className="grid grid-cols-1 gap-3 border-t border-stone-200/70 pt-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                    Actual Individual
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    value={actIndStr}
                    onChange={(e) => setActIndStr(e.target.value)}
                    placeholder="Optional"
                    className="font-mono-num min-h-[40px] w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-base text-zinc-900 focus:border-zinc-900 focus:outline-none sm:min-h-0 sm:text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                    Actual Shared
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    value={actShaStr}
                    onChange={(e) => setActShaStr(e.target.value)}
                    placeholder="Optional"
                    className="font-mono-num min-h-[40px] w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-base text-zinc-900 focus:border-zinc-900 focus:outline-none sm:min-h-0 sm:text-xs"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => {
                      setActIndStr(String(state.currentCycle.totalIndividual));
                      setActShaStr(String(state.currentCycle.totalShared));
                    }}
                    className="w-full rounded-xl bg-stone-200/70 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-stone-200"
                  >
                    Use cycle ({formatMoney(state.currentCycle.totalIndividual, true)} /{' '}
                    {formatMoney(state.currentCycle.totalShared, true)})
                  </button>
                </div>
              </div>
            )}
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-stone-100 text-[11px] font-medium text-zinc-400">
              <tr>
                <th className="sticky left-0 z-10 bg-white px-4 py-3 font-medium">Month</th>
                <th className="px-3 py-3 text-right font-medium">Money In</th>
                <th className="px-3 py-3 text-right font-medium">Spent</th>
                <th className="px-3 py-3 text-right font-medium">Balance</th>
                <th className="px-3 py-3 text-right font-medium">Individual</th>
                <th className="px-3 py-3 text-right font-medium">Shared</th>
                <th className="px-3 py-3 text-right font-medium">Savings</th>
                <th className="px-4 py-3 text-right font-medium">Invest</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {[...state.overallMonths].reverse().map((m) => (
                <tr
                  key={m.monthKey}
                  onClick={() => {
                    setSelectedMonth(m.monthKey);
                    setShowEditor(true);
                  }}
                  className={`cursor-pointer transition hover:bg-stone-50/80 ${
                    m.monthKey === selectedMonth && showEditor ? 'bg-stone-50' : ''
                  }`}
                >
                  <td className="sticky left-0 z-10 whitespace-nowrap bg-white px-4 py-3 font-medium text-zinc-900">
                    {m.label}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right font-medium text-zinc-900">
                    {formatMoney(m.moneyIn, true)}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right text-zinc-500">
                    {formatMoney(m.moneyOut, true)}
                  </td>
                  <td
                    className={`font-mono-num px-3 py-3 text-right font-semibold ${
                      (m.totalBalance ?? 0) < 0 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(m.totalBalance, true)}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right text-zinc-600">
                    {formatMoney(m.actualIndividual, true)}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right text-zinc-600">
                    {formatMoney(m.actualShared, true)}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right text-zinc-700">
                    {formatMoney(m.totalSavings, true)}
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right font-medium text-indigo-700">
                    {formatMoney(m.totalInvest, true)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
