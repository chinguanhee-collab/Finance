import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, PlusCircle, RotateCcw, X } from 'lucide-react';
import { CycleStats } from './components/CycleStats';
import { Header } from './components/Header';
import {
  AddSpendingOverlay,
  AppLaunchSplash,
  type SaveOverlayState,
} from './components/LoadingOverlays';
import { OverallPanel } from './components/OverallPanel';
import { QuickLogForm, type LogMoneyInPayload, type PrefillSpendingEntry } from './components/QuickLogForm';
import { RecentLogs } from './components/RecentLogs';
import { SetupModal } from './components/SetupModal';
import { formatMoney } from './lib/constants';
import {
  deleteLastEntry,
  fetchSheetState,
  loadConfig,
  loadLastPerson,
  logSpending,
  saveConfig,
  saveLastPerson,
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
  SpendingEntry,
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
  const [initialState] = useState(() => {
    const initialPerson = loadLastPerson();
    const initialConfig: ConnectionConfig = {
      ...loadConfig(),
      defaultPerson: initialPerson,
    };
    return {
      initialPerson,
      initialConfig,
      initialSheetState: getDemoState(initialPerson),
    };
  });
  const [config, setConfig] = useState<ConnectionConfig>(initialState.initialConfig);
  const [person, setPerson] = useState<Person>(initialState.initialPerson);
  const [state, setState] = useState<SheetState>(initialState.initialSheetState);
  const [activeTab, setActiveTab] = useState<ActiveTab>('log');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [busyRow, setBusyRow] = useState<number | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [prefill, setPrefill] = useState<PrefillSpendingEntry | null>(null);
  const [bootVisible, setBootVisible] = useState(true);
  const [bootExiting, setBootExiting] = useState(false);
  const [saveOverlay, setSaveOverlay] = useState<SaveOverlayState | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );

  const bootStartedAtRef = useRef<number>(Date.now());
  const bootFinishedRef = useRef<boolean>(false);
  const saveDismissTimerRef = useRef<number | null>(null);
  const refreshReqIdRef = useRef<number>(0);

  useEffect(() => {
    saveLastPerson(person);
  }, [person]);

  const dismissBootSplash = useCallback(() => {
    if (bootFinishedRef.current) return;
    bootFinishedRef.current = true;
    const elapsed = Date.now() - bootStartedAtRef.current;
    const remaining = Math.max(0, 700 - elapsed);
    window.setTimeout(() => {
      setBootExiting(true);
      window.setTimeout(() => {
        setBootVisible(false);
      }, 300);
    }, remaining);
  }, []);

  useEffect(() => {
    const fallbackTimer = window.setTimeout(() => {
      dismissBootSplash();
    }, 6000);
    return () => window.clearTimeout(fallbackTimer);
  }, [dismissBootSplash]);

  useEffect(() => {
    return () => {
      if (saveDismissTimerRef.current !== null) {
        window.clearTimeout(saveDismissTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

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
      const reqId = ++refreshReqIdRef.current;
      setLoading(true);
      setErrorBanner(null);
      try {
        const nextState = await fetchSheetState(targetConfig, targetPerson);
        if (reqId === refreshReqIdRef.current) {
          setState(nextState);
        }
      } catch (err) {
        if (reqId === refreshReqIdRef.current) {
          setErrorBanner(err instanceof Error ? err.message : 'Failed to load sheet state.');
        }
      } finally {
        if (reqId === refreshReqIdRef.current) {
          setLoading(false);
        }
        dismissBootSplash();
      }
    },
    [person, config, dismissBootSplash]
  );

  useEffect(() => {
    refresh(person, config);
  }, [person, config, refresh]);

  const handleChangePerson = (nextPerson: Person) => {
    saveLastPerson(nextPerson);
    setPerson(nextPerson);
    const nextCfg = { ...config, defaultPerson: nextPerson };
    setConfig(nextCfg);
    saveConfig(nextCfg);
    setToast(null);
  };

  const handleSaveConfig = (nextConfig: ConnectionConfig) => {
    const merged: ConnectionConfig = { ...nextConfig, defaultPerson: person };
    setConfig(merged);
    saveConfig(merged);
    setToast(null);
  };

  const handleLogSpending = async (payload: LogSpendingPayload) => {
    setSubmitting(true);
    setErrorBanner(null);
    if (saveDismissTimerRef.current !== null) {
      window.clearTimeout(saveDismissTimerRef.current);
    }
    const totalAmt = (payload.individual ?? 0) + (payload.shared ?? 0);
    const amountLabel = formatMoney(totalAmt, true);
    setSaveOverlay({
      phase: 'saving',
      amountLabel,
      itemLabel: payload.item,
    });
    try {
      const [res] = await Promise.all([
        logSpending(config, payload),
        new Promise<void>((resolve) => window.setTimeout(resolve, 700)),
      ]);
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
      setSaveOverlay({
        phase: 'done',
        amountLabel,
        itemLabel: payload.item,
        savedRow: res.writtenRow,
        sortedByDate: Boolean(res.insertedMidSheet),
      });
      saveDismissTimerRef.current = window.setTimeout(() => {
        setSaveOverlay(null);
      }, 850);
    } catch (err) {
      setSaveOverlay(null);
      throw err;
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
    if (saveDismissTimerRef.current !== null) {
      window.clearTimeout(saveDismissTimerRef.current);
    }
    const amountLabel = formatMoney(payload.addedAmount ?? payload.moneyIn, true);
    setSaveOverlay({
      phase: 'saving',
      amountLabel,
      itemLabel: payload.monthLabel,
      isMoneyIn: true,
    });
    try {
      const [nextState] = await Promise.all([
        updateOverall(config, {
          person: payload.person,
          monthKey: payload.monthKey,
          moneyIn: payload.moneyIn,
        }),
        new Promise<void>((resolve) => window.setTimeout(resolve, 700)),
      ]);
      setState(nextState);
      setToast({
        message: `Saved Money In · ${payload.monthLabel}`,
        detail: payload.addedAmount
          ? `Added ${formatMoney(payload.addedAmount, true)} → Total ${formatMoney(payload.moneyIn, true)}`
          : `Month total set to ${formatMoney(payload.moneyIn, true)}`,
      });
      setSaveOverlay({
        phase: 'done',
        amountLabel,
        itemLabel: payload.monthLabel,
        isMoneyIn: true,
      });
      saveDismissTimerRef.current = window.setTimeout(() => {
        setSaveOverlay(null);
      }, 850);
    } catch (err) {
      setSaveOverlay(null);
      throw err;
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

  const handleRepeatEntry = (entry: SpendingEntry) => {
    setPrefill({
      id: Date.now(),
      item: entry.item,
      category: entry.category,
      individual: entry.individual,
      shared: entry.shared,
    });
    setActiveTab('log');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setToast({
      message: `Loaded "${entry.item || 'entry'}" — tap Add Spending to save`,
    });
  };

  const isWide = activeTab === 'overall';

  const navTabs = [
    { id: 'log' as const, label: 'Log', icon: PlusCircle },
    { id: 'history' as const, label: 'History', icon: Clock },
    { id: 'overall' as const, label: 'Overall', icon: BarChart3 },
  ];

  return (
    <div className="min-h-[100dvh] bg-[#F8F7F4] pb-[calc(6.5rem+env(safe-area-inset-bottom))] text-zinc-900 sm:pb-20">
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

        {/* Focused 3-Tab Switcher (Desktop/Tablet) */}
        <div className="hidden rounded-xl bg-stone-200/60 p-1 sm:inline-flex">
          {navTabs.map((tab) => (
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
              prefill={prefill}
              onSubmit={handleLogSpending}
              onLogMoneyIn={handleLogMoneyIn}
            />
            <RecentLogs
              state={state}
              busyRow={busyRow}
              limit={5}
              onViewAll={() => setActiveTab('history')}
              onRepeatEntry={handleRepeatEntry}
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
              onRepeatEntry={handleRepeatEntry}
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

      {/* Mobile Thumb-Friendly Bottom Tab Bar */}
      <nav
        aria-label="Primary navigation"
        className="fixed right-0 bottom-0 left-0 z-30 border-t border-stone-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden"
      >
        <div className="grid grid-cols-3 px-2 py-1.5">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                  isActive
                    ? 'bg-stone-100 text-zinc-900'
                    : 'text-zinc-400 hover:text-zinc-700'
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Clean Auto-Hiding Toast */}
      {toast && (
        <div className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-zinc-900 px-4 py-3 text-xs text-white shadow-xl sm:bottom-4 sm:left-auto">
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

      <AppLaunchSplash
        visible={bootVisible}
        exiting={bootExiting}
        isLive={config.mode === 'live' && Boolean(config.scriptUrl.trim())}
        person={person}
      />
      <AddSpendingOverlay state={saveOverlay} />
    </div>
  );
}

export default App;
