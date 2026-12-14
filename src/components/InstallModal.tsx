import { useEffect } from 'react';
import { Download, MoreVertical, PlusSquare, Share, Smartphone, X } from 'lucide-react';

interface InstallModalProps {
  canPromptInstall: boolean;
  onPromptInstall: () => Promise<void>;
  onClose: () => void;
}

export function InstallModal({
  canPromptInstall,
  onPromptInstall,
  onClose,
}: InstallModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isIosNonSafari = isIos && /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  const isAndroid = /Android/i.test(ua);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <img
              src="./icons/icon-192.png"
              alt="Finance icon"
              className="h-8 w-8 rounded-lg shadow-2xs"
            />
            <div>
              <h2 id="install-modal-title" className="text-sm font-semibold text-zinc-900">
                Install Finance App
              </h2>
              <p className="text-[11px] text-zinc-500">
                Add to your home screen for full-screen quick logging
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install guide"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-stone-100 hover:text-zinc-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs text-zinc-700">
          {canPromptInstall && (
            <button
              type="button"
              onClick={async () => {
                await onPromptInstall();
                onClose();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-xs font-semibold text-white transition hover:bg-emerald-800"
            >
              <Download className="h-4 w-4" />
              Install Now
            </button>
          )}

          {/* iPhone / iPad */}
          <div
            className={`rounded-xl border p-4 ${
              isIos ? 'border-emerald-200 bg-emerald-50/50' : 'border-stone-200 bg-stone-50/70'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold text-zinc-900">
              <Smartphone className="h-4 w-4 text-emerald-700" />
              <span>iPhone &amp; iPad (Safari)</span>
            </div>
            {isIosNonSafari && (
              <p className="mt-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
                Open this page in <strong>Safari</strong> first — iOS only installs home-screen web apps from Safari.
              </p>
            )}
            <ol className="mt-2 space-y-1.5 text-zinc-600">
              <li className="flex items-center gap-2">
                <span className="font-semibold text-zinc-900">1.</span>
                <span>
                  Tap the <Share className="mx-0.5 inline h-3.5 w-3.5 text-zinc-700" />{' '}
                  <strong>Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="font-semibold text-zinc-900">2.</span>
                <span>
                  Scroll down and tap <PlusSquare className="mx-0.5 inline h-3.5 w-3.5 text-zinc-700" />{' '}
                  <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="font-semibold text-zinc-900">3.</span>
                <span>
                  Tap <strong>Add</strong> — it launches with the Emerald Wallet icon.
                </span>
              </li>
            </ol>
          </div>

          {/* Android */}
          <div
            className={`rounded-xl border p-4 ${
              isAndroid ? 'border-emerald-200 bg-emerald-50/50' : 'border-stone-200 bg-stone-50/70'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold text-zinc-900">
              <Smartphone className="h-4 w-4 text-emerald-700" />
              <span>Android (Chrome / Edge)</span>
            </div>
            <ol className="mt-2 space-y-1.5 text-zinc-600">
              <li>
                <span className="font-semibold text-zinc-900">1.</span> Tap the{' '}
                <MoreVertical className="mx-0.5 inline h-3.5 w-3.5 text-zinc-700" />{' '}
                <strong>menu</strong> in the top-right corner of Chrome.
              </li>
              <li>
                <span className="font-semibold text-zinc-900">2.</span> Tap{' '}
                <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </li>
              <li>
                <span className="font-semibold text-zinc-900">3.</span> Confirm{' '}
                <strong>Install</strong>.
              </li>
            </ol>
          </div>

          {/* Desktop */}
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
            <div className="font-semibold text-zinc-900">Desktop (Chrome / Edge)</div>
            <p className="mt-1 text-zinc-600">
              Click the <strong>Install</strong> icon on the right side of your browser&apos;s address bar.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
