import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  bookShadowfaxDeliveryForOrder,
  cancelShadowfaxDelivery,
  fetchShadowfaxPublicStatus,
  refreshShadowfaxTracking,
  requestShadowfaxQuoteForOrder,
  type ShadowfaxPublicStatus,
  type ShadowfaxQuoteResult,
} from '../services/shadowfaxApiService';
import type { Order, OrderShadowfaxMeta, ShadowfaxBookingRecord, Shop, UserRole } from '../types/opm';

interface ShadowfaxDeliveryPanelProps {
  order: Order;
  shop?: Shop | null;
  role: UserRole;
  isHi: boolean;
  onPersistOrderShadowfax: (
    order: Order,
    deliveryProvider: 'self' | 'shadowfax',
    shadowfax?: OrderShadowfaxMeta,
    booking?: ShadowfaxBookingRecord
  ) => Promise<void>;
}

const STATUS_LABELS: Record<string, { en: string; hi: string; cls: string }> = {
  quote_checked: { en: 'Quote Ready', hi: 'किराया उपलब्ध', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  requested: { en: 'Booking Requested', hi: 'बुकिंग अनुरोधित', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  rider_assigned: { en: 'Rider Assigned', hi: 'राइडर नियुक्त', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  picked_up: { en: 'Picked Up', hi: 'ऑर्डर पिक हो गया', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  out_for_delivery: { en: 'Out for Delivery', hi: 'डिलीवरी के लिए निकला', cls: 'bg-blue-100 text-blue-900 border-blue-300' },
  delivered: { en: 'Delivered', hi: 'डिलीवर हो गया', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  cancelled: { en: 'Cancelled', hi: 'रद्द', cls: 'bg-slate-100 text-slate-600 border-slate-300' },
  failed: { en: 'Booking Failed', hi: 'बुकिंग विफल', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  ndr: { en: 'Delivery Attempt Failed', hi: 'डिलीवरी प्रयास विफल', cls: 'bg-orange-50 text-orange-800 border-orange-200' },
};

export const ShadowfaxDeliveryPanel: React.FC<ShadowfaxDeliveryPanelProps> = ({
  order,
  shop,
  role,
  isHi,
  onPersistOrderShadowfax,
}) => {
  const [publicStatus, setPublicStatus] = useState<ShadowfaxPublicStatus | null>(null);
  const [quote, setQuote] = useState<ShadowfaxQuoteResult | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const isRetailerOrAdmin = role === 'retailer' || role === 'admin';
  const orderEditable =
    isRetailerOrAdmin &&
    order.status !== 'Pending Acceptance' &&
    order.status !== 'Delivered' &&
    order.status !== 'Cancelled' &&
    order.status !== 'Rejected';

  useEffect(() => {
    let active = true;
    void fetchShadowfaxPublicStatus()
      .then((res) => {
        if (active) setPublicStatus(res);
      })
      .catch(() => {
        if (active) setPublicStatus(null);
      });
    return () => {
      active = false;
    };
  }, [order.id]);

  const sfx = order.shadowfax;
  const isBookedShadowfax = order.deliveryProvider === 'shadowfax' && Boolean(sfx?.awbNumber);

  const handleChooseSelfDelivery = async () => {
    setErrorMsg(null);
    setQuote(null);
    await onPersistOrderShadowfax(order, 'self');
    setInfoMsg(
      isHi
        ? 'स्वयं डिलीवरी (Self Delivery) चुना गया। आप सामान्य रूप से ऑर्डर आगे बढ़ा सकते हैं।'
        : 'Self Delivery selected. Continue updating order status normally.'
    );
  };

  const handleCheckQuote = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setLoadingQuote(true);
    try {
      const res = await requestShadowfaxQuoteForOrder(order, shop);
      setQuote(res);
      if (!res.ok) {
        setErrorMsg(res.message);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isHi
            ? 'शैडोफैक्स सेवा उपलब्धता की जांच विफल।'
            : 'Failed to check Shadowfax serviceability.'
      );
    } finally {
      setLoadingQuote(false);
    }
  };

  const handleConfirmBooking = async () => {
    if (!quote?.ok) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBookingBusy(true);
    try {
      const res = await bookShadowfaxDeliveryForOrder(order, shop, quote.quotedCharge);
      if (!res.ok || !res.booking) {
        setErrorMsg(
          res.message ||
            (isHi
              ? 'शैडोफैक्स बुकिंग विफल रही। कृपया स्वयं डिलीवरी का उपयोग करें।'
              : 'Shadowfax booking failed. Please try again or use Self Delivery.')
        );
        return;
      }
      const b = res.booking;
      await onPersistOrderShadowfax(
        order,
        'shadowfax',
        {
          environment: b.environment,
          awbNumber: b.awbNumber,
          bookingStatus: b.bookingStatus,
          rawStatus: b.rawStatus,
          quotedCharge: b.quotedCharge,
          currency: 'INR',
          otpEnabled: b.otpEnabled,
          riderName: b.riderName,
          riderPhone: b.riderPhone,
          trackingUrl: b.trackingUrl,
          pickupAddress: b.pickupAddress,
          dropAddress: b.dropAddress,
          lastSyncedAt: b.updatedAt,
        },
        b
      );
      setQuote(null);
      setInfoMsg(
        isHi
          ? `शैडोफैक्स बुकिंग सफल! AWB: ${b.awbNumber}`
          : `Shadowfax booked! AWB: ${b.awbNumber}`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : isHi ? 'बुकिंग त्रुटि।' : 'Booking request failed.'
      );
    } finally {
      setBookingBusy(false);
    }
  };

  const handleRefreshTracking = async () => {
    if (!sfx?.awbNumber) return;
    setErrorMsg(null);
    setTrackingBusy(true);
    try {
      const res = await refreshShadowfaxTracking(sfx.awbNumber, order.id);
      if (!res.ok || !res.booking) {
        setErrorMsg(res.message || (isHi ? 'ट्रैकिंग अपडेट नहीं मिला।' : 'Unable to refresh tracking.'));
        return;
      }
      const b = res.booking;
      await onPersistOrderShadowfax(order, 'shadowfax', {
        environment: b.environment,
        awbNumber: b.awbNumber,
        bookingStatus: b.bookingStatus,
        rawStatus: b.rawStatus,
        quotedCharge: b.finalCharge ?? b.quotedCharge,
        currency: 'INR',
        otpEnabled: b.otpEnabled,
        riderName: b.riderName,
        riderPhone: b.riderPhone,
        trackingUrl: b.trackingUrl,
        pickupAddress: b.pickupAddress,
        dropAddress: b.dropAddress,
        failureReason: b.failureReason,
        lastSyncedAt: b.updatedAt,
      });
      setInfoMsg(isHi ? 'लाइव ट्रैकिंग अपडेट हो गई।' : 'Tracking status refreshed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to refresh status.');
    } finally {
      setTrackingBusy(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!sfx?.awbNumber) return;
    setErrorMsg(null);
    setCancelBusy(true);
    try {
      const res = await cancelShadowfaxDelivery(sfx.awbNumber, order.id, 'Cancelled by retailer');
      if (!res.ok) {
        setErrorMsg(res.message || (isHi ? 'बुकिंग रद्द नहीं हो सकी।' : 'Could not cancel booking.'));
        return;
      }
      await onPersistOrderShadowfax(order, 'self', {
        ...sfx,
        bookingStatus: 'cancelled',
        lastSyncedAt: new Date().toISOString(),
      });
      setInfoMsg(
        isHi
          ? 'शैडोफैक्स बुकिंग रद्द की गई। अब आप स्वयं डिलीवरी उपयोग कर सकते हैं।'
          : 'Shadowfax booking cancelled. You can now use Self Delivery.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cancellation failed.');
    } finally {
      setCancelBusy(false);
    }
  };

  // Already booked with Shadowfax — show status card to customer, retailer & admin
  if (isBookedShadowfax && sfx) {
    const badge = STATUS_LABELS[sfx.bookingStatus] || STATUS_LABELS.requested;
    const canCancel =
      isRetailerOrAdmin &&
      (sfx.bookingStatus === 'requested' || sfx.bookingStatus === 'rider_assigned');

    return (
      <div className="rounded-2xl border border-[#CFE2FF] bg-[#F7FAFF] p-3.5 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#1565C0]" />
            <span className="font-display font-bold text-slate-900">
              {isHi ? 'शैडोफैक्स डिलीवरी' : 'Shadowfax Delivery'}
            </span>
            {sfx.environment === 'staging' && (
              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                STAGING
              </span>
            )}
          </div>
          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${badge.cls}`}>
            {isHi ? badge.hi : badge.en}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px] bg-white rounded-xl border border-slate-200 p-2.5">
          <div>
            <div className="text-slate-500">AWB</div>
            <div className="font-mono-num font-bold text-slate-900 truncate">{sfx.awbNumber}</div>
          </div>
          <div>
            <div className="text-slate-500">{isHi ? 'अनुमानित शुल्क' : 'Delivery Charge'}</div>
            <div className="font-bold text-slate-900 tabular-nums">
              {sfx.quotedCharge ? `₹${sfx.quotedCharge.toLocaleString('en-IN')}` : isHi ? 'पुष्टि लंबित' : 'As billed'}
            </div>
          </div>
          {sfx.riderName && (
            <div className="col-span-2 flex items-center justify-between pt-1 border-t border-slate-100">
              <span className="font-semibold text-slate-700">
                {isHi ? 'राइडर:' : 'Rider:'} {sfx.riderName}
              </span>
              {sfx.riderPhone && (
                <a
                  href={`tel:${sfx.riderPhone}`}
                  className="inline-flex items-center gap-1 text-[#1565C0] font-bold hover:underline"
                >
                  <Phone className="w-3 h-3" />
                  <span>{sfx.riderPhone}</span>
                </a>
              )}
            </div>
          )}
        </div>

        {sfx.otpEnabled && sfx.bookingStatus !== 'delivered' && sfx.bookingStatus !== 'cancelled' && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-2.5 py-2 text-[11px] text-emerald-900 flex items-center gap-1.5 font-semibold">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>
              {isHi
                ? 'ओटीपी आधारित डिलीवरी पुष्टि सक्रिय है — हैंडओवर के समय ग्राहक को ओटीपी प्राप्त होगा।'
                : 'OTP delivery confirmation active — customer receives OTP at handover.'}
            </span>
          </div>
        )}

        {sfx.failureReason && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-2.5 py-2 text-[11px] text-rose-800">
            {sfx.failureReason}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-2.5 py-2 text-[11px] text-rose-800">
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-2.5 py-2 text-[11px] text-emerald-800">
            {infoMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={trackingBusy}
            onClick={() => void handleRefreshTracking()}
            className="px-3 py-1.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {trackingBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
            <span>{isHi ? 'स्थिति रीफ्रेश करें' : 'Refresh Status'}</span>
          </button>
          {sfx.trackingUrl && (
            <a
              href={sfx.trackingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              <span>{isHi ? 'बाहरी ट्रैक लिंक' : 'Tracking Link'}</span>
            </a>
          )}
          {canCancel && (
            <button
              type="button"
              disabled={cancelBusy}
              onClick={() => void handleCancelBooking()}
              className="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
            >
              {cancelBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <XCircle className="w-3 h-3" />}
              <span>{isHi ? 'बुकिंग रद्द करें' : 'Cancel Booking'}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // Delivery mode selector shown to Retailer / Admin after accepting an order
  if (!orderEditable) return null;

  const shadowfaxAvailable = Boolean(publicStatus?.enabled && publicStatus?.tokenReady);

  return (
    <div className="rounded-2xl border border-slate-200 bg-[#F7FAFF] p-3.5 space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="font-display font-bold text-slate-900 flex items-center gap-1.5">
          <Truck className="w-4 h-4 text-[#1565C0]" />
          <span>{isHi ? 'डिलीवरी विकल्प चुनें' : 'Choose Delivery Option'}</span>
        </div>
        {publicStatus?.environment === 'staging' && (
          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
            STAGING
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void handleChooseSelfDelivery()}
          className={`px-3 py-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
            order.deliveryProvider !== 'shadowfax'
              ? 'bg-white border-[#1565C0] ring-1 ring-[#1565C0]/30'
              : 'bg-white border-slate-200 hover:bg-slate-50'
          }`}
        >
          <div className="font-bold text-slate-900">
            {isHi ? 'स्वयं डिलीवरी' : 'Self Delivery'}
          </div>
          <div className="text-[10px] text-slate-500">
            {isHi ? 'अपनी दुकान के वाहन या स्टाफ से भेजें' : 'Deliver using your own staff or vehicle'}
          </div>
        </button>

        <button
          type="button"
          disabled={!shadowfaxAvailable || loadingQuote}
          onClick={() => void handleCheckQuote()}
          className="px-3 py-2.5 rounded-xl border border-[#1565C0]/40 bg-white hover:bg-[#EAF3FF] text-left cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed transition-colors"
        >
          <div className="font-bold text-[#1565C0] flex items-center gap-1.5">
            {loadingQuote && <Loader2 className="w-3 h-3 animate-spin" />}
            <span>{isHi ? 'शैडोफैक्स डिलीवरी अनुरोध' : 'Request Shadowfax Delivery'}</span>
          </div>
          <div className="text-[10px] text-slate-500">
            {!publicStatus
              ? isHi
                ? 'स्थिति जांच रहे हैं...'
                : 'Checking availability...'
              : !publicStatus.enabled
                ? isHi
                  ? 'एडमिन द्वारा अभी निष्क्रिय'
                  : 'Currently disabled by Admin'
                : !publicStatus.tokenReady
                  ? isHi
                    ? 'बैकएंड API टोकन सेट नहीं है'
                    : 'Backend API token pending setup'
                  : isHi
                    ? 'सेवा उपलब्धता व किराया जांचें'
                    : 'Check serviceability & delivery quote'}
          </div>
        </button>
      </div>

      {quote?.ok && (
        <div className="rounded-xl bg-white border border-emerald-200 p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5">
              <div className="font-bold text-emerald-800 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {quote.environment === 'staging'
                    ? isHi
                      ? 'सर्विस करने योग्य (STAGING सिमुलेशन)'
                      : 'Serviceable (STAGING Simulation)'
                    : isHi
                      ? 'सर्विस करने योग्य'
                      : 'Serviceable'}
                </span>
              </div>
              <div className="text-[11px] text-slate-600">{quote.message}</div>
              <div className="text-[10px] text-slate-500 flex items-center gap-1 pt-0.5">
                <MapPin className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {shop?.address || order.shopName} → {order.deliveryAddress}
                </span>
              </div>
            </div>
            {quote.quoteAvailable && (
              <div className="text-right shrink-0">
                <div className="text-[10px] text-slate-500">{isHi ? 'अनुमानित शुल्क' : 'Est. Fee'}</div>
                <div className="font-display font-extrabold text-base text-emerald-700 tabular-nums">
                  ₹{(quote.quotedCharge ?? 0).toLocaleString('en-IN')}
                </div>
              </div>
            )}
          </div>
          <p className="text-[10px] text-slate-500">
            {isHi
              ? 'कोई निश्चित डिलीवरी समय का वादा नहीं किया जाता; उपलब्ध राइडर के अनुसार पिकअप होगा।'
              : 'No fixed delivery time is promised; pickup depends on nearby rider availability.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={bookingBusy}
              onClick={() => void handleConfirmBooking()}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {bookingBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {isHi ? 'पुष्टि करें व शैडोफैक्स बुक करें' : 'Confirm & Book Shadowfax Rider'}
              </span>
            </button>
            <button
              type="button"
              disabled={bookingBusy}
              onClick={() => setQuote(null)}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              {isHi ? 'वापस' : 'Cancel'}
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] text-rose-800 flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600" />
          <div className="space-y-1">
            <div>{errorMsg}</div>
            <button
              type="button"
              onClick={() => void handleChooseSelfDelivery()}
              className="font-bold text-rose-900 underline cursor-pointer"
            >
              {isHi ? 'स्वयं डिलीवरी पर स्विच करें' : 'Switch to Self Delivery'}
            </button>
          </div>
        </div>
      )}

      {infoMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-800">
          {infoMsg}
        </div>
      )}
    </div>
  );
};
