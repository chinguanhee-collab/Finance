import { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpDown, Check, Pencil, Search, Trash2, X } from 'lucide-react';
import { formatMoney, formatSheetDate, getCategoryMeta } from '../lib/constants';
import { CATEGORIES, type SheetState, type SpendingEntry, type UpdateEntryPayload } from '../types';

interface RecentLogsProps {
  state: SheetState;
  busyRow: number | null;
  limit?: number;
  sorting?: boolean;
  onViewAll?: () => void;
  onSortByDate?: () => Promise<void>;
  onUpdateEntry: (payload: UpdateEntryPayload) => Promise<void>;
  onDeleteLastEntry: (row: number) => Promise<void>;
}

export function RecentLogs({
  state,
  busyRow,
  limit,
  sorting = false,
  onViewAll,
  onSortByDate,
  onUpdateEntry,
  onDeleteLastEntry,
}: RecentLogsProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [editing, setEditing] = useState<SpendingEntry | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editCat, setEditCat] = useState('');
  const [editItem, setEditItem] = useState('');
  const [editInd, setEditInd] = useState('');
  const [editSha, setEditSha] = useState('');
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
    setEditDate(entry.date);
    setEditCat(entry.category);
    setEditItem(entry.item);
    setEditInd(entry.individual !== null ? String(entry.individual) : '');
    setEditSha(entry.shared !== null ? String(entry.shared) : '');
    setConfirmDeleteRow(null);
  };

  const saveEdit = async () => {
    if (!editing) return;
    const ind = editInd.trim() ? parseFloat(editInd) : null;
    const sha = editSha.trim() ? parseFloat(editSha) : null;
    await onUpdateEntry({
      person: state.person,
      row: editing.row,
      date: editDate,
      category: editCat,
      item: editItem.trim(),
      individual: ind && !Number.isNaN(ind) && ind > 0 ? ind : null,
      shared: sha && !Number.isNaN(sha) && sha > 0 ? sha : null,
    });
    setEditing(null);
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
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-stone-50 hover:text-zinc-900 disabled:opacity-50 sm:min-h-0 sm:px-2.5"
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
            const isBusy = busyRow === entry.row;

            if (isEditingThis) {
              return (
                <div key={entry.row} className="space-y-2.5 bg-stone-50/80 p-4">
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
                    onChange={(e) => setEditItem(e.target.value)}
                    placeholder="Item or place"
                    className="min-h-[40px] w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-base sm:min-h-0 sm:text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      value={editInd}
                      onChange={(e) => setEditInd(e.target.value)}
                      placeholder="Individual $"
                      className="font-mono-num min-h-[40px] w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-base sm:min-h-0 sm:text-xs"
                    />
                    <input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      value={editSha}
                      onChange={(e) => setEditSha(e.target.value)}
                      placeholder="Shared $"
                      className="font-mono-num min-h-[40px] w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-base sm:min-h-0 sm:text-xs"
                    />
                  </div>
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
                className="group flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-stone-50/60 sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-zinc-900">
                    {entry.item || <span className="italic text-zinc-400">(no description)</span>}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                    <span className="font-mono-num">{formatSheetDate(entry.date)}</span>
                    <span>·</span>
                    <span>{meta.short}</span>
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

                <div className="flex shrink-0 items-center gap-3">
                  <div className="text-right">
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

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => startEdit(entry)}
                      title={`Edit Row ${entry.row}`}
                      aria-label={`Edit Row ${entry.row}`}
                      className="rounded-lg p-2 text-zinc-400 transition sm:p-1.5 sm:text-zinc-300 sm:group-hover:text-zinc-500 hover:bg-stone-200/70 hover:text-zinc-900"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>

                    {confirmDeleteRow === entry.row ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            onDeleteLastEntry(entry.row);
                            setConfirmDeleteRow(null);
                          }}
                          className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRow(null)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:text-zinc-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRow(entry.row)}
                        title={`Delete Row ${entry.row}`}
                        aria-label={`Delete Row ${entry.row}`}
                        className="rounded-lg p-2 text-zinc-400 transition sm:p-1.5 sm:text-zinc-300 sm:group-hover:text-zinc-500 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
