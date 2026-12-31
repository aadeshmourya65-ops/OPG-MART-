import type {
  Order,
  OrderSelfDeliveryMeta,
  OrderStatus,
  OrderTimelineStep,
  SelfDeliveryStage,
} from '../types/opm';

export interface SelfDeliveryStageDef {
  stage: SelfDeliveryStage;
  labelEn: string;
  labelHi: string;
  orderStatus: OrderStatus;
  timelineIndex: number;
}

export const SELF_DELIVERY_STAGES: readonly SelfDeliveryStageDef[] = [
  {
    stage: 'accepted',
    labelEn: 'Accepted',
    labelHi: 'स्वीकृत',
    orderStatus: 'Accepted by Retailer',
    timelineIndex: 1,
  },
  {
    stage: 'preparing',
    labelEn: 'Preparing',
    labelHi: 'तैयार किया जा रहा है',
    orderStatus: 'Accepted by Retailer',
    timelineIndex: 1,
  },
  {
    stage: 'ready',
    labelEn: 'Ready',
    labelHi: 'तैयार',
    orderStatus: 'Material Ready',
    timelineIndex: 2,
  },
  {
    stage: 'out_for_delivery',
    labelEn: 'Out for Delivery',
    labelHi: 'डिलीवरी के लिए निकला',
    orderStatus: 'Out for Delivery',
    timelineIndex: 3,
  },
  {
    stage: 'delivered',
    labelEn: 'Delivered',
    labelHi: 'डिलीवर हो गया',
    orderStatus: 'Delivered',
    timelineIndex: 4,
  },
] as const;

export function getSelfDeliveryStageIndex(stage: SelfDeliveryStage): number {
  return SELF_DELIVERY_STAGES.findIndex((s) => s.stage === stage);
}

export function resolveCurrentSelfDeliveryStage(order: Order): SelfDeliveryStage {
  const stored = order.selfDelivery?.stage;
  if (stored && SELF_DELIVERY_STAGES.some((s) => s.stage === stored)) {
    return stored;
  }
  switch (order.status) {
    case 'Delivered':
      return 'delivered';
    case 'Out for Delivery':
      return 'out_for_delivery';
    case 'Material Ready':
      return 'ready';
    case 'Accepted by Retailer':
    default:
      return 'accepted';
  }
}

/**
 * Returns true if the order currently has an active (non-cancelled, non-failed)
 * Shadowfax booking with a real AWB number.
 */
export function isActiveShadowfaxBooking(order: Pick<Order, 'deliveryProvider' | 'shadowfax'>): boolean {
  if (order.deliveryProvider !== 'shadowfax') return false;
  const sfx = order.shadowfax;
  if (!sfx || !sfx.awbNumber || !sfx.awbNumber.trim()) return false;
  return sfx.bookingStatus !== 'cancelled' && sfx.bookingStatus !== 'failed';
}

export interface DeliveryModeSwitchCheck {
  allowed: boolean;
  requiresConfirmation: boolean;
  reason?: string;
}

/**
 * Enforces explicit confirmation before switching delivery mode and strictly blocks
 * silently switching an already-booked active Shadowfax shipment to Self Delivery.
 */
export function canSwitchDeliveryMode(
  order: Pick<Order, 'status' | 'deliveryProvider' | 'shadowfax'>,
  targetMode: 'self' | 'shadowfax'
): DeliveryModeSwitchCheck {
  if (
    order.status === 'Delivered' ||
    order.status === 'Cancelled' ||
    order.status === 'Rejected'
  ) {
    return {
      allowed: false,
      requiresConfirmation: false,
      reason: 'Delivery mode cannot be changed after the order is closed.',
    };
  }

  const currentMode: 'self' | 'shadowfax' =
    order.deliveryProvider === 'shadowfax' ? 'shadowfax' : 'self';

  if (targetMode === 'self' && isActiveShadowfaxBooking(order)) {
    return {
      allowed: false,
      requiresConfirmation: false,
      reason: `This order already has an active Shadowfax shipment (AWB: ${order.shadowfax?.awbNumber}). Cancel the Shadowfax booking first before switching to Self Delivery.`,
    };
  }

  if (currentMode === targetMode) {
    return { allowed: true, requiresConfirmation: false };
  }

  return { allowed: true, requiresConfirmation: true };
}

export interface SelfDeliveryAssignmentInput {
  assignedMode: 'shop_rider' | 'seller_managed';
  driverName?: string;
  driverPhone?: string;
  vehicleNumber?: string;
  shopOwnerName?: string;
  shopContact?: string;
}

export function buildSelfDeliveryAssignmentFields(
  assignment: SelfDeliveryAssignmentInput,
  existingStage: SelfDeliveryStage,
  nowIso = new Date().toISOString()
): {
  deliveryPartnerName: string;
  deliveryPartnerPhone: string;
  vehicleNumber: string;
  selfDelivery: OrderSelfDeliveryMeta;
} {
  const isSellerManaged = assignment.assignedMode === 'seller_managed';
  const driverName = (
    isSellerManaged
      ? assignment.shopOwnerName || assignment.driverName || 'Seller Managed Delivery'
      : assignment.driverName || assignment.shopOwnerName || 'Shop Delivery Partner'
  )
    .trim()
    .slice(0, 100);
  const driverPhone = (
    isSellerManaged
      ? assignment.shopContact || assignment.driverPhone || ''
      : assignment.driverPhone || assignment.shopContact || ''
  )
    .trim()
    .slice(0, 24);
  const vehicleNumber = (
    assignment.vehicleNumber ||
    (isSellerManaged ? 'Seller Managed' : 'Shop Vehicle')
  )
    .trim()
    .slice(0, 32);

  return {
    deliveryPartnerName: driverName || 'Seller Managed Delivery',
    deliveryPartnerPhone: driverPhone,
    vehicleNumber: vehicleNumber || 'Seller Managed',
    selfDelivery: {
      stage: existingStage,
      assignedMode: assignment.assignedMode,
      driverName: driverName || 'Seller Managed Delivery',
      driverPhone,
      vehicleNumber: vehicleNumber || 'Seller Managed',
      updatedAt: nowIso,
    },
  };
}

export function buildSelfDeliveryTransition(
  order: Order,
  nextStage: SelfDeliveryStage,
  timestampLabel = new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  }),
  nowIso = new Date().toISOString()
): {
  nextStatus: OrderStatus;
  nextTimeline: OrderTimelineStep[];
  selfDelivery: OrderSelfDeliveryMeta;
  liveTrackingActive: boolean;
} {
  const def = SELF_DELIVERY_STAGES.find((s) => s.stage === nextStage) ?? SELF_DELIVERY_STAGES[0];
  const baseTimeline =
    Array.isArray(order.timeline) && order.timeline.length === 5
      ? order.timeline
      : [
          { key: 'placed' as const, label: 'Order Placed', timestamp: 'Completed', completed: true, active: false },
          { key: 'accepted' as const, label: 'Accepted by Retailer', timestamp: 'Pending', completed: false, active: false },
          { key: 'ready' as const, label: 'Material Ready', timestamp: 'Pending', completed: false, active: false },
          { key: 'out' as const, label: 'Out for Delivery', timestamp: 'Pending', completed: false, active: false },
          { key: 'delivered' as const, label: 'Delivered', timestamp: 'Pending', completed: false, active: false },
        ];

  const nextTimeline: OrderTimelineStep[] = baseTimeline.map((step, idx) => ({
    ...step,
    completed: idx <= def.timelineIndex,
    active: idx === def.timelineIndex,
    timestamp:
      idx === def.timelineIndex
        ? timestampLabel
        : idx < def.timelineIndex && (!step.timestamp || step.timestamp === 'Pending')
          ? timestampLabel
          : step.timestamp,
  }));

  const prev = order.selfDelivery;
  const selfDelivery: OrderSelfDeliveryMeta = {
    stage: nextStage,
    assignedMode: prev?.assignedMode || 'seller_managed',
    driverName: prev?.driverName || order.deliveryPartnerName || 'Seller Managed Delivery',
    driverPhone: prev?.driverPhone ?? order.deliveryPartnerPhone ?? '',
    vehicleNumber: prev?.vehicleNumber || order.vehicleNumber || 'Seller Managed',
    updatedAt: nowIso,
  };

  return {
    nextStatus: def.orderStatus,
    nextTimeline,
    selfDelivery,
    liveTrackingActive:
      nextStage === 'out_for_delivery'
        ? true
        : nextStage === 'delivered'
          ? false
          : order.liveTrackingActive,
  };
}
