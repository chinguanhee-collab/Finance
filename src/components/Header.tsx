import { useEffect, useState } from 'react';
import { Download, ExternalLink, RefreshCw, Settings2 } from 'lucide-react';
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

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200/70 bg-[#F8F7F4]/90 backdrop-blur-md">
      <div
        className={`mx-auto flex items-center justify-between gap-3 px-4 py-3.5 transition-all ${
          wide ? 'max-w-4xl' : 'max-w-xl'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <img
            src="./icons/icon-192.png"
            alt="Finance logo"
            className="h-7 w-7 rounded-lg shadow-2xs"
          />
          <h1 className="text-base font-semibold tracking-tight text-zinc-900">Finance</h1>
          <button
            type="button"
            onClick={onOpenSetup}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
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
            {isLive ? 'Live' : 'Demo · Connect'}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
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
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold uppercase tracking-wide transition ${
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

          {installPrompt && (
            <button
              type="button"
              onClick={handleInstall}
              title="Install Finance app"
              aria-label="Install Finance app"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-emerald-700 transition hover:bg-emerald-50"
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
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-white hover:text-zinc-900 disabled:opacity-50"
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
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-white hover:text-zinc-900"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          ) : (
            <button
              type="button"
              onClick={onOpenSetup}
              title="Link Google Sheet"
              aria-label="Link Google Sheet"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white hover:text-zinc-900"
            >
              <ExternalLink className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSetup}
            title="Sheet connection settings"
            aria-label="Sheet connection settings"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-white hover:text-zinc-900"
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
