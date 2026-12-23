import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { translateByKey } from '../i18n';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

const REACT_MISMATCH_RELOAD_KEY = 'opm_react_mismatch_reload_once';
const CHUNK_RELOAD_TS_KEY = 'opm_chunk_reload_ts';
const CHUNK_RELOAD_COOLDOWN_MS = 20_000;

function isStaleReactDispatcherError(error: Error | null | undefined): boolean {
  const msg = String(error?.message || '');
  return (
    /invalid hook call/i.test(msg) ||
    /cannot read properties of null \(reading ['"]?use(?:state|effect|memo|callback|ref|context|reducer|id|layouteffect)['"]?\)/i.test(
      msg
    )
  );
}

function isDynamicChunkLoadError(error: Error | null | undefined): boolean {
  const msg = String(error?.message || '').toLowerCase();
  return (
    msg.includes('dynamically imported module') ||
    msg.includes('loading chunk') ||
    msg.includes('loading css chunk') ||
    msg.includes('importing a module script failed')
  );
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  componentDidMount() {
    if (typeof window !== 'undefined' && !this.state.hasError) {
      try {
        window.sessionStorage.removeItem(REACT_MISMATCH_RELOAD_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || translateByKey('error.unexpected'),
    };
  }

  componentDidCatch(error: Error) {
    if (typeof window === 'undefined') return;
    const isChunk = isDynamicChunkLoadError(error);
    const isReactMismatch = isStaleReactDispatcherError(error);
    if (!isChunk && !isReactMismatch) return;

    try {
      if (isChunk) {
        const lastRaw = window.sessionStorage.getItem(CHUNK_RELOAD_TS_KEY);
        const lastTs = lastRaw ? Number(lastRaw) : 0;
        if (lastTs && Date.now() - lastTs < CHUNK_RELOAD_COOLDOWN_MS) return;
        window.sessionStorage.setItem(CHUNK_RELOAD_TS_KEY, String(Date.now()));
        if (window.__opmHardReload) {
          window.__opmHardReload(false);
        } else {
          window.location.reload();
        }
        return;
      }

      if (window.sessionStorage.getItem(REACT_MISMATCH_RELOAD_KEY) === '1') return;
      window.sessionStorage.setItem(REACT_MISMATCH_RELOAD_KEY, '1');
      window.location.reload();
    } catch {
      // Fall back to visible reload button
    }
  }

  render() {
    if (this.state.hasError) {
      let parsedError = this.state.message;
      try {
        const info = JSON.parse(this.state.message);
        if (info?.error) {
          parsedError = `${info.error} (${info.operationType || 'operation'} on ${info.path || 'database'})`;
        }
      } catch {
        // Plain error string
      }

      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-3xl border border-rose-200 p-6 shadow-lg text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="font-display font-bold text-lg text-slate-900">
              {translateByKey('error.connectionTitle')}
            </h2>
            <p className="text-xs text-slate-600 break-words bg-slate-50 p-3 rounded-xl border border-slate-100">
              {parsedError}
            </p>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.__opmHardReload) {
                  window.__opmHardReload(true);
                } else {
                  window.location.reload();
                }
              }}
              className="w-full min-h-[44px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{translateByKey('common.reloadApp')}</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
