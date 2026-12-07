import { useEffect, useState } from 'react';
import { Download, ExternalLink, RefreshCw, Settings2 } from 'lucide-react';
import { InstallModal } from './InstallModal';
import type { ConnectionConfig, Person } from '../types';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface HeaderProps {
  person: Person;
  onChangePerson: (person: Person) => void;
  config: ConnectionConfig;
  loading: boolean;
  wide?: boolean;
  onRefresh: () => void;
  onOpenSetup: () => void;
}

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    nav.standalone === true
  );
}

export function Header({
  person,
  onChangePerson,
  config,
  loading,
  wide = false,
  onRefresh,
  onOpenSetup,
}: HeaderProps) {
  const isLive = config.mode === 'live' && Boolean(config.scriptUrl.trim());
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [standalone, setStandalone] = useState<boolean>(() => isRunningStandalone());
  const [installModalOpen, setInstallModalOpen] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(display-mode: standalone)');
    const updateStandalone = () => setStandalone(isRunningStandalone());
    mq.addEventListener?.('change', updateStandalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setStandalone(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      mq.removeEventListener?.('change', updateStandalone);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstallPrompt = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-stone-200/70 bg-[#F8F7F4]/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div
          className={`mx-auto flex items-center justify-between gap-2 px-3 py-3 transition-all sm:gap-3 sm:px-4 sm:py-3.5 ${
            wide ? 'max-w-4xl' : 'max-w-xl'
          }`}
        >
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <img
              src="./icons/icon-192.png"
              alt="Finance logo"
              className="h-6.5 w-6.5 shrink-0 rounded-lg shadow-2xs sm:h-7 sm:w-7"
            />
            <h1 className="shrink-0 text-sm font-semibold tracking-tight text-zinc-900 sm:text-base">
              Finance
            </h1>
            <button
              type="button"
              onClick={onOpenSetup}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium transition sm:gap-1.5 sm:px-2.5 sm:text-[11px] ${
                isLive
                  ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : 'bg-amber-100/70 text-amber-800 hover:bg-amber-100'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isLive ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {isLive ? (
                'Live'
              ) : (
                <>
                  <span className="sm:hidden">Demo</span>
                  <span className="hidden sm:inline">Demo · Connect</span>
                </>
              )}
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
            {/* Profile Switcher */}
            <div
              className="inline-flex rounded-xl border border-stone-200/90 bg-white p-0.5"
              role="group"
              aria-label="Select profile"
            >
              {(['gh', 'yz'] as const).map((p) => {
                const active = person === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onChangePerson(p)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold uppercase tracking-wide transition sm:px-2.5 sm:text-xs ${
                      active
                        ? 'bg-zinc-900 text-white'
                        : 'text-zinc-500 hover:text-zinc-900'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>

            {!standalone && (
              <button
                type="button"
                onClick={installPrompt ? handleInstallPrompt : () => setInstallModalOpen(true)}
                title="Install Finance app"
                aria-label="Install Finance app"
                className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-xl text-emerald-700 transition hover:bg-emerald-50 sm:h-9 sm:w-9"
              >
                <Download className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              title="Sync from sheet"
              aria-label="Sync from sheet"
              className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-white hover:text-zinc-900 disabled:opacity-50 sm:h-9 sm:w-9"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            {config.sheetUrl?.trim() ? (
              <a
                href={config.sheetUrl.trim()}
                target="_blank"
                rel="noreferrer"
                title="Open Google Sheet"
                aria-label="Open Google Sheet"
                className="hidden h-9 w-9 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-white hover:text-zinc-900 sm:inline-flex"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            ) : (
              <button
                type="button"
                onClick={onOpenSetup}
                title="Link Google Sheet"
                aria-label="Link Google Sheet"
                className="hidden h-9 w-9 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white hover:text-zinc-900 sm:inline-flex"
              >
                <ExternalLink className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSetup}
              title="Sheet connection settings"
              aria-label="Sheet connection settings"
              className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-white hover:text-zinc-900 sm:h-9 sm:w-9"
            >
              <Settings2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {installModalOpen && (
        <InstallModal
          canPromptInstall={Boolean(installPrompt)}
          onPromptInstall={handleInstallPrompt}
          onClose={() => setInstallModalOpen(false)}
        />
      )}
    </>
  );
}
