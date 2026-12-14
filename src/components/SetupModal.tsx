import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, ExternalLink, Plug, X } from 'lucide-react';
import { APPS_SCRIPT_CODE } from '../lib/appsScriptSource';
import { pingConnection } from '../lib/api';
import { DEFAULT_SHEETS_HOME_URL } from '../lib/constants';
import { resetDemoDb } from '../lib/demoStore';
import type { ConnectionConfig, PingResult } from '../types';

interface SetupModalProps {
  config: ConnectionConfig;
  onSave: (next: ConnectionConfig) => void;
  onClose: () => void;
}

export function SetupModal({ config, onSave, onClose }: SetupModalProps) {
  const isAlreadyLive = config.mode === 'live' && Boolean(config.scriptUrl.trim());
  const [scriptUrl, setScriptUrl] = useState(config.scriptUrl);
  const [secret, setSecret] = useState(config.secret);
  const [sheetUrl, setSheetUrl] = useState(config.sheetUrl || '');
  const [googlePlacesApiKey, setGooglePlacesApiKey] = useState(config.googlePlacesApiKey || '');
  const [showGuide, setShowGuide] = useState(!isAlreadyLive);
  const [copied, setCopied] = useState(false);
  const [testing, setTesting] = useState(false);
  const [pingResult, setPingResult] = useState<PingResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = APPS_SCRIPT_CODE;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleTest = async () => {
    setTesting(true);
    setPingResult(null);
    setTestError(null);
    try {
      if (!scriptUrl.trim()) throw new Error('Paste your Apps Script Web App URL first.');
      const res = await pingConnection(scriptUrl.trim(), secret);
      setPingResult(res);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Connection failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleConnectLive = () => {
    onSave({
      ...config,
      mode: 'live',
      scriptUrl: scriptUrl.trim(),
      secret,
      sheetUrl: sheetUrl.trim(),
      googlePlacesApiKey: googlePlacesApiKey.trim(),
    });
    onClose();
  };

  const handleUseDemo = () => {
    onSave({
      ...config,
      mode: 'demo',
      sheetUrl: sheetUrl.trim(),
      googlePlacesApiKey: googlePlacesApiKey.trim(),
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-x-hidden overflow-y-auto rounded-2xl border border-stone-200 bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-stone-100 bg-white px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-emerald-400">
              <Plug className="h-4 w-4" />
            </div>
            <div>
              <h2 id="setup-modal-title" className="text-base font-semibold text-zinc-900">
                Connect Your Finance Google Sheet
              </h2>
              <p className="text-xs text-zinc-500">
                2-minute Google Apps Script Web App bridge — zero Google Cloud setup.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-stone-100 hover:text-zinc-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6 text-xs text-zinc-700">
          {isAlreadyLive && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
              <div className="flex items-center gap-2 font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Connected to Google Sheets</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied Code.gs!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Code.gs
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGuide((v) => !v)}
                  className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50"
                >
                  {showGuide ? 'Hide setup guide' : 'Show setup guide'}
                </button>
              </div>
            </div>
          )}

          {showGuide && (
            <>
              {/* Step 1 */}
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-zinc-900">
                    1. Open your Finance Sheet &amp; add the Apps Script bridge
                  </div>
                  <a
                    href={sheetUrl.trim() || DEFAULT_SHEETS_HOME_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                  >
                    Open Google Sheets <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <ol className="mt-2 list-inside list-decimal space-y-1 text-zinc-600">
                  <li>
                    In Google Sheets, click <strong>Extensions → Apps Script</strong>.
                  </li>
                  <li>
                    Replace everything in <code className="font-mono-num">Code.gs</code> with the
                    script below, and set <code className="font-mono-num">API_SECRET</code> at line 22
                    to a PIN you choose.
                  </li>
                </ol>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied Code.gs!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Code.gs
                      </>
                    )}
                  </button>
                  <span className="text-[11px] text-zinc-500">
                    Also saved at <code className="font-mono-num">apps-script/Code.gs</code>
                  </span>
                </div>
              </div>

              {/* Step 2 */}
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
                <div className="font-semibold text-zinc-900">2. Deploy as Web App</div>
                <ol className="mt-2 list-inside list-decimal space-y-1 text-zinc-600">
                  <li>
                    Click <strong>Deploy → New deployment</strong> → select type{' '}
                    <strong>Web app</strong>.
                  </li>
                  <li>
                    Set <strong>Execute as</strong>: <code className="font-mono-num">Me</code>, and{' '}
                    <strong>Who has access</strong>: <code className="font-mono-num">Anyone</code>{' '}
                    (protected by your secret PIN).
                  </li>
                  <li>
                    Click <strong>Deploy</strong>, authorize spreadsheet access, and copy the{' '}
                    <strong>Web app URL</strong> (<code className="font-mono-num break-all">https://script.google.com/macros/s/.../exec</code>).
                  </li>
                </ol>
              </div>
            </>
          )}

          {/* Step 3 */}
          <div className="space-y-3">
            <div className="font-semibold text-zinc-900">
              {isAlreadyLive ? 'Connection & Settings' : '3. Paste URL & PIN, then test'}
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-600">
                Apps Script Web App URL
              </label>
              <input
                type="url"
                value={scriptUrl}
                onChange={(e) => setScriptUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="font-mono-num min-h-[42px] w-full rounded-xl border border-stone-200 bg-stone-50/60 px-3 py-2 text-base text-zinc-900 focus:border-zinc-900 focus:bg-white focus:outline-none sm:min-h-0 sm:text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-zinc-600">
                Secret PIN (matches <code className="font-mono-num">API_SECRET</code> in Code.gs)
              </label>
              <input
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="Your PIN"
                className="font-mono-num min-h-[42px] w-full rounded-xl border border-stone-200 bg-stone-50/60 px-3 py-2 text-base text-zinc-900 focus:border-zinc-900 focus:bg-white focus:outline-none sm:min-h-0 sm:text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-zinc-600">
                Google Sheet URL (optional shortcut for header icon)
              </label>
              <input
                type="url"
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="font-mono-num min-h-[42px] w-full rounded-xl border border-stone-200 bg-stone-50/60 px-3 py-2 text-base text-zinc-900 focus:border-zinc-900 focus:bg-white focus:outline-none sm:min-h-0 sm:text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-zinc-600">
                Google Places API Key (optional — for Google Maps <code className="font-mono-num">@</code> shop search)
              </label>
              <input
                type="password"
                value={googlePlacesApiKey}
                onChange={(e) => setGooglePlacesApiKey(e.target.value)}
                placeholder="AIza... (optional — built-in nearby search works without a key)"
                className="font-mono-num min-h-[42px] w-full rounded-xl border border-stone-200 bg-stone-50/60 px-3 py-2 text-base text-zinc-900 focus:border-zinc-900 focus:bg-white focus:outline-none sm:min-h-0 sm:text-xs"
              />
              <p className="mt-1 text-[11px] text-zinc-500">
                Leave blank to use built-in free nearby search. Add a Google Cloud key with Places API (New) enabled for official Google Maps results. Saved only in this browser.
              </p>
            </div>

            {testError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
                {testError}
              </div>
            )}

            {pingResult && (
              <div
                className={`rounded-xl border p-3 text-xs ${
                  pingResult.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>
                    Connected to &quot;{pingResult.spreadsheetName}&quot;
                  </span>
                </div>
                {pingResult.missingSheets && pingResult.missingSheets.length > 0 ? (
                  <p className="mt-1 text-rose-700">
                    Missing tabs: {pingResult.missingSheets.join(', ')}
                  </p>
                ) : (
                  <p className="mt-1 text-emerald-800">
                    Verified all 4 tabs: Spendings (gh) (60%), Spendings (yz) (60%), Overall (gh),
                    Overall (yz).
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleUseDemo}
                className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-stone-50"
              >
                Use Demo Mode
              </button>
              <button
                type="button"
                onClick={() => {
                  resetDemoDb();
                  handleUseDemo();
                }}
                className="rounded-xl px-2.5 py-2 text-xs text-zinc-500 hover:text-zinc-800"
              >
                Reset Demo Data
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={testing}
                onClick={handleTest}
                className="rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-stone-50 disabled:opacity-50"
              >
                {testing ? 'Testing...' : 'Test Connection'}
              </button>
              <button
                type="button"
                disabled={!scriptUrl.trim()}
                onClick={handleConnectLive}
                className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                Save &amp; Connect Live
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
