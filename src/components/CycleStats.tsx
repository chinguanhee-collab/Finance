import { formatMoney, getCategoryMeta, getCurrentMonthKey, getPayCycleKey } from '../lib/constants';
import type { SheetState } from '../types';

interface CycleStatsProps {
  state: SheetState;
  variant?: 'compact' | 'breakdown';
}

export function CycleStats({ state, variant = 'compact' }: CycleStatsProps) {
  const { currentCycle, overallMonths } = state;
  const currentMonthKey = getCurrentMonthKey();
  const cycleMonthKey = getPayCycleKey(currentCycle.startDate);

  const budgetMonth =
    (cycleMonthKey
      ? overallMonths.find((m) => m.monthKey === cycleMonthKey && m.moneyIn !== null)
      : undefined) ??
    overallMonths.find((m) => m.monthKey === currentMonthKey && m.moneyIn !== null) ??
    [...overallMonths].reverse().find((m) => m.moneyIn !== null);

  const indBudget = budgetMonth?.individualBudget ?? null;
  const shaBudget = budgetMonth?.sharedBudget ?? null;

  if (variant === 'compact') {
    return (
      <section className="grid grid-cols-2 divide-x divide-stone-100 rounded-2xl border border-stone-200/80 bg-white shadow-2xs">
        <div className="p-4">
          <div className="text-[11px] font-medium text-zinc-400">Cycle Individual</div>
          <div className="font-mono-num mt-0.5 text-xl font-semibold tracking-tight text-zinc-900">
            {formatMoney(currentCycle.totalIndividual, true)}
          </div>
          {indBudget !== null && indBudget > 0 && (
            <div
              className={`font-mono-num mt-0.5 text-[11px] ${
                currentCycle.totalIndividual > indBudget ? 'text-rose-600' : 'text-zinc-400'
              }`}
            >
              {currentCycle.totalIndividual <= indBudget
                ? `${formatMoney(indBudget - currentCycle.totalIndividual, true)} left`
                : `${formatMoney(currentCycle.totalIndividual - indBudget, true)} over`}
            </div>
          )}
        </div>

        <div className="p-4">
          <div className="text-[11px] font-medium text-zinc-400">Cycle Shared</div>
          <div className="font-mono-num mt-0.5 text-xl font-semibold tracking-tight text-zinc-900">
            {formatMoney(currentCycle.totalShared, true)}
          </div>
          {shaBudget !== null && shaBudget > 0 && (
            <div
              className={`font-mono-num mt-0.5 text-[11px] ${
                currentCycle.totalShared > shaBudget ? 'text-rose-600' : 'text-zinc-400'
              }`}
            >
              {currentCycle.totalShared <= shaBudget
                ? `${formatMoney(shaBudget - currentCycle.totalShared, true)} left`
                : `${formatMoney(currentCycle.totalShared - shaBudget, true)} over`}
            </div>
          )}
        </div>
      </section>
    );
  }

  const categoriesSorted = Object.entries(currentCycle.categoryBreakdown).sort(
    (a, b) => b[1].total - a[1].total
  );

  if (categoriesSorted.length === 0 || currentCycle.combinedTotal <= 0) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-2xs">
      <div className="mb-2.5 flex items-center justify-between text-xs font-medium text-zinc-500">
        <span>This Cycle ({currentCycle.entryCount} entries)</span>
        <span className="font-mono-num font-semibold text-zinc-900">
          {formatMoney(currentCycle.combinedTotal, true)}
        </span>
      </div>

      <div className="flex h-2 w-full overflow-hidden rounded-full bg-stone-100">
        {categoriesSorted.map(([cat, data]) => {
          const pct = (data.total / currentCycle.combinedTotal) * 100;
          if (pct <= 0) return null;
          const meta = getCategoryMeta(cat);
          return (
            <div
              key={cat}
              title={`${cat}: ${formatMoney(data.total, true)}`}
              className={`${meta.barColor} h-full border-r border-white/60 last:border-r-0`}
              style={{ width: `${pct}%` }}
            />
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
        {categoriesSorted.map(([cat, data]) => {
          const meta = getCategoryMeta(cat);
          return (
            <div key={cat} className="flex items-center gap-1.5 text-xs">
              <span className={`h-2 w-2 rounded-full ${meta.dotColor}`} />
              <span className="text-zinc-500">{meta.short}</span>
              <span className="font-mono-num font-medium text-zinc-900">
                {formatMoney(data.total, true)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
