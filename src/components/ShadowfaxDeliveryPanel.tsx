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
  UserCheck,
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
import type {
  Order,
  OrderSelfDeliveryMeta,
  OrderShadowfaxMeta,
  OrderStatus,
  OrderTimelineStep,
  SelfDeliveryStage,
  ShadowfaxBookingRecord,
  Shop,
  UserRole,
} from '../types/opm';
import {
  buildSelfDeliveryAssignmentFields,
  buildSelfDeliveryTransition,
  canSwitchDeliveryMode,
  getSelfDeliveryStageIndex,
  isActiveShadowfaxBooking,
  resolveCurrentSelfDeliveryStage,
  SELF_DELIVERY_STAGES,
} from '../utils/deliveryMode';

export interface SelfDeliveryPersistPayload {
  order: Order;
  selfDelivery: OrderSelfDeliveryMeta;
  deliveryPartnerName?: string;
  deliveryPartnerPhone?: string;
  vehicleNumber?: string;
  nextStatus?: OrderStatus;
  nextTimeline?: OrderTimelineStep[];
  liveTrackingActive?: boolean;
}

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
  onPersistSelfDelivery?: (payload: SelfDeliveryPersistPayload) => Promise<void>;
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
  onPersistSelfDelivery,
}) => {
  const [publicStatus, setPublicStatus] = useState<ShadowfaxPublicStatus | null>(null);
  const [quote, setQuote] = useState<ShadowfaxQuoteResult | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [assignBusy, setAssignBusy] = useState(false);
  const [stageBusy, setStageBusy] = useState<SelfDeliveryStage | null>(null);
  const [pendingModeConfirm, setPendingModeConfirm] = useState<'self' | 'shadowfax' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [driverName, setDriverName] = useState(
    order.selfDelivery?.driverName || order.deliveryPartnerName || shop?.ownerName || ''
  );
  const [driverPhone, setDriverPhone] = useState(
    order.selfDelivery?.driverPhone || order.deliveryPartnerPhone || shop?.contact || ''
  );
  const [vehicleNumber, setVehicleNumber] = useState(
    order.selfDelivery?.vehicleNumber || order.vehicleNumber || 'Seller Managed'
  );

  useEffect(() => {
    setDriverName(order.selfDelivery?.driverName || order.deliveryPartnerName || shop?.ownerName || '');
    setDriverPhone(order.selfDelivery?.driverPhone || order.deliveryPartnerPhone || shop?.contact || '');
    setVehicleNumber(order.selfDelivery?.vehicleNumber || order.vehicleNumber || 'Seller Managed');
  }, [order.id, order.selfDelivery?.updatedAt]);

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
        // Self Delivery remains completely usable even when Shadowfax backend is unreachable
        if (active) setPublicStatus(null);
      });
    return () => {
      active = false;
    };
  }, [order.id]);

  const sfx = order.shadowfax;
  const activeShadowfaxBooked = isActiveShadowfaxBooking(order);
  const currentSelfStage = resolveCurrentSelfDeliveryStage(order);
  const currentStageIndex = getSelfDeliveryStageIndex(currentSelfStage);
  const shadowfaxAvailable = Boolean(publicStatus?.enabled && publicStatus?.tokenReady);

  const requestModeChange = (targetMode: 'self' | 'shadowfax') => {
    setErrorMsg(null);
    setInfoMsg(null);
    const check = canSwitchDeliveryMode(order, targetMode);
    if (!check.allowed) {
      setErrorMsg(
        check.reason ||
          (isHi
            ? 'इस ऑर्डर का डिलीवरी मोड अभी बदला नहीं जा सकता।'
            : 'Delivery mode cannot be changed right now.')
      );
      return;
    }
    if (check.requiresConfirmation) {
      setPendingModeConfirm(targetMode);
      return;
    }
    if (targetMode === 'shadowfax') {
      void handleCheckQuote();
    }
  };

  const confirmModeChange = async (targetMode: 'self' | 'shadowfax') => {
    setPendingModeConfirm(null);
    setErrorMsg(null);
    setInfoMsg(null);
    if (targetMode === 'self') {
      await applySelfDeliveryMode();
      return;
    }
    if (!shadowfaxAvailable) {
      setErrorMsg(
        isHi
          ? 'शैडोफैक्स अभी उपलब्ध या कॉन्फ़िगर नहीं है। आप स्वयं डिलीवरी जारी रख सकते हैं।'
          : 'Shadowfax is currently unavailable or not configured. You can continue with Self Delivery.'
      );
      return;
    }
    await handleCheckQuote();
  };

  const applySelfDeliveryMode = async () => {
    // Hard guard: never silently switch an already-booked active Shadowfax shipment
    const check = canSwitchDeliveryMode(order, 'self');
    if (!check.allowed) {
      setErrorMsg(check.reason || 'Cancel the active Shadowfax booking before switching.');
      return;
    }
    setQuote(null);
    setAssignBusy(true);
    try {
      const assignment = buildSelfDeliveryAssignmentFields(
        {
          assignedMode: 'seller_managed',
          driverName: driverName.trim(),
          driverPhone: driverPhone.trim(),
          vehicleNumber: vehicleNumber.trim(),
          shopOwnerName: shop?.ownerName || order.shopName,
          shopContact: shop?.contact || '',
        },
        currentSelfStage
      );
      if (onPersistSelfDelivery) {
        await onPersistSelfDelivery({
          order,
          selfDelivery: assignment.selfDelivery,
          deliveryPartnerName: assignment.deliveryPartnerName,
          deliveryPartnerPhone: assignment.deliveryPartnerPhone,
          vehicleNumber: assignment.vehicleNumber,
        });
      } else {
        await onPersistOrderShadowfax(order, 'self');
      }
      setInfoMsg(
        isHi
          ? 'स्वयं डिलीवरी सक्रिय। यह बिना शैडोफैक्स API के काम करती है।'
          : 'Self Delivery active. Works independently without any Shadowfax API.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to switch to Self Delivery.');
    } finally {
      setAssignBusy(false);
    }
  };

  const handleAssignSelfDelivery = async (mode: 'shop_rider' | 'seller_managed') => {
    if (assignBusy || activeShadowfaxBooked) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setAssignBusy(true);
    try {
      const assignment = buildSelfDeliveryAssignmentFields(
        {
          assignedMode: mode,
          driverName: driverName.trim(),
          driverPhone: driverPhone.trim(),
          vehicleNumber: vehicleNumber.trim(),
          shopOwnerName: shop?.ownerName || order.shopName,
          shopContact: shop?.contact || '',
        },
        currentSelfStage
      );
      if (onPersistSelfDelivery) {
        await onPersistSelfDelivery({
          order,
          selfDelivery: assignment.selfDelivery,
          deliveryPartnerName: assignment.deliveryPartnerName,
          deliveryPartnerPhone: assignment.deliveryPartnerPhone,
          vehicleNumber: assignment.vehicleNumber,
        });
      } else {
        await onPersistOrderShadowfax(order, 'self');
      }
      setDriverName(assignment.deliveryPartnerName);
      setDriverPhone(assignment.deliveryPartnerPhone);
      setVehicleNumber(assignment.vehicleNumber);
      setInfoMsg(
        mode === 'seller_managed'
          ? isHi
            ? 'ऑर्डर विक्रेता-प्रबंधित डिलीवरी के रूप में चिह्नित किया गया।'
            : 'Order marked as Seller-Managed Delivery.'
          : isHi
            ? `डिलीवरी पार्टनर नियुक्त: ${assignment.deliveryPartnerName}`
            : `Assigned to shop delivery person: ${assignment.deliveryPartnerName}`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save delivery assignment.');
    } finally {
      setAssignBusy(false);
    }
  };

  const handleSelfDeliveryStageUpdate = async (nextStage: SelfDeliveryStage) => {
    if (stageBusy || activeShadowfaxBooked || !orderEditable) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setStageBusy(nextStage);
    try {
      const transition = buildSelfDeliveryTransition(order, nextStage);
      if (onPersistSelfDelivery) {
        await onPersistSelfDelivery({
          order,
          selfDelivery: transition.selfDelivery,
          nextStatus: transition.nextStatus,
          nextTimeline: transition.nextTimeline,
          liveTrackingActive: transition.liveTrackingActive,
        });
      } else {
        await onPersistOrderShadowfax(order, 'self');
      }
      const def = SELF_DELIVERY_STAGES.find((s) => s.stage === nextStage);
      setInfoMsg(
        isHi
          ? `डिलीवरी स्थिति अपडेट हुई: ${def?.labelHi || nextStage}`
          : `Delivery status updated to ${def?.labelEn || nextStage}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update delivery status.');
    } finally {
      setStageBusy(null);
    }
  };

  const handleCheckQuote = async () => {
    if (loadingQuote) return;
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
    if (!quote?.ok || bookingBusy || activeShadowfaxBooked) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBookingBusy(true);
    try {
      const res = await bookShadowfaxDeliveryForOrder(order, shop, quote.quotedCharge);
      const awb = String(res.booking?.awbNumber || '').trim();
      if (!res.ok || !res.booking || awb.length < 3) {
        setErrorMsg(
          res.message ||
            (isHi
              ? 'शैडोफैक्स ने AWB नंबर की पुष्टि नहीं की। ऑर्डर बुक नहीं माना गया।'
              : 'Shadowfax did not confirm a valid AWB number. Order was NOT marked as booked.')
        );
        return;
      }
      const b = res.booking;
      await onPersistOrderShadowfax(
        order,
        'shadowfax',
        {
          environment: b.environment,
          awbNumber: awb,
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
        isHi ? `शैडोफैक्स बुकिंग सफल! AWB: ${awb}` : `Shadowfax booked! AWB: ${awb}`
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
    if (!sfx?.awbNumber || trackingBusy) return;
    setErrorMsg(null);
    setTrackingBusy(true);
    try {
      const res = await refreshShadowfaxTracking(sfx.awbNumber, order.id);
      if (!res.ok || !res.booking) {
        setErrorMsg(
          res.message ||
            (isHi
              ? 'शैडोफैक्स ट्रैकिंग अभी उपलब्ध नहीं है। सक्रिय AWB को बिना रद्द किए स्वयं डिलीवरी में नहीं बदला गया।'
              : 'Shadowfax tracking is unavailable right now. Active shipment remains intact and was NOT switched to Self Delivery.')
        );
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
      setErrorMsg(
        err instanceof Error
          ? `${err.message} Active Shadowfax shipment was kept intact.`
          : 'Failed to refresh status. Active Shadowfax shipment was kept intact.'
      );
    } finally {
      setTrackingBusy(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!sfx?.awbNumber || cancelBusy) return;
    setErrorMsg(null);
    setCancelBusy(true);
    try {
      const res = await cancelShadowfaxDelivery(sfx.awbNumber, order.id, 'Cancelled by retailer');
      if (!res.ok) {
        setErrorMsg(
          res.message ||
            (isHi
              ? 'शैडोफैक्स बुकिंग रद्द नहीं हो सकी। इसलिए मोड नहीं बदला गया।'
              : 'Could not cancel Shadowfax booking, so delivery mode was not changed.')
        );
        return;
      }
      await onPersistOrderShadowfax(order, 'self', {
        ...sfx,
        bookingStatus: 'cancelled',
        lastSyncedAt: new Date().toISOString(),
      });
      setInfoMsg(
        isHi
          ? 'शैडोफैक्स बुकिंग रद्द की गई। अब आप स्वयं डिलीवरी का उपयोग कर सकते हैं।'
          : 'Shadowfax booking cancelled. You can now safely manage this order with Self Delivery.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Cancellation failed. Active shipment was kept intact.'
      );
    } finally {
      setCancelBusy(false);
    }
  };

  // Active Shadowfax shipment — show to customer, retailer & admin; NEVER silently switch to Self Delivery
  if (activeShadowfaxBooked && sfx) {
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
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-2.5 py-2 text-[11px] text-rose-800 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600" />
            <span>{errorMsg}</span>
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
        {isRetailerOrAdmin && (
          <p className="text-[10px] text-slate-500">
            {isHi
              ? 'यह ऑर्डर शैडोफैक्स AWB से जुड़ा है। स्वयं डिलीवरी पर स्विच करने से पहले बुकिंग रद्द करनी होगी।'
              : 'Locked to active Shadowfax AWB. Cancel the booking first before switching to Self Delivery.'}
          </p>
        )}
      </div>
    );
  }

  // Delivery mode switch & Self Delivery controls (Retailer / Admin)
  if (!orderEditable) {
    // Customer read-only view when order uses Self Delivery
    if (order.selfDelivery) {
      const stageDef = SELF_DELIVERY_STAGES.find((s) => s.stage === currentSelfStage);
      return (
        <div className="rounded-2xl border border-slate-200 bg-[#F7FAFF] p-3.5 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display font-bold text-slate-900 flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-[#1565C0]" />
              <span>{isHi ? 'स्वयं डिलीवरी (दुकान द्वारा)' : 'Self Delivery (Shop Managed)'}</span>
            </span>
            {stageDef && (
              <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#1565C0] text-[10px] font-bold">
                {isHi ? stageDef.labelHi : stageDef.labelEn}
              </span>
            )}
          </div>
          {order.deliveryPartnerName && (
            <div className="text-[11px] text-slate-600">
              {order.deliveryPartnerName}
              {order.vehicleNumber ? ` · ${order.vehicleNumber}` : ''}
            </div>
          )}
        </div>
      );
    }
    return null;
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-[#F7FAFF] p-3.5 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="font-display font-bold text-slate-900 flex items-center gap-1.5">
          <Truck className="w-4 h-4 text-[#1565C0]" />
          <span>{isHi ? 'डिलीवरी मोड' : 'Delivery Mode'}</span>
        </div>
        {publicStatus?.environment === 'staging' && (
          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
            STAGING
          </span>
        )}
      </div>

      {/* Delivery Mode Switch */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => requestModeChange('self')}
          className={`px-3 py-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
            order.deliveryProvider !== 'shadowfax'
              ? 'bg-white border-[#1565C0] ring-1 ring-[#1565C0]/30'
              : 'bg-white border-slate-200 hover:bg-slate-50'
          }`}
        >
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-[#1565C0]" />
            <span>{isHi ? 'स्वयं डिलीवरी' : 'Self Delivery'}</span>
          </div>
          <div className="text-[10px] text-slate-500">
            {isHi ? 'बिना किसी API के दुकान स्टाफ से डिलीवरी' : 'Works independently without any API token'}
          </div>
        </button>

        <button
          type="button"
          disabled={loadingQuote}
          onClick={() => requestModeChange('shadowfax')}
          className={`px-3 py-2.5 rounded-xl border text-left cursor-pointer transition-colors disabled:opacity-60 ${
            order.deliveryProvider === 'shadowfax'
              ? 'bg-white border-[#1565C0] ring-1 ring-[#1565C0]/30'
              : 'bg-white border-slate-200 hover:bg-[#EAF3FF]'
          }`}
        >
          <div className="font-bold text-[#1565C0] flex items-center gap-1.5">
            {loadingQuote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Truck className="w-3.5 h-3.5" />}
            <span>{isHi ? 'शैडोफैक्स डिलीवरी' : 'Shadowfax Delivery'}</span>
          </div>
          <div className="text-[10px] text-slate-500">
            {!publicStatus
              ? isHi
                ? 'उपलब्धता अज्ञात — स्वयं डिलीवरी सुरक्षित'
                : 'API unreachable — Self Delivery stays active'
              : !publicStatus.enabled
                ? isHi
                  ? 'एडमिन द्वारा निष्क्रिय'
                  : 'Disabled by Admin'
                : !publicStatus.tokenReady
                  ? isHi
                    ? 'API टोकन सेट नहीं है'
                    : 'Server API token not configured'
                  : isHi
                    ? 'सेवा उपलब्धता व किराया जांचें'
                    : 'Check serviceability & delivery quote'}
          </div>
        </button>
      </div>

      {/* Confirmation prompt before switching delivery mode */}
      {pendingModeConfirm && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-2">
          <div className="font-bold text-amber-900">
            {pendingModeConfirm === 'shadowfax'
              ? isHi
                ? 'क्या आप शैडोफैक्स डिलीवरी में बदलना चाहते हैं?'
                : 'Switch delivery mode to Shadowfax Delivery?'
              : isHi
                ? 'क्या आप स्वयं डिलीवरी में बदलना चाहते हैं?'
                : 'Switch delivery mode to Self Delivery?'}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void confirmModeChange(pendingModeConfirm)}
              className="px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold cursor-pointer"
            >
              {isHi ? 'हाँ, मोड बदलें' : 'Confirm Switch'}
            </button>
            <button
              type="button"
              onClick={() => setPendingModeConfirm(null)}
              className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-900 text-[11px] font-bold cursor-pointer"
            >
              {isHi ? 'रद्द करें' : 'Cancel'}
            </button>
          </div>
        </div>
      )}

      {/* Self Delivery Assignment & 5-Stage Status Controls */}
      {order.deliveryProvider !== 'shadowfax' && (
        <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-900 text-[11px]">
              {isHi ? 'स्वयं डिलीवरी असाइनमेंट' : 'Self Delivery Assignment'}
            </span>
            <span className="text-[10px] font-semibold text-emerald-700">
              {order.selfDelivery?.assignedMode === 'shop_rider'
                ? isHi
                  ? 'शॉप राइडर नियुक्त'
                  : 'Shop Rider Assigned'
                : isHi
                  ? 'विक्रेता-प्रबंधित'
                  : 'Seller-Managed'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              placeholder={isHi ? 'डिलीवरी व्यक्ति का नाम' : 'Delivery person name'}
              className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-[11px]"
              maxLength={100}
            />
            <input
              type="tel"
              value={driverPhone}
              onChange={(e) => setDriverPhone(e.target.value)}
              placeholder={isHi ? 'मोबाइल नंबर' : 'Phone number'}
              className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-[11px]"
              maxLength={24}
            />
            <input
              type="text"
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value)}
              placeholder={isHi ? 'वाहन / नोट' : 'Vehicle / note'}
              className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-[11px]"
              maxLength={32}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={assignBusy}
              onClick={() => void handleAssignSelfDelivery('shop_rider')}
              className="px-3 py-1.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {assignBusy && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>{isHi ? 'डिलीवरी पार्टनर नियुक्त करें' : 'Assign Delivery Person'}</span>
            </button>
            <button
              type="button"
              disabled={assignBusy}
              onClick={() => void handleAssignSelfDelivery('seller_managed')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer disabled:opacity-60"
            >
              {isHi ? 'विक्रेता-प्रबंधित चिह्नित करें' : 'Mark Seller-Managed'}
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <div className="font-bold text-slate-700 text-[11px]">
              {isHi ? 'स्वयं डिलीवरी स्थिति अपडेट करें' : 'Update Delivery Status'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SELF_DELIVERY_STAGES.map((s, idx) => {
                const isActive = currentSelfStage === s.stage;
                const isDone = idx < currentStageIndex;
                return (
                  <button
                    key={s.stage}
                    type="button"
                    disabled={stageBusy !== null || isActive}
                    onClick={() => void handleSelfDeliveryStageUpdate(s.stage)}
                    className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold border inline-flex items-center gap-1 cursor-pointer disabled:cursor-default transition-colors ${
                      isActive
                        ? 'bg-[#1565C0] border-[#1565C0] text-white'
                        : isDone
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {stageBusy === s.stage ? (
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    ) : isDone || isActive ? (
                      <CheckCircle2 className="w-2.5 h-2.5" />
                    ) : null}
                    <span>{isHi ? s.labelHi : s.labelEn}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Shadowfax Quote & Confirmation */}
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
            {!activeShadowfaxBooked && (
              <button
                type="button"
                onClick={() => requestModeChange('self')}
                className="font-bold text-rose-900 underline cursor-pointer"
              >
                {isHi ? 'स्वयं डिलीवरी पर स्विच करें' : 'Use Self Delivery'}
              </button>
            )}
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
