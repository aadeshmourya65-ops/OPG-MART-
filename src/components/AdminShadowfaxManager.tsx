import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import {
  checkAdminShadowfaxServiceability,
  fetchAdminShadowfaxBookings,
  fetchAdminShadowfaxStatus,
  testAdminShadowfaxConnection,
  updateAdminShadowfaxConfig,
} from '../services/shadowfaxApiService';
import type {
  ShadowfaxBookingRecord,
  ShadowfaxEnvironment,
  ShadowfaxStatusOverview,
} from '../types/opm';

interface AdminShadowfaxManagerProps {
  isHi: boolean;
}

export const AdminShadowfaxManager: React.FC<AdminShadowfaxManagerProps> = ({ isHi }) => {
  const [status, setStatus] = useState<ShadowfaxStatusOverview | null>(null);
  const [bookings, setBookings] = useState<ShadowfaxBookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingEnv, setSavingEnv] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<{ ok: boolean; message: string; checkedAt: string } | null>(null);

  const [pickupPin, setPickupPin] = useState('243001');
  const [dropPin, setDropPin] = useState('243001');
  const [checkingSvc, setCheckingSvc] = useState(false);
  const [svcResult, setSvcResult] = useState<{ ok: boolean; message: string; quotedCharge?: number } | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [prodConfirmChecked, setProdConfirmChecked] = useState(false);
  const [envBlockers, setEnvBlockers] = useState<string[]>([]);
  const [testTargetEnv, setTestTargetEnv] = useState<'staging' | 'production'>('staging');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, b] = await Promise.all([
        fetchAdminShadowfaxStatus(),
        fetchAdminShadowfaxBookings(),
      ]);
      setStatus(s);
      setBookings(b);
      setTestTargetEnv(s.activeEnvironment === 'production' ? 'production' : 'staging');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Shadowfax panel.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const computeLocalProdBlockers = (s: ShadowfaxStatusOverview | null): string[] => {
    if (!s) return ['Shadowfax backend status has not loaded yet.'];
    const list: string[] = [];
    if (s.productionReadiness && s.productionReadiness.blockers.length > 0) {
      list.push(...s.productionReadiness.blockers);
    } else {
      if (!s.productionTokenConfigured) {
        list.push('SHADOWFAX_PROD_API_TOKEN is missing on the backend server.');
      }
      if (!s.configuredPaths.serviceability) {
        list.push('SHADOWFAX_SERVICEABILITY_PATH is missing on the backend server.');
      }
      if (!s.configuredPaths.createOrder) {
        list.push('SHADOWFAX_CREATE_ORDER_PATH is missing on the backend server.');
      }
    }
    if (!prodConfirmChecked) {
      list.push(
        isHi
          ? 'प्रोडक्शन और बरेली सेवा मंज़ूरी चेकबॉक्स पर टिक करें।'
          : 'Check the Production & Bareilly approval confirmation box before activating Live mode.'
      );
    }
    return list;
  };

  const handleSwitchEnv = async (nextEnv: ShadowfaxEnvironment) => {
    setError(null);
    setEnvBlockers([]);
    if (nextEnv === 'production') {
      const blockers = computeLocalProdBlockers(status);
      if (blockers.length > 0) {
        setEnvBlockers(blockers);
        setError(
          isHi
            ? 'प्रोडक्शन (Live Riders) चालू नहीं किया जा सका। नीचे दिए गए कारण ठीक करें — तब तक स्वयं डिलीवरी सुरक्षित रूप से चालू रहेगी।'
            : 'Cannot activate Production (Live Riders) yet. Fix the blocker(s) listed below — Self Delivery remains active as fallback.'
        );
        return;
      }
    }
    setSavingEnv(true);
    try {
      const updated = await updateAdminShadowfaxConfig({
        activeEnvironment: nextEnv,
        bareillyPilotApproved: nextEnv === 'production' ? true : status?.bareillyPilotApproved,
        confirmProduction: nextEnv === 'production' ? prodConfirmChecked : undefined,
      });
      setStatus(updated);
      setConnResult(null);
      setEnvBlockers([]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update environment.';
      setError(msg);
      if (nextEnv === 'production') {
        setEnvBlockers([msg]);
      }
    } finally {
      setSavingEnv(false);
    }
  };

  const handleTestConnection = async () => {
    if (!status) return;
    setTestingConn(true);
    setError(null);
    try {
      const res = await testAdminShadowfaxConnection(testTargetEnv);
      setConnResult({ ok: res.ok, message: res.message, checkedAt: res.checkedAt });
      const refreshed = await fetchAdminShadowfaxStatus();
      setStatus(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setTestingConn(false);
    }
  };

  const handleCheckBareillyServiceability = async () => {
    setCheckingSvc(true);
    setSvcResult(null);
    try {
      const env = status?.activeEnvironment === 'production' ? 'production' : 'staging';
      const res = await checkAdminShadowfaxServiceability({
        pickupPincode: pickupPin.trim(),
        dropPincode: dropPin.trim(),
        environment: env,
      });
      setSvcResult({
        ok: Boolean(res.ok && res.serviceable !== false),
        message: res.message,
        quotedCharge: res.quotedCharge,
      });
    } catch (err) {
      setSvcResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Serviceability check failed.',
      });
    } finally {
      setCheckingSvc(false);
    }
  };

  const handleCopyWebhook = async () => {
    if (!status?.webhookUrl) return;
    try {
      await navigator.clipboard.writeText(status.webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      // Ignore clipboard denials
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#EAF3FF] text-[#1565C0] flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                {isHi ? 'शैडोफैक्स डिलीवरी एकीकरण सेटिंग्स' : 'Shadowfax Integration Settings'}
              </h2>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'बरेली पायलट लॉन्च (सुरक्षित बैकएंड प्रॉक्सी — टोकन केवल सर्वर पर सुरक्षित)'
                  : 'Bareilly Pilot Launch (Backend-only proxy — tokens never exposed to frontend)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAll()}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer self-start"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isHi ? 'रीफ्रेश' : 'Refresh'}</span>
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {loading && !status ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#1565C0]" />
            <span>{isHi ? 'शैडोफैक्स स्थिति लोड हो रही है...' : 'Loading Shadowfax status...'}</span>
          </div>
        ) : status ? (
          <div className="space-y-4">
            {/* Environment Selector */}
            <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900">
                  {isHi ? 'सक्रिय वातावरण (Environment)' : 'Active Environment'}
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold uppercase ${
                    status.activeEnvironment === 'production'
                      ? 'bg-emerald-100 text-emerald-800'
                      : status.activeEnvironment === 'staging'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {status.activeEnvironment}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {(['disabled', 'staging', 'production'] as const).map((env) => {
                  const isActive = status.activeEnvironment === env;
                  const isProdBlocked =
                    env === 'production' &&
                    !isActive &&
                    (!status.productionTokenConfigured ||
                      (status.productionReadiness && !status.productionReadiness.ready) ||
                      !prodConfirmChecked);
                  return (
                    <button
                      key={env}
                      type="button"
                      disabled={savingEnv || isActive}
                      onClick={() => void handleSwitchEnv(env)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-60 disabled:cursor-default transition-colors ${
                        isActive
                          ? 'bg-[#1565C0] text-white'
                          : env === 'production'
                            ? isProdBlocked
                              ? 'bg-white border border-amber-300 text-amber-800 hover:bg-amber-50'
                              : 'bg-white border border-emerald-400 text-emerald-800 hover:bg-emerald-50'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {env === 'disabled'
                        ? isHi
                          ? 'निष्क्रिय (केवल स्वयं डिलीवरी)'
                          : 'Disabled (Self Delivery Only)'
                        : env === 'staging'
                          ? isHi
                            ? 'स्टेजिंग (टेस्ट मोड)'
                            : 'Staging (Test Mode)'
                          : isHi
                            ? 'प्रोडक्शन (लाइव राइडर्स)'
                            : 'Production (Live Riders)'}
                    </button>
                  );
                })}
              </div>

              <label className="flex items-start gap-2 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prodConfirmChecked}
                  onChange={(e) => {
                    setProdConfirmChecked(e.target.checked);
                    if (e.target.checked) setEnvBlockers([]);
                  }}
                  className="mt-0.5"
                />
                <span>
                  {isHi
                    ? 'मैं पुष्टि करता हूँ कि शैडोफैक्स ने OPM MART के लिए Production API और बरेली सेवा को मंज़ूरी दे दी है।'
                    : 'I confirm Shadowfax has approved Production API access and Bareilly hyperlocal serviceability for OPM MART.'}
                </span>
              </label>

              {/* Separate Staging vs Production host & credential summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-xl bg-white border border-slate-200 p-2.5 space-y-0.5">
                  <div className="font-bold text-slate-800 flex items-center justify-between gap-2">
                    <span>{isHi ? 'स्टेजिंग क्रेडेंशियल' : 'Staging Credentials'}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        status.stagingTokenConfigured
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {status.stagingTokenConfigured ? 'READY' : 'MISSING'}
                    </span>
                  </div>
                  <div className="font-mono-num text-[10px] text-slate-500 truncate">
                    {status.stagingHost}
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-slate-200 p-2.5 space-y-0.5">
                  <div className="font-bold text-slate-800 flex items-center justify-between gap-2">
                    <span>{isHi ? 'प्रोडक्शन क्रेडेंशियल' : 'Production Credentials'}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        status.productionReadiness?.ready
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {status.productionReadiness?.ready ? 'READY' : 'BLOCKED'}
                    </span>
                  </div>
                  <div className="font-mono-num text-[10px] text-slate-500 truncate">
                    {status.productionHost}
                  </div>
                </div>
              </div>

              {(envBlockers.length > 0 ||
                (status.activeEnvironment !== 'production' &&
                  status.productionReadiness &&
                  !status.productionReadiness.ready)) && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-[11px] text-amber-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>
                      {isHi
                        ? 'प्रोडक्शन (Live Riders) सक्रिय करने से पहले ये शर्तें पूरी करें:'
                        : 'What is preventing Production (Live Riders) activation:'}
                    </span>
                  </div>
                  <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                    {(envBlockers.length > 0
                      ? envBlockers
                      : [
                          ...(status.productionReadiness?.blockers || []),
                          ...(!prodConfirmChecked
                            ? [
                                isHi
                                  ? 'प्रोडक्शन और बरेली सेवा मंज़ूरी चेकबॉक्स पर टिक करें।'
                                  : 'Check the Production & Bareilly approval confirmation box.',
                              ]
                            : []),
                        ]
                    ).map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                  <div className="text-[10px] text-amber-800 font-semibold pt-0.5">
                    {isHi
                      ? 'तब तक स्वयं डिलीवरी (Self Delivery) पूरी तरह सक्रिय और सुरक्षित है।'
                      : 'Self Delivery remains active and fully operational as your fallback.'}
                  </div>
                </div>
              )}
            </div>

            {/* Secret & Path Readiness Checklist */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl border border-slate-200 p-3.5 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#1565C0]" />
                  <span>{isHi ? 'सर्वर पर्यावरण वेरिएबल' : 'Backend Environment Readiness'}</span>
                </div>
                <div className="space-y-1 text-[11px]">
                  {[
                    ['SHADOWFAX_STAGING_API_TOKEN', status.stagingTokenConfigured],
                    ['SHADOWFAX_PROD_API_TOKEN', status.productionTokenConfigured],
                    ['SHADOWFAX_WEBHOOK_SECRET', status.webhookSecretConfigured],
                    ['SHADOWFAX_SERVICEABILITY_PATH', status.configuredPaths.serviceability],
                    ['SHADOWFAX_QUOTE_PATH', status.configuredPaths.quote],
                    ['SHADOWFAX_CREATE_ORDER_PATH', status.configuredPaths.createOrder],
                    ['SHADOWFAX_TRACK_ORDER_PATH', status.configuredPaths.trackOrder],
                    ['SHADOWFAX_CANCEL_ORDER_PATH', status.configuredPaths.cancelOrder],
                  ].map(([label, ok]) => (
                    <div key={String(label)} className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-slate-600 truncate">{label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          ok ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {ok ? 'SET' : 'MISSING'}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <select
                    value={testTargetEnv}
                    onChange={(e) =>
                      setTestTargetEnv(e.target.value === 'production' ? 'production' : 'staging')
                    }
                    className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700"
                  >
                    <option value="staging">{isHi ? 'स्टेजिंग टेस्ट करें' : 'Test Staging'}</option>
                    <option value="production">{isHi ? 'प्रोडक्शन टेस्ट करें' : 'Test Production'}</option>
                  </select>
                  <button
                    type="button"
                    disabled={testingConn}
                    onClick={() => void handleTestConnection()}
                    className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {testingConn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    <span>{isHi ? 'API कनेक्शन जांचें' : 'Test API Connection'}</span>
                  </button>
                </div>
                {connResult && (
                  <div
                    className={`rounded-xl px-2.5 py-2 text-[11px] font-semibold ${
                      connResult.ok
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                    }`}
                  >
                    {connResult.message}
                  </div>
                )}
              </div>

              {/* Bareilly Serviceability Tester + Webhook Config */}
              <div className="space-y-3">
                <div className="rounded-2xl border border-slate-200 p-3.5 space-y-2.5">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#1565C0]" />
                    <span>{isHi ? 'बरेली सेवा उपलब्धता जांच' : 'Serviceability Check (Bareilly)'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[11px] space-y-1">
                      <span className="font-semibold text-slate-600">{isHi ? 'पिकअप पिन' : 'Pickup Pincode'}</span>
                      <input
                        type="text"
                        value={pickupPin}
                        onChange={(e) => setPickupPin(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 font-mono-num text-xs"
                        maxLength={6}
                      />
                    </label>
                    <label className="text-[11px] space-y-1">
                      <span className="font-semibold text-slate-600">{isHi ? 'ड्रॉप पिन' : 'Drop Pincode'}</span>
                      <input
                        type="text"
                        value={dropPin}
                        onChange={(e) => setDropPin(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 font-mono-num text-xs"
                        maxLength={6}
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={checkingSvc}
                    onClick={() => void handleCheckBareillyServiceability()}
                    className="px-3 py-1.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {checkingSvc && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isHi ? 'जांचें' : 'Check Serviceability'}</span>
                  </button>
                  {svcResult && (
                    <div
                      className={`rounded-xl px-2.5 py-2 text-[11px] font-semibold ${
                        svcResult.ok
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-amber-50 text-amber-900 border border-amber-200'
                      }`}
                    >
                      {svcResult.message}
                      {svcResult.quotedCharge !== undefined ? ` (₹${svcResult.quotedCharge})` : ''}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-200 p-3.5 space-y-2">
                  <div className="font-bold text-slate-900">
                    {isHi ? 'वेबहुक कॉलबैक URL (SFX 360)' : 'Webhook Callback URL (SFX 360)'}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={status.webhookUrl}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyWebhook()}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedWebhook ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedWebhook ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {status.lastWebhookAt
                      ? `${isHi ? 'अंतिम वेबहुक:' : 'Last webhook:'} ${new Date(status.lastWebhookAt).toLocaleString('en-IN')}`
                      : isHi
                        ? 'अभी तक कोई वेबहुक प्राप्त नहीं हुआ।'
                        : 'No webhook callback received yet.'}
                  </div>
                </div>
              </div>
            </div>

            {/* Bookings Ledger */}
            <div className="rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-800">
                <span>
                  {isHi
                    ? `शैडोफैक्स बुकिंग व शुल्क (${bookings.length})`
                    : `Shadowfax Bookings & Charges (${bookings.length})`}
                </span>
                <span className="text-[10px] text-slate-500">
                  {status.otpEnabled ? 'OTP: Enabled' : 'OTP: Disabled'}
                </span>
              </div>
              {bookings.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  {isHi
                    ? 'अभी तक कोई शैडोफैक्स बुकिंग नहीं बनी है।'
                    : 'No Shadowfax bookings recorded yet.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="px-3 py-2">Order</th>
                        <th className="px-3 py-2">AWB</th>
                        <th className="px-3 py-2">Env</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Charge</th>
                        <th className="px-3 py-2">Shop</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bookings.map((b) => (
                        <tr key={b.id}>
                          <td className="px-3 py-2 font-mono-num font-bold text-slate-900">{b.orderId}</td>
                          <td className="px-3 py-2 font-mono-num">{b.awbNumber}</td>
                          <td className="px-3 py-2 uppercase font-bold">{b.environment}</td>
                          <td className="px-3 py-2">{b.bookingStatus}</td>
                          <td className="px-3 py-2 tabular-nums">₹{(b.finalCharge ?? b.quotedCharge ?? 0).toLocaleString('en-IN')}</td>
                          <td className="px-3 py-2 truncate max-w-[160px]">{b.shopName}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
