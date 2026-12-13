import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw, X } from 'lucide-react';
import { CycleStats } from './components/CycleStats';
import { Header } from './components/Header';
import { OverallPanel } from './components/OverallPanel';
import { QuickLogForm, type LogMoneyInPayload } from './components/QuickLogForm';
import { RecentLogs } from './components/RecentLogs';
import { SetupModal } from './components/SetupModal';
import { formatMoney } from './lib/constants';
import {
  deleteLastEntry,
  fetchSheetState,
  loadConfig,
  logSpending,
  saveConfig,
  sortCurrentCycle,
  updateEntry,
  updateOverall,
} from './lib/api';
import { getDemoState } from './lib/demoStore';
import type {
  ConnectionConfig,
  LogSpendingPayload,
  Person,
  SheetState,
  UpdateEntryPayload,
  UpdateOverallPayload,
} from './types';

interface ToastState {
  message: string;
  detail?: string;
  undoRow?: number;
}

type ActiveTab = 'log' | 'history' | 'overall';

export function App() {
  const [config, setConfig] = useState<ConnectionConfig>(() => loadConfig());
  const [person, setPerson] = useState<Person>(() => loadConfig().defaultPerson);
  const [state, setState] = useState<SheetState>(() => getDemoState(loadConfig().defaultPerson));
  const [activeTab, setActiveTab] = useState<ActiveTab>('log');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [busyRow, setBusyRow] = useState<number | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refresh = useCallback(
    async (targetPerson = person, targetConfig = config) => {
      setLoading(true);
      setErrorBanner(null);
      try {
        const nextState = await fetchSheetState(targetConfig, targetPerson);
        setState(nextState);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to load sheet state.');
      } finally {
        setLoading(false);
      }
    },
    [person, config]
  );

  useEffect(() => {
    refresh(person, config);
  }, [person, config, refresh]);

  const handleChangePerson = (nextPerson: Person) => {
    setPerson(nextPerson);
    const nextCfg = { ...config, defaultPerson: nextPerson };
    setConfig(nextCfg);
    saveConfig(nextCfg);
    setToast(null);
  };

  const handleSaveConfig = (nextConfig: ConnectionConfig) => {
    setConfig(nextConfig);
    saveConfig(nextConfig);
    setToast(null);
  };

  const handleLogSpending = async (payload: LogSpendingPayload) => {
    setSubmitting(true);
    setErrorBanner(null);
    try {
      const res = await logSpending(config, payload);
      setState(res.state);
      setToast({
        message: res.insertedMidSheet
          ? `Saved to Row ${res.writtenRow} (sorted by date)`
          : `Saved to Row ${res.writtenRow}`,
        detail: res.closedTotals
          ? `${res.autoReset ? '27th auto-reset' : 'New cycle started'} · closed ${res.closedTotals.individual.toFixed(2)} / ${res.closedTotals.shared.toFixed(2)}`
          : undefined,
        undoRow: res.writtenRow,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateEntry = async (payload: UpdateEntryPayload) => {
    setBusyRow(payload.row);
    setErrorBanner(null);
    try {
      const nextState = await updateEntry(config, payload);
      setState(nextState);
      setToast({ message: `Updated Row ${payload.row}` });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update row.');
    } finally {
      setBusyRow(null);
    }
  };

  const handleDeleteLastEntry = async (row: number) => {
    setBusyRow(row);
    setErrorBanner(null);
    try {
      const nextState = await deleteLastEntry(config, person, row);
      setState(nextState);
      setToast({ message: `Removed Row ${row}` });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to undo entry.');
    } finally {
      setBusyRow(null);
    }
  };

  const handleUpdateOverall = async (payload: UpdateOverallPayload) => {
    setSubmitting(true);
    setErrorBanner(null);
    try {
      const nextState = await updateOverall(config, payload);
      setState(nextState);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update Overall sheet.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogMoneyIn = async (payload: LogMoneyInPayload) => {
    setSubmitting(true);
    setErrorBanner(null);
    try {
      const nextState = await updateOverall(config, {
        person: payload.person,
        monthKey: payload.monthKey,
        moneyIn: payload.moneyIn,
      });
      setState(nextState);
      setToast({
        message: `Saved Money In · ${payload.monthLabel}`,
        detail: payload.addedAmount
          ? `Added ${formatMoney(payload.addedAmount, true)} → Total ${formatMoney(payload.moneyIn, true)}`
          : `Month total set to ${formatMoney(payload.moneyIn, true)}`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSortByDate = async () => {
    setSorting(true);
    setErrorBanner(null);
    try {
      const res = await sortCurrentCycle(config, person);
      setState(res.state);
      setToast({
        message: res.changed ? 'Sorted current cycle by date' : 'Already sorted by date',
      });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to sort cycle by date.');
    } finally {
      setSorting(false);
    }
  };

  const isWide = activeTab === 'overall';

  return (
    <div className="min-h-[100dvh] bg-[#F8F7F4] pb-[calc(5rem+env(safe-area-inset-bottom))] text-zinc-900">
      <Header
        person={person}
        onChangePerson={handleChangePerson}
        config={config}
        loading={loading}
        wide={isWide}
        onRefresh={() => refresh()}
        onOpenSetup={() => setSetupOpen(true)}
      />

      <main
        className={`mx-auto space-y-4 px-3 pt-4 transition-all sm:px-4 sm:pt-5 ${
          isWide ? 'max-w-4xl' : 'max-w-xl'
        }`}
      >
        {isOffline && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-800">
            You are offline — reconnect to sync with your live Google Sheet.
          </div>
        )}
        {errorBanner && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="rounded-lg p-1 hover:bg-rose-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Focused 3-Tab Switcher */}
        <div className="inline-flex rounded-xl bg-stone-200/60 p-1">
          {[
            { id: 'log' as const, label: 'Log' },
            { id: 'history' as const, label: 'History' },
            { id: 'overall' as const, label: 'Overall' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                activeTab === tab.id
                  ? 'bg-white text-zinc-900 shadow-2xs'
                  : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'log' && (
          <div className="space-y-4">
            <CycleStats state={state} variant="compact" />
            <QuickLogForm
              state={state}
              submitting={submitting}
              googlePlacesApiKey={config.googlePlacesApiKey}
              onSubmit={handleLogSpending}
              onLogMoneyIn={handleLogMoneyIn}
            />
            <RecentLogs
              state={state}
              busyRow={busyRow}
              limit={5}
              onViewAll={() => setActiveTab('history')}
              onUpdateEntry={handleUpdateEntry}
              onDeleteLastEntry={handleDeleteLastEntry}
            />
          </div>
        )}

        {activeTab === 'history' && (
          <div className="space-y-4">
            <CycleStats state={state} variant="breakdown" />
            <RecentLogs
              state={state}
              busyRow={busyRow}
              sorting={sorting}
              onSortByDate={handleSortByDate}
              onUpdateEntry={handleUpdateEntry}
              onDeleteLastEntry={handleDeleteLastEntry}
            />
          </div>
        )}

        {activeTab === 'overall' && (
          <OverallPanel
            state={state}
            submitting={submitting}
            onUpdateOverall={handleUpdateOverall}
          />
        )}
      </main>

      {/* Clean Toast without clipping */}
      {toast && (
        <div className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-zinc-900 px-4 py-3 text-xs text-white shadow-xl sm:left-auto">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <div className="font-medium">{toast.message}</div>
              {toast.detail && (
                <div className="mt-0.5 text-[11px] text-zinc-400">{toast.detail}</div>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {toast.undoRow && (
              <button
                type="button"
                onClick={() => handleDeleteLastEntry(toast.undoRow!)}
                className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 font-semibold text-white hover:bg-white/25"
              >
                <RotateCcw className="h-3 w-3" />
                Undo
              </button>
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {setupOpen && (
        <SetupModal
          config={config}
          onSave={handleSaveConfig}
          onClose={() => setSetupOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
