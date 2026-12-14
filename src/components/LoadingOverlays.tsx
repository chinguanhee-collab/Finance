import { ArrowRight, Check } from 'lucide-react';

export interface SaveOverlayState {
  phase: 'saving' | 'done';
  amountLabel: string;
  itemLabel: string;
  savedRow?: number | null;
  sortedByDate?: boolean;
  isMoneyIn?: boolean;
}

export interface ProfileSwitchState {
  from: 'gh' | 'yz';
  to: 'gh' | 'yz';
  exiting: boolean;
}

/**
 * Crisp vector version of the Finance Emerald Wallet icon.
 */
export function EmeraldWalletMark({ className = 'h-16 w-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <rect x="6" y="6" width="108" height="108" rx="28" fill="#064E3B" />
      <path
        d="M38 42 L79 27 C82.5 25.8 86 27.6 87.2 31 L91 41 L42 46 Z"
        fill="#34D399"
      />
      <path d="M51 44 L86 32 L88 37 L53 49 Z" fill="#064E3B" opacity="0.72" />
      <rect x="25" y="42" width="70" height="50" rx="11" fill="#F8F7F4" />
      <rect x="89" y="59" width="9" height="16" rx="4" fill="#F8F7F4" />
      <circle cx="80" cy="67" r="4.5" fill="#34D399" />
    </svg>
  );
}

/**
 * A2 — Dark Emerald Vault launch splash shown while initial sheet data loads.
 */
export function AppLaunchSplash({
  visible,
  exiting,
  isLive,
  person,
}: {
  visible: boolean;
  exiting: boolean;
  isLive: boolean;
  person?: 'gh' | 'yz';
}) {
  if (!visible) return null;

  const label = person ? person.toUpperCase() : null;
  const statusText = isLive
    ? label
      ? `Syncing ${label}'s Google Sheet...`
      : 'Syncing your Google Sheet...'
    : label
      ? `Loading ${label}...`
      : 'Loading Finance...';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Finance app"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#064E3B] px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white transition-opacity duration-300 ${
        exiting ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div className="fl-breathe rounded-[22px] ring-1 ring-white/15">
        <EmeraldWalletMark className="h-20 w-20 drop-shadow-md" />
      </div>
      <div className="mt-4 text-xl font-bold tracking-tight text-white">Finance</div>
      <div className="mt-3 flex h-5 items-end gap-1.5" aria-hidden="true">
        <span className="fl-eq-1 block h-4 w-1.5 rounded-full bg-[#34D399]" />
        <span className="fl-eq-2 block h-5 w-1.5 rounded-full bg-[#34D399]" />
        <span className="fl-eq-3 block h-4 w-1.5 rounded-full bg-[#34D399]" />
      </div>
      <div className="mt-2.5 text-xs font-medium text-emerald-100/80">{statusText}</div>
    </div>
  );
}

/**
 * B2 — Coin Drop into Wallet overlay shown while saving an entry or Money In.
 */
export function AddSpendingOverlay({ state }: { state: SaveOverlayState | null }) {
  if (!state) return null;

  const isDone = state.phase === 'done';

  let subtitle = `${state.amountLabel}${state.itemLabel ? ` · ${state.itemLabel}` : ''}`;
  if (isDone) {
    if (state.savedRow) {
      subtitle = state.sortedByDate
        ? `Row ${state.savedRow} · sorted by date`
        : `Row ${state.savedRow} updated`;
    } else {
      subtitle = state.itemLabel || 'Synced to Google Sheet';
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#064E3B]/25 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-[260px] rounded-3xl border border-stone-200/90 bg-white px-6 py-5 text-center shadow-2xl">
        {isDone ? (
          <>
            <div className="fl-check-pop mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#064E3B] text-[#34D399] shadow-sm">
              <Check className="h-7 w-7 stroke-[2.75]" />
            </div>
            <div className="mt-3 text-sm font-bold text-zinc-900">
              {state.isMoneyIn ? 'Money In Saved!' : 'Added to Wallet!'}
            </div>
            <div className="mt-0.5 truncate text-xs font-medium text-emerald-700">{subtitle}</div>
          </>
        ) : (
          <>
            <div className="relative mx-auto flex h-20 w-24 items-end justify-center pt-6">
              <div className="fl-coin-drop font-mono-num absolute top-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#064E3B] bg-[#34D399] text-sm font-bold text-[#064E3B] shadow-xs">
                $
              </div>
              <span className="fl-sparkle absolute top-3.5 left-3 h-2 w-2 rounded-full bg-[#34D399]" />
              <span className="fl-sparkle absolute top-2.5 right-3 h-2 w-2 rounded-full bg-amber-400" />
              <EmeraldWalletMark className="fl-wallet-bounce h-14 w-14" />
            </div>
            <div className="mt-2 text-sm font-bold text-zinc-900">
              {state.isMoneyIn ? 'Saving Money In...' : 'Logging spending...'}
            </div>
            <div className="mt-0.5 truncate text-xs font-medium text-zinc-500">{subtitle}</div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Dark Emerald transition overlay shown when switching between GH and YZ profiles.
 */
export function ProfileSwitchOverlay({
  state,
  isLive,
}: {
  state: ProfileSwitchState | null;
  isLive: boolean;
}) {
  if (!state) return null;

  const fromLabel = state.from.toUpperCase();
  const toLabel = state.to.toUpperCase();

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Switching profile to ${toLabel}`}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#064E3B]/30 p-4 backdrop-blur-[2px] transition-opacity duration-200 ${
        state.exiting ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div className="fl-spring-pop w-full max-w-[260px] rounded-3xl bg-[#064E3B] px-6 py-5 text-center text-white shadow-2xl ring-1 ring-white/15">
        <div className="flex items-center justify-center gap-2.5">
          <span className="flex h-10 w-12 items-center justify-center rounded-xl bg-white/10 text-xs font-bold tracking-wider text-emerald-100/75">
            {fromLabel}
          </span>
          <ArrowRight className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
          <span
            key={toLabel}
            className="fl-check-pop flex h-10 w-12 items-center justify-center rounded-xl bg-[#34D399] text-xs font-bold tracking-wider text-[#064E3B] shadow-sm"
          >
            {toLabel}
          </span>
        </div>

        <div className="mt-3.5 flex h-4 items-end justify-center gap-1.5" aria-hidden="true">
          <span className="fl-eq-1 block h-3.5 w-1.5 rounded-full bg-[#34D399]" />
          <span className="fl-eq-2 block h-4 w-1.5 rounded-full bg-[#34D399]" />
          <span className="fl-eq-3 block h-3.5 w-1.5 rounded-full bg-[#34D399]" />
        </div>

        <div className="mt-3 text-sm font-bold tracking-tight text-white">
          Switching to {toLabel}
        </div>
        <div className="mt-0.5 text-xs font-medium text-emerald-100/80">
          {isLive ? `Loading Spendings (${state.to})...` : `Opening ${toLabel}'s wallet...`}
        </div>
      </div>
    </div>
  );
}
