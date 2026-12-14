import { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpDown, Check, Pencil, RotateCw, Search, Trash2, X } from 'lucide-react';
import { evaluateAmountExpression } from '../lib/amountMath';
import { formatMoney, formatSheetDate, getCategoryMeta } from '../lib/constants';
import { CATEGORIES, type SheetState, type SpendingEntry, type UpdateEntryPayload } from '../types';

interface RecentLogsProps {
  state: SheetState;
  busyRow: number | null;
  limit?: number;
  sorting?: boolean;
  onViewAll?: () => void;
  onSortByDate?: () => Promise<void>;
  onRepeatEntry?: (entry: SpendingEntry) => void;
  onUpdateEntry: (payload: UpdateEntryPayload) => Promise<boolean>;
  onDeleteLastEntry: (row: number) => Promise<void>;
}

export function RecentLogs({
  state,
  busyRow,
  limit,
  sorting = false,
  onViewAll,
  onSortByDate,
  onRepeatEntry,
  onUpdateEntry,
  onDeleteLastEntry,
}: RecentLogsProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [expandedRow, setExpandedRow] = useState<number | null>(null);
  const [editing, setEditing] = useState<SpendingEntry | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editCat, setEditCat] = useState('');
  const [editItem, setEditItem] = useState('');
  const [editInd, setEditInd] = useState('');
  const [editSha, setEditSha] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteRow, setConfirmDeleteRow] = useState<number | null>(null);

  const isPreview = typeof limit === 'number';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = state.recentEntries.filter((e) => {
      if (!isPreview && catFilter !== 'ALL' && e.category !== catFilter) return false;
      if (!isPreview && q && !e.item.toLowerCase().includes(q) && !e.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    return isPreview ? list.slice(0, limit) : list;
  }, [state.recentEntries, search, catFilter, isPreview, limit]);

  const startEdit = (entry: SpendingEntry) => {
    setEditing(entry);
    setExpandedRow(null);
    setEditError(null);
    setEditDate(entry.date);
    setEditCat(entry.category);
    setEditItem(entry.item);
    setEditInd(entry.individual !== null ? String(entry.individual) : '');
    setEditSha(entry.shared !== null ? String(entry.shared) : '');
    setConfirmDeleteRow(null);
  };

  const saveEdit = async () => {
    if (!editing) return;
    setEditError(null);

    if (!editDate.trim()) {
      setEditError('Pick a date.');
      return;
    }
    const cleanItem = editItem.trim();
    if (!cleanItem) {
      setEditError('Enter an item or place.');
      return;
    }

    const indEval = evaluateAmountExpression(editInd);
    const shaEval = evaluateAmountExpression(editSha);
    if (indEval.error || shaEval.error) {
      setEditError('Check the amount math expression.');
      return;
    }

    const validInd = indEval.value !== null && indEval.value > 0 ? indEval.value : null;
    const validSha = shaEval.value !== null && shaEval.value > 0 ? shaEval.value : null;
    if (!validInd && !validSha) {
      setEditError('Enter a positive Individual or Shared amount.');
      return;
    }

    const saved = await onUpdateEntry({
      person: state.person,
      row: editing.row,
      date: editDate,
      category: editCat,
      item: cleanItem,
      individual: validInd,
      shared: validSha,
    });
    if (saved) {
      setEditing(null);
      setEditError(null);
    }
  };

  return (
    <section className="rounded-2xl border border-stone-200/80 bg-white shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-4 py-3 sm:px-5">
        <h2 className="text-sm font-semibold text-zinc-900">
          {isPreview ? 'Recent' : 'History'}
        </h2>

        {isPreview ? (
          onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 transition hover:text-zinc-900"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )
        ) : (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-44">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                className="min-h-[40px] w-full rounded-xl border border-stone-200 bg-stone-50/60 py-1.5 pr-3 pl-8 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:bg-white focus:outline-none sm:min-h-0 sm:text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-stone-200 bg-stone-50/60 px-2.5 py-1.5 text-base font-medium text-zinc-700 focus:border-zinc-900 focus:outline-none sm:min-h-0 sm:flex-initial sm:text-xs"
              >
                <option value="ALL">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {onSortByDate && (
                <button
                  type="button"
                  onClick={onSortByDate}
                  disabled={sorting}
                  title="Sort current cycle by date"
                  className="fl-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50 hover:text-zinc-900 disabled:opacity-50 sm:min-h-0 sm:px-2.5"
                >
                  <ArrowUpDown className={`h-3.5 w-3.5 text-zinc-500 ${sorting ? 'animate-pulse' : ''}`} />
                  <span>{sorting ? 'Sorting...' : 'Sort by Date'}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 text-center text-xs text-zinc-400">No entries found.</div>
      ) : (
        <div className="divide-y divide-stone-100">
          {filtered.map((entry) => {
            const meta = getCategoryMeta(entry.category);
            const isEditingThis = editing?.row === entry.row;
            const isExpanded = expandedRow === entry.row;
            const isBusy = busyRow === entry.row;

            if (isEditingThis) {
              return (
                <div key={entry.row} className="fl-expand-in space-y-2.5 bg-stone-50/80 p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
                    <span className="font-mono-num">Edit Row {entry.row}</span>
                    <button
                      type="button"
                      onClick={() => setEditing(null)}
                      className="rounded-lg p-1 text-zinc-400 hover:bg-stone-200 hover:text-zinc-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="font-mono-num min-h-[40px] w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-base sm:min-h-0 sm:text-xs"
                    />
                    <select
                      value={editCat}
                      onChange={(e) => setEditCat(e.target.value)}
                      className="min-h-[40px] w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-base sm:min-h-0 sm:text-xs"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    value={editItem}
                    onChange={(e) => {
                      setEditItem(e.target.value);
                      if (editError) setEditError(null);
                    }}
                    placeholder="Item or place"
                    className="min-h-[40px] w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-base sm:min-h-0 sm:text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={editInd}
                      onChange={(e) => {
                        setEditInd(e.target.value);
                        if (editError) setEditError(null);
                      }}
                      placeholder="Individual $"
                      className="font-mono-num min-h-[40px] w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-base sm:min-h-0 sm:text-xs"
                    />
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={editSha}
                      onChange={(e) => {
                        setEditSha(e.target.value);
                        if (editError) setEditError(null);
                      }}
                      placeholder="Shared $"
                      className="font-mono-num min-h-[40px] w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-base sm:min-h-0 sm:text-xs"
                    />
                  </div>
                  {editError && (
                    <div className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700">
                      {editError}
                    </div>
                  )}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(null)}
                      className="rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-500 hover:bg-stone-200/70"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={saveEdit}
                      className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Save
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={entry.row}
                className={`transition ${isExpanded ? 'bg-stone-50/80' : 'hover:bg-stone-50/60'}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteRow(null);
                    setExpandedRow((prev) => (prev === entry.row ? null : entry.row));
                  }}
                  aria-expanded={isExpanded}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-zinc-900">
                      {entry.item || <span className="italic text-zinc-400">(no description)</span>}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                      <span className="font-mono-num">{formatSheetDate(entry.date)}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dotColor}`} />
                        <span>{meta.short}</span>
                      </span>
                      {!isPreview && (
                        <>
                          <span>·</span>
                          <span className="font-mono-num">Row {entry.row}</span>
                        </>
                      )}
                      {entry.isCycleStart && (
                        <span className="rounded-full bg-indigo-50 px-1.5 py-0.2 text-[10px] font-medium text-indigo-700">
                          New cycle
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {entry.individual !== null && entry.individual > 0 && (
                        <span className="font-mono-num text-sm font-semibold text-zinc-900">
                          {formatMoney(entry.individual, true)}
                        </span>
                      )}
                      {entry.shared !== null && entry.shared > 0 && (
                        <span className="font-mono-num rounded-md bg-indigo-50 px-1.5 py-0.5 text-xs font-semibold text-indigo-700">
                          {formatMoney(entry.shared, true)} shared
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <div className="fl-expand-in flex flex-wrap items-center justify-end gap-1.5 border-t border-stone-100/80 px-4 py-2 sm:px-5">
                    {onRepeatEntry && (
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedRow(null);
                          onRepeatEntry(entry);
                        }}
                        className="fl-tactile inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 ring-1 ring-stone-200 hover:bg-stone-100 hover:text-zinc-900"
                      >
                        <RotateCw className="h-3 w-3 text-emerald-600" />
                        <span>Log again</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => startEdit(entry)}
                      title={`Edit Row ${entry.row}`}
                      aria-label={`Edit Row ${entry.row}`}
                      className="fl-tactile inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 ring-1 ring-stone-200 hover:bg-stone-100 hover:text-zinc-900"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Edit</span>
                    </button>

                    {confirmDeleteRow === entry.row ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            onDeleteLastEntry(entry.row);
                            setConfirmDeleteRow(null);
                            setExpandedRow(null);
                          }}
                          className="fl-tactile rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRow(null)}
                          className="rounded-lg px-2 py-1.5 text-xs text-zinc-500 hover:bg-stone-200/70"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRow(entry.row)}
                        title={`Delete Row ${entry.row}`}
                        aria-label={`Delete Row ${entry.row}`}
                        className="fl-tactile inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 ring-1 ring-rose-200/80 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
