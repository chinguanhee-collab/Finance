import { useMemo, useState } from 'react';
import { formatMoney, getCategoryMeta } from '../lib/constants';
import type { CategoryTotal, OverallMonth, SheetState } from '../types';

interface OverallChartsProps {
  state: SheetState;
}

const CATEGORY_HEX: Record<string, string> = {
  'Food & Beverage': '#F59E0B',
  Shopping: '#8B5CF6',
  'Entertainment & Leisure': '#0EA5E9',
  Transportation: '#14B8A6',
  Gifts: '#F43F5E',
  Health: '#10B981',
  Others: '#71717A',
};

function getCatHex(cat: string): string {
  return CATEGORY_HEX[cat] || '#71717A';
}

function shortMonthLabel(m: OverallMonth): string {
  const parts = m.label.split(' ');
  const mon = (parts[0] || m.label).slice(0, 3);
  const yr = parts[1] ? `'${parts[1].slice(2)}` : '';
  return `${mon} ${yr}`.trim();
}

function niceMax(rawMax: number): number {
  if (rawMax <= 0) return 100;
  const exp = Math.floor(Math.log10(rawMax));
  const base = Math.pow(10, exp);
  const frac = rawMax / base;
  let nice = 1;
  if (frac <= 1) nice = 1;
  else if (frac <= 1.5) nice = 1.5;
  else if (frac <= 2) nice = 2;
  else if (frac <= 3) nice = 3;
  else if (frac <= 5) nice = 5;
  else if (frac <= 7.5) nice = 7.5;
  else nice = 10;
  return nice * base;
}

function compactDollar(n: number): string {
  if (n >= 1000) {
    const k = n / 1000;
    return `$${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `$${Math.round(n)}`;
}

export function OverallCharts({ state }: OverallChartsProps) {
  const [range, setRange] = useState<'6M' | '12M' | 'ALL'>('6M');
  const [catScope, setCatScope] = useState<'all' | 'cycle'>('all');
  const [budgetTab, setBudgetTab] = useState<'individual' | 'shared'>('individual');
  const [hoveredCashIdx, setHoveredCashIdx] = useState<number | null>(null);
  const [hoveredBudgetIdx, setHoveredBudgetIdx] = useState<number | null>(null);
  const [hoveredGrowthIdx, setHoveredGrowthIdx] = useState<number | null>(null);
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const [pinnedCat, setPinnedCat] = useState<string | null>(null);

  // Active months that have Money In or Money Out
  const activeMonths = useMemo(
    () =>
      state.overallMonths.filter(
        (m) =>
          m.moneyIn !== null ||
          m.actualIndividual !== null ||
          m.actualShared !== null ||
          (m.moneyOut !== null && m.moneyOut > 0)
      ),
    [state.overallMonths]
  );

  const visibleMonths = useMemo(() => {
    if (range === '6M') return activeMonths.slice(-6);
    if (range === '12M') return activeMonths.slice(-12);
    return activeMonths;
  }, [activeMonths, range]);

  // Fallback for older Code.gs deployments that don't yet return allTimeCategoryBreakdown
  const fallbackAllTime = useMemo(() => {
    const map: Record<string, CategoryTotal> = {};
    for (const e of state.recentEntries) {
      const ind = e.individual ?? 0;
      const sha = e.shared ?? 0;
      if (ind <= 0 && sha <= 0) continue;
      if (!map[e.category]) {
        map[e.category] = { individual: 0, shared: 0, total: 0, count: 0 };
      }
      map[e.category].individual += ind;
      map[e.category].shared += sha;
      map[e.category].total += ind + sha;
      map[e.category].count += 1;
    }
    return map;
  }, [state.recentEntries]);

  const activeCategoryMap = useMemo(() => {
    if (catScope === 'cycle') return state.currentCycle.categoryBreakdown;
    return state.allTimeCategoryBreakdown ?? fallbackAllTime;
  }, [catScope, state.allTimeCategoryBreakdown, state.currentCycle.categoryBreakdown, fallbackAllTime]);

  const categoriesSorted = useMemo(
    () =>
      Object.entries(activeCategoryMap)
        .filter(([, v]) => v.total > 0)
        .sort((a, b) => b[1].total - a[1].total),
    [activeCategoryMap]
  );

  const categoryTotalSum = useMemo(
    () => categoriesSorted.reduce((acc, [, v]) => acc + v.total, 0),
    [categoriesSorted]
  );

  // Top KPI summary metrics
  const kpis = useMemo(() => {
    const inMonths = activeMonths.filter((m) => m.moneyIn !== null && m.moneyIn > 0);
    const outMonths = activeMonths.filter((m) => m.moneyOut !== null);
    const avgIn =
      inMonths.length > 0
        ? inMonths.reduce((s, m) => s + (m.moneyIn ?? 0), 0) / inMonths.length
        : null;
    const avgOut =
      outMonths.length > 0
        ? outMonths.reduce((s, m) => s + (m.moneyOut ?? 0), 0) / outMonths.length
        : null;

    const topAllTimeMap = state.allTimeCategoryBreakdown ?? fallbackAllTime;
    const topAllSorted = Object.entries(topAllTimeMap)
      .filter(([, v]) => v.total > 0)
      .sort((a, b) => b[1].total - a[1].total);
    const topSum = topAllSorted.reduce((s, [, v]) => s + v.total, 0);
    const topCat = topAllSorted[0]
      ? {
          name: topAllSorted[0][0],
          pct: topSum > 0 ? Math.round((topAllSorted[0][1].total / topSum) * 100) : 0,
        }
      : null;

    const latest = activeMonths[activeMonths.length - 1];
    const wealth =
      latest && (latest.totalSavings !== null || latest.totalInvest !== null)
        ? (latest.totalSavings ?? 0) + (latest.totalInvest ?? 0)
        : null;

    return { avgIn, avgOut, topCat, wealth };
  }, [activeMonths, state.allTimeCategoryBreakdown, fallbackAllTime]);

  if (activeMonths.length === 0 && categoriesSorted.length === 0) {
    return null;
  }

  // ---- Chart 1 Geometry: Money In vs Money Out ----
  const cashMax = niceMax(
    Math.max(
      100,
      ...visibleMonths.map((m) => Math.max(m.moneyIn ?? 0, m.moneyOut ?? 0))
    )
  );
  const cashIdx =
    hoveredCashIdx !== null && hoveredCashIdx < visibleMonths.length
      ? hoveredCashIdx
      : Math.max(0, visibleMonths.length - 1);
  const focusCash = visibleMonths[cashIdx];

  // ---- Chart 2 Geometry: Donut ----
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;
  const donutSlices = categoriesSorted.map(([cat, data]) => {
    const frac = categoryTotalSum > 0 ? data.total / categoryTotalSum : 0;
    const dash = frac * circumference;
    const slice = {
      cat,
      total: data.total,
      pct: Math.round(frac * 100),
      dash,
      offset: runningOffset,
      color: getCatHex(cat),
    };
    runningOffset += dash;
    return slice;
  });
  const activeCat = hoveredCat ?? pinnedCat;
  const activeSlice = activeCat
    ? donutSlices.find((s) => s.cat === activeCat) ?? null
    : null;

  // ---- Chart 3 Geometry: 30% Budget vs Actual ----
  const budgetMax = niceMax(
    Math.max(
      100,
      ...visibleMonths.map((m) =>
        budgetTab === 'individual'
          ? Math.max(m.individualBudget ?? 0, m.actualIndividual ?? 0)
          : Math.max(m.sharedBudget ?? 0, m.actualShared ?? 0)
      )
    )
  );
  const budgetIdx =
    hoveredBudgetIdx !== null && hoveredBudgetIdx < visibleMonths.length
      ? hoveredBudgetIdx
      : Math.max(0, visibleMonths.length - 1);
  const focusBudget = visibleMonths[budgetIdx];

  // ---- Chart 4 Geometry: Savings & Invest Area Chart ----
  const growthMax = niceMax(
    Math.max(
      100,
      ...visibleMonths.map((m) => Math.max(m.totalSavings ?? 0, m.totalInvest ?? 0))
    )
  );
  const gw = 400;
  const gh = 165;
  const gPad = { left: 42, right: 12, top: 12, bottom: 24 };
  const gInnerW = gw - gPad.left - gPad.right;
  const gInnerH = gh - gPad.top - gPad.bottom;

  const gx = (i: number) =>
    visibleMonths.length <= 1
      ? gPad.left + gInnerW / 2
      : gPad.left + (i / (visibleMonths.length - 1)) * gInnerW;
  const gy = (val: number) => gPad.top + gInnerH - (Math.max(0, val) / growthMax) * gInnerH;

  const savingsPoints = visibleMonths.map((m, i) => ({
    x: gx(i),
    y: gy(m.totalSavings ?? 0),
    val: m.totalSavings ?? 0,
  }));
  const investPoints = visibleMonths.map((m, i) => ({
    x: gx(i),
    y: gy(m.totalInvest ?? 0),
    val: m.totalInvest ?? 0,
  }));

  const buildLinePath = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  const buildAreaPath = (pts: Array<{ x: number; y: number }>) => {
    if (pts.length === 0) return '';
    const base = gPad.top + gInnerH;
    return `${buildLinePath(pts)} L ${pts[pts.length - 1].x.toFixed(1)} ${base} L ${pts[0].x.toFixed(1)} ${base} Z`;
  };

  const growthIdx =
    hoveredGrowthIdx !== null && hoveredGrowthIdx < visibleMonths.length
      ? hoveredGrowthIdx
      : Math.max(0, visibleMonths.length - 1);
  const focusGrowth = visibleMonths[growthIdx];

  return (
    <div className="space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-stone-200/80 bg-white p-3.5 shadow-2xs">
          <div className="text-[11px] font-medium text-zinc-400">Avg Money In</div>
          <div className="font-mono-num mt-0.5 text-lg font-semibold text-emerald-700">
            {formatMoney(kpis.avgIn, true)}
          </div>
        </div>
        <div className="rounded-2xl border border-stone-200/80 bg-white p-3.5 shadow-2xs">
          <div className="text-[11px] font-medium text-zinc-400">Avg Money Out</div>
          <div className="font-mono-num mt-0.5 text-lg font-semibold text-rose-600">
            {formatMoney(kpis.avgOut, true)}
          </div>
        </div>
        <div className="rounded-2xl border border-stone-200/80 bg-white p-3.5 shadow-2xs">
          <div className="text-[11px] font-medium text-zinc-400">Top Category</div>
          <div className="mt-0.5 truncate text-sm font-semibold text-zinc-900">
            {kpis.topCat ? getCategoryMeta(kpis.topCat.name).short : '—'}
          </div>
          {kpis.topCat && (
            <div className="font-mono-num text-[11px] text-zinc-400">
              {kpis.topCat.pct}% of spendings
            </div>
          )}
        </div>
        <div className="rounded-2xl border border-stone-200/80 bg-white p-3.5 shadow-2xs">
          <div className="text-[11px] font-medium text-zinc-400">Savings + Invest</div>
          <div className="font-mono-num mt-0.5 text-lg font-semibold text-indigo-700">
            {formatMoney(kpis.wealth, true)}
          </div>
        </div>
      </div>

      {/* 2x2 Charts Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* CHART 1: Money In vs Money Out */}
        <section className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-2xs sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900">Money In vs Money Out</h3>
              <div className="mt-0.5 flex items-center gap-3 text-[11px] text-zinc-500">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-xs bg-emerald-500" />
                  Money In
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-xs bg-rose-500" />
                  Money Out
                </span>
              </div>
            </div>

            {activeMonths.length > 6 && (
              <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-[11px] font-medium">
                {(['6M', '12M', 'ALL'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`rounded-md px-2 py-0.5 transition ${
                      range === r ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
          </div>

          {visibleMonths.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">No monthly data yet.</div>
          ) : (
            <>
              {/* Active month readout */}
              {focusCash && (
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-50 px-3 py-1.5 text-[11px]">
                  <span className="font-medium text-zinc-700">{focusCash.label}</span>
                  <div className="font-mono-num flex items-center gap-2.5">
                    <span className="text-emerald-700">In {formatMoney(focusCash.moneyIn, true)}</span>
                    <span className="text-rose-600">Out {formatMoney(focusCash.moneyOut, true)}</span>
                    <span
                      className={`font-semibold ${
                        (focusCash.totalBalance ?? 0) < 0 ? 'text-rose-600' : 'text-zinc-900'
                      }`}
                    >
                      Net {formatMoney(focusCash.totalBalance, true)}
                    </span>
                  </div>
                </div>
              )}

              <svg
                viewBox="0 0 400 175"
                className="w-full overflow-visible select-none"
                role="img"
                aria-label="Money In vs Money Out grouped bar chart"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = 14 + (1 - t) * 130;
                  return (
                    <g key={t}>
                      <line
                        x1={40}
                        x2={392}
                        y1={y}
                        y2={y}
                        stroke="#E7E5E0"
                        strokeDasharray={t === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={35}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-zinc-400 text-[9px] font-mono-num"
                      >
                        {compactDollar(cashMax * t)}
                      </text>
                    </g>
                  );
                })}

                {visibleMonths.map((m, i) => {
                  const slotW = (392 - 44) / visibleMonths.length;
                  const cx = 44 + slotW * i + slotW / 2;
                  const barW = Math.min(16, Math.max(6, slotW * 0.3));
                  const gap = 3;
                  const inH = ((m.moneyIn ?? 0) / cashMax) * 130;
                  const outH = ((m.moneyOut ?? 0) / cashMax) * 130;
                  const isActive = i === cashIdx;

                  return (
                    <g
                      key={m.monthKey}
                      onMouseEnter={() => setHoveredCashIdx(i)}
                      onClick={() => setHoveredCashIdx(i)}
                      className="cursor-pointer"
                    >
                      {isActive && (
                        <rect
                          x={44 + slotW * i + 2}
                          y={8}
                          width={Math.max(4, slotW - 4)}
                          height={140}
                          rx={6}
                          fill="#F5F5F4"
                        />
                      )}
                      <rect
                        x={cx - barW - gap / 2}
                        y={144 - inH}
                        width={barW}
                        height={Math.max(0, inH)}
                        rx={3}
                        fill="#10B981"
                        opacity={isActive ? 1 : 0.85}
                      />
                      <rect
                        x={cx + gap / 2}
                        y={144 - outH}
                        width={barW}
                        height={Math.max(0, outH)}
                        rx={3}
                        fill="#F43F5E"
                        opacity={isActive ? 1 : 0.85}
                      />
                      <text
                        x={cx}
                        y={162}
                        textAnchor="middle"
                        className={`text-[9px] ${
                          isActive ? 'fill-zinc-900 font-semibold' : 'fill-zinc-400'
                        }`}
                      >
                        {shortMonthLabel(m).split(' ')[0]}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </>
          )}
        </section>

        {/* CHART 2: Spending by Category (Donut + Ranked Bars) */}
        <section className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-2xs sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900">Spending by Category</h3>
              <p className="text-[11px] text-zinc-400">
                Ranked highest to lowest · tap to inspect
              </p>
            </div>

            <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setCatScope('all')}
                className={`rounded-md px-2.5 py-0.5 transition ${
                  catScope === 'all' ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500'
                }`}
              >
                All Time
              </button>
              <button
                type="button"
                onClick={() => setCatScope('cycle')}
                className={`rounded-md px-2.5 py-0.5 transition ${
                  catScope === 'cycle' ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500'
                }`}
              >
                This Cycle
              </button>
            </div>
          </div>

          {categoriesSorted.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">No spending entries yet.</div>
          ) : (
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
              {/* Donut SVG */}
              <div className="relative h-36 w-36 shrink-0">
                <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
                  <circle
                    cx={70}
                    cy={70}
                    r={radius}
                    fill="none"
                    stroke="#F5F5F4"
                    strokeWidth={18}
                  />
                  {donutSlices.map((s) => {
                    const isDimmed = activeCat !== null && activeCat !== s.cat;
                    return (
                      <circle
                        key={s.cat}
                        cx={70}
                        cy={70}
                        r={radius}
                        fill="none"
                        stroke={s.color}
                        strokeWidth={activeCat === s.cat ? 21 : 18}
                        strokeDasharray={`${Math.max(0, s.dash - 1.5)} ${circumference}`}
                        strokeDashoffset={-s.offset}
                        opacity={isDimmed ? 0.35 : 1}
                        className="cursor-pointer transition-all duration-150"
                        onClick={() => {
                          setPinnedCat((prev) => (prev === s.cat ? null : s.cat));
                          setHoveredCat(null);
                        }}
                        onPointerEnter={(e) => {
                          if (e.pointerType !== 'touch') setHoveredCat(s.cat);
                        }}
                        onPointerLeave={(e) => {
                          if (e.pointerType !== 'touch') setHoveredCat(null);
                        }}
                      />
                    );
                  })}
                </svg>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                  <span className="truncate max-w-[90px] text-[10px] font-medium text-zinc-400">
                    {activeSlice ? getCategoryMeta(activeSlice.cat).short : 'Total'}
                  </span>
                  <span className="font-mono-num text-sm font-semibold text-zinc-900">
                    {formatMoney(activeSlice ? activeSlice.total : categoryTotalSum, true)}
                  </span>
                  {activeSlice && (
                    <span className="font-mono-num text-[10px] font-medium text-zinc-500">
                      {activeSlice.pct}%
                    </span>
                  )}
                </div>
              </div>

              {/* Ranked Bars */}
              <div className="w-full flex-1 space-y-2">
                {donutSlices.map((s, idx) => {
                  const maxCatTotal = donutSlices[0]?.total || 1;
                  const widthPct = Math.max(4, (s.total / maxCatTotal) * 100);
                  const isHovered = activeCat === s.cat;

                  return (
                    <div
                      key={s.cat}
                      onClick={() => {
                        setPinnedCat((prev) => (prev === s.cat ? null : s.cat));
                        setHoveredCat(null);
                      }}
                      onPointerEnter={(e) => {
                        if (e.pointerType !== 'touch') setHoveredCat(s.cat);
                      }}
                      onPointerLeave={(e) => {
                        if (e.pointerType !== 'touch') setHoveredCat(null);
                      }}
                      className={`cursor-pointer rounded-lg px-2 py-1 transition ${
                        isHovered ? 'bg-stone-50' : ''
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: s.color }}
                          />
                          <span className="truncate font-medium text-zinc-800">{s.cat}</span>
                          {idx === 0 && (
                            <span className="rounded-full bg-amber-50 px-1.5 py-0.2 text-[10px] font-semibold text-amber-800">
                              Highest
                            </span>
                          )}
                        </div>
                        <span className="font-mono-num shrink-0 text-[11px] font-medium text-zinc-600">
                          {formatMoney(s.total, true)} ({s.pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${widthPct}%`, backgroundColor: s.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* CHART 3: 30% Budget Cap vs Actual Spending */}
        <section className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-2xs sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900">30% Budget vs Actual</h3>
              <div className="mt-0.5 flex items-center gap-3 text-[11px] text-zinc-500">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-xs bg-stone-300" />
                  30% Cap
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className={`h-2 w-2 rounded-xs ${
                      budgetTab === 'individual' ? 'bg-emerald-500' : 'bg-indigo-500'
                    }`}
                  />
                  Under
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-xs bg-rose-500" />
                  Over
                </span>
              </div>
            </div>

            <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setBudgetTab('individual')}
                className={`rounded-md px-2.5 py-0.5 transition ${
                  budgetTab === 'individual' ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500'
                }`}
              >
                Individual
              </button>
              <button
                type="button"
                onClick={() => setBudgetTab('shared')}
                className={`rounded-md px-2.5 py-0.5 transition ${
                  budgetTab === 'shared' ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500'
                }`}
              >
                Shared
              </button>
            </div>
          </div>

          {visibleMonths.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">No monthly data yet.</div>
          ) : (
            <>
              {focusBudget && (
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-50 px-3 py-1.5 text-[11px]">
                  <span className="font-medium text-zinc-700">{focusBudget.label}</span>
                  {(() => {
                    const cap =
                      budgetTab === 'individual'
                        ? focusBudget.individualBudget ?? 0
                        : focusBudget.sharedBudget ?? 0;
                    const act =
                      budgetTab === 'individual'
                        ? focusBudget.actualIndividual ?? 0
                        : focusBudget.actualShared ?? 0;
                    const diff = cap - act;
                    return (
                      <div className="font-mono-num flex items-center gap-2.5">
                        <span className="text-zinc-500">Cap {formatMoney(cap, true)}</span>
                        <span className="text-zinc-900">Actual {formatMoney(act, true)}</span>
                        <span className={diff < 0 ? 'font-semibold text-rose-600' : 'font-semibold text-emerald-700'}>
                          {diff < 0 ? `${formatMoney(Math.abs(diff), true)} over` : `${formatMoney(diff, true)} left`}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              )}

              <svg
                viewBox="0 0 400 175"
                className="w-full overflow-visible select-none"
                role="img"
                aria-label="30% Budget vs Actual bar chart"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = 14 + (1 - t) * 130;
                  return (
                    <g key={t}>
                      <line
                        x1={40}
                        x2={392}
                        y1={y}
                        y2={y}
                        stroke="#E7E5E0"
                        strokeDasharray={t === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={35}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-zinc-400 text-[9px] font-mono-num"
                      >
                        {compactDollar(budgetMax * t)}
                      </text>
                    </g>
                  );
                })}

                {visibleMonths.map((m, i) => {
                  const slotW = (392 - 44) / visibleMonths.length;
                  const cx = 44 + slotW * i + slotW / 2;
                  const barW = Math.min(16, Math.max(6, slotW * 0.3));
                  const gap = 3;
                  const cap =
                    budgetTab === 'individual' ? m.individualBudget ?? 0 : m.sharedBudget ?? 0;
                  const act =
                    budgetTab === 'individual' ? m.actualIndividual ?? 0 : m.actualShared ?? 0;
                  const capH = (cap / budgetMax) * 130;
                  const actH = (act / budgetMax) * 130;
                  const over = act > cap && cap > 0;
                  const actColor = over
                    ? '#F43F5E'
                    : budgetTab === 'individual'
                      ? '#10B981'
                      : '#6366F1';
                  const isActive = i === budgetIdx;

                  return (
                    <g
                      key={m.monthKey}
                      onMouseEnter={() => setHoveredBudgetIdx(i)}
                      onClick={() => setHoveredBudgetIdx(i)}
                      className="cursor-pointer"
                    >
                      {isActive && (
                        <rect
                          x={44 + slotW * i + 2}
                          y={8}
                          width={Math.max(4, slotW - 4)}
                          height={140}
                          rx={6}
                          fill="#F5F5F4"
                        />
                      )}
                      <rect
                        x={cx - barW - gap / 2}
                        y={144 - capH}
                        width={barW}
                        height={Math.max(0, capH)}
                        rx={3}
                        fill="#D6D3CD"
                      />
                      <rect
                        x={cx + gap / 2}
                        y={144 - actH}
                        width={barW}
                        height={Math.max(0, actH)}
                        rx={3}
                        fill={actColor}
                        opacity={isActive ? 1 : 0.85}
                      />
                      <text
                        x={cx}
                        y={162}
                        textAnchor="middle"
                        className={`text-[9px] ${
                          isActive ? 'fill-zinc-900 font-semibold' : 'fill-zinc-400'
                        }`}
                      >
                        {shortMonthLabel(m).split(' ')[0]}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </>
          )}
        </section>

        {/* CHART 4: Cumulative Savings & Invest Growth */}
        <section className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-2xs sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900">Savings &amp; Invest Growth</h3>
              <div className="mt-0.5 flex items-center gap-3 text-[11px] text-zinc-500">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  Total Savings
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-indigo-600" />
                  Total Invest
                </span>
              </div>
            </div>
          </div>

          {visibleMonths.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">No cumulative data yet.</div>
          ) : (
            <>
              {focusGrowth && (
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-50 px-3 py-1.5 text-[11px]">
                  <span className="font-medium text-zinc-700">{focusGrowth.label}</span>
                  <div className="font-mono-num flex items-center gap-3">
                    <span className="text-emerald-700">
                      Savings {formatMoney(focusGrowth.totalSavings, true)}
                    </span>
                    <span className="text-indigo-700">
                      Invest {formatMoney(focusGrowth.totalInvest, true)}
                    </span>
                  </div>
                </div>
              )}

              <svg
                viewBox={`0 0 ${gw} ${gh}`}
                className="w-full overflow-visible select-none"
                role="img"
                aria-label="Savings and Invest cumulative growth chart"
              >
                <defs>
                  <linearGradient id="savGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
                  </linearGradient>
                  <linearGradient id="invGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366F1" stopOpacity="0.2" />
                    <stop offset="100%" stopColor="#6366F1" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = gPad.top + (1 - t) * gInnerH;
                  return (
                    <g key={t}>
                      <line
                        x1={gPad.left}
                        x2={gw - gPad.right}
                        y1={y}
                        y2={y}
                        stroke="#E7E5E0"
                        strokeDasharray={t === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={gPad.left - 5}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-zinc-400 text-[9px] font-mono-num"
                      >
                        {compactDollar(growthMax * t)}
                      </text>
                    </g>
                  );
                })}

                {visibleMonths.length > 1 && (
                  <>
                    <path d={buildAreaPath(savingsPoints)} fill="url(#savGrad)" />
                    <path d={buildAreaPath(investPoints)} fill="url(#invGrad)" />
                    <path
                      d={buildLinePath(savingsPoints)}
                      fill="none"
                      stroke="#059669"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={buildLinePath(investPoints)}
                      fill="none"
                      stroke="#4F46E5"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                )}

                {visibleMonths.map((m, i) => {
                  const x = gx(i);
                  const isActive = i === growthIdx;
                  return (
                    <g
                      key={m.monthKey}
                      onMouseEnter={() => setHoveredGrowthIdx(i)}
                      onClick={() => setHoveredGrowthIdx(i)}
                      className="cursor-pointer"
                    >
                      {isActive && (
                        <line
                          x1={x}
                          x2={x}
                          y1={gPad.top}
                          y2={gPad.top + gInnerH}
                          stroke="#D6D3CD"
                          strokeDasharray="2 2"
                        />
                      )}
                      <circle
                        cx={x}
                        cy={savingsPoints[i].y}
                        r={isActive ? 4.5 : 3}
                        fill="#059669"
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                      <circle
                        cx={x}
                        cy={investPoints[i].y}
                        r={isActive ? 4.5 : 3}
                        fill="#4F46E5"
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                      <text
                        x={x}
                        y={gh - 6}
                        textAnchor="middle"
                        className={`text-[9px] ${
                          isActive ? 'fill-zinc-900 font-semibold' : 'fill-zinc-400'
                        }`}
                      >
                        {shortMonthLabel(m).split(' ')[0]}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
