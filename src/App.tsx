import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, PlusCircle, RotateCcw, X } from 'lucide-react';
import { CycleStats } from './components/CycleStats';
import { Header } from './components/Header';
import {
  AddSpendingOverlay,
  AppLaunchSplash,
  ProfileSwitchOverlay,
  type ProfileSwitchState,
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
  const [profileSwitch, setProfileSwitch] = useState<ProfileSwitchState | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );

  const bootStartedAtRef = useRef<number>(Date.now());
  const bootFinishedRef = useRef<boolean>(false);
  const bootFadeTimerRef = useRef<number | null>(null);
  const bootHideTimerRef = useRef<number | null>(null);
  const saveDismissTimerRef = useRef<number | null>(null);
  const switchStartedAtRef = useRef<number>(0);
  const switchDelayTimerRef = useRef<number | null>(null);
  const switchHideTimerRef = useRef<number | null>(null);
  const switchFallbackTimerRef = useRef<number | null>(null);
  const refreshReqIdRef = useRef<number>(0);

  const clearSwitchTimers = useCallback(() => {
    if (switchDelayTimerRef.current !== null) {
      window.clearTimeout(switchDelayTimerRef.current);
      switchDelayTimerRef.current = null;
    }
    if (switchHideTimerRef.current !== null) {
      window.clearTimeout(switchHideTimerRef.current);
      switchHideTimerRef.current = null;
    }
    if (switchFallbackTimerRef.current !== null) {
      window.clearTimeout(switchFallbackTimerRef.current);
      switchFallbackTimerRef.current = null;
    }
  }, []);

  const finishProfileSwitch = useCallback(() => {
    if (switchStartedAtRef.current === 0) return;
    const elapsed = Date.now() - switchStartedAtRef.current;
    switchStartedAtRef.current = 0;
    const remaining = Math.max(0, 520 - elapsed);
    if (switchFallbackTimerRef.current !== null) {
      window.clearTimeout(switchFallbackTimerRef.current);
      switchFallbackTimerRef.current = null;
    }
    switchDelayTimerRef.current = window.setTimeout(() => {
      switchDelayTimerRef.current = null;
      setProfileSwitch((prev) => (prev ? { ...prev, exiting: true } : null));
      switchHideTimerRef.current = window.setTimeout(() => {
        switchHideTimerRef.current = null;
        setProfileSwitch(null);
      }, 220);
    }, remaining);
  }, []);

  useEffect(() => {
    saveLastPerson(person);
  }, [person]);

  const dismissBootSplash = useCallback(() => {
    if (bootFinishedRef.current) return;
    bootFinishedRef.current = true;
    const elapsed = Date.now() - bootStartedAtRef.current;
    const remaining = Math.max(0, 700 - elapsed);
    bootFadeTimerRef.current = window.setTimeout(() => {
      setBootExiting(true);
      bootHideTimerRef.current = window.setTimeout(() => {
        setBootVisible(false);
      }, 300);
    }, remaining);
  }, []);

  useEffect(() => {
    const fallbackTimer = window.setTimeout(() => {
      dismissBootSplash();
    }, 6000);
    return () => {
      window.clearTimeout(fallbackTimer);
    };
  }, [dismissBootSplash]);

  useEffect(() => {
    return () => {
      if (bootFadeTimerRef.current !== null) {
        window.clearTimeout(bootFadeTimerRef.current);
      }
      if (bootHideTimerRef.current !== null) {
        window.clearTimeout(bootHideTimerRef.current);
      }
      if (saveDismissTimerRef.current !== null) {
        window.clearTimeout(saveDismissTimerRef.current);
      }
      clearSwitchTimers();
    };
  }, [clearSwitchTimers]);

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
          finishProfileSwitch();
        }
        dismissBootSplash();
      }
    },
    [person, config, dismissBootSplash, finishProfileSwitch]
  );

  useEffect(() => {
    refresh(person, config);
  }, [person, config, refresh]);

  const handleChangePerson = (nextPerson: Person) => {
    if (nextPerson === person) return;
    clearSwitchTimers();
    switchStartedAtRef.current = Date.now();
    setProfileSwitch({ from: person, to: nextPerson, exiting: false });
    switchFallbackTimerRef.current = window.setTimeout(() => {
      switchStartedAtRef.current = 0;
      setProfileSwitch(null);
    }, 8000);

    saveLastPerson(nextPerson);
    setPerson(nextPerson);
    setPrefill(null);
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

  const handleUpdateEntry = async (payload: UpdateEntryPayload): Promise<boolean> => {
    setBusyRow(payload.row);
    setErrorBanner(null);
    try {
      const nextState = await updateEntry(config, payload);
      setState(nextState);
      setToast({ message: `Updated Row ${payload.row}` });
      return true;
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update row.');
      return false;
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

  const handleUpdateOverall = async (payload: UpdateOverallPayload): Promise<boolean> => {
    setSubmitting(true);
    setErrorBanner(null);
    try {
      const nextState = await updateOverall(config, payload);
      setState(nextState);
      return true;
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update Overall sheet.');
      return false;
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
  const activeTabIdx = Math.max(
    0,
    navTabs.findIndex((t) => t.id === activeTab)
  );

  return (
    <div className="min-h-[100dvh] bg-[#F8F7F4] pb-[calc(6.5rem+env(safe-area-inset-bottom))] text-zinc-900">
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

        {activeTab === 'log' && (
          <div key={`log-${person}`} className="space-y-4">
            <div className="fl-cascade-1">
              <CycleStats state={state} variant="compact" />
            </div>
            <div className="fl-cascade-2">
              <QuickLogForm
                state={state}
                submitting={submitting}
                switchingProfile={state.person !== person}
                googlePlacesApiKey={config.googlePlacesApiKey}
                prefill={prefill}
                onPrefillConsumed={() => setPrefill(null)}
                onSubmit={handleLogSpending}
                onLogMoneyIn={handleLogMoneyIn}
              />
            </div>
            <div className="fl-cascade-3">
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
          </div>
        )}

        {activeTab === 'history' && (
          <div key={`history-${person}`} className="space-y-4">
            <div className="fl-cascade-1">
              <CycleStats state={state} variant="breakdown" />
            </div>
            <div className="fl-cascade-2">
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
          </div>
        )}

        {activeTab === 'overall' && (
          <div key={`overall-${person}`} className="fl-spring-pop">
            <OverallPanel
              state={state}
              submitting={submitting}
              onUpdateOverall={handleUpdateOverall}
            />
          </div>
        )}
      </main>

      {/* Floating P2 Dark Emerald Pill Task Bar */}
      <nav
        aria-label="Primary navigation"
        className="pointer-events-none fixed right-0 bottom-[calc(0.85rem+env(safe-area-inset-bottom))] left-0 z-30 px-4"
      >
        <div className="pointer-events-auto relative mx-auto grid max-w-[340px] grid-cols-3 rounded-full bg-[#064E3B] p-1.5 shadow-[0_14px_34px_-8px_rgba(6,78,59,0.55)] ring-1 ring-white/15 backdrop-blur-md">
          <div
            aria-hidden="true"
            className="fl-spring-glide pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 w-[calc((100%-12px)/3)] rounded-full bg-white/15 ring-1 ring-[#34D399]/40"
            style={{ transform: `translateX(${activeTabIdx * 100}%)` }}
          />
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={`fl-tactile relative z-10 flex min-h-[42px] items-center justify-center gap-1.5 rounded-full px-2 py-2 text-xs font-semibold transition-colors duration-200 ${
                  isActive ? 'text-white' : 'text-emerald-100/70 hover:text-white'
                }`}
              >
                <span
                  key={`${tab.id}-${isActive ? 'active' : 'idle'}`}
                  className={isActive ? 'fl-icon-pop text-[#34D399]' : ''}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Clean Auto-Hiding Toast */}
      {toast && (
        <div className="fl-toast-in fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-zinc-900 px-4 py-3 text-xs text-white shadow-xl">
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
                disabled={busyRow !== null}
                onClick={() => {
                  const rowToUndo = toast.undoRow!;
                  setToast(null);
                  void handleDeleteLastEntry(rowToUndo);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 font-semibold text-white hover:bg-white/25 disabled:opacity-50"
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
      <ProfileSwitchOverlay
        state={profileSwitch}
        isLive={config.mode === 'live' && Boolean(config.scriptUrl.trim())}
      />
      <AddSpendingOverlay state={saveOverlay} />
    </div>
  );
}

export default App;
