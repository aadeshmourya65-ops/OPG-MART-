import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { doc, getDocFromServer, type DocumentData, type QueryDocumentSnapshot } from 'firebase/firestore';
import {
  Armchair,
  ArrowLeft,
  Bell,
  Building2,
  ChevronDown,
  ClipboardList,
  Compass,
  FolderKanban,
  Globe,
  Home,
  LayoutGrid,
  Leaf,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Package,
  PlusSquare,
  Search,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  ShoppingCart,
  Smartphone,
  Store,
  Trash2,
  Truck,
  User,
  UtensilsCrossed,
  Wallet,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  auth,
  db,
  deleteCustomerProfilePhotoFromStorage,
  fetchServerHealthSnapshot,
  FirebaseConnectionState,
  formatFirestorePermissionError,
  getAuthHeader,
  getFirebaseConnectionState,
  saveCustomerProfilePhotoToStorage,
  startPerfTrace,
  subscribeFirebaseConnectionState,
  verifyFirebaseConnection,
  withTimeout,
} from './lib/firebase';
import {
  cleanupFcmTokenOnLogout,
  getFcmClientDiagnostics,
  initializeAndSyncFcmToken,
  refreshFcmTokenIfPermitted,
  subscribeForegroundFcmMessages,
  type FcmTokenSyncResult,
} from './lib/fcm';
import { buildPushDedupKey, shouldSuppressDuplicatePush } from './utils/fcmHelpers';
import { computeFinancialSummaryReport } from './utils/adminFinance';
import { fetchApiJson, resolveApiUrl } from './utils/apiClient';
import { clearStableDraftId, getOrCreateStableDraftId } from './utils/formDraftStorage';
import { PWAInstallButton } from './components/PWAInstallButton';
import firebaseConfig from '../firebase-applet-config.json';
import {
  addShopMaterial,
  adminToggleShopKyc,
  createOrderAndNotifyRetailer,
  deleteMaterialFromShop,
  deleteProjectFromFirestore,
  fetchProjectsPage,
  fetchShopMaterialsPage,
  generateUniqueOrderId,
  getShopById,
  getShopByOwnerUid,
  getShopMaterialById,
  getUserProfile,
  hydrateShopMaterialsBatch,
  clearAllUserNotifications,
  deleteNotification,
  markNotificationRead,
  markOrderPaymentConfirmed,
  markShopInStock,
  recordWalletTransaction,
  registerRetailerShopAndProfile,
  saveOrderSelfDeliveryState,
  saveOrderShadowfaxState,
  saveProjectToFirestore,
  saveShop,
  saveUserProfile,
  subscribeToAllUsersAdmin,
  subscribeToMyAccountStatus,
  subscribeToNotifications,
  subscribeToProjects,
  subscribeToShopMaterials,
  subscribeToUserOrders,
  subscribeToVerifiedShops,
  subscribeToWalletTransactions,
  syncProductBarcodeLink,
  updateCustomerProfilePhoto,
  updateOrderLiveLocation,
  updateOrderStatusAndNotify,
  updateShopCategory,
  updateShopMaterial,
  updateUserPreferredLanguage,
} from './services/firestoreService';
import {
  addDistributorProduct,
  createWholesaleOrderAndNotify,
  deleteDistributorProduct,
  DistrictRetailerPageResult,
  fetchTargetedDistrictRetailerShops,
  fetchVerifiedRetailerShopsPage,
  getDistributorById,
  getDistributorByOwnerUid,
  saveDistributor,
  subscribeToDistrictRetailerShops,
  subscribeToDistributorProducts,
  subscribeToDistributors,
  subscribeToWholesaleOrders,
  updateDistributorProduct,
  updateWholesaleOrderStatusAndNotify,
} from './services/distributorFirestoreService';
import {
  adminResolveComplaint,
  adminUpdateDistributorManagement,
  adminUpdateOrderStatus,
  adminUpdateShopModeration,
  adminUpdateUserAccountStatus,
  adminUpsertRetailerSubscription,
  createSupportComplaint,
  fetchFinancialResetPreview,
  resetFinancialStatistics,
  subscribeToAdminAuditLogs,
  subscribeToAllDistributorProductsAdmin,
  subscribeToAllMaterialsAdmin,
  subscribeToComplaintsAdmin,
  subscribeToRetailerSubscriptionsAdmin,
} from './services/adminFirestoreService';
import { subscribeToAllFcmTokensAdmin } from './services/fcmFirestoreService';
import {
  doesDistrictAndStateMatch,
  findMatchingRetailersForDistributor,
  findSmartCategoryRetailersForDistributor,
  normalizeCategoryIds,
  resolveCategoryLabels,
  resolveShopDistrictAndState,
} from './utils/districtMatching';
import {
  calculateDistanceKm,
  composeIndianAddressLine,
  computeOrderPricing,
  EMPTY_CUSTOMER_PROFILE,
  EMPTY_RETAILER_PROFILE,
  fetchRoadDistancesBatchViaServer,
  fetchServerOrderQuote,
  formatFullCustomerAddress,
  getCachedReverseGeocode,
  getCachedRoadMetricsForShops,
  getCurrentBrowserGps,
  isValidLatLng,
  requestNotificationPermission,
  reverseGeocodeViaServer,
  RoadDistanceResult,
  showBrowserNotification,
} from './utils/geoAndPricing';
import {
  getBusinessRestrictionInfo,
  isApprovedActiveDistributor,
  isApprovedActiveRetailer,
  isApprovedOwnerDistributor,
  isApprovedOwnerShop,
  pickPreferredOwnedDistributor,
  pickPreferredOwnedShop,
} from './utils/businessRoleGuards';
import {
  canAccessRole,
  evaluateUrlAccess,
  getHomeScreenForRole,
  isScreenAuthorizedForRole,
  isValidUserRole,
  isVerifiedOwnerAdmin,
  parseRequestedDashboardFromLocation,
  resolveAuthorizedRoles,
  resolvePersistableProfileRole,
  resolvePostLoginRole,
  resolveSafeScreenForRole,
  type RequestedDashboardTarget,
  type UrlAccessEvaluation,
} from './utils/roleAccess';
import { AccessDeniedView, RoleSelectionScreen } from './components/RoleAccessScreens';
import {
  resolveStoredProductGstPricing,
  splitGstByTaxType,
} from './utils/gstCalculator';
import {
  buildCartItemForProduct,
  getCartLineKey,
  getProductVariantsList,
  resolveEffectiveVariantStock,
} from './utils/productVariants';
import {
  AdminAuditLog,
  AppNotification,
  AppScreen,
  CartItem,
  CustomerComplaint,
  CustomerProfile,
  Distributor,
  DistributorProduct,
  FcmClientDiagnostics,
  FcmTokenRecord,
  MaterialItem,
  Order,
  OrderStatus,
  ProductVariant,
  ProjectItem,
  RentalSettings,
  RetailerProfile,
  RetailerSubscription,
  Shop,
  UserDirectoryRecord,
  UserRole,
  WalletTransaction,
  WholesaleOrder,
} from './types/opm';
import { OPM_LOGO_PNG_FALLBACK, OPM_LOGO_SM_SRC, OPM_LOGO_SRC, OpmLogo } from './components/Illustrations';
import {
  getActiveLanguage,
  getLanguageOption,
  type LanguageCode,
  translateAccountStatus,
  translateByKey,
  translateOrderStatus,
  translateRoleLabel,
  translateWholesaleOrderStatus,
  useLanguage,
} from './i18n';
import { WelcomeScreen } from './components/WelcomeAndAuth';
import { LanguageQuickToggle, LanguageSelectorView } from './components/LanguageSelectorView';
import { SplashScreen } from './components/SplashScreen';
import { CustomerSmartSearchBar } from './components/CustomerSmartSearchBar';
import {
  parseSharedTargetFromSearch,
  persistPendingSharedTarget,
  readPersistedSharedTarget,
  type SharedTarget,
} from './utils/shareLinks';

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch {
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      try {
        return await factory();
      } catch (secondErr) {
        const msg = String(secondErr instanceof Error ? secondErr.message : secondErr || '').toLowerCase();
        const isChunkErr =
          msg.includes('dynamically imported module') ||
          msg.includes('loading chunk') ||
          msg.includes('failed to fetch') ||
          msg.includes('text/html') ||
          msg.includes('mime type');
        if (isChunkErr && typeof window !== 'undefined') {
          try {
            const tsKey = 'opm_chunk_reload_ts';
            const lastRaw = window.sessionStorage.getItem(tsKey);
            const lastTs = lastRaw ? Number(lastRaw) : 0;
            if (!lastTs || Date.now() - lastTs >= 20_000) {
              window.sessionStorage.setItem(tsKey, String(Date.now()));
              if (window.__opmHardReload) {
                window.__opmHardReload(false);
              } else {
                window.location.reload();
              }
            }
          } catch {
            // Ignore restricted storage in private WebViews
          }
        }
        throw secondErr;
      }
    }
  });
}

const ScreenSuspenseFallback: React.FC<{
  fullScreen?: boolean;
  label?: string;
  onFallbackAction?: () => void;
  fallbackActionLabel?: string;
}> = ({ fullScreen = false, label, onFallbackAction, fallbackActionLabel }) => {
  const { t, language } = useLanguage();
  const isHi = language === 'hi';
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 4500);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div
      className={
        fullScreen
          ? 'min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 p-4 text-center'
          : 'py-16 flex flex-col items-center justify-center gap-3 text-slate-600 text-center px-4'
      }
    >
      <Loader2 className="w-7 h-7 animate-spin text-[#2800B8]" />
      <span className="text-xs font-semibold text-slate-600">{label || t('common.loading')}</span>
      {slow && (
        <div className="mt-2 space-y-2 max-w-xs">
          <p className="text-[11px] text-slate-500">
            {isHi ? 'इस डिवाइस पर नेटवर्क धीमा है।' : 'Network is slow on this device.'}
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.__opmHardReload) {
                  window.__opmHardReload(true);
                } else {
                  window.location.reload();
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-[#2800B8] text-white text-xs font-bold cursor-pointer"
            >
              {t('common.reloadApp')}
            </button>
            {onFallbackAction && (
              <button
                type="button"
                onClick={onFallbackAction}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold cursor-pointer"
              >
                {fallbackActionLabel || t('common.back')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
const CustomerRegistration = lazyWithRetry(() =>
  import('./components/RegistrationViews').then((m) => ({ default: m.CustomerRegistration }))
);
const RetailerRegistration = lazyWithRetry(() =>
  import('./components/RegistrationViews').then((m) => ({ default: m.RetailerRegistration }))
);

const HomeDashboard = lazyWithRetry(() =>
  import('./components/HomeAndShops').then((m) => ({ default: m.HomeDashboard }))
);
const NearbyShopsView = lazyWithRetry(() =>
  import('./components/HomeAndShops').then((m) => ({ default: m.NearbyShopsView }))
);
const CityCategoryDiscoveryView = lazyWithRetry(() =>
  import('./components/CityCategoryDiscoveryView').then((m) => ({
    default: m.CityCategoryDiscoveryView,
  }))
);
const ShopDetailsView = lazyWithRetry(() =>
  import('./components/HomeAndShops').then((m) => ({ default: m.ShopDetailsView }))
);
const AddMaterialView = lazyWithRetry(() =>
  import('./components/ProjectsAndMaterials').then((m) => ({ default: m.AddMaterialView }))
);
const MyProjectsView = lazyWithRetry(() =>
  import('./components/ProjectsAndMaterials').then((m) => ({ default: m.MyProjectsView }))
);
const RentalServiceView = lazyWithRetry(() =>
  import('./components/ProjectsAndMaterials').then((m) => ({ default: m.RentalServiceView }))
);
const ConfirmOrderView = lazyWithRetry(() =>
  import('./components/OrdersAndCheckout').then((m) => ({ default: m.ConfirmOrderView }))
);
const NewOrderNotificationModal = lazyWithRetry(() =>
  import('./components/OrdersAndCheckout').then((m) => ({ default: m.NewOrderNotificationModal }))
);
const OrderBillModal = lazyWithRetry(() =>
  import('./components/OrderBillModal').then((m) => ({ default: m.OrderBillModal }))
);
const ProductDetailsModal = lazyWithRetry(() =>
  import('./components/ProductDetailsModal').then((m) => ({ default: m.ProductDetailsModal }))
);
const OrdersListView = lazyWithRetry(() =>
  import('./components/OrdersAndCheckout').then((m) => ({ default: m.OrdersListView }))
);
const TrackOrderView = lazyWithRetry(() =>
  import('./components/OrdersAndCheckout').then((m) => ({ default: m.TrackOrderView }))
);
const MyProfileView = lazyWithRetry(() =>
  import('./components/WalletAndProfile').then((m) => ({ default: m.MyProfileView }))
);
const MyWalletView = lazyWithRetry(() =>
  import('./components/WalletAndProfile').then((m) => ({ default: m.MyWalletView }))
);
const AdminDashboard = lazyWithRetry(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const DistributorRegistrationView = lazyWithRetry(() =>
  import('./components/DistributorViews').then((m) => ({ default: m.DistributorRegistrationView }))
);
const DistributorDashboardView = lazyWithRetry(() =>
  import('./components/DistributorViews').then((m) => ({ default: m.DistributorDashboardView }))
);
const DistributorCatalogView = lazyWithRetry(() =>
  import('./components/DistributorViews').then((m) => ({ default: m.DistributorCatalogView }))
);
const DistributorOrdersView = lazyWithRetry(() =>
  import('./components/DistributorViews').then((m) => ({ default: m.DistributorOrdersView }))
);
const DistributorProfileView = lazyWithRetry(() =>
  import('./components/DistributorViews').then((m) => ({ default: m.DistributorProfileView }))
);
const RetailerDistributorMarketView = lazyWithRetry(() =>
  import('./components/RetailerDistributorMarketView').then((m) => ({
    default: m.RetailerDistributorMarketView,
  }))
);

const INITIAL_RENTAL_SETTINGS: RentalSettings = {
  enabled: true,
  baseFee: 50,
  baseKm: 5,
  distanceRatePerKm: 10,
  fare5Km: 50,
  fare10Km: 100,
  fare15Km: 150,
  minCharge: 50,
  maxCharge: 250,
  loadingChargeEnabled: false,
  loadingCharge: 100,
  unloadingChargeEnabled: false,
  unloadingCharge: 100,
  returnChargeEnabled: false,
  returnCharge: 150,
  coverageAreaKm: 15,
};

export default function App() {
  const {
    t,
    language,
    languageInfo,
    needsOnboarding,
    isSelectorOpen,
    syncLanguageFromProfile,
    openLanguageSelector,
    closeLanguageSelector,
  } = useLanguage();
  const isHi = language === 'hi';
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseConn, setFirebaseConn] = useState<FirebaseConnectionState>(() =>
    getFirebaseConnectionState()
  );
  const [profileSyncError, setProfileSyncError] = useState<string | null>(null);
  const [stripeConfigured, setStripeConfigured] = useState(false);
  const [geoapifyConfigured, setGeoapifyConfigured] = useState(false);

  const [role, setRole] = useState<UserRole>('customer');
  const [storedAccountRole, setStoredAccountRole] = useState<UserRole>('customer');
  const [screen, setScreen] = useState<AppScreen>('welcome');
  const [accessDeniedEval, setAccessDeniedEval] = useState<UrlAccessEvaluation | null>(null);
  const requestedUrlTargetRef = useRef<RequestedDashboardTarget | null>(
    typeof window !== 'undefined'
      ? parseRequestedDashboardFromLocation(window.location)
      : null
  );
  const activeScreenRef = useRef<AppScreen>('welcome');
  activeScreenRef.current = screen;
  const authTransitionInFlightRef = useRef(false);
  const [history, setHistory] = useState<AppScreen[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [customerProfile, setCustomerProfile] = useState<CustomerProfile>(EMPTY_CUSTOMER_PROFILE);
  const customerProfileRef = useRef<CustomerProfile>(EMPTY_CUSTOMER_PROFILE);
  useEffect(() => {
    customerProfileRef.current = customerProfile;
  }, [customerProfile]);
  const [retailerProfile, setRetailerProfile] = useState<RetailerProfile>(EMPTY_RETAILER_PROFILE);
  const [shops, setShops] = useState<Shop[]>([]);
  const [shopsLoading, setShopsLoading] = useState(false);
  const [shopsError, setShopsError] = useState<string | null>(null);
  const [roadMetricsByShop, setRoadMetricsByShop] = useState<Record<string, RoadDistanceResult>>({});
  const [roadDistanceLoading, setRoadDistanceLoading] = useState(false);
  const [roadDistanceError, setRoadDistanceError] = useState<string | null>(null);
  const roadBatchSeqRef = useRef(0);
  const [activeRetailerShopId, setActiveRetailerShopId] = useState<string>('');
  const [selectedShopId, setSelectedShopId] = useState<string>('');
  const [directoryBrowseMode, setDirectoryBrowseMode] = useState<boolean>(false);
  const [selectedDiscoveryCategoryId, setSelectedDiscoveryCategoryId] = useState<string>('all');
  const [smartSearchProduct, setSmartSearchProduct] = useState<{
    product: MaterialItem;
    shop: Shop;
  } | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const ordersRef = useRef<Order[]>([]);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);
  const [activeOrderId, setActiveOrderId] = useState<string>('');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [allUsers, setAllUsers] = useState<UserDirectoryRecord[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [rentalSettings, setRentalSettings] = useState<RentalSettings>(INITIAL_RENTAL_SETTINGS);
  const [distributors, setDistributors] = useState<Distributor[]>([]);
  const [ownedShop, setOwnedShop] = useState<Shop | null>(null);
  const [ownedDistributor, setOwnedDistributor] = useState<Distributor | null>(null);
  const [distributorPayoutInfo, setDistributorPayoutInfo] = useState<{
    bankAccount: string;
    ifscCode: string;
    upiId: string;
    panNumber: string;
  }>({
    bankAccount: '',
    ifscCode: '',
    upiId: '',
    panNumber: '',
  });
  const [districtShops, setDistrictShops] = useState<Shop[]>([]);
  const [extraDistributorShops, setExtraDistributorShops] = useState<Shop[]>([]);
  const [rawLoadedDistrictShops, setRawLoadedDistrictShops] = useState<Shop[]>([]);
  const [districtShopsSyncError, setDistrictShopsSyncError] = useState<string>('');
  const [distShopCursors, setDistShopCursors] = useState<{
    kycCursor: DistrictRetailerPageResult['kycCursor'];
    flagCursor: DistrictRetailerPageResult['flagCursor'];
    hasMore: boolean;
    initialized: boolean;
  }>({
    kycCursor: null,
    flagCursor: null,
    hasMore: false,
    initialized: false,
  });
  const [loadingMoreDistShops, setLoadingMoreDistShops] = useState(false);
  const [districtShopMaterialsById, setDistrictShopMaterialsById] = useState<
    Map<string, MaterialItem[]>
  >(() => new Map());
  const hydratedDistrictShopIdsRef = useRef<Set<string>>(new Set());
  const [distributorProducts, setDistributorProducts] = useState<DistributorProduct[]>([]);
  const [wholesaleOrders, setWholesaleOrders] = useState<WholesaleOrder[]>([]);
  const [userAccountStatus, setUserAccountStatus] = useState<'active' | 'deactivated' | 'blocked'>('active');
  const [userAdminNote, setUserAdminNote] = useState<string>('');
  const [adminMaterials, setAdminMaterials] = useState<MaterialItem[]>([]);
  const [adminDistProducts, setAdminDistProducts] = useState<DistributorProduct[]>([]);
  const [adminSubscriptions, setAdminSubscriptions] = useState<RetailerSubscription[]>([]);
  const [adminComplaints, setAdminComplaints] = useState<CustomerComplaint[]>([]);
  const [adminAuditLogs, setAdminAuditLogs] = useState<AdminAuditLog[]>([]);
  const [adminFcmTokens, setAdminFcmTokens] = useState<FcmTokenRecord[]>([]);
  const [fcmSyncStatus, setFcmSyncStatus] = useState<FcmTokenSyncResult | null>(null);
  const [fcmDiagnostics, setFcmDiagnostics] = useState<FcmClientDiagnostics | null>(null);
  const [pendingDeepLinkOrder, setPendingDeepLinkOrder] = useState<{
    orderId: string;
    notifType?: string;
    targetRole?: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const params = new URLSearchParams(window.location.search);
      const orderId = params.get('open_order') || '';
      const notifType = params.get('notif_type') || undefined;
      const targetRole = params.get('target_role') || undefined;
      if (!orderId && !notifType && !targetRole) return null;
      return {
        orderId,
        notifType,
        targetRole,
      };
    } catch {
      return null;
    }
  });
  const [pendingSharedTarget, setPendingSharedTarget] = useState<SharedTarget | null>(() => {
    if (typeof window === 'undefined') return null;
    const fromUrl = parseSharedTargetFromSearch(window.location.search);
    if (fromUrl) {
      persistPendingSharedTarget(fromUrl);
      return fromUrl;
    }
    return readPersistedSharedTarget();
  });
  const pendingSharedTargetRef = useRef<SharedTarget | null>(pendingSharedTarget);
  pendingSharedTargetRef.current = pendingSharedTarget;
  const [sharedShopRecord, setSharedShopRecord] = useState<Shop | null>(null);
  const [sharedShopStatus, setSharedShopStatus] = useState<
    'idle' | 'loading' | 'loaded' | 'pending-kyc' | 'not-found' | 'error'
  >('idle');
  const [sharedInitialProduct, setSharedInitialProduct] = useState<MaterialItem | null>(null);
  const [adminServerVerified, setAdminServerVerified] = useState<boolean | null>(null);
  const [adminSyncErrorMap, setAdminSyncErrorMap] = useState<Record<string, string | null>>({});
  const adminSyncErrors = useMemo(
    () => Object.values(adminSyncErrorMap).filter((v): v is string => Boolean(v)),
    [adminSyncErrorMap]
  );
  const recordAdminSyncError = (key: string, errMsg: string | null) => {
    setAdminSyncErrorMap((prev) => (prev[key] === errMsg ? prev : { ...prev, [key]: errMsg }));
  };

  const [showNewOrderModal, setShowNewOrderModal] = useState(false);
  const [billOrderId, setBillOrderId] = useState<string | null>(null);
  const [editingMaterial, setEditingMaterial] = useState<MaterialItem | null>(null);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const [pushBannerDismissed, setPushBannerDismissed] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [toastImageUrl, setToastImageUrl] = useState<string | null>(null);
  const [clearingNotifs, setClearingNotifs] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const handleSplashFinish = useCallback(() => {
    setSplashDone(true);
  }, []);
  const [profileLoadedUid, setProfileLoadedUid] = useState<string | null>(null);
  const [gpsDenied, setGpsDenied] = useState(false);
  const [gpsNotice, setGpsNotice] = useState('');
  const [liveMaterialShopIds, setLiveMaterialShopIds] = useState<Set<string>>(() => new Set());
  const autoGpsAttemptedUidRef = useRef<string | null>(null);
  const locationSeqRef = useRef(0);
  const liveMaterialsByShopRef = useRef<Record<string, MaterialItem[]>>({});
  const liveHeadMaterialsByShopRef = useRef<Record<string, MaterialItem[]>>({});
  const extraMaterialsByShopRef = useRef<Record<string, MaterialItem[]>>({});
  const materialPaginationRef = useRef<
    Record<
      string,
      {
        pageCursor: QueryDocumentSnapshot<DocumentData> | null;
        hasMore: boolean;
        hasLoadedExtra: boolean;
        isOwner: boolean;
      }
    >
  >({});
  const [materialPaginationMeta, setMaterialPaginationMeta] = useState<
    Record<string, { hasMore: boolean; loadingMore: boolean }>
  >({});
  const projectsHeadRef = useRef<ProjectItem[]>([]);
  const projectsExtraRef = useRef<ProjectItem[]>([]);
  const projectsPaginationRef = useRef<{
    pageCursor: QueryDocumentSnapshot<DocumentData> | null;
    hasMore: boolean;
    hasLoadedExtra: boolean;
  }>({ pageCursor: null, hasMore: false, hasLoadedExtra: false });
  const [hasMoreProjects, setHasMoreProjects] = useState(false);
  const [loadingMoreProjects, setLoadingMoreProjects] = useState(false);
  const materialUnsubsRef = useRef<
    Map<string, { isOwner: boolean; ownerUid: string; unsub: () => void }>
  >(new Map());
  const [highlightedWholesaleOrderId, setHighlightedWholesaleOrderId] = useState<string | null>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const surfacedPendingOrderIdsRef = useRef<Set<string>>(new Set());
  const foregroundAlertCacheRef = useRef<Map<string, number>>(new Map());
  const notifInitializedRef = useRef(false);

  const canFireForegroundAlert = useCallback(
    (uid: string, orderId: string, type: string, title: string): boolean => {
      const key = buildPushDedupKey({
        recipientUid: uid,
        orderId,
        type,
        title,
      });
      if (shouldSuppressDuplicatePush(foregroundAlertCacheRef.current, key, type)) {
        return false;
      }
      foregroundAlertCacheRef.current.set(key, Date.now());
      return true;
    },
    []
  );

  // Unlock browser Web Audio once on first touch/click so mobile new-order chimes play reliably
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let unlocked = false;
    const handleFirstGesture = () => {
      if (unlocked) return;
      unlocked = true;
      void import('./utils/invoice')
        .then((m) => m.unlockNotificationAudio())
        .catch(() => undefined);
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, []);

  const readLocalCustomerLocation = (uid: string): Partial<CustomerProfile> | null => {
    try {
      const raw = window.localStorage.getItem(`opm_cust_loc_${uid}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<CustomerProfile> & { savedAt?: number };
      if (!parsed || typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > 24 * 60 * 60 * 1000) {
        return null;
      }
      if (parsed.locationSource === 'pincode-centroid') {
        return null;
      }
      if (!parsed.locationConfirmed || !isValidLatLng(Number(parsed.lat), Number(parsed.lng))) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  };

  const writeLocalCustomerLocation = (uid: string, loc: Partial<CustomerProfile>) => {
    if (
      !loc.locationConfirmed ||
      loc.locationSource === 'pincode-centroid' ||
      !isValidLatLng(Number(loc.lat), Number(loc.lng))
    ) {
      return;
    }
    try {
      window.localStorage.setItem(
        `opm_cust_loc_${uid}`,
        JSON.stringify({
          address: loc.address || '',
          houseNo: loc.houseNo || '',
          landmark: loc.landmark || '',
          villageLocality: loc.villageLocality || '',
          town: loc.town || '',
          city: loc.city || '',
          tehsil: loc.tehsil || '',
          district: loc.district || '',
          state: loc.state || '',
          pincode: loc.pincode || '',
          country: loc.country || 'India',
          locationSource: loc.locationSource || 'geocoded-address',
          lat: loc.lat,
          lng: loc.lng,
          locationConfirmed: true,
          savedAt: Date.now(),
        })
      );
    } catch {
      // Ignore storage errors
    }
  };

  const readBootHint = (
    uid: string
  ): { role: UserRole; shopId?: string; distributorId?: string } | null => {
    try {
      const raw = window.localStorage.getItem(`opm_boot_hint_${uid}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        role?: UserRole;
        shopId?: string;
        distributorId?: string;
      };
      if (
        parsed &&
        (parsed.role === 'customer' ||
          parsed.role === 'retailer' ||
          parsed.role === 'distributor' ||
          parsed.role === 'admin')
      ) {
        return {
          role: parsed.role,
          shopId: parsed.shopId,
          distributorId: parsed.distributorId,
        };
      }
      return null;
    } catch {
      return null;
    }
  };

  const writeBootHint = (
    uid: string,
    hint: { role: UserRole; shopId?: string; distributorId?: string }
  ) => {
    try {
      window.localStorage.setItem(`opm_boot_hint_${uid}`, JSON.stringify(hint));
    } catch {
      // Ignore storage errors
    }
  };

  const isAuthorizedAdmin = isVerifiedOwnerAdmin(
    authUser?.email,
    authUser?.emailVerified,
    ADMIN_EMAIL
  );

  const showToast = (msg: string, imageUrl?: string) => {
    setToastMsg(msg);
    setToastImageUrl(imageUrl && imageUrl.trim() ? imageUrl.trim() : null);
    setTimeout(() => {
      setToastMsg((curr) => {
        if (curr === msg) {
          setToastImageUrl(null);
          return null;
        }
        return curr;
      });
    }, 4000);
  };

  const handleDeleteNotificationItem = async (notifId: string) => {
    setNotifications((prev) => prev.filter((item) => item.id !== notifId));
    try {
      await deleteNotification(notifId);
    } catch {
      showToast(isHi ? 'नोटिफिकेशन हटाने में समस्या आई।' : 'Could not delete notification.');
    }
  };

  const handleClearAllNotifications = async () => {
    if (!authUser || clearingNotifs || notifications.length === 0) return;
    setClearingNotifs(true);
    const snapshot = notifications;
    setNotifications([]);
    try {
      const removed = await clearAllUserNotifications(authUser.uid);
      showToast(
        isHi
          ? `${removed || snapshot.length} नोटिफिकेशन हटाए गए (ऑर्डर सुरक्षित हैं)`
          : `Cleared ${removed || snapshot.length} notifications (orders remain safe)`
      );
    } catch {
      setNotifications(snapshot);
      showToast(isHi ? 'सभी नोटिफिकेशन हटाने में समस्या आई।' : 'Could not clear notifications.');
    } finally {
      setClearingNotifs(false);
    }
  };

  const handleLanguageApplied = useCallback(
    (code: LanguageCode) => {
      showToast(
        translateByKey('lang.savedToast', { lang: getLanguageOption(code).nativeName }, code)
      );
      const uid = auth.currentUser?.uid;
      if (uid) {
        void updateUserPreferredLanguage(uid, code, { isAdmin: isAuthorizedAdmin });
      }
    },
    [isAuthorizedAdmin]
  );

  const loadServerHealth = () => {
    let cancelled = false;
    void fetchServerHealthSnapshot(5000)
      .then((data) => {
        if (cancelled) return;
        setStripeConfigured(Boolean(data.stripeConfigured));
        setGeoapifyConfigured(Boolean(data.googleMapsConfigured || data.geoapifyConfigured));
      })
      .catch(() => {
        if (cancelled) return;
        setStripeConfigured(false);
        setGeoapifyConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  };

  // Mark React root mounted only after App actually commits, disarming index.html failsafe
  useEffect(() => {
    window.__opmMounted = true;
    try {
      window.sessionStorage.removeItem('opm_boot_retry_once');
      window.sessionStorage.removeItem('opm_chunk_reload_once');
      window.sessionStorage.removeItem('opm_chunk_reload_ts');
      const url = new URL(window.location.href);
      if (url.searchParams.has('_opm_v')) {
        url.searchParams.delete('_opm_v');
        window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
    } catch {
      // Ignore storage or URL access restrictions
    }
  }, []);

  // Load server health / Stripe & Geoapify capabilities
  useEffect(() => {
    return loadServerHealth();
  }, []);

  // Keep reactive Firebase / network connection state for UI diagnostics & Retry banner
  useEffect(() => {
    return subscribeFirebaseConnectionState(setFirebaseConn);
  }, []);

  const handleRetryConnection = async () => {
    setProfileSyncError(null);
    loadServerHealth();
    const nextConn = await verifyFirebaseConnection(10000);
    if (nextConn.status === 'connected' && auth.currentUser) {
      try {
        const refreshed = await withTimeout(
          getUserProfile(auth.currentUser.uid, { forceRefresh: true }),
          15000,
          isHi ? 'प्रोफ़ाइल रिफ्रेश का समय समाप्त हो गया।' : 'Profile refresh timed out.'
        );
        if (refreshed) {
          setCustomerProfile((prev) => ({
            ...prev,
            fullName: refreshed.fullName || prev.fullName,
            mobile: refreshed.mobile || prev.mobile,
            email: refreshed.email || prev.email,
            city: refreshed.city || prev.city,
            district: refreshed.district || prev.district,
            tehsil: refreshed.tehsil || prev.tehsil,
            state: refreshed.state || prev.state,
            address: refreshed.address || prev.address,
            pincode: refreshed.pincode || prev.pincode,
            lat: refreshed.lat || prev.lat,
            lng: refreshed.lng || prev.lng,
            locationConfirmed: Boolean(refreshed.locationConfirmed || prev.locationConfirmed),
          }));
        }
      } catch (err) {
        setProfileSyncError(formatFirestorePermissionError(err));
      }
    }
  };

  // Subscribe to Firebase Auth state and load user profile (never block initial render on Firestore latency)
  useEffect(() => {
    let active = true;
    const bootTrace = startPerfTrace('opm_app_boot');
    const isInitiallyOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const readyFailsafe = window.setTimeout(
      () => {
        if (active) {
          setAuthReady(true);
        }
      },
      isInitiallyOffline ? 350 : 750
    );

    const unsub = onAuthStateChanged(
      auth,
      async (user) => {
        if (!active) return;
        window.clearTimeout(readyFailsafe);
        bootTrace.stop();
        setAuthUser(user);
        setAuthReady(true);

        if (!user) {
          setProfileSyncError(null);
          setProfileLoadedUid(null);
          autoGpsAttemptedUidRef.current = null;
          setGpsDenied(false);
          setGpsNotice('');
          setCustomerProfile(EMPTY_CUSTOMER_PROFILE);
          setRetailerProfile(EMPTY_RETAILER_PROFILE);
          setCart([]);
          setActiveOrderId('');
          setShops([]);
          setShopsLoading(false);
          setShopsError(null);
          setRoadMetricsByShop({});
          setRoadDistanceLoading(false);
          setRoadDistanceError(null);
          setOrders([]);
          setProjects([]);
          setNotifications([]);
          setTransactions([]);
          setAllUsers([]);
          setDistributors([]);
          setOwnedShop(null);
          setOwnedDistributor(null);
          setDistributorPayoutInfo({ bankAccount: '', ifscCode: '', upiId: '', panNumber: '' });
          setDistrictShops([]);
          setDistributorProducts([]);
          setWholesaleOrders([]);
          setUserAccountStatus('active');
          setUserAdminNote('');
          setAdminMaterials([]);
          setAdminDistProducts([]);
          setAdminSubscriptions([]);
          setAdminComplaints([]);
          setAdminAuditLogs([]);
          setAdminFcmTokens([]);
          setFcmSyncStatus(null);
          setAdminServerVerified(null);
          setAdminSyncErrorMap({});
          setActiveRetailerShopId('');
          setSelectedShopId('');
          setBillOrderId(null);
          setShowNewOrderModal(false);
          liveMaterialsByShopRef.current = {};
          hydratedDistrictShopIdsRef.current.clear();
          setDistrictShopMaterialsById(new Map());
          setLiveMaterialShopIds(new Set());
          materialUnsubsRef.current.forEach((entry) => entry.unsub());
          materialUnsubsRef.current.clear();
          seenNotifIdsRef.current.clear();
          surfacedPendingOrderIdsRef.current.clear();
          notifInitializedRef.current = false;
          return;
        }

        const localCachedLoc = readLocalCustomerLocation(user.uid);
        if (localCachedLoc) {
          setCustomerProfile((prev) => ({
            ...prev,
            ...localCachedLoc,
          }));
        }

        const currentScreenSnapshot = activeScreenRef.current;
        const isOnRegistrationScreen =
          currentScreenSnapshot === 'customer-register' ||
          currentScreenSnapshot === 'retailer-register' ||
          currentScreenSnapshot === 'distributor-register';
        const bootHint = readBootHint(user.uid);
        if (bootHint && !authTransitionInFlightRef.current && !isOnRegistrationScreen) {
          const isBootOwner = isVerifiedOwnerAdmin(user.email, user.emailVerified, ADMIN_EMAIL);
          const safeBootRole: UserRole =
            bootHint.role === 'admin' && !isBootOwner ? 'customer' : bootHint.role;
          setRole(safeBootRole);
          if (bootHint.shopId) {
            setActiveRetailerShopId(bootHint.shopId);
          }
        }

        const profileTrace = startPerfTrace('opm_auth_profile');
        const prefetchedShopPromise =
          bootHint?.role === 'retailer'
            ? withTimeout(
                getShopByOwnerUid(user.uid),
                14000,
                getActiveLanguage() === 'hi'
                  ? 'दुकान विवरण प्राप्त करने का समय समाप्त हो गया।'
                  : 'Shop lookup timed out.'
              ).catch(() => null)
            : null;
        const prefetchedDistPromise =
          bootHint?.role === 'distributor'
            ? withTimeout(
                getDistributorByOwnerUid(user.uid),
                14000,
                getActiveLanguage() === 'hi'
                  ? 'वितरक विवरण प्राप्त करने का समय समाप्त हो गया।'
                  : 'Distributor lookup timed out.'
              ).catch(() => null)
            : null;

        try {
          setProfileSyncError(null);
          const profile = await withTimeout(
            getUserProfile(user.uid),
            15000,
            getActiveLanguage() === 'hi'
              ? 'फ़ायरबेस से आपकी प्रोफ़ाइल लोड नहीं हो सकी। कृपया पुनः प्रयास करें।'
              : 'Could not load your profile from Firebase. Please tap Retry.'
          );
          if (!active) return;
          if (profile) {
          syncLanguageFromProfile(profile.preferredLanguage);
          const mergedCustLoc =
            profile.locationConfirmed && isValidLatLng(profile.lat, profile.lng)
              ? {
                  city: profile.city,
                  district: profile.district || '',
                  tehsil: profile.tehsil || '',
                  state: profile.state || '',
                  address: profile.address,
                  pincode: profile.pincode,
                  lat: profile.lat,
                  lng: profile.lng,
                  locationConfirmed: true,
                }
              : localCachedLoc;

          if (profile.locationConfirmed && isValidLatLng(profile.lat, profile.lng)) {
            writeLocalCustomerLocation(user.uid, profile);
          }

          setCustomerProfile((prev) => ({
            ...prev,
            fullName: profile.fullName || user.displayName || prev.fullName,
            mobile: profile.mobile || user.phoneNumber || prev.mobile,
            email: profile.email || user.email || prev.email,
            villageLocality: profile.villageLocality || prev.villageLocality,
            town: profile.town || prev.town,
            city: mergedCustLoc?.city || profile.city || prev.city,
            district: mergedCustLoc?.district || profile.district || prev.district,
            tehsil: mergedCustLoc?.tehsil || profile.tehsil || prev.tehsil,
            state: mergedCustLoc?.state || profile.state || prev.state,
            country: profile.country || prev.country || 'India',
            address: mergedCustLoc?.address || profile.address || prev.address,
            pincode: mergedCustLoc?.pincode || profile.pincode || prev.pincode,
            lat: mergedCustLoc?.lat || profile.lat || prev.lat,
            lng: mergedCustLoc?.lng || profile.lng || prev.lng,
            locationSource: profile.locationSource || prev.locationSource,
            locationConfirmed: Boolean(mergedCustLoc?.locationConfirmed ?? profile.locationConfirmed),
            photoUrl: profile.photoUrl ?? prev.photoUrl ?? '',
          }));

          setRetailerProfile((prev) => ({
            ...prev,
            fullName: profile.fullName || user.displayName || prev.fullName,
            fatherName: profile.fatherName || prev.fatherName,
            mobile: profile.mobile || user.phoneNumber || prev.mobile,
            email: profile.email || user.email || prev.email,
            block: profile.block || prev.block,
            villageLocality: profile.villageLocality || prev.villageLocality,
            town: profile.town || prev.town,
            city: profile.city || prev.city,
            district: profile.district || prev.district,
            tehsil: profile.tehsil || prev.tehsil,
            state: profile.state || prev.state,
            country: profile.country || prev.country || 'India',
            pincode: profile.pincode || prev.pincode,
            bankAccount: profile.bankAccount || prev.bankAccount,
            ifscCode: profile.ifscCode || prev.ifscCode,
            lat: profile.lat || prev.lat,
            lng: profile.lng || prev.lng,
            locationSource: profile.locationSource || prev.locationSource,
          }));

          setDistributorPayoutInfo({
            bankAccount: profile.bankAccount || '',
            ifscCode: profile.ifscCode || '',
            upiId: profile.upiId || '',
            panNumber: profile.panNumber || '',
          });

          if (profile.shopId) {
            setActiveRetailerShopId(profile.shopId);
          }

          setUserAccountStatus(
            profile.accountStatus === 'blocked' || profile.accountStatus === 'deactivated'
              ? profile.accountStatus
              : 'active'
          );
          setUserAdminNote(profile.adminNote || '');

          const screenAfterProfileFetch = activeScreenRef.current;
          const skipRoleAndScreenRouting =
            authTransitionInFlightRef.current ||
            screenAfterProfileFetch === 'customer-register' ||
            screenAfterProfileFetch === 'retailer-register' ||
            screenAfterProfileFetch === 'distributor-register';

          if (!skipRoleAndScreenRouting) {
            const isVerifiedOwner = isVerifiedOwnerAdmin(
              user.email,
              user.emailVerified,
              ADMIN_EMAIL
            );

            // Reject invalid or unauthorized stored roles instead of silently opening Customer Dashboard.
            if (!isVerifiedOwner && (!isValidUserRole(profile.role) || profile.role === 'admin')) {
              setAccessDeniedEval({
                allowed: false,
                requiredRole: 'customer',
                targetScreen: 'home',
                deniedReason: 'invalid_role',
              });
              setScreen('access-denied');
              return;
            }

            const loadedRole: UserRole = isVerifiedOwner ? 'admin' : (profile.role as UserRole);
            setStoredAccountRole(loadedRole);

            const pendingUrlTarget = requestedUrlTargetRef.current;

            if (pendingSharedTargetRef.current?.shopId && !pendingUrlTarget) {
              setRole(isVerifiedOwner ? 'admin' : 'customer');
              setSelectedShopId(pendingSharedTargetRef.current.shopId);
              setDirectoryBrowseMode(true);
              setScreen('shop-details');
            } else if (isVerifiedOwner) {
              setRole('admin');
              writeBootHint(user.uid, { role: 'admin' });
              if (pendingUrlTarget) {
                requestedUrlTargetRef.current = null;
                setRole(pendingUrlTarget.requiredRole);
                setScreen(pendingUrlTarget.targetScreen);
              } else {
                setScreen((curr) => (curr === 'welcome' ? 'role-select' : curr));
              }
            } else {
              // Check actual owned shop/distributor records for ALL authenticated non-anonymous users
              // (including Email/Password sessions where emailVerified may be false).
              let myDist: Distributor | null = null;
              let fetchedOwnedShop: Shop | null = null;
              let distLookupFailed = false;
              let shopLookupFailed = false;

              if (
                loadedRole === 'distributor' ||
                profile.distributorId ||
                pendingUrlTarget?.requiredRole === 'distributor' ||
                !profile.shopId
              ) {
                try {
                  myDist = await (
                    prefetchedDistPromise ??
                    withTimeout(
                      getDistributorByOwnerUid(user.uid),
                      14000,
                      getActiveLanguage() === 'hi'
                        ? 'वितरक विवरण प्राप्त करने का समय समाप्त हो गया।'
                        : 'Distributor lookup timed out.'
                    )
                  );
                } catch {
                  distLookupFailed = true;
                  myDist = null;
                }
                if (!myDist && profile.distributorId) {
                  try {
                    const directDist = await withTimeout(
                      getDistributorById(profile.distributorId),
                      12000,
                      getActiveLanguage() === 'hi'
                        ? 'वितरक विवरण प्राप्त करने का समय समाप्त हो गया।'
                        : 'Distributor lookup timed out.'
                    );
                    if (directDist && directDist.ownerUid === user.uid) {
                      myDist = directDist;
                      distLookupFailed = false;
                    }
                  } catch {
                    distLookupFailed = true;
                  }
                }
                if (!active || authTransitionInFlightRef.current) return;
                if (myDist) {
                  setOwnedDistributor(myDist);
                  if (!profile.distributorId) {
                    void saveUserProfile(user.uid, {
                      ...profile,
                      role: 'distributor',
                      distributorId: myDist.id,
                    }).catch(() => undefined);
                  }
                } else if (!distLookupFailed) {
                  setOwnedDistributor(null);
                }
              }

              if (
                loadedRole === 'retailer' ||
                profile.shopId ||
                pendingUrlTarget?.requiredRole === 'retailer' ||
                !myDist
              ) {
                try {
                  fetchedOwnedShop = await (
                    prefetchedShopPromise ??
                    withTimeout(
                      getShopByOwnerUid(user.uid),
                      14000,
                      getActiveLanguage() === 'hi'
                        ? 'दुकान विवरण प्राप्त करने का समय समाप्त हो गया।'
                        : 'Shop lookup timed out.'
                    )
                  );
                } catch {
                  shopLookupFailed = true;
                  fetchedOwnedShop = null;
                }
                if (!fetchedOwnedShop && profile.shopId) {
                  try {
                    const directShopRes = await withTimeout(
                      getShopById(profile.shopId),
                      12000,
                      getActiveLanguage() === 'hi'
                        ? 'दुकान विवरण प्राप्त करने का समय समाप्त हो गया।'
                        : 'Shop lookup timed out.'
                    );
                    if (directShopRes.shop && directShopRes.shop.ownerUid === user.uid) {
                      fetchedOwnedShop = directShopRes.shop;
                      shopLookupFailed = false;
                    }
                  } catch {
                    shopLookupFailed = true;
                  }
                }
                if (!active || authTransitionInFlightRef.current) return;
                if (fetchedOwnedShop) {
                  setOwnedShop(fetchedOwnedShop);
                  setActiveRetailerShopId(fetchedOwnedShop.id);
                  setRetailerProfile((prev) => ({
                    ...prev,
                    fullName: fetchedOwnedShop!.ownerName || prev.fullName,
                    shopName: fetchedOwnedShop!.name || prev.shopName,
                    shopType: fetchedOwnedShop!.shopType || prev.shopType,
                    bio: fetchedOwnedShop!.bio || prev.bio,
                    ownerPhoto: fetchedOwnedShop!.ownerPhoto || prev.ownerPhoto,
                    shopPhoto: fetchedOwnedShop!.shopPhoto || prev.shopPhoto,
                    villageLocality: fetchedOwnedShop!.villageLocality || prev.villageLocality,
                    town: fetchedOwnedShop!.town || prev.town,
                    city: fetchedOwnedShop!.city || prev.city,
                    tehsil: fetchedOwnedShop!.tehsil || prev.tehsil,
                    district: fetchedOwnedShop!.district || prev.district,
                    state: fetchedOwnedShop!.state || prev.state,
                    pincode: fetchedOwnedShop!.pincode || prev.pincode,
                    country: fetchedOwnedShop!.country || prev.country,
                    locationSource: fetchedOwnedShop!.locationSource || prev.locationSource,
                    gstNumber: fetchedOwnedShop!.gstNumber || prev.gstNumber,
                    panNumber: fetchedOwnedShop!.panNumber || prev.panNumber,
                    upiId: fetchedOwnedShop!.upiId || prev.upiId,
                    mobile: fetchedOwnedShop!.contact || prev.mobile,
                    lat: fetchedOwnedShop!.lat || prev.lat,
                    lng: fetchedOwnedShop!.lng || prev.lng,
                    coverageAreaKm: fetchedOwnedShop!.coverageAreaKm,
                    fare5Km: fetchedOwnedShop!.fare5Km,
                    fare10Km: fetchedOwnedShop!.fare10Km,
                    fare15Km: fetchedOwnedShop!.fare15Km,
                    deliveryBaseFee: fetchedOwnedShop!.deliveryBaseFee,
                    deliveryExtraPerKm: fetchedOwnedShop!.deliveryExtraPerKm,
                  }));
                  if (!profile.shopId) {
                    void saveUserProfile(user.uid, {
                      ...profile,
                      role: 'retailer',
                      shopId: fetchedOwnedShop.id,
                    }).catch(() => undefined);
                  }
                } else if (!shopLookupFailed) {
                  setOwnedShop(null);
                  setActiveRetailerShopId('');
                }
              }

              // Never silently downgrade a Retailer/Distributor to Customer if their business doc lookup failed.
              if (
                (loadedRole === 'retailer' && !fetchedOwnedShop && shopLookupFailed) ||
                (loadedRole === 'distributor' && !myDist && distLookupFailed)
              ) {
                setAccessDeniedEval({
                  allowed: false,
                  requiredRole: loadedRole,
                  targetScreen: getHomeScreenForRole(loadedRole),
                  deniedReason: 'lookup_failed',
                });
                setScreen('access-denied');
                return;
              }

              const bootCtx = {
                isAuthorizedAdmin: false,
                storedAccountRole: loadedRole,
                ownedShop: fetchedOwnedShop,
                ownedDistributor: myDist,
              };
              const bootAllowedRoles = resolveAuthorizedRoles(bootCtx);

              // Block unauthorized manually entered dashboard URLs immediately with Access Denied.
              if (pendingUrlTarget) {
                requestedUrlTargetRef.current = null;
                const evalRes = evaluateUrlAccess(pendingUrlTarget, bootCtx);
                if (!evalRes.allowed) {
                  setRole(
                    bootAllowedRoles.includes('retailer')
                      ? 'retailer'
                      : bootAllowedRoles.includes('distributor')
                        ? 'distributor'
                        : 'customer'
                  );
                  setAccessDeniedEval(evalRes);
                  setScreen('access-denied');
                  return;
                }
                setAccessDeniedEval(null);
                setRole(evalRes.requiredRole);
                writeBootHint(user.uid, {
                  role: evalRes.requiredRole,
                  shopId: fetchedOwnedShop?.id || profile.shopId,
                  distributorId: myDist?.id || profile.distributorId,
                });
                setScreen(evalRes.targetScreen);
                return;
              }

              // Never treat pending/rejected Retailer or Distributor accounts as Customer Dashboard users.
              if (
                (loadedRole === 'distributor' || myDist?.id) &&
                !bootAllowedRoles.includes('distributor') &&
                !bootAllowedRoles.includes('retailer')
              ) {
                const distInfo = getBusinessRestrictionInfo(myDist, 'distributor');
                setRole('customer');
                setAccessDeniedEval({
                  allowed: false,
                  requiredRole: 'distributor',
                  targetScreen: 'distributor-dashboard',
                  deniedReason: 'pending_distributor',
                  statusKind:
                    distInfo.reasonCode === 'pending'
                      ? 'pending'
                      : distInfo.reasonCode === 'missing_business'
                        ? 'missing'
                        : 'restricted',
                  detailMessage: getActiveLanguage() === 'hi' ? distInfo.messageHi : distInfo.messageEn,
                });
                setScreen('access-denied');
                return;
              }

              if (
                (loadedRole === 'retailer' || fetchedOwnedShop?.id) &&
                !bootAllowedRoles.includes('retailer') &&
                !bootAllowedRoles.includes('distributor')
              ) {
                const shopInfo = getBusinessRestrictionInfo(fetchedOwnedShop, 'retailer');
                setRole('customer');
                setAccessDeniedEval({
                  allowed: false,
                  requiredRole: 'retailer',
                  targetScreen: 'home',
                  deniedReason: 'pending_retailer',
                  statusKind:
                    shopInfo.reasonCode === 'pending'
                      ? 'pending'
                      : shopInfo.reasonCode === 'missing_business'
                        ? 'missing'
                        : 'restricted',
                  detailMessage: getActiveLanguage() === 'hi' ? shopInfo.messageHi : shopInfo.messageEn,
                });
                setScreen('access-denied');
                return;
              }

              // Strict single-role lock for all non-owner accounts.
              const lockedRole: UserRole = bootAllowedRoles[0] || 'customer';
              setAccessDeniedEval(null);
              setRole(lockedRole);
              writeBootHint(user.uid, {
                role: lockedRole,
                shopId: fetchedOwnedShop?.id || profile.shopId,
                distributorId: myDist?.id || profile.distributorId,
              });
              if (lockedRole === 'distributor') {
                setScreen((curr) =>
                  curr === 'welcome' ||
                  curr === 'role-select' ||
                  curr === 'home' ||
                  curr === 'access-denied'
                    ? 'distributor-dashboard'
                    : curr
                );
              } else if (lockedRole === 'retailer') {
                setScreen((curr) =>
                  curr === 'welcome' ||
                  curr === 'role-select' ||
                  curr === 'access-denied' ||
                  curr === 'distributor-dashboard' ||
                  curr === 'distributor-catalog' ||
                  curr === 'distributor-orders' ||
                  curr === 'distributor-profile'
                    ? 'home'
                    : curr
                );
              } else {
                setScreen((curr) =>
                  curr === 'welcome' ||
                  curr === 'role-select' ||
                  curr === 'access-denied' ||
                  curr === 'distributor-dashboard' ||
                  curr === 'distributor-catalog' ||
                  curr === 'distributor-orders' ||
                  curr === 'distributor-profile'
                    ? 'home'
                    : curr
                );
              }
            }
          }
        } else {
          setCustomerProfile((prev) => ({
            ...prev,
            fullName: prev.fullName || user.displayName || '',
            mobile: prev.mobile || user.phoneNumber || '',
            email: prev.email || user.email || '',
          }));
          setRetailerProfile((prev) => ({
            ...prev,
            fullName: prev.fullName || user.displayName || '',
            mobile: prev.mobile || user.phoneNumber || '',
            email: prev.email || user.email || '',
          }));

          const screenWhenMissingProfile = activeScreenRef.current;
          const isAuthOrRegFlow =
            authTransitionInFlightRef.current ||
            screenWhenMissingProfile === 'welcome' ||
            screenWhenMissingProfile === 'customer-register' ||
            screenWhenMissingProfile === 'retailer-register' ||
            screenWhenMissingProfile === 'distributor-register';
          const isVerifiedOwnerMissingDoc = isVerifiedOwnerAdmin(
            user.email,
            user.emailVerified,
            ADMIN_EMAIL
          );
          if (!isAuthOrRegFlow && !isVerifiedOwnerMissingDoc) {
            setAccessDeniedEval({
              allowed: false,
              requiredRole: 'customer',
              targetScreen: 'home',
              deniedReason: 'missing_profile',
            });
            setScreen('access-denied');
          }
        }
      } catch (err) {
        if (active) {
          const msg = formatFirestorePermissionError(err);
          if (msg) {
            setProfileSyncError(msg);
          }
        }
      } finally {
        profileTrace.stop();
        if (active) {
          setProfileLoadedUid(user.uid);
        }
      }
      },
      (authErr) => {
        if (!active) return;
        window.clearTimeout(readyFailsafe);
        bootTrace.stop();
        setAuthUser(null);
        setAuthReady(true);
        setProfileSyncError(
          authErr instanceof Error
            ? authErr.message
            : getActiveLanguage() === 'hi'
              ? 'प्रमाणीकरण सत्र सत्यापित करने में असमर्थ।'
              : 'Unable to verify authentication session.'
        );
      }
    );

    return () => {
      active = false;
      window.clearTimeout(readyFailsafe);
      unsub();
    };
  }, []);

  // Quantize customer GPS center to 0.02° (~2.2 KM) so minor GPS jitter doesn't restart the Firestore shop listener
  const shopGeoCenter = useMemo(() => {
    if (!customerProfile.locationConfirmed || !isValidLatLng(customerProfile.lat, customerProfile.lng)) {
      return null;
    }
    return {
      lat: Math.round(customerProfile.lat * 50) / 50,
      lng: Math.round(customerProfile.lng * 50) / 50,
    };
  }, [customerProfile.locationConfirmed, customerProfile.lat, customerProfile.lng]);

  // Real-time Firestore shops subscription (re-scopes only when geo cell changes)
  useEffect(() => {
    if (!authUser) return;

    setShopsLoading(true);
    setShopsError(null);
    const unsubShops = subscribeToVerifiedShops(
      authUser.uid,
      isAuthorizedAdmin,
      (liveShops) => {
        const mergedWithLiveMaterials = liveShops.map((s) => {
          const liveMats = liveMaterialsByShopRef.current[s.id];
          return liveMats !== undefined ? { ...s, materials: liveMats } : s;
        });
        setShops(mergedWithLiveMaterials);
        const owned = pickPreferredOwnedShop(mergedWithLiveMaterials, authUser.uid);
        if (owned) {
          setOwnedShop(owned);
          setActiveRetailerShopId(owned.id);
          setRetailerProfile((prev) => ({
            ...prev,
            fullName: prev.fullName || owned.ownerName,
            shopName: prev.shopName || owned.name,
            shopType: owned.shopType || prev.shopType,
            bio: prev.bio || owned.bio || '',
            ownerPhoto: owned.ownerPhoto || prev.ownerPhoto,
            shopPhoto: owned.shopPhoto || prev.shopPhoto,
            city: prev.city || owned.city,
            state: prev.state || owned.state,
            pincode: prev.pincode || owned.pincode,
            gstNumber: prev.gstNumber || owned.gstNumber,
            panNumber: prev.panNumber || owned.panNumber || '',
            upiId: prev.upiId || owned.upiId || '',
            mobile: prev.mobile || owned.contact,
            lat: owned.lat,
            lng: owned.lng,
            coverageAreaKm: owned.coverageAreaKm,
            fare5Km: owned.fare5Km,
            fare10Km: owned.fare10Km,
            fare15Km: owned.fare15Km,
            deliveryBaseFee: owned.deliveryBaseFee,
            deliveryExtraPerKm: owned.deliveryExtraPerKm,
          }));
        } else if (!isAuthorizedAdmin) {
          setActiveRetailerShopId((prevId) => {
            if (!prevId) return '';
            const matched = mergedWithLiveMaterials.find((s) => s.id === prevId);
            return matched && matched.ownerUid !== authUser.uid ? '' : prevId;
          });
        }
      },
      (status) => {
        setShopsLoading(status.loading);
        setShopsError(status.error);
        recordAdminSyncError('shops', status.error);
      },
      shopGeoCenter
    );

    return () => {
      unsubShops();
    };
  }, [authUser, isAuthorizedAdmin, shopGeoCenter?.lat, shopGeoCenter?.lng]);

  // Real-time wallet, account status, notifications, and admin directory subscriptions
  useEffect(() => {
    if (!authUser) return;

    const unsubTx = subscribeToWalletTransactions(authUser.uid, setTransactions);

    const unsubAccountStatus = subscribeToMyAccountStatus(authUser.uid, (st) => {
      setUserAccountStatus(st.accountStatus);
      setUserAdminNote(st.adminNote || '');
    });

    const unsubNotifs = subscribeToNotifications(authUser.uid, (liveNotifs) => {
      setNotifications(liveNotifs);
      if (!notifInitializedRef.current) {
        liveNotifs.forEach((n) => seenNotifIdsRef.current.add(n.id));
        notifInitializedRef.current = true;
        return;
      }
      for (const n of liveNotifs) {
        if (!seenNotifIdsRef.current.has(n.id)) {
          seenNotifIdsRef.current.add(n.id);
          if (!n.read) {
            const shouldAlert = canFireForegroundAlert(
              authUser.uid,
              n.orderId || '',
              n.type || 'status_update',
              n.title
            );
            if (shouldAlert) {
              showToast(n.title);
              if (typeof document === 'undefined' || document.visibilityState === 'visible') {
                showBrowserNotification(n.title, n.body, {
                  orderId: n.orderId,
                  type: n.type || 'status_update',
                  role: isAuthorizedAdmin && role === 'admin' ? 'admin' : role,
                });
              }
              void import('./utils/invoice')
                .then((m) =>
                  m.playOrderNotificationSound({ urgent: n.type === 'new_order' })
                )
                .catch(() => undefined);
            }
            if (n.type === 'new_order' && n.orderId && !n.orderId.startsWith('WO-')) {
              surfacedPendingOrderIdsRef.current.add(n.orderId);
              setActiveOrderId(n.orderId);
              setShowNewOrderModal(true);
            }
          }
        }
      }
    });

    let unsubUsers = () => {};
    if (isAuthorizedAdmin) {
      unsubUsers = subscribeToAllUsersAdmin(
        (list) => {
          recordAdminSyncError('users', null);
          setAllUsers(list);
        },
        (errMsg) => recordAdminSyncError('users', errMsg)
      );
    }

    return () => {
      unsubTx();
      unsubAccountStatus();
      unsubNotifs();
      unsubUsers();
    };
  }, [authUser, isAuthorizedAdmin]);

  // Admin-only real-time streams (subscriptions, complaints, auditLogs, server verify)
  useEffect(() => {
    if (!authUser || !isAuthorizedAdmin) {
      setAdminSubscriptions([]);
      setAdminComplaints([]);
      setAdminAuditLogs([]);
      setAdminServerVerified(null);
      return;
    }

    let active = true;
    const verifyAdminHybrid = async () => {
      const user = auth.currentUser;
      if (!user) {
        if (!active) return;
        setAdminServerVerified(false);
        recordAdminSyncError(
          'server',
          getActiveLanguage() === 'hi'
            ? 'सक्रिय फ़ायरबेस एडमिन सत्र नहीं मिला।'
            : 'No active Firebase admin session found.'
        );
        return;
      }
      const normalizedEmail = (user.email || '').trim().toLowerCase();
      if (!user.emailVerified || normalizedEmail !== ADMIN_EMAIL.toLowerCase()) {
        if (!active) return;
        setAdminServerVerified(false);
        recordAdminSyncError(
          'server',
          getActiveLanguage() === 'hi'
            ? 'सत्यापित प्रशासक ईमेल खाता आवश्यक है।'
            : 'Verified administrator email account is required.'
        );
        return;
      }
      // 1. Verify live Firestore access directly via Web SDK
      await getDocFromServer(doc(db, 'users', user.uid));
      // 2. Verify backend privileged Admin endpoint (AWS Amplify / configured API)
      const headers = await getAuthHeader();
      const { res, data: payload } = await fetchApiJson<{ authorized?: boolean; error?: string }>(
        '/api/admin/verify',
        { headers, timeoutMs: 8000 }
      );
      if (!active) return;
      if (res.ok && payload?.authorized !== false) {
        setAdminServerVerified(true);
        recordAdminSyncError('server', null);
      } else {
        setAdminServerVerified(false);
        recordAdminSyncError(
          'server',
          payload?.error || `Backend admin verification failed (HTTP ${res.status})`
        );
      }
    };
    void verifyAdminHybrid().catch((err) => {
      if (!active) return;
      setAdminServerVerified(false);
      recordAdminSyncError(
        'server',
        err instanceof Error
          ? err.message
          : getActiveLanguage() === 'hi'
            ? 'प्रशासक सत्यापन सर्वर से संपर्क नहीं हो सका।'
            : 'Unable to verify admin session with backend API.'
      );
    });

    const unsubSubs = subscribeToRetailerSubscriptionsAdmin(
      (list) => {
        recordAdminSyncError('subscriptions', null);
        setAdminSubscriptions(list);
      },
      (errMsg) => recordAdminSyncError('subscriptions', errMsg)
    );

    const unsubComplaints = subscribeToComplaintsAdmin(
      (list) => {
        recordAdminSyncError('complaints', null);
        setAdminComplaints(list);
      },
      (errMsg) => recordAdminSyncError('complaints', errMsg)
    );

    const unsubAudit = subscribeToAdminAuditLogs(
      (list) => {
        recordAdminSyncError('auditLogs', null);
        setAdminAuditLogs(list);
      },
      (errMsg) => recordAdminSyncError('auditLogs', errMsg)
    );

    const unsubFcmTokens = subscribeToAllFcmTokensAdmin(
      (list) => {
        recordAdminSyncError('fcmTokens', null);
        setAdminFcmTokens(list);
      },
      (errMsg) => recordAdminSyncError('fcmTokens', errMsg)
    );

    return () => {
      active = false;
      unsubSubs();
      unsubComplaints();
      unsubAudit();
      unsubFcmTokens();
    };
  }, [authUser, isAuthorizedAdmin]);

  // Listen to Service Worker notification clicks (background app) and clean cold-start query param
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (pendingDeepLinkOrder) {
      try {
        const u = new URL(window.location.href);
        if (
          u.searchParams.has('open_order') ||
          u.searchParams.has('notif_type') ||
          u.searchParams.has('target_role')
        ) {
          u.searchParams.delete('open_order');
          u.searchParams.delete('notif_type');
          u.searchParams.delete('target_role');
          window.history.replaceState({}, '', u.pathname + u.search + u.hash);
        }
      } catch {
        // Ignore history cleanup error
      }
    }

    const handleWindowClick = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        orderId?: string;
        notifType?: string;
        role?: string;
      }>).detail;
      if (detail && (detail.orderId || detail.notifType || detail.role)) {
        setPendingDeepLinkOrder({
          orderId: detail.orderId || '',
          notifType: detail.notifType,
          targetRole: detail.role,
        });
      }
    };
    window.addEventListener('opm-notification-click', handleWindowClick);

    if (!('serviceWorker' in navigator)) {
      return () => {
        window.removeEventListener('opm-notification-click', handleWindowClick);
      };
    }
    const handleSwMessage = (ev: MessageEvent) => {
      const payload = ev.data as {
        type?: string;
        orderId?: string;
        notifType?: string;
        role?: string;
      } | null;
      if (
        payload?.type === 'OPM_NOTIFICATION_CLICK' &&
        (payload.orderId || payload.notifType || payload.role)
      ) {
        setPendingDeepLinkOrder({
          orderId: payload.orderId || '',
          notifType: payload.notifType,
          targetRole: payload.role,
        });
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      window.removeEventListener('opm-notification-click', handleWindowClick);
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [pendingDeepLinkOrder]);

  // Resolve notification deep-link click -> open matching Order, Wholesale Order, or Role Dashboard
  useEffect(() => {
    if (!authUser || !pendingDeepLinkOrder) return;
    const targetId = pendingDeepLinkOrder.orderId || '';
    const notifType = pendingDeepLinkOrder.notifType || '';
    const targetRole = pendingDeepLinkOrder.targetRole || '';

    const ownedShopForDeepLink =
      pickPreferredOwnedShop(shops, authUser.uid) ??
      (ownedShop?.ownerUid === authUser.uid ? ownedShop : null);
    const ownedDistForDeepLink =
      pickPreferredOwnedDistributor(distributors, authUser.uid) ??
      (ownedDistributor?.ownerUid === authUser.uid ? ownedDistributor : null);
    const deepLinkCtx = {
      isAuthorizedAdmin,
      storedAccountRole,
      ownedShop: ownedShopForDeepLink,
      ownedDistributor: ownedDistForDeepLink,
    };

    if (targetId && targetId.startsWith('TEST-')) {
      showToast(
        getActiveLanguage() === 'hi'
          ? `मोबाइल Push Notification (${targetId}) सफलतापूर्वक खुला!`
          : `Opened via Mobile Push Notification (${targetId})!`
      );
      if (targetRole === 'admin' && isAuthorizedAdmin) {
        setRole('admin');
        setScreen('admin-dashboard');
      } else if (targetRole === 'distributor' && canAccessRole('distributor', deepLinkCtx)) {
        setRole('distributor');
        setScreen('distributor-dashboard');
      } else if (targetRole === 'retailer' && canAccessRole('retailer', deepLinkCtx)) {
        setRole('retailer');
        setScreen('home');
      } else {
        setRole('customer');
        setScreen('orders-list');
      }
      setPendingDeepLinkOrder(null);
      return;
    }

    if (targetRole === 'admin' && isAuthorizedAdmin) {
      setRole('admin');
      setScreen('admin-dashboard');
      setPendingDeepLinkOrder(null);
      return;
    }

    if (targetId.startsWith('WO-')) {
      const matchingWholesale = wholesaleOrders.find((wo) => wo.id === targetId);
      const wantsDistributor =
        targetRole === 'distributor' ||
        matchingWholesale?.distributorOwnerUid === authUser.uid;
      if (wantsDistributor && canAccessRole('distributor', deepLinkCtx)) {
        setRole('distributor');
        setHighlightedWholesaleOrderId(targetId);
        setScreen('distributor-orders');
      } else if (canAccessRole('retailer', deepLinkCtx)) {
        setRole('retailer');
        setHighlightedWholesaleOrderId(targetId);
        setScreen('retailer-distributors');
      } else {
        setRole('customer');
        setScreen('orders-list');
      }
      setPendingDeepLinkOrder(null);
      return;
    }

    if (targetId) {
      const matchingOrder = orders.find((o) => o.id === targetId);
      if (matchingOrder) {
        const wantsRetailer =
          matchingOrder.retailerUid === authUser.uid || targetRole === 'retailer';
        const isRetailerTarget = wantsRetailer && canAccessRole('retailer', deepLinkCtx);
        setRole(isRetailerTarget ? 'retailer' : 'customer');
        setActiveOrderId(matchingOrder.id);
        if (
          isRetailerTarget &&
          (notifType === 'new_order' || matchingOrder.status === 'Pending Acceptance')
        ) {
          setShowNewOrderModal(true);
          setScreen('home');
        } else {
          if (matchingOrder.status !== 'Rejected') {
            setBillOrderId(matchingOrder.id);
          }
          setScreen('track-order');
        }
        setPendingDeepLinkOrder(null);
        return;
      }
    }

    if (targetId.startsWith('cmp_') || notifType === 'complaint') {
      if (isAuthorizedAdmin) {
        setRole('admin');
        setScreen('admin-dashboard');
      } else {
        setScreen('profile');
      }
      setPendingDeepLinkOrder(null);
      return;
    }

    if (
      notifType === 'kyc' ||
      notifType === 'subscription' ||
      notifType === 'registration' ||
      !targetId
    ) {
      if (targetRole === 'distributor' && canAccessRole('distributor', deepLinkCtx)) {
        setRole('distributor');
        setScreen('distributor-dashboard');
      } else if (targetRole === 'retailer' && canAccessRole('retailer', deepLinkCtx)) {
        setRole('retailer');
        setScreen('home');
      } else {
        setRole('customer');
        setScreen('orders-list');
      }
      setPendingDeepLinkOrder(null);
    }
  }, [
    authUser,
    pendingDeepLinkOrder,
    orders,
    wholesaleOrders,
    isAuthorizedAdmin,
    storedAccountRole,
    shops,
    distributors,
    ownedDistributor,
  ]);

  const activeFcmRole: UserRole = isAuthorizedAdmin && role === 'admin' ? 'admin' : role;

  const handleEnablePushNotifications = useCallback(
    async (requestIfDefault = true): Promise<FcmTokenSyncResult | null> => {
      if (!authUser) return null;
      const syncRes = await initializeAndSyncFcmToken({
        uid: authUser.uid,
        role: activeFcmRole,
        userName: authUser.displayName || authUser.email || undefined,
        email: authUser.email || undefined,
        requestPermissionIfDefault: requestIfDefault,
      });
      setFcmSyncStatus(syncRes);
      const diag = await getFcmClientDiagnostics();
      setFcmDiagnostics(diag);
      return syncRes;
    },
    [authUser, activeFcmRole]
  );

  // Silently sync FCM token when already granted, attach foreground push listener, and handle token rotation
  useEffect(() => {
    if (!authUser) {
      void getFcmClientDiagnostics().then(setFcmDiagnostics);
      return;
    }

    let cancelled = false;
    let unsubForeground = () => {};
    let lastRefreshAtMs = 0;

    const getSyncPayload = () => ({
      uid: authUser.uid,
      role: activeFcmRole,
      userName:
        customerProfileRef.current.fullName ||
        authUser.displayName ||
        authUser.email ||
        undefined,
      email: authUser.email || undefined,
    });

    const runTokenRefresh = async (force = false, forceRotate = false) => {
      if (cancelled) return;
      const now = Date.now();
      if (!force && now - lastRefreshAtMs < 15_000) return;
      lastRefreshAtMs = now;
      const refreshed = await refreshFcmTokenIfPermitted({
        ...getSyncPayload(),
        forceRotate,
      });
      if (!cancelled && refreshed) {
        setFcmSyncStatus(refreshed);
        const diag = await getFcmClientDiagnostics();
        if (!cancelled) setFcmDiagnostics(diag);
      }
    };

    void (async () => {
      const syncRes = await initializeAndSyncFcmToken({
        ...getSyncPayload(),
        requestPermissionIfDefault: false,
      });
      if (!cancelled) setFcmSyncStatus(syncRes);
      const diag = await getFcmClientDiagnostics();
      if (!cancelled) setFcmDiagnostics(diag);

      unsubForeground = await subscribeForegroundFcmMessages((payload) => {
        const title = payload.notification?.title || payload.data?.title || 'OPM MART Alert';
        const body = payload.notification?.body || payload.data?.body || '';
        const orderId = payload.data?.orderId || '';
        const notifType = payload.data?.type || 'status_update';
        const targetRole = payload.data?.role || activeFcmRole;
        const notifImageUrl = payload.data?.imageUrl || payload.notification?.image || '';
        const shouldAlert = canFireForegroundAlert(authUser.uid, orderId, notifType, title);
        if (shouldAlert) {
          showToast(body ? `${title} — ${body}` : title, notifImageUrl || undefined);
          if (typeof document === 'undefined' || document.visibilityState === 'visible') {
            showBrowserNotification(title, body, {
              orderId,
              type: notifType,
              role: targetRole,
              url: payload.data?.url,
              imageUrl: notifImageUrl || undefined,
            });
          }
          void import('./utils/invoice')
            .then((m) =>
              m.playOrderNotificationSound({ urgent: notifType === 'new_order' })
            )
            .catch(() => undefined);
        }
        if (
          notifType === 'new_order' &&
          orderId &&
          !orderId.startsWith('WO-') &&
          (targetRole === 'retailer' || activeFcmRole === 'retailer')
        ) {
          setPendingDeepLinkOrder({ orderId, notifType, targetRole: 'retailer' });
        }
      });
    })();

    const handleVisibilityOrOnline = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void runTokenRefresh(false, false);
      }
    };
    const handleSwRefreshMsg = (ev: MessageEvent) => {
      if (ev.data?.type === 'OPM_FCM_TOKEN_REFRESH') {
        void runTokenRefresh(true, Boolean(ev.data?.forceRotate));
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleVisibilityOrOnline);
    }
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwRefreshMsg);
    }
    const refreshTimer =
      typeof window !== 'undefined'
        ? window.setInterval(() => {
            void runTokenRefresh(true);
          }, 30 * 60 * 1000)
        : null;

    return () => {
      cancelled = true;
      unsubForeground();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleVisibilityOrOnline);
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwRefreshMsg);
      }
      if (refreshTimer !== null && typeof window !== 'undefined') {
        window.clearInterval(refreshTimer);
      }
    };
  }, [authUser, activeFcmRole]);

  const adminShopsRef = useRef(shops);
  const adminDistributorsRef = useRef(distributors);
  adminShopsRef.current = shops;
  adminDistributorsRef.current = distributors;

  // Admin-only real-time catalog monitoring across all retailer materials & distributor products
  // Kept mounted once per admin session to avoid watch-target churn when shop/distributor arrays update.
  useEffect(() => {
    if (!authUser || !isAuthorizedAdmin) {
      setAdminMaterials([]);
      setAdminDistProducts([]);
      return;
    }

    const unsubAllMats = subscribeToAllMaterialsAdmin(
      adminShopsRef.current,
      (items) => {
        recordAdminSyncError('materials', null);
        setAdminMaterials(items);
      },
      (errMsg) => recordAdminSyncError('materials', errMsg)
    );

    const unsubAllDistProds = subscribeToAllDistributorProductsAdmin(
      adminDistributorsRef.current,
      (items) => {
        recordAdminSyncError('distributorProducts', null);
        setAdminDistProducts(items);
      },
      (errMsg) => recordAdminSyncError('distributorProducts', errMsg)
    );

    return () => {
      unsubAllMats();
      unsubAllDistProds();
    };
  }, [authUser, isAuthorizedAdmin]);

  // Role-scoped Orders & Projects listeners (1 query per role instead of scanning both)
  useEffect(() => {
    if (!authUser) return;
    const effectiveRole: UserRole = isAuthorizedAdmin ? 'admin' : role;
    const unsubOrders = subscribeToUserOrders(
      authUser.uid,
      isAuthorizedAdmin,
      (liveOrders) => {
        recordAdminSyncError('orders', null);
        setOrders(liveOrders);
        if (liveOrders.length > 0) {
          setActiveOrderId((curr) => curr || liveOrders[0].id);
        }
      },
      effectiveRole,
      (errMsg) => recordAdminSyncError('orders', errMsg)
    );

    let unsubProjects: () => void = () => {};
    if (effectiveRole === 'customer' || effectiveRole === 'retailer') {
      projectsHeadRef.current = [];
      projectsExtraRef.current = [];
      projectsPaginationRef.current = {
        pageCursor: null,
        hasMore: false,
        hasLoadedExtra: false,
      };
      setHasMoreProjects(false);
      setLoadingMoreProjects(false);

      const syncMergedProjects = () => {
        const mergedMap = new Map<string, ProjectItem>();
        for (const p of projectsHeadRef.current) mergedMap.set(p.id, p);
        for (const p of projectsExtraRef.current) {
          if (!mergedMap.has(p.id)) mergedMap.set(p.id, p);
        }
        setProjects(Array.from(mergedMap.values()));
      };

      unsubProjects = subscribeToProjects(
        authUser.uid,
        (headProjects) => {
          projectsHeadRef.current = headProjects;
          syncMergedProjects();
        },
        60,
        (meta) => {
          if (!projectsPaginationRef.current.hasLoadedExtra) {
            projectsPaginationRef.current.pageCursor = meta.lastDoc;
            projectsPaginationRef.current.hasMore = meta.hasMore;
            setHasMoreProjects(meta.hasMore);
          }
        }
      );
    } else {
      projectsHeadRef.current = [];
      projectsExtraRef.current = [];
      setHasMoreProjects(false);
      setLoadingMoreProjects(false);
    }

    if (effectiveRole === 'customer') {
      setDistributors([]);
    }
    const unsubDistributors =
      effectiveRole === 'distributor' ||
      effectiveRole === 'retailer' ||
      effectiveRole === 'admin'
        ? subscribeToDistributors(
            authUser.uid,
            isAuthorizedAdmin,
            (items) => {
              recordAdminSyncError('distributors', null);
              setDistributors(items);
            },
            (errMsg) => recordAdminSyncError('distributors', errMsg)
          )
        : () => {};

    const unsubWholesale =
      effectiveRole === 'distributor' || effectiveRole === 'retailer' || effectiveRole === 'admin'
        ? subscribeToWholesaleOrders(
            authUser.uid,
            isAuthorizedAdmin,
            effectiveRole,
            (items) => {
              recordAdminSyncError('wholesaleOrders', null);
              setWholesaleOrders(items);
            },
            (errMsg) => recordAdminSyncError('wholesaleOrders', errMsg)
          )
        : () => {};

    return () => {
      unsubOrders();
      unsubProjects();
      unsubDistributors();
      unsubWholesale();
    };
  }, [authUser, isAuthorizedAdmin, role]);

  // Only stream full directory shops when Distributor role is active OR Customer opens City Directory
  useEffect(() => {
    if (!authUser) return;
    const effectiveRole: UserRole = isAuthorizedAdmin ? 'admin' : role;
    const needsDirectoryStream =
      effectiveRole === 'distributor' ||
      (effectiveRole === 'customer' && (screen === 'city-discovery' || directoryBrowseMode));
    if (!needsDirectoryStream) return;

    return subscribeToDistrictRetailerShops(
      setDistrictShops,
      (errMsg) => setDistrictShopsSyncError(errMsg || ''),
      setRawLoadedDistrictShops
    );
  }, [authUser, isAuthorizedAdmin, role, screen === 'city-discovery', directoryBrowseMode]);

  const myDistributor = useMemo(
    () =>
      distributors.find((d) => authUser && d.ownerUid === authUser.uid) ??
      ownedDistributor,
    [distributors, ownedDistributor, authUser]
  );

  useEffect(() => {
    if (!authUser || role !== 'distributor' || !myDistributor) {
      setDistributorProducts([]);
      return;
    }
    return subscribeToDistributorProducts(
      myDistributor.id,
      authUser.uid,
      true,
      setDistributorProducts
    );
  }, [authUser, role, myDistributor?.id]);

  const myDistributorApproved = Boolean(myDistributor && isApprovedActiveDistributor(myDistributor));

  useEffect(() => {
    if (!authUser || role !== 'distributor' || !myDistributor || !myDistributorApproved) {
      return;
    }
    let cancelled = false;
    void fetchTargetedDistrictRetailerShops(
      myDistributor.state,
      myDistributor.district,
      250
    ).then((targeted) => {
      if (cancelled || targeted.length === 0) return;
      setExtraDistributorShops((prev) => {
        const map = new Map<string, Shop>();
        for (const s of prev) map.set(s.id, s);
        for (const s of targeted) map.set(s.id, s);
        return Array.from(map.values());
      });
    });
    return () => {
      cancelled = true;
    };
  }, [
    authUser?.uid,
    role,
    myDistributor?.id,
    myDistributor?.state,
    myDistributor?.district,
    myDistributorApproved,
  ]);

  const handleLoadMoreDistributorRetailers = async () => {
    if (
      !authUser ||
      role !== 'distributor' ||
      !myDistributor ||
      !isApprovedActiveDistributor(myDistributor) ||
      loadingMoreDistShops
    ) {
      return;
    }
    setLoadingMoreDistShops(true);
    try {
      const page = await fetchVerifiedRetailerShopsPage({
        pageSize: 150,
        kycCursor: distShopCursors.initialized ? distShopCursors.kycCursor : null,
        flagCursor: distShopCursors.initialized ? distShopCursors.flagCursor : null,
      });
      if (page.shops.length > 0) {
        setExtraDistributorShops((prev) => {
          const map = new Map<string, Shop>();
          for (const s of prev) map.set(s.id, s);
          for (const s of page.shops) map.set(s.id, s);
          return Array.from(map.values());
        });
      }
      setDistShopCursors({
        kycCursor: page.kycCursor,
        flagCursor: page.flagCursor,
        hasMore: page.hasMore,
        initialized: true,
      });
    } finally {
      setLoadingMoreDistShops(false);
    }
  };

  const mergedDistributorDistrictShops = useMemo(() => {
    const map = new Map<string, Shop>();
    for (const s of shops) {
      if (isApprovedActiveRetailer(s)) map.set(s.id, s);
    }
    for (const s of extraDistributorShops) {
      if (isApprovedActiveRetailer(s)) map.set(s.id, s);
    }
    for (const s of districtShops) {
      if (isApprovedActiveRetailer(s)) map.set(s.id, s);
    }
    return Array.from(map.values());
  }, [shops, districtShops, extraDistributorShops]);

  useEffect(() => {
    if (
      !authUser ||
      role !== 'distributor' ||
      !myDistributor ||
      !isApprovedActiveDistributor(myDistributor)
    ) {
      return;
    }
    const shopsInMyDistrict = mergedDistributorDistrictShops.filter((shop) => {
      if (!isApprovedActiveRetailer(shop)) return false;
      const { districtDisplay, stateDisplay } = resolveShopDistrictAndState(shop);
      return doesDistrictAndStateMatch(
        myDistributor.state,
        myDistributor.district,
        stateDisplay,
        districtDisplay,
        {
          allowNearby: false,
          aPincode: myDistributor.pincode,
          bPincode: shop.pincode,
        }
      );
    });
    const missingIds = shopsInMyDistrict
      .map((s) => s.id)
      .filter((id) => !hydratedDistrictShopIdsRef.current.has(id));
    if (missingIds.length === 0) return;

    missingIds.forEach((id) => hydratedDistrictShopIdsRef.current.add(id));
    let cancelled = false;
    void hydrateShopMaterialsBatch(missingIds)
      .then((fetched) => {
        if (cancelled) return;
        if (fetched.size === 0) return;
        setDistrictShopMaterialsById((prev) => {
          const next = new Map(prev);
          for (const [shopId, items] of fetched.entries()) {
            next.set(shopId, items);
          }
          return next;
        });
      })
      .catch(() => {
        missingIds.forEach((id) => hydratedDistrictShopIdsRef.current.delete(id));
      });

    return () => {
      cancelled = true;
    };
  }, [
    authUser?.uid,
    role,
    myDistributor?.id,
    myDistributor?.state,
    myDistributor?.district,
    myDistributor?.pincode,
    myDistributorApproved,
    mergedDistributorDistrictShops,
  ]);

  const hydratedDistrictShopsForDistributor = useMemo(() => {
    if (districtShopMaterialsById.size === 0) return mergedDistributorDistrictShops;
    return mergedDistributorDistrictShops.map((shop) => {
      const mats = districtShopMaterialsById.get(shop.id);
      return mats ? { ...shop, materials: mats } : shop;
    });
  }, [mergedDistributorDistrictShops, districtShopMaterialsById]);

  const rawDiagnosticShopsForDistributor = useMemo(() => {
    const map = new Map<string, Shop>();
    for (const s of [...shops, ...rawLoadedDistrictShops, ...extraDistributorShops, ...districtShops]) {
      const mats = districtShopMaterialsById.get(s.id);
      map.set(s.id, mats ? { ...s, materials: mats } : s);
    }
    return Array.from(map.values());
  }, [shops, rawLoadedDistrictShops, extraDistributorShops, districtShops, districtShopMaterialsById]);

  const matchingRetailersForDistributor = useMemo(
    () =>
      myDistributor && isApprovedActiveDistributor(myDistributor)
        ? findSmartCategoryRetailersForDistributor({
            distributor: myDistributor,
            shops: hydratedDistrictShopsForDistributor,
          })
        : [],
    [myDistributor, hydratedDistrictShopsForDistributor]
  );

  const allDistrictRetailersForDistributor = useMemo(
    () =>
      myDistributor
        ? findMatchingRetailersForDistributor({
            distributor: myDistributor,
            shops: districtShops,
            includeAllCategories: true,
          })
        : [],
    [myDistributor, districtShops]
  );

  const matchingRetailersWithNearby = useMemo(
    () =>
      myDistributor
        ? findMatchingRetailersForDistributor({
            distributor: myDistributor,
            shops: districtShops,
            includeNearbyDistricts: true,
            includeAllCategories: true,
          })
        : [],
    [myDistributor, districtShops]
  );

  // Handle Stripe checkout return query parameters via backend verification API
  useEffect(() => {
    if (!authReady || !authUser) return;
    const params = new URLSearchParams(window.location.search);
    const paymentStatus = params.get('payment_status');
    const orderId = params.get('order_id');
    const sessionId = params.get('session_id');
    if (!paymentStatus || !orderId) return;

    const cleanUrl = () => {
      window.history.replaceState({}, '', window.location.pathname);
    };

    if (paymentStatus === 'success') {
      cleanUrl();
      setActiveOrderId(orderId);
      setScreen('track-order');
      if (!sessionId) {
        showToast(
          isHi
            ? `ऑर्डर ${orderId} Firestore में सहेजा गया है। भुगतान सत्र आईडी नहीं मिली।`
            : `Order ${orderId} is saved in Firestore. Missing payment session ID for verification.`
        );
        return;
      }
      void (async () => {
        try {
          const headers = await getAuthHeader();
          const { res, data } = await fetchApiJson<{
            paid?: boolean;
            paymentStatus?: string;
            error?: string;
          }>(`/api/payments/verify-session/${encodeURIComponent(sessionId)}`, {
            headers,
            timeoutMs: 12000,
          });
          if (res.ok && data?.paid) {
            await markOrderPaymentConfirmed(orderId, sessionId);
            showToast(
              isHi
                ? `ऑर्डर ${orderId} का ऑनलाइन भुगतान सत्यापित हो गया!`
                : `Online payment verified for order ${orderId}!`
            );
          } else {
            showToast(
              data?.error ||
                (isHi
                  ? `ऑर्डर ${orderId} के भुगतान की पुष्टि अभी लंबित है (${data?.paymentStatus || res.status})।`
                  : `Payment confirmation for order ${orderId} is pending (${data?.paymentStatus || res.status}).`)
            );
          }
        } catch (err) {
          showToast(
            err instanceof Error
              ? err.message
              : isHi
                ? `ऑर्डर ${orderId} का ऑनलाइन भुगतान सत्यापन विफल रहा।`
                : `Unable to verify online payment for order ${orderId}.`
          );
        }
      })();
    } else if (paymentStatus === 'cancelled') {
      cleanUrl();
      setActiveOrderId(orderId);
      setScreen('track-order');
      showToast(translateByKey('cart.paymentCancelledToast', { id: orderId }));
    }
  }, [authReady, authUser, isHi]);

  // Resolve shared shop/product deep link (?shopId=...&productId=...) once user is signed in
  useEffect(() => {
    if (!authReady || !authUser || !pendingSharedTarget?.shopId) return;
    let cancelled = false;
    const target = pendingSharedTarget;

    setSelectedShopId(target.shopId);
    setDirectoryBrowseMode(true);
    setScreen('shop-details');
    setSharedShopStatus('loading');

    const cleanSharedUrlParams = () => {
      try {
        const u = new URL(window.location.href);
        ['shopId', 'shop', 'productId', 'product', 'materialId'].forEach((k) =>
          u.searchParams.delete(k)
        );
        window.history.replaceState({}, '', u.pathname + u.search + u.hash);
      } catch {
        // Ignore history restrictions
      }
    };

    void (async () => {
      try {
        const existingShop =
          shops.find((s) => s.id === target.shopId) ??
          directoryShops.find((s) => s.id === target.shopId) ??
          null;

        const fetchedRes = existingShop
          ? { shop: existingShop, accessDenied: false }
          : await getShopById(target.shopId);
        if (cancelled) return;

        if (fetchedRes.accessDenied) {
          setSharedShopRecord(null);
          setSharedShopStatus('pending-kyc');
          showToast(
            isHi
              ? 'यह दुकान अभी Admin KYC सत्यापन के अधीन है, स्वीकृति के बाद दिखाई देगी।'
              : 'This shop is pending Admin KYC verification before it can be viewed.'
          );
        } else if (!fetchedRes.shop) {
          setSharedShopRecord(null);
          setSharedShopStatus('not-found');
        } else {
          const liveMats = liveMaterialsByShopRef.current[fetchedRes.shop.id];
          const hydratedShop =
            liveMats !== undefined ? { ...fetchedRes.shop, materials: liveMats } : fetchedRes.shop;
          setSharedShopRecord(hydratedShop);
          setSharedShopStatus('loaded');

          if (target.productId) {
            const existingMat = hydratedShop.materials.find((m) => m.id === target.productId);
            if (existingMat) {
              setSharedInitialProduct(existingMat);
            } else {
              const directMat = await getShopMaterialById(target.shopId, target.productId).catch(
                () => null
              );
              if (!cancelled && directMat) {
                setSharedInitialProduct(directMat);
              }
            }
          }
        }
      } catch {
        if (!cancelled) {
          setSharedShopStatus('error');
        }
      } finally {
        if (!cancelled) {
          persistPendingSharedTarget(null);
          setPendingSharedTarget(null);
          cleanSharedUrlParams();
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, authUser, pendingSharedTarget]);

  const navigate = (next: AppScreen) => {
    const ownedShopNow = authUser
      ? pickPreferredOwnedShop(shops, authUser.uid) ??
        (ownedShop?.ownerUid === authUser.uid ? ownedShop : null)
      : null;
    const ownedDistNow = authUser
      ? pickPreferredOwnedDistributor(distributors, authUser.uid) ??
        (ownedDistributor?.ownerUid === authUser.uid ? ownedDistributor : null)
      : null;
    const navCtx = {
      isAuthorizedAdmin,
      storedAccountRole,
      ownedShop: ownedShopNow,
      ownedDistributor: ownedDistNow,
    };
    const safeNext =
      next === 'welcome' ||
      next === 'customer-register' ||
      next === 'retailer-register' ||
      next === 'distributor-register'
        ? next
        : isScreenAuthorizedForRole(next, role, navCtx)
          ? next
          : getHomeScreenForRole(
              canAccessRole(role, navCtx)
                ? role
                : resolveAuthorizedRoles(navCtx)[0] || 'customer'
            );

    if (safeNext !== next) {
      const targetRoleReq: UserRole =
        next === 'admin-dashboard'
          ? 'admin'
          : next.startsWith('distributor-')
            ? 'distributor'
            : 'retailer';
      setAccessDeniedEval(evaluateUrlAccess({ requiredRole: targetRoleReq, targetScreen: next, rawPath: `/${next}` }, navCtx));
      setScreen('access-denied');
      setMobileMenuOpen(false);
      setShowNotifDropdown(false);
      window.scrollTo(0, 0);
      return;
    }

    setAccessDeniedEval(null);
    if (safeNext !== 'add-material') {
      setEditingMaterial(null);
    }
    setHistory((prev) => (screen !== safeNext ? [...prev.slice(-8), screen] : prev));
    setScreen(safeNext);
    setMobileMenuOpen(false);
    setShowNotifDropdown(false);
    window.scrollTo(0, 0);
  };

  const goBack = () => {
    setEditingMaterial(null);
    if (history.length > 0) {
      const prev = history[history.length - 1];
      setHistory((h) => h.slice(0, -1));
      setScreen(prev);
    } else {
      setScreen(
        role === 'admin'
          ? 'admin-dashboard'
          : role === 'distributor'
            ? 'distributor-dashboard'
            : 'home'
      );
    }
  };

  const handleAuthenticatedRole = async (
    selectedRole: UserRole,
    verifiedPhone?: string,
    options?: { forceRefresh?: boolean }
  ) => {
    const user = auth.currentUser;
    if (!user) {
      throw new Error(t('auth.sessionNotFound'));
    }
    const forceRefresh = Boolean(options?.forceRefresh);

    authTransitionInFlightRef.current = true;
    try {
      // Use cached ID token to avoid extra network latency unless claims need refresh
      await withTimeout(
        user.getIdToken(false),
        6000,
        isHi ? 'प्रमाणीकरण टोकन जाँच का समय समाप्त हो गया।' : 'Authentication token check timed out.'
      );

      const isOwnerAccount = isVerifiedOwnerAdmin(user.email, user.emailVerified, ADMIN_EMAIL);

      // Verified Owner signing in opens the exact portal they chose (while keeping Switch Portal with all 4).
      if (isOwnerAccount) {
        setStoredAccountRole('admin');
        setAccessDeniedEval(null);
        const ownerRole: UserRole =
          selectedRole === 'retailer'
            ? 'retailer'
            : selectedRole === 'distributor'
              ? 'distributor'
              : selectedRole === 'customer'
                ? 'customer'
                : 'admin';
        writeBootHint(user.uid, { role: ownerRole });
        setRole(ownerRole);
        setHistory([]);
        setScreen(
          ownerRole === 'admin'
            ? 'admin-dashboard'
            : ownerRole === 'distributor'
              ? 'distributor-dashboard'
              : 'home'
        );
        void initializeAndSyncFcmToken({
          uid: user.uid,
          role: 'admin',
          userName: user.displayName || user.email || undefined,
          email: user.email || undefined,
          requestPermissionIfDefault: true,
        })
          .then((syncRes) => {
            setFcmSyncStatus(syncRes);
            return getFcmClientDiagnostics().then(setFcmDiagnostics);
          })
          .catch(() => undefined);
        return;
      }

      if (selectedRole === 'admin') {
        const msg = t('auth.adminRestricted', { email: ADMIN_EMAIL });
        showToast(msg);
        throw new Error(msg);
      }

      const existing = await withTimeout(
        getUserProfile(user.uid, { forceRefresh: true }),
        15000,
        isHi
          ? 'फ़ायरबेस फ़ायरस्टोर से जुड़ने में असमर्थ। कृपया इंटरनेट जांचें और पुनः प्रयास करें।'
          : 'Unable to connect to Firebase Firestore. Please check your internet connection and retry.'
      );

      if (existing && (!isValidUserRole(existing.role) || existing.role === 'admin')) {
        const msg = isHi
          ? 'आपके खाते की भूमिका (role) अमान्य या अनधिकृत है। कृपया Admin से संपर्क करें।'
          : 'Your account has an invalid or unauthorized role. Customer Dashboard was not opened.';
        setAccessDeniedEval({
          allowed: false,
          requiredRole: 'customer',
          targetScreen: 'home',
          deniedReason: 'invalid_role',
          detailMessage: msg,
        });
        setScreen('access-denied');
        showToast(msg);
        return;
      }

      if (existing) {
        setUserAccountStatus(
          existing.accountStatus === 'blocked' || existing.accountStatus === 'deactivated'
            ? existing.accountStatus
            : 'active'
        );
        setUserAdminNote(existing.adminNote || '');
      }

      // Always verify actual owned Retailer shop & Distributor records before granting any business role.
      // On forceRefresh (e.g. "Check Approval Status"), bypass stale React state and read live from Firestore server.
      let ownedDist: Distributor | null = forceRefresh
        ? null
        : pickPreferredOwnedDistributor(distributors, user.uid, existing?.distributorId) ??
          (ownedDistributor?.ownerUid === user.uid ? ownedDistributor : null);
      let distLookupFailed = false;
      if (!ownedDist) {
        try {
          ownedDist = await withTimeout(
            getDistributorByOwnerUid(user.uid, { forceRefresh }),
            14000,
            isHi ? 'वितरक विवरण प्राप्त करने का समय समाप्त हो गया।' : 'Distributor lookup timed out.'
          );
        } catch {
          distLookupFailed = true;
          ownedDist = null;
        }
      }
      if (!ownedDist && existing?.distributorId) {
        try {
          const directDist = await withTimeout(
            getDistributorById(existing.distributorId, { forceRefresh }),
            12000,
            isHi ? 'वितरक विवरण प्राप्त करने का समय समाप्त हो गया।' : 'Distributor lookup timed out.'
          );
          if (directDist && directDist.ownerUid === user.uid) {
            ownedDist = directDist;
            distLookupFailed = false;
          }
        } catch {
          distLookupFailed = true;
        }
      }
      if (ownedDist) {
        setOwnedDistributor(ownedDist);
      } else if (forceRefresh && !distLookupFailed) {
        setOwnedDistributor(null);
      }

      let fetchedOwnedShop: Shop | null = forceRefresh
        ? null
        : pickPreferredOwnedShop(shops, user.uid, existing?.shopId) ??
          (ownedShop?.ownerUid === user.uid ? ownedShop : null);
      let shopLookupFailed = false;
      if (!fetchedOwnedShop) {
        try {
          fetchedOwnedShop = await withTimeout(
            getShopByOwnerUid(user.uid, { forceRefresh }),
            14000,
            isHi ? 'दुकान विवरण प्राप्त करने का समय समाप्त हो गया।' : 'Shop lookup timed out.'
          );
        } catch {
          shopLookupFailed = true;
          fetchedOwnedShop = null;
        }
      }
      if (!fetchedOwnedShop && existing?.shopId) {
        try {
          const directShopRes = await withTimeout(
            getShopById(existing.shopId, { forceRefresh }),
            12000,
            isHi ? 'दुकान विवरण प्राप्त करने का समय समाप्त हो गया।' : 'Shop lookup timed out.'
          );
          if (directShopRes.shop && directShopRes.shop.ownerUid === user.uid) {
            fetchedOwnedShop = directShopRes.shop;
            shopLookupFailed = false;
          }
        } catch {
          shopLookupFailed = true;
        }
      }
      if (fetchedOwnedShop && forceRefresh) {
        setShops((prev) => {
          const idx = prev.findIndex((s) => s.id === fetchedOwnedShop!.id);
          if (idx === -1) return [fetchedOwnedShop!, ...prev];
          const next = [...prev];
          next[idx] = { ...fetchedOwnedShop!, materials: prev[idx].materials };
          return next;
        });
      }

      const existingStoredRole: UserRole =
        existing && isValidUserRole(existing.role) ? existing.role : 'customer';

      if (
        (existingStoredRole === 'retailer' && !fetchedOwnedShop && shopLookupFailed) ||
        (existingStoredRole === 'distributor' && !ownedDist && distLookupFailed) ||
        (selectedRole === 'retailer' && !fetchedOwnedShop && shopLookupFailed) ||
        (selectedRole === 'distributor' && !ownedDist && distLookupFailed)
      ) {
        const msg = isHi
          ? 'आपके व्यवसाय प्रोफ़ाइल का सत्यापन नहीं हो सका। कृपया इंटरनेट जाँचें और पुनः प्रयास करें।'
          : 'Could not verify your business profile from Firestore. Please check your connection and try again.';
        setAccessDeniedEval({
          allowed: false,
          requiredRole:
            existingStoredRole === 'distributor' || selectedRole === 'distributor'
              ? 'distributor'
              : 'retailer',
          targetScreen:
            existingStoredRole === 'distributor' || selectedRole === 'distributor'
              ? 'distributor-dashboard'
              : 'home',
          deniedReason: 'lookup_failed',
          detailMessage: msg,
        });
        setScreen('access-denied');
        showToast(msg);
        return;
      }

      const resolvedPersistedRole = resolvePersistableProfileRole(
        existingStoredRole,
        fetchedOwnedShop,
        ownedDist
      );

      if (!existing) {
        const initialMobile = verifiedPhone || user.phoneNumber || '';
        const initialEmail = user.email || '';
        const initialName = user.displayName || t('nav.customer');

        // Brand-new users ALWAYS start as 'customer' until KYC registration creates their shop/distributor.
        await saveUserProfile(user.uid, {
          role: 'customer',
          fullName: initialName,
          mobile: initialMobile,
          email: initialEmail,
          preferredLanguage: language,
          lat: customerProfile.lat || 0,
          lng: customerProfile.lng || 0,
          locationConfirmed: Boolean(customerProfile.locationConfirmed),
        });
        setCustomerProfile((prev) => ({
          ...prev,
          fullName: initialName,
          mobile: initialMobile || prev.mobile,
          email: initialEmail || prev.email,
        }));
        if (selectedRole === 'retailer') {
          setRetailerProfile((prev) => ({
            ...prev,
            fullName: initialName,
            mobile: initialMobile || prev.mobile,
            email: initialEmail || prev.email,
          }));
        }
      } else {
        syncLanguageFromProfile(existing.preferredLanguage);
        setCustomerProfile((prev) => ({
          ...prev,
          fullName: existing.fullName || user.displayName || prev.fullName,
          mobile: verifiedPhone || existing.mobile || user.phoneNumber || prev.mobile,
          email: existing.email || user.email || prev.email,
          villageLocality: existing.villageLocality || prev.villageLocality,
          town: existing.town || prev.town,
          city: existing.city || prev.city,
          district: existing.district || prev.district,
          tehsil: existing.tehsil || prev.tehsil,
          state: existing.state || prev.state,
          address: existing.address || prev.address,
          pincode: existing.pincode || prev.pincode,
          lat: existing.lat || prev.lat,
          lng: existing.lng || prev.lng,
          locationConfirmed: existing.locationConfirmed,
          photoUrl: existing.photoUrl || prev.photoUrl || '',
        }));

        // Never overwrite existing.role when syncing phone / shopId / distributorId.
        const needsPhoneSync = Boolean(verifiedPhone && !existing.mobile);
        const needsDistLink = Boolean(ownedDist && !existing.distributorId);
        const needsShopLink = Boolean(fetchedOwnedShop && !existing.shopId);
        if (needsPhoneSync || needsDistLink || needsShopLink) {
          void saveUserProfile(user.uid, {
            ...existing,
            role: resolvedPersistedRole,
            mobile: verifiedPhone || existing.mobile,
            shopId: fetchedOwnedShop?.id || existing.shopId,
            distributorId: ownedDist?.id || existing.distributorId,
          }).catch(() => undefined);
        }
      }

      if (fetchedOwnedShop) {
        setOwnedShop(fetchedOwnedShop);
        setActiveRetailerShopId(fetchedOwnedShop.id);
        setRetailerProfile((prev) => ({
          ...prev,
          fullName: fetchedOwnedShop.ownerName || prev.fullName,
          shopName: fetchedOwnedShop.name || prev.shopName,
          shopType: fetchedOwnedShop.shopType || prev.shopType,
          bio: fetchedOwnedShop.bio || prev.bio,
          ownerPhoto: fetchedOwnedShop.ownerPhoto || prev.ownerPhoto,
          shopPhoto: fetchedOwnedShop.shopPhoto || prev.shopPhoto,
          villageLocality: fetchedOwnedShop.villageLocality || prev.villageLocality,
          town: fetchedOwnedShop.town || prev.town,
          city: fetchedOwnedShop.city || prev.city,
          tehsil: fetchedOwnedShop.tehsil || prev.tehsil,
          district: fetchedOwnedShop.district || prev.district,
          state: fetchedOwnedShop.state || prev.state,
          pincode: fetchedOwnedShop.pincode || prev.pincode,
          country: fetchedOwnedShop.country || prev.country,
          locationSource: fetchedOwnedShop.locationSource || prev.locationSource,
          gstNumber: fetchedOwnedShop.gstNumber || prev.gstNumber,
          panNumber: fetchedOwnedShop.panNumber || prev.panNumber,
          upiId: fetchedOwnedShop.upiId || prev.upiId,
          mobile: fetchedOwnedShop.contact || prev.mobile,
          lat: fetchedOwnedShop.lat || prev.lat,
          lng: fetchedOwnedShop.lng || prev.lng,
          coverageAreaKm: fetchedOwnedShop.coverageAreaKm,
          fare5Km: fetchedOwnedShop.fare5Km,
          fare10Km: fetchedOwnedShop.fare10Km,
          fare15Km: fetchedOwnedShop.fare15Km,
          deliveryBaseFee: fetchedOwnedShop.deliveryBaseFee,
          deliveryExtraPerKm: fetchedOwnedShop.deliveryExtraPerKm,
        }));
      } else if (!shopLookupFailed) {
        setOwnedShop(null);
        setActiveRetailerShopId('');
      }

      const resolution = resolvePostLoginRole(selectedRole, {
        isAuthorizedAdmin: false,
        storedAccountRole: resolvedPersistedRole,
        ownedShop: fetchedOwnedShop,
        ownedDistributor: ownedDist,
        hasExistingProfile: Boolean(existing),
        locationConfirmed: Boolean(existing?.locationConfirmed),
      });

      setStoredAccountRole(resolvedPersistedRole);
      writeBootHint(user.uid, {
        role: resolution.targetRole,
        shopId: fetchedOwnedShop?.id || existing?.shopId,
        distributorId: ownedDist?.id || existing?.distributorId,
      });
      setRole(resolution.targetRole);
      setHistory([]);

      // Sync FCM token using the verified authorized role (never a spoofed login selection).
      void initializeAndSyncFcmToken({
        uid: user.uid,
        role: resolution.targetRole,
        userName: user.displayName || user.email || undefined,
        email: user.email || undefined,
        requestPermissionIfDefault: true,
      })
        .then((syncRes) => {
          setFcmSyncStatus(syncRes);
          return getFcmClientDiagnostics().then(setFcmDiagnostics);
        })
        .catch(() => undefined);

      if (resolution.deniedPortal === 'retailer') {
        showToast(
          isHi
            ? resolution.needsRegistrationPortal === 'retailer'
              ? 'यह खाता अभी स्वीकृत विक्रेता (Retailer) नहीं है। केवल Customer Mode खुला है।'
              : 'Distributor खाते को Retailer Mode की अनुमति नहीं है।'
            : resolution.needsRegistrationPortal === 'retailer'
              ? 'This account is not an approved Retailer. Opened Customer Mode only.'
              : 'Distributor accounts do not have access to Retailer Mode.'
        );
      } else if (resolution.deniedPortal === 'distributor') {
        showToast(
          isHi
            ? resolution.needsRegistrationPortal === 'distributor'
              ? 'यह खाता अभी स्वीकृत वितरक (Distributor) नहीं है। केवल Customer Mode खुला है।'
              : 'Retailer खाते को Distributor Mode की अनुमति नहीं है।'
            : resolution.needsRegistrationPortal === 'distributor'
              ? 'This account is not an approved Distributor. Opened Customer Mode only.'
              : 'Retailer accounts do not have access to Distributor Mode.'
        );
      } else if (resolution.pendingApprovalPortal === 'retailer') {
        const shopInfo = getBusinessRestrictionInfo(fetchedOwnedShop, 'retailer');
        showToast(isHi ? shopInfo.messageHi : shopInfo.messageEn);
      } else if (resolution.pendingApprovalPortal === 'distributor') {
        const distInfo = getBusinessRestrictionInfo(ownedDist, 'distributor');
        showToast(isHi ? distInfo.messageHi : distInfo.messageEn);
      }

      // Cross-check server-side authorization capabilities non-blockingly using Firebase ID token.
      void user
        .getIdToken(false)
        .then((idToken) =>
          fetch(resolveApiUrl('/api/auth/session-capabilities'), {
            headers: { Authorization: `Bearer ${idToken}` },
          })
        )
        .then((res) => (res.ok ? res.json() : null))
        .then((caps) => {
          if (caps && caps.isOwnerAdmin === true) {
            setStoredAccountRole('admin');
          }
        })
        .catch(() => undefined);

      setAccessDeniedEval(null);
      const pendingUrlAfterLogin = requestedUrlTargetRef.current;
      if (pendingUrlAfterLogin) {
        requestedUrlTargetRef.current = null;
        const postLoginCtx = {
          isAuthorizedAdmin: false,
          storedAccountRole: resolvedPersistedRole,
          ownedShop: fetchedOwnedShop,
          ownedDistributor: ownedDist,
        };
        const evalRes = evaluateUrlAccess(pendingUrlAfterLogin, postLoginCtx);
        if (!evalRes.allowed) {
          setAccessDeniedEval(evalRes);
          setScreen('access-denied');
          return;
        }
        setRole(evalRes.requiredRole);
        setScreen(evalRes.targetScreen);
        return;
      }

      if (
        (resolution.targetScreen === 'access-denied' ||
          resolution.pendingApprovalPortal === 'retailer' ||
          resolution.pendingApprovalPortal === 'distributor') &&
        (resolution.pendingApprovalPortal === 'retailer' ||
          resolution.pendingApprovalPortal === 'distributor')
      ) {
        const restrictionInfo =
          resolution.pendingApprovalPortal === 'distributor'
            ? getBusinessRestrictionInfo(ownedDist, 'distributor')
            : getBusinessRestrictionInfo(fetchedOwnedShop, 'retailer');
        setAccessDeniedEval({
          allowed: false,
          requiredRole: resolution.pendingApprovalPortal,
          targetScreen:
            resolution.pendingApprovalPortal === 'distributor' ? 'distributor-dashboard' : 'home',
          deniedReason:
            resolution.pendingApprovalPortal === 'distributor'
              ? 'pending_distributor'
              : 'pending_retailer',
          statusKind:
            restrictionInfo.reasonCode === 'pending'
              ? 'pending'
              : restrictionInfo.reasonCode === 'missing_business'
                ? 'missing'
                : 'restricted',
          detailMessage: isHi ? restrictionInfo.messageHi : restrictionInfo.messageEn,
        });
        setScreen('access-denied');
        return;
      }

      if (pendingSharedTargetRef.current?.shopId && !resolution.needsRegistrationPortal && !resolution.pendingApprovalPortal && !resolution.showRoleSelector) {
        setSelectedShopId(pendingSharedTargetRef.current.shopId);
        setDirectoryBrowseMode(true);
        setScreen('shop-details');
      } else {
        setScreen(resolution.targetScreen);
      }
    } finally {
      authTransitionInFlightRef.current = false;
    }
  };

  const handleSignOut = async () => {
    if (authUser?.uid) {
      await cleanupFcmTokenOnLogout(authUser.uid);
    }
    await signOut(auth);
    setFcmSyncStatus(null);
    setHighlightedWholesaleOrderId(null);
    seenNotifIdsRef.current.clear();
    foregroundAlertCacheRef.current.clear();
    setRole('customer');
    setStoredAccountRole('customer');
    setAccessDeniedEval(null);
    setCustomerProfile(EMPTY_CUSTOMER_PROFILE);
    setRetailerProfile(EMPTY_RETAILER_PROFILE);
    setOwnedShop(null);
    setOwnedDistributor(null);
    setDistributorPayoutInfo({ bankAccount: '', ifscCode: '', upiId: '', panNumber: '' });
    setDistributors([]);
    setDistrictShops([]);
    setExtraDistributorShops([]);
    setDistShopCursors({
      kycCursor: null,
      flagCursor: null,
      hasMore: false,
      initialized: false,
    });
    setDistrictShopMaterialsById(new Map());
    setDistributorProducts([]);
    setWholesaleOrders([]);
    setUserAccountStatus('active');
    setUserAdminNote('');
    setAdminMaterials([]);
    setAdminDistProducts([]);
    setAdminSubscriptions([]);
    setAdminComplaints([]);
    setAdminAuditLogs([]);
    setAdminFcmTokens([]);
    setAdminServerVerified(null);
    setAdminSyncErrorMap({});
    setCart([]);
    setActiveOrderId('');
    setSelectedShopId('');
    setSharedShopRecord(null);
    setSharedShopStatus('idle');
    setSharedInitialProduct(null);
    setShopsLoading(false);
    setShopsError(null);
    setHistory([]);
    setEditingMaterial(null);
    setMobileMenuOpen(false);
    setScreen('welcome');
    showToast(t('nav.signedOutToast'));
  };

  const myRetailerShop = useMemo(() => {
    if (!authUser || authUser.isAnonymous) return undefined;
    const owned = pickPreferredOwnedShop(shops, authUser.uid, activeRetailerShopId);
    if (owned) return owned;
    if (ownedShop && ownedShop.ownerUid === authUser.uid) return ownedShop;
    if (isAuthorizedAdmin && activeRetailerShopId) {
      return shops.find((s) => s.id === activeRetailerShopId);
    }
    return undefined;
  }, [shops, ownedShop, activeRetailerShopId, authUser, isAuthorizedAdmin]);

  const roleAuthContext = useMemo(
    () => ({
      isAuthorizedAdmin,
      storedAccountRole,
      ownedShop: authUser
        ? pickPreferredOwnedShop(shops, authUser.uid, activeRetailerShopId) ??
          (ownedShop?.ownerUid === authUser.uid ? ownedShop : null)
        : null,
      ownedDistributor: myDistributor,
    }),
    [isAuthorizedAdmin, storedAccountRole, authUser, shops, ownedShop, activeRetailerShopId, myDistributor]
  );

  const authorizedRoles = useMemo(
    () => resolveAuthorizedRoles(roleAuthContext),
    [roleAuthContext]
  );

  const handleSwitchPortalMode = (targetRole: UserRole) => {
    if (!isAuthorizedAdmin || !canAccessRole(targetRole, roleAuthContext)) {
      showToast(
        targetRole === 'admin'
          ? t('auth.adminRestricted', { email: ADMIN_EMAIL })
          : isHi
            ? 'यह मोड आपके खाते के लिए स्वीकृत नहीं है।'
            : 'This mode is not authorized for your account.'
      );
      return;
    }
    setAccessDeniedEval(null);
    setRole(targetRole);
    setMobileMenuOpen(false);
    setShowNotifDropdown(false);
    setHistory([]);
    if (authUser) {
      writeBootHint(authUser.uid, {
        role: targetRole,
        shopId: myRetailerShop?.id || activeRetailerShopId || undefined,
        distributorId: myDistributor?.id || undefined,
      });
    }
    if (targetRole === 'admin') {
      setScreen('admin-dashboard');
    } else if (targetRole === 'distributor') {
      setScreen(myDistributor || isAuthorizedAdmin ? 'distributor-dashboard' : 'distributor-register');
    } else if (
      targetRole === 'retailer' &&
      !isAuthorizedAdmin &&
      !myRetailerShop &&
      !activeRetailerShopId &&
      !shopsLoading
    ) {
      setScreen('retailer-register');
    } else {
      setScreen('home');
    }
  };

  // Guard client-side URL / hash navigation against unauthorized dashboard paths
  useEffect(() => {
    if (!authUser || typeof window === 'undefined') return;
    const handleLocationGuard = () => {
      const target = parseRequestedDashboardFromLocation(window.location);
      if (!target) return;
      const evalRes = evaluateUrlAccess(target, roleAuthContext);
      if (!evalRes.allowed) {
        setAccessDeniedEval(evalRes);
        setScreen('access-denied');
      } else {
        setAccessDeniedEval(null);
        setRole(evalRes.requiredRole);
        setScreen(evalRes.targetScreen);
      }
    };
    window.addEventListener('hashchange', handleLocationGuard);
    window.addEventListener('popstate', handleLocationGuard);
    return () => {
      window.removeEventListener('hashchange', handleLocationGuard);
      window.removeEventListener('popstate', handleLocationGuard);
    };
  }, [authUser, roleAuthContext]);

  // Sync cart line items whenever a shop's live materials update from Firestore
  const syncCartWithLiveMaterials = (shopId: string, liveItems: MaterialItem[]) => {
    setCart((prev) => {
      if (!prev.some((c) => c.shopId === shopId)) return prev;
      let changed = false;
      const byId = new Map(liveItems.map((m) => [m.id, m]));
      const next: CartItem[] = [];
      for (const item of prev) {
        if (item.shopId !== shopId) {
          next.push(item);
          continue;
        }
        const liveMat = byId.get(item.materialId);
        const variants = liveMat ? getProductVariantsList(liveMat) : [];
        const matchedVar =
          liveMat && item.variantId
            ? variants.find((v) => v.id === item.variantId)
            : undefined;
        const effectiveStock = liveMat
          ? resolveEffectiveVariantStock(liveMat, matchedVar ?? null)
          : 0;
        if (!liveMat || !liveMat.listed || effectiveStock <= 0 || (item.variantId && variants.length > 0 && !matchedVar)) {
          changed = true;
          continue;
        }
        const synced = buildCartItemForProduct(liveMat, item.quantity, matchedVar);
        if (
          synced.pricePerUnit !== item.pricePerUnit ||
          synced.finalPrice !== item.finalPrice ||
          synced.gstInclusive !== Boolean(item.gstInclusive) ||
          synced.name !== item.name ||
          synced.unit !== item.unit ||
          synced.company !== item.company ||
          synced.type !== item.type ||
          synced.gstPercent !== item.gstPercent ||
          (synced.variantLabel || undefined) !== (item.variantLabel || undefined) ||
          (synced.hsnCode || undefined) !== (item.hsnCode || undefined)
        ) {
          changed = true;
          next.push(synced);
        } else {
          next.push(item);
        }
      }
      return changed ? next : prev;
    });
  };

  const shopCoordsFingerprint = useMemo(
    () =>
      shops
        .filter(
          (s) =>
            s.inStock !== false &&
            s.accountStatus !== 'suspended' &&
            s.accountStatus !== 'deactivated' &&
            isValidLatLng(s.lat, s.lng)
        )
        .map((s) => `${s.id}:${s.lat.toFixed(5)},${s.lng.toFixed(5)}`)
        .sort()
        .join('|'),
    [shops]
  );

  // Dynamically calculate actual driving road distances whenever customer location or shop coordinates change
  useEffect(() => {
    if (
      !authUser ||
      !customerProfile.locationConfirmed ||
      !isValidLatLng(customerProfile.lat, customerProfile.lng)
    ) {
      roadBatchSeqRef.current += 1;
      setRoadMetricsByShop({});
      setRoadDistanceLoading(false);
      setRoadDistanceError(null);
      return;
    }

    const destinations = shops
      .filter(
        (s) =>
          s.inStock !== false &&
          s.accountStatus !== 'suspended' &&
          s.accountStatus !== 'deactivated' &&
          isValidLatLng(s.lat, s.lng)
      )
      .map((s) => ({ id: s.id, lat: s.lat, lng: s.lng }));

    if (destinations.length === 0) {
      roadBatchSeqRef.current += 1;
      setRoadMetricsByShop({});
      setRoadDistanceLoading(false);
      setRoadDistanceError(null);
      return;
    }

    // Pre-seed synchronously from client cache so cached 15 KM shops display in 0ms
    const { cachedResultsById, uncachedCount } = getCachedRoadMetricsForShops(
      customerProfile.lat,
      customerProfile.lng,
      destinations
    );
    setRoadMetricsByShop(cachedResultsById);
    setRoadDistanceError(null);

    if (uncachedCount === 0) {
      roadBatchSeqRef.current += 1;
      setRoadDistanceLoading(false);
      return;
    }

    const seq = ++roadBatchSeqRef.current;
    const controller = new AbortController();
    setRoadDistanceLoading(true);

    void fetchRoadDistancesBatchViaServer({
      originLat: customerProfile.lat,
      originLng: customerProfile.lng,
      destinations,
      signal: controller.signal,
    })
      .then((resp) => {
        if (seq !== roadBatchSeqRef.current) return;
        setRoadMetricsByShop(resp.resultsById);
        setRoadDistanceError(resp.routingServiceError ? t('shops.routeUnavailable') : null);
      })
      .catch((err) => {
        if (seq !== roadBatchSeqRef.current) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const fallbackResults: Record<string, RoadDistanceResult> = { ...cachedResultsById };
        for (const dest of destinations) {
          if (fallbackResults[dest.id]) continue;
          const straightKm = calculateDistanceKm(
            customerProfile.lat,
            customerProfile.lng,
            dest.lat,
            dest.lng
          );
          fallbackResults[dest.id] = {
            id: dest.id,
            roadDistanceKm: null,
            straightLineKm: Math.round(straightKm * 100) / 100,
            durationMinutes: null,
            within15KmRoad: false,
            routeAvailable: false,
            distanceSource: 'straight-line-gps',
            isEstimated: true,
            provider: 'haversine-gps-fallback',
            error: t('shops.routeUnavailable'),
          };
        }
        setRoadMetricsByShop(fallbackResults);
        setRoadDistanceError(null);
      })
      .finally(() => {
        if (seq === roadBatchSeqRef.current) {
          setRoadDistanceLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authUser?.uid,
    customerProfile.locationConfirmed,
    customerProfile.lat,
    customerProfile.lng,
    shopCoordsFingerprint,
  ]);

  // Strict 15 KM HAVERSINE STRAIGHT-LINE RADIUS + Admin KYC Verified + Active Retailer Shop visibility for customers
  const nearbyCustomerShops = useMemo(() => {
    if (
      !customerProfile.locationConfirmed ||
      customerProfile.locationSource === 'pincode-centroid' ||
      !isValidLatLng(customerProfile.lat, customerProfile.lng)
    ) {
      return [];
    }
    return shops
      .filter(
        (shop) =>
          isApprovedActiveRetailer(shop) &&
          isValidLatLng(shop.lat, shop.lng) &&
          shop.locationSource !== 'pincode-centroid'
      )
      .map((shop): Shop | null => {
        const straightKm =
          Math.round(
            calculateDistanceKm(customerProfile.lat, customerProfile.lng, shop.lat, shop.lng) * 100
          ) / 100;
        if (straightKm > 15) return null;
        const metric = roadMetricsByShop[shop.id];
        const hasRoad = Boolean(metric?.routeAvailable && metric.roadDistanceKm !== null);
        return {
          ...shop,
          distanceKm: straightKm,
          straightLineKm: straightKm,
          roadDistanceKm: hasRoad ? metric!.roadDistanceKm : null,
          durationMinutes: hasRoad ? metric!.durationMinutes ?? null : null,
          routeStatus: hasRoad ? 'verified' : 'unavailable',
          distanceSource: 'straight-line-gps',
          isEstimated: false,
        };
      })
      .filter((shop): shop is Shop => shop !== null)
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [shops, roadMetricsByShop, customerProfile.lat, customerProfile.lng, customerProfile.locationConfirmed]);

  // Single deduplicated target descriptor for live Firestore materials subscriptions
  const liveMaterialTargetsKey = useMemo(() => {
    if (!authUser) return '';
    const map = new Map<string, boolean>();
    if (myRetailerShop?.id) {
      map.set(myRetailerShop.id, true);
    }
    if (selectedShopId) {
      const isSelectedOwner = Boolean(
        myRetailerShop && myRetailerShop.id === selectedShopId && myRetailerShop.ownerUid === authUser.uid
      );
      if (!map.has(selectedShopId)) {
        map.set(selectedShopId, isSelectedOwner);
      }
    }
    if (role === 'customer') {
      nearbyCustomerShops.slice(0, 4).forEach((s) => {
        if (!map.has(s.id)) {
          map.set(s.id, false);
        }
      });
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([id, owner]) => `${id}:${owner ? 1 : 0}`)
      .join('|');
  }, [authUser, role, myRetailerShop?.id, myRetailerShop?.ownerUid, selectedShopId, nearbyCustomerShops]);

  const syncMergedShopMaterials = useCallback((shopId: string) => {
    const headItems = liveHeadMaterialsByShopRef.current[shopId] || [];
    const extraItems = extraMaterialsByShopRef.current[shopId] || [];
    const mergedMap = new Map<string, MaterialItem>();
    for (const m of headItems) mergedMap.set(m.id, m);
    for (const m of extraItems) {
      if (!mergedMap.has(m.id)) mergedMap.set(m.id, m);
    }
    const merged = Array.from(mergedMap.values());
    liveMaterialsByShopRef.current[shopId] = merged;
    setLiveMaterialShopIds((prev) => {
      if (prev.has(shopId)) return prev;
      const next = new Set(prev);
      next.add(shopId);
      return next;
    });
    setShops((prev) =>
      prev.map((s) => (s.id === shopId ? { ...s, materials: merged } : s))
    );
    setDistrictShops((prev) =>
      prev.map((s) => (s.id === shopId ? { ...s, materials: merged } : s))
    );
    setSharedShopRecord((prev) =>
      prev && prev.id === shopId ? { ...prev, materials: merged } : prev
    );
    syncCartWithLiveMaterials(shopId, merged);
  }, []);

  const handleLoadMoreShopMaterials = useCallback(
    async (shopId: string) => {
      if (!authUser || !shopId) return;
      const pag = materialPaginationRef.current[shopId];
      if (!pag || !pag.hasMore || !pag.pageCursor) return;
      let alreadyLoading = false;
      setMaterialPaginationMeta((prev) => {
        if (prev[shopId]?.loadingMore) {
          alreadyLoading = true;
          return prev;
        }
        return {
          ...prev,
          [shopId]: { hasMore: pag.hasMore, loadingMore: true },
        };
      });
      if (alreadyLoading) return;
      try {
        const res = await fetchShopMaterialsPage({
          shopId,
          ownerUid: authUser.uid,
          isCurrentOwner: pag.isOwner,
          pageSize: 120,
          cursor: pag.pageCursor,
        });
        const prevExtra = extraMaterialsByShopRef.current[shopId] || [];
        const existingIds = new Set([
          ...(liveHeadMaterialsByShopRef.current[shopId] || []).map((m) => m.id),
          ...prevExtra.map((m) => m.id),
        ]);
        const freshItems = res.items.filter((m) => !existingIds.has(m.id));
        extraMaterialsByShopRef.current[shopId] = [...prevExtra, ...freshItems];
        materialPaginationRef.current[shopId] = {
          pageCursor: res.lastDoc,
          hasMore: res.hasMore,
          hasLoadedExtra: true,
          isOwner: pag.isOwner,
        };
        syncMergedShopMaterials(shopId);
        setMaterialPaginationMeta((prev) => ({
          ...prev,
          [shopId]: { hasMore: res.hasMore, loadingMore: false },
        }));
      } catch (err) {
        showToast(formatFirestorePermissionError(err) || 'Could not load more products.');
        setMaterialPaginationMeta((prev) => ({
          ...prev,
          [shopId]: {
            hasMore: materialPaginationRef.current[shopId]?.hasMore ?? false,
            loadingMore: false,
          },
        }));
      }
    },
    [authUser, syncMergedShopMaterials]
  );

  const handleLoadMoreProjects = useCallback(async () => {
    if (!authUser || loadingMoreProjects) return;
    const pag = projectsPaginationRef.current;
    if (!pag.hasMore || !pag.pageCursor) return;
    setLoadingMoreProjects(true);
    try {
      const res = await fetchProjectsPage(authUser.uid, {
        pageSize: 60,
        cursor: pag.pageCursor,
      });
      const existingIds = new Set([
        ...projectsHeadRef.current.map((p) => p.id),
        ...projectsExtraRef.current.map((p) => p.id),
      ]);
      const freshItems = res.items.filter((p) => !existingIds.has(p.id));
      projectsExtraRef.current = [...projectsExtraRef.current, ...freshItems];
      projectsPaginationRef.current = {
        pageCursor: res.lastDoc,
        hasMore: res.hasMore,
        hasLoadedExtra: true,
      };
      setHasMoreProjects(res.hasMore);
      const mergedMap = new Map<string, ProjectItem>();
      for (const p of projectsHeadRef.current) mergedMap.set(p.id, p);
      for (const p of projectsExtraRef.current) {
        if (!mergedMap.has(p.id)) mergedMap.set(p.id, p);
      }
      setProjects(Array.from(mergedMap.values()));
    } catch (err) {
      showToast(formatFirestorePermissionError(err) || 'Could not load more projects.');
    } finally {
      setLoadingMoreProjects(false);
    }
  }, [authUser, loadingMoreProjects]);

  // Persistent, zero-duplicate real-time Firestore materials listener manager (cursor-paginated, unlimited scale)
  useEffect(() => {
    const activeMap = materialUnsubsRef.current;
    if (!authUser) {
      activeMap.forEach((entry) => entry.unsub());
      activeMap.clear();
      liveHeadMaterialsByShopRef.current = {};
      extraMaterialsByShopRef.current = {};
      materialPaginationRef.current = {};
      setMaterialPaginationMeta({});
      return;
    }

    const desired = new Map<string, boolean>();
    if (liveMaterialTargetsKey) {
      liveMaterialTargetsKey.split('|').forEach((part) => {
        const [shopId, ownerFlag] = part.split(':');
        if (shopId) desired.set(shopId, ownerFlag === '1');
      });
    }

    // Unsubscribe removed or owner-role-changed listeners
    activeMap.forEach((entry, shopId) => {
      const nextIsOwner = desired.get(shopId);
      if (nextIsOwner === undefined || nextIsOwner !== entry.isOwner || entry.ownerUid !== authUser.uid) {
        entry.unsub();
        activeMap.delete(shopId);
        delete extraMaterialsByShopRef.current[shopId];
        delete materialPaginationRef.current[shopId];
      }
    });

    // Attach listeners ONLY for newly added targets (never churn existing ones)
    desired.forEach((isOwner, shopId) => {
      if (activeMap.has(shopId)) return;
      materialPaginationRef.current[shopId] = {
        pageCursor: null,
        hasMore: false,
        hasLoadedExtra: false,
        isOwner,
      };
      const unsub = subscribeToShopMaterials(
        shopId,
        authUser.uid,
        isOwner,
        (liveItems) => {
          liveHeadMaterialsByShopRef.current[shopId] = liveItems;
          syncMergedShopMaterials(shopId);
        },
        120,
        (meta) => {
          const currentPag = materialPaginationRef.current[shopId];
          if (!currentPag || !currentPag.hasLoadedExtra) {
            materialPaginationRef.current[shopId] = {
              pageCursor: meta.lastDoc,
              hasMore: meta.hasMore,
              hasLoadedExtra: false,
              isOwner,
            };
            setMaterialPaginationMeta((prev) => ({
              ...prev,
              [shopId]: { hasMore: meta.hasMore, loadingMore: false },
            }));
          }
        }
      );
      activeMap.set(shopId, { isOwner, ownerUid: authUser.uid, unsub });
    });
  }, [authUser, liveMaterialTargetsKey, syncMergedShopMaterials]);

  useEffect(() => {
    return () => {
      materialUnsubsRef.current.forEach((entry) => entry.unsub());
      materialUnsubsRef.current.clear();
    };
  }, []);

  const directoryShops = useMemo(() => {
    const merged = new Map<string, Shop>();
    for (const s of districtShops) {
      const liveMats = liveMaterialsByShopRef.current[s.id];
      merged.set(s.id, liveMats !== undefined ? { ...s, materials: liveMats } : s);
    }
    for (const s of shops) {
      const liveMats = liveMaterialsByShopRef.current[s.id];
      merged.set(s.id, liveMats !== undefined ? { ...s, materials: liveMats } : s);
    }
    return Array.from(merged.values());
  }, [districtShops, shops, liveMaterialShopIds]);

  const selectedShopRaw = useMemo(() => {
    if (selectedShopId) {
      return (
        shops.find((s) => s.id === selectedShopId) ??
        directoryShops.find((s) => s.id === selectedShopId) ??
        (sharedShopRecord && sharedShopRecord.id === selectedShopId
          ? sharedShopRecord
          : undefined)
      );
    }
    return (
      nearbyCustomerShops[0] ??
      (role === 'retailer' ? myRetailerShop : undefined)
    );
  }, [shops, directoryShops, sharedShopRecord, selectedShopId, nearbyCustomerShops, role, myRetailerShop]);

  const selectedShop: Shop | undefined = useMemo(() => {
    if (!selectedShopRaw) return undefined;
    const liveMats = liveMaterialsByShopRef.current[selectedShopRaw.id];
    const resolvedShop =
      liveMats !== undefined ? { ...selectedShopRaw, materials: liveMats } : selectedShopRaw;
    const validPair =
      isValidLatLng(customerProfile.lat, customerProfile.lng) &&
      isValidLatLng(resolvedShop.lat, resolvedShop.lng);
    const metric = roadMetricsByShop[resolvedShop.id];
    const straightKm = validPair
      ? Math.round(
          calculateDistanceKm(
            customerProfile.lat,
            customerProfile.lng,
            resolvedShop.lat,
            resolvedShop.lng
          ) * 100
        ) / 100
      : undefined;
    const roadKm =
      metric && metric.routeAvailable && typeof metric.roadDistanceKm === 'number'
        ? metric.roadDistanceKm
        : null;
    return {
      ...resolvedShop,
      distanceKm: straightKm ?? roadKm ?? 999,
      roadDistanceKm: roadKm,
      straightLineKm: straightKm ?? metric?.straightLineKm ?? undefined,
      durationMinutes: metric?.durationMinutes ?? null,
      routeStatus: validPair
        ? metric
          ? metric.routeAvailable
            ? 'verified'
            : 'unavailable'
          : roadDistanceLoading
            ? 'pending'
            : 'unavailable'
        : 'unavailable',
      routeError: metric?.error,
    };
  }, [
    selectedShopRaw,
    liveMaterialShopIds,
    roadMetricsByShop,
    roadDistanceLoading,
    customerProfile.lat,
    customerProfile.lng,
  ]);

  const isShopRangeLocked =
    role === 'customer' &&
    (!selectedShop ||
      !isApprovedActiveRetailer(selectedShop) ||
      !customerProfile.locationConfirmed ||
      customerProfile.locationSource === 'pincode-centroid' ||
      selectedShop.locationSource === 'pincode-centroid' ||
      !isValidLatLng(customerProfile.lat, customerProfile.lng) ||
      !isValidLatLng(selectedShop.lat, selectedShop.lng) ||
      (selectedShop.straightLineKm ?? selectedShop.distanceKm) > 15);

  const handleOpenCustomerShop = (shop: Shop) => {
    const validPair =
      isValidLatLng(customerProfile.lat, customerProfile.lng) && isValidLatLng(shop.lat, shop.lng);
    if (role === 'customer') {
      if (!isApprovedActiveRetailer(shop)) {
        showToast(t('home.shopLiveBanner'));
        return;
      }
      if (
        !customerProfile.locationConfirmed ||
        customerProfile.locationSource === 'pincode-centroid' ||
        shop.locationSource === 'pincode-centroid' ||
        !validPair
      ) {
        showToast(t('shops.mustWithin15Km'));
        return;
      }
      const straightKm = calculateDistanceKm(
        customerProfile.lat,
        customerProfile.lng,
        shop.lat,
        shop.lng
      );
      if (straightKm > 15) {
        showToast(t('shops.mustWithin15Km'));
        return;
      }
    }
    setDirectoryBrowseMode(false);
    setSelectedShopId(shop.id);
    navigate('shop-details');
  };

  const handleOpenDirectoryShop = (shop: Shop) => {
    if (!isApprovedActiveRetailer(shop)) {
      showToast(t('home.shopLiveBanner'));
      return;
    }
    setDirectoryBrowseMode(true);
    setSelectedShopId(shop.id);
    navigate('shop-details');
  };

  const retailerOrders = useMemo(
    () => orders.filter((o) => myRetailerShop && o.shopId === myRetailerShop.id),
    [orders, myRetailerShop]
  );

  const customerOrders = useMemo(
    () => (authUser ? orders.filter((o) => o.customerUid === authUser.uid) : []),
    [orders, authUser]
  );

  const pendingRetailerOrder =
    retailerOrders.find((o) => o.id === activeOrderId && o.status === 'Pending Acceptance') ??
    retailerOrders.find((o) => o.status === 'Pending Acceptance');

  const billOrder = billOrderId ? orders.find((o) => o.id === billOrderId) ?? null : null;

  useEffect(() => {
    if (role !== 'retailer' || !pendingRetailerOrder) return;
    if (surfacedPendingOrderIdsRef.current.has(pendingRetailerOrder.id)) return;
    surfacedPendingOrderIdsRef.current.add(pendingRetailerOrder.id);
    setActiveOrderId(pendingRetailerOrder.id);
    setShowNewOrderModal(true);
    void import('./utils/invoice')
      .then((m) => m.playOrderNotificationSound())
      .catch(() => undefined);
    showToast(t('orders.newOrderToast', { id: pendingRetailerOrder.id }));
  }, [role, pendingRetailerOrder]);

  const roleTransactions = useMemo(
    () =>
      transactions.filter((t) =>
        role === 'retailer' ? t.role === 'retailer' : t.role === 'customer'
      ),
    [transactions, role]
  );

  const computedWalletBalance = useMemo(() => {
    return roleTransactions.reduce(
      (sum, tx) => (tx.type === 'credit' ? sum + tx.amount : Math.max(0, sum - tx.amount)),
      0
    );
  }, [roleTransactions]);

  const totalCustomerSpent = useMemo(
    () =>
      customerOrders
        .filter((o) => o.status !== 'Rejected')
        .reduce((sum, o) => sum + o.totalAmount, 0),
    [customerOrders]
  );

  const handleUpdateCustomerLocation = async (patch: Partial<CustomerProfile>) => {
    locationSeqRef.current += 1;
    setGpsDenied(false);
    setGpsNotice('');
    const nextProfile: CustomerProfile = { ...customerProfileRef.current, ...patch };
    const composedAddr = composeIndianAddressLine({
      houseNo: patch.houseNo ?? nextProfile.houseNo,
      address: patch.address ?? nextProfile.address,
      landmark: patch.landmark ?? nextProfile.landmark,
    });
    const cleanNextProfile: CustomerProfile = {
      ...nextProfile,
      address: composedAddr || nextProfile.address,
    };
    customerProfileRef.current = cleanNextProfile;
    setCustomerProfile(cleanNextProfile);
    if (authUser) {
      writeLocalCustomerLocation(authUser.uid, cleanNextProfile);
      try {
        const persistedRole = resolvePersistableProfileRole(
          storedAccountRole,
          roleAuthContext.ownedShop,
          roleAuthContext.ownedDistributor
        );
        await saveUserProfile(authUser.uid, {
          role: persistedRole,
          fullName: cleanNextProfile.fullName || authUser.displayName || 'Customer',
          mobile: cleanNextProfile.mobile || authUser.phoneNumber || '',
          email: cleanNextProfile.email || authUser.email || '',
          gender: cleanNextProfile.gender,
          dob: cleanNextProfile.dob,
          address: cleanNextProfile.address,
          state: cleanNextProfile.state,
          district: cleanNextProfile.district,
          tehsil: cleanNextProfile.tehsil,
          villageLocality: cleanNextProfile.villageLocality,
          town: cleanNextProfile.town,
          city: cleanNextProfile.city,
          pincode: cleanNextProfile.pincode,
          country: cleanNextProfile.country || 'India',
          locationSource: cleanNextProfile.locationSource,
          lat: cleanNextProfile.lat,
          lng: cleanNextProfile.lng,
          locationConfirmed: Boolean(cleanNextProfile.locationConfirmed),
          shopId: activeRetailerShopId || undefined,
        });
        showToast(t('home.locUpdatedToast'));
      } catch {
        showToast(t('home.locSavedLocalToast'));
      }
    }
  };

  const handleSaveCustomerPhoto = async (cropped: { blob: Blob; dataUrl: string }) => {
    const activeAuthUser = auth.currentUser;
    if (!activeAuthUser) {
      throw new Error(t('profile.loginFirstErr'));
    }
    const result = await saveCustomerProfilePhotoToStorage(
      activeAuthUser.uid,
      cropped.blob,
      cropped.dataUrl
    );
    await updateCustomerProfilePhoto(activeAuthUser.uid, result.photoUrl);
    setCustomerProfile((prev) => ({
      ...prev,
      photoUrl: result.photoUrl,
    }));
    showToast(t('profile.photoSavedToast'));
  };

  const handleRemoveCustomerPhoto = async () => {
    const activeAuthUser = auth.currentUser;
    if (!activeAuthUser) {
      throw new Error(t('profile.loginFirstErr'));
    }
    await deleteCustomerProfilePhotoFromStorage(activeAuthUser.uid);
    await updateCustomerProfilePhoto(activeAuthUser.uid, '');
    setCustomerProfile((prev) => ({
      ...prev,
      photoUrl: '',
    }));
    showToast(t('profile.photoRemovedToast'));
  };

  // Automatic Pan-India GPS lock when customer grants permission, with non-blocking reverse geocode enrichment
  useEffect(() => {
    if (!splashDone) return;
    if (!authUser || profileLoadedUid !== authUser.uid || role !== 'customer') return;
    if (screen !== 'home' && screen !== 'nearby-shops') return;
    if (customerProfile.locationConfirmed && isValidLatLng(customerProfile.lat, customerProfile.lng)) return;
    if (autoGpsAttemptedUidRef.current === authUser.uid) return;

    autoGpsAttemptedUidRef.current = authUser.uid;
    let cancelled = false;

    void (async () => {
      try {
        const gps = await getCurrentBrowserGps();
        if (cancelled || !isValidLatLng(gps.lat, gps.lng)) return;

        const cachedRev = getCachedReverseGeocode(gps.lat, gps.lng);
        const preservedHouseNo = (customerProfileRef.current.houseNo || '').trim();
        const preservedLandmark = (customerProfileRef.current.landmark || '').trim();
        // Apply GPS coordinates IMMEDIATELY so 15 KM shop discovery starts without waiting for reverse-geocode RTT
        void handleUpdateCustomerLocation({
          address: cachedRev?.addressLine1 || cachedRev?.formattedAddress || 'Live GPS Location',
          villageLocality: cachedRev?.villageLocality || undefined,
          town: cachedRev?.town || cachedRev?.city || undefined,
          city: cachedRev?.city || cachedRev?.villageLocality || cachedRev?.district || 'GPS Area',
          tehsil: cachedRev?.tehsil || '',
          district: cachedRev?.district || '',
          state: cachedRev?.state || '',
          pincode: cachedRev?.pincode || '',
          houseNo: preservedHouseNo,
          landmark: preservedLandmark,
          lat: gps.lat,
          lng: gps.lng,
          locationSource: 'gps',
          locationConfirmed: true,
        });

        const seqAtGps = locationSeqRef.current;
        if (!cachedRev) {
          void reverseGeocodeViaServer(gps.lat, gps.lng)
            .then((rev) => {
              if (cancelled || locationSeqRef.current !== seqAtGps) return;
              const revAddress = rev.addressLine1 || rev.formattedAddress || '';
              if (!revAddress && !rev.city && !rev.pincode) return;
              void handleUpdateCustomerLocation({
                address: revAddress || 'Live GPS Location',
                villageLocality: rev.villageLocality || undefined,
                town: rev.town || rev.city || undefined,
                city: rev.city || rev.villageLocality || rev.district || 'GPS Area',
                tehsil: rev.tehsil || '',
                district: rev.district || '',
                state: rev.state || '',
                pincode: rev.pincode || '',
                houseNo: (customerProfileRef.current.houseNo || '').trim(),
                landmark: (customerProfileRef.current.landmark || '').trim(),
                lat: gps.lat,
                lng: gps.lng,
                locationSource: 'gps',
                locationConfirmed: true,
              });
            })
            .catch(() => {
              // Keep GPS coordinates even if reverse lookup is unavailable
            });
        }
      } catch (err) {
        if (cancelled) return;
        setGpsDenied(true);
        setGpsNotice(err instanceof Error ? err.message : t('reg.gpsErrDenied'));
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authUser,
    profileLoadedUid,
    role,
    screen,
    customerProfile.locationConfirmed,
    customerProfile.lat,
    customerProfile.lng,
    splashDone,
  ]);

  const handleUpdateShopLocation = async (patch: {
    lat: number;
    lng: number;
    address?: string;
    villageLocality?: string;
    town?: string;
    city?: string;
    tehsil?: string;
    district?: string;
    state?: string;
    pincode?: string;
    country?: string;
    locationSource?: CustomerProfile['locationSource'];
  }) => {
    if (!authUser || !myRetailerShop) return;
    const nextVillage = patch.villageLocality ?? myRetailerShop.villageLocality;
    const nextTown = patch.town ?? myRetailerShop.town;
    const nextCity = patch.city || nextTown || nextVillage || myRetailerShop.city;
    const nextTehsil = patch.tehsil ?? myRetailerShop.tehsil;
    const nextDistrict = patch.district || myRetailerShop.district;
    const nextState = patch.state || myRetailerShop.state;
    const nextPincode = patch.pincode || myRetailerShop.pincode;
    const nextCountry = patch.country || myRetailerShop.country || 'India';
    const nextAddress = patch.address || myRetailerShop.address;
    const nextLocationSource = patch.locationSource || myRetailerShop.locationSource;

    await saveShop(
      {
        ...myRetailerShop,
        lat: patch.lat,
        lng: patch.lng,
        address: nextAddress,
        villageLocality: nextVillage,
        town: nextTown,
        city: nextCity,
        tehsil: nextTehsil,
        district: nextDistrict,
        state: nextState,
        pincode: nextPincode,
        country: nextCountry,
        locationSource: nextLocationSource,
      },
      false
    );
    await saveUserProfile(authUser.uid, {
      role: 'retailer',
      fullName: retailerProfile.fullName || myRetailerShop.ownerName,
      fatherName: retailerProfile.fatherName,
      mobile: retailerProfile.mobile || myRetailerShop.contact,
      email: retailerProfile.email || authUser.email || '',
      address: nextAddress,
      state: nextState,
      district: nextDistrict,
      tehsil: nextTehsil,
      villageLocality: nextVillage,
      town: nextTown,
      city: nextCity,
      pincode: nextPincode,
      country: nextCountry,
      locationSource: nextLocationSource,
      lat: patch.lat,
      lng: patch.lng,
      locationConfirmed: true,
      shopId: myRetailerShop.id,
    });
    setRetailerProfile((prev) => ({
      ...prev,
      lat: patch.lat,
      lng: patch.lng,
      villageLocality: nextVillage || prev.villageLocality,
      town: nextTown || prev.town,
      city: nextCity || prev.city,
      tehsil: nextTehsil || prev.tehsil,
      district: nextDistrict || prev.district,
      state: nextState || prev.state,
      pincode: nextPincode || prev.pincode,
      country: nextCountry || prev.country,
      locationSource: nextLocationSource || prev.locationSource,
    }));
    showToast(t('home.shopGpsUpdatedToast'));
  };

  const handleSetShopCartQty = useCallback(
    (
      material: MaterialItem,
      quantity: number,
      variant?: ProductVariant,
      sellingUnit?: import('./utils/unitSystem').ProductSellingUnitOption
    ) => {
      setCart((prev) => {
        const filtered = prev.filter((i) => i.shopId === material.shopId);
        const nextQty = Math.max(0, Math.floor(quantity));
        const targetKey = getCartLineKey({
          materialId: material.id,
          variantId: variant?.id,
          sellingUnitId: sellingUnit?.id,
        });
        const existing = filtered.find((i) => getCartLineKey(i) === targetKey);
        if (nextQty <= 0) {
          return filtered.filter((i) => getCartLineKey(i) !== targetKey);
        }
        const nextLine = buildCartItemForProduct(material, nextQty, variant, sellingUnit);
        if (existing) {
          return filtered.map((i) =>
            getCartLineKey(i) === targetKey ? { ...nextLine, quantity: nextQty } : i
          );
        }
        return [...filtered, nextLine];
      });
    },
    []
  );

  const handleSetCartItemQty = useCallback((lineKeyOrMaterialId: string, quantity: number) => {
    const nextQty = Math.max(0, Math.floor(quantity));
    const hasCompositeSep =
      lineKeyOrMaterialId.includes('::') || lineKeyOrMaterialId.includes('@@');
    setCart((prev) =>
      prev
        .map((item) => {
          const matches = hasCompositeSep
            ? getCartLineKey(item) === lineKeyOrMaterialId
            : item.materialId === lineKeyOrMaterialId;
          return matches ? { ...item, quantity: nextQty } : item;
        })
        .filter((item) => item.quantity > 0)
    );
  }, []);

  const handleProceedToOrder = () => {
    if (!selectedShop) return;
    const shopCart = cart.filter((c) => c.shopId === selectedShop.id);
    if (shopCart.length === 0) {
      if (selectedShop.materials.length === 0) {
        showToast(t('shops.noProductsYet'));
        return;
      }
      const firstMat = selectedShop.materials[0];
      const vars = getProductVariantsList(firstMat);
      const firstVar = vars.find((v) => v.stock > 0) || vars[0];
      setCart([buildCartItemForProduct(firstMat, 1, firstVar)]);
    }
    navigate('confirm-order');
  };

  const handleAddProductToCart = (
    material: MaterialItem,
    quantity: number,
    shop: Shop,
    variant?: ProductVariant,
    sellingUnit?: import('./utils/unitSystem').ProductSellingUnitOption
  ) => {
    setDirectoryBrowseMode(false);
    setSelectedShopId(shop.id);
    handleSetShopCartQty(material, quantity, variant, sellingUnit);
    const labelSuffix = [variant?.label, sellingUnit?.unit].filter(Boolean).join(' · ');
    const formattedSuffix = labelSuffix ? ` (${labelSuffix})` : '';
    showToast(
      isHi
        ? `${material.name}${formattedSuffix} कार्ट में जोड़ा गया`
        : `Added ${material.name}${formattedSuffix} to cart`
    );
  };

  const handleQuickBuyProduct = (
    material: MaterialItem,
    quantity: number,
    shop: Shop,
    variant?: ProductVariant,
    sellingUnit?: import('./utils/unitSystem').ProductSellingUnitOption
  ) => {
    const nextQty = Math.max(1, Math.floor(quantity));
    setDirectoryBrowseMode(false);
    setSelectedShopId(shop.id);
    setCart([buildCartItemForProduct(material, nextQty, variant, sellingUnit)]);
    navigate('confirm-order');
  };

  const handlePlaceOrder = async (
    deliveryAddress: string,
    projectName: string,
    orderNote: string,
    deliveryMode: 'standard' | 'self-pickup',
    paymentMethod: 'stripe' | 'cod',
    stableOrderId?: string
  ) => {
    if (!authUser || !selectedShop) {
      throw new Error(t('cart.signInAndSelectErr'));
    }
    if (
      (!(selectedShop.verified === true || selectedShop.kycStatus === 'verified') ||
        selectedShop.kycStatus === 'rejected') ||
      selectedShop.inStock === false ||
      selectedShop.accountStatus === 'suspended' ||
      selectedShop.accountStatus === 'deactivated'
    ) {
      throw new Error(t('home.shopLiveBanner'));
    }
    if (
      !customerProfile.locationConfirmed ||
      customerProfile.locationSource === 'pincode-centroid' ||
      !isValidLatLng(customerProfile.lat, customerProfile.lng)
    ) {
      throw new Error(t('cart.confirmLocErr'));
    }
    if (
      selectedShop.locationSource === 'pincode-centroid' ||
      !isValidLatLng(selectedShop.lat, selectedShop.lng) ||
      calculateDistanceKm(customerProfile.lat, customerProfile.lng, selectedShop.lat, selectedShop.lng) > 15
    ) {
      throw new Error(t('shops.mustWithin15Km'));
    }

    const quote = await fetchServerOrderQuote({
      shop: selectedShop,
      customerLat: customerProfile.lat,
      customerLng: customerProfile.lng,
      cart,
      deliveryMode,
    });

    const localPricing = computeOrderPricing(cart, selectedShop, deliveryMode, {
      buyerState: customerProfile.state,
      buyerAddress: deliveryAddress || formatFullCustomerAddress(customerProfile),
    });
    const quoteTaxSplit = splitGstByTaxType(quote.gstAmount, localPricing.taxType);
    const newId =
      (stableOrderId && stableOrderId.trim()) ||
      generateUniqueOrderId();

    const newOrder: Order = {
      id: newId,
      customerUid: authUser.uid,
      retailerUid: selectedShop.ownerUid,
      shopId: selectedShop.id,
      shopName: selectedShop.name,
      shopDistanceKm: quote.straightLineKm ?? quote.distanceKm,
      shopRating: selectedShop.rating,
      customerName: customerProfile.fullName || authUser.displayName || 'Customer',
      customerPhone: customerProfile.mobile || authUser.phoneNumber || '',
      projectName: projectName.trim() || t('cart.directSiteDelivery') || 'Direct Site Delivery',
      deliveryAddress,
      customerLat: customerProfile.lat,
      customerLng: customerProfile.lng,
      shopLat: selectedShop.lat,
      shopLng: selectedShop.lng,
      orderNote: orderNote.trim() || undefined,
      deliveryMode,
      items: localPricing.lineItems,
      subtotal: quote.subtotal,
      gstAmount: quote.gstAmount,
      cgstAmount: quoteTaxSplit.cgstAmount,
      sgstAmount: quoteTaxSplit.sgstAmount,
      igstAmount: quoteTaxSplit.igstAmount,
      taxType: localPricing.taxType,
      sellerState: localPricing.sellerState,
      buyerState: localPricing.buyerState,
      placeOfSupplyState: localPricing.placeOfSupplyState,
      isInterState: localPricing.isInterState,
      deliveryCharge: quote.deliveryCharge,
      totalAmount: quote.totalAmount,
      paymentMethod,
      paymentStatus: paymentMethod === 'stripe' ? 'pending' : 'cod_due',
      status: 'Pending Acceptance',
      createdAt: 'Just now',
      deliveryPartnerName:
        deliveryMode === 'self-pickup' ? 'Self Pickup at Shop' : `${selectedShop.ownerName} Dispatch`,
      deliveryPartnerPhone: selectedShop.contact,
      vehicleNumber: deliveryMode === 'self-pickup' ? 'Self Pickup' : 'Assigned at Dispatch',
      liveTrackingActive: false,
      timeline: [
        { key: 'placed', label: 'Order Placed', timestamp: 'Just now', completed: true, active: true },
        { key: 'accepted', label: 'Accepted by Retailer', timestamp: 'Pending', completed: false, active: false },
        { key: 'ready', label: 'Material Ready', timestamp: 'Pending', completed: false, active: false },
        { key: 'out', label: 'Out for Delivery', timestamp: 'Pending', completed: false, active: false },
        { key: 'delivered', label: 'Delivered', timestamp: 'Pending', completed: false, active: false },
      ],
    };

    const firstCartItem = cart[0];
    const firstCartMaterial = firstCartItem
      ? (selectedShop.materials || []).find((m) => m.id === firstCartItem.materialId)
      : undefined;
    const firstOrderImageUrl =
      firstCartItem?.variantPhotoUrl ||
      firstCartMaterial?.photoUrl ||
      firstCartMaterial?.photoUrls?.[0] ||
      undefined;
    const resolvedOrderId =
      (await createOrderAndNotifyRetailer(newOrder, {
        imageUrl: firstOrderImageUrl,
        productName: firstCartItem?.name || newOrder.items[0]?.name,
      })) || newId;
    setCart([]);

    if (paymentMethod === 'stripe') {
      const headers = await getAuthHeader();
      const { res, data: sessionData } = await fetchApiJson<{
        url?: string;
        sessionId?: string;
        error?: string;
      }>('/api/payments/create-checkout-session', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        timeoutMs: 15000,
        body: JSON.stringify({
          orderId: resolvedOrderId,
          shopName: selectedShop.name.slice(0, 100),
          ...(authUser.email ? { customerEmail: authUser.email } : {}),
          items: localPricing.lineItems.slice(0, 30).map((li) => ({
            name: String(li.name || 'Material').slice(0, 120),
            quantityLabel: String(li.quantityLabel || '1 unit').slice(0, 60),
            amount: Math.max(0, Number(li.amount || 0)),
          })),
          gstAmount: Math.max(0, Number(quote.gstAmount || 0)),
          deliveryCharge: Math.max(0, Number(quote.deliveryCharge || 0)),
          totalAmount: Math.max(1, Number(quote.totalAmount || 0)),
        }),
      });
      if (!res.ok || !sessionData?.url) {
        throw new Error(
          sessionData?.error ||
            (isHi
              ? `ऑर्डर ${resolvedOrderId} Firestore में सहेजा गया है, लेकिन Stripe भुगतान सत्र नहीं बन सका (HTTP ${res.status})। कृपया Cash on Delivery चुनें या बैकएंड जाँचें।`
              : `Order ${resolvedOrderId} was saved to Firestore, but Stripe checkout could not start (HTTP ${res.status}). Check backend config or choose Cash on Delivery.`)
        );
      }
      if (/^https:\/\//i.test(sessionData.url)) {
        window.location.assign(sessionData.url);
        return;
      }
      throw new Error('Stripe returned an invalid checkout URL.');
    }

    void recordWalletTransaction({
      id: `tx-${Date.now()}`,
      ownerUid: authUser.uid,
      role: 'customer',
      orderId: resolvedOrderId,
      title: t('wallet.orderPlacedCod', { id: resolvedOrderId }),
      date: new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      amount: quote.totalAmount,
      type: 'debit',
      category: 'order',
    }).catch(() => undefined);

    setActiveOrderId(resolvedOrderId);
    showToast(t('cart.orderSentToast', { id: resolvedOrderId, shop: selectedShop.name }));
    navigate('track-order');
  };

  const handleAdvanceOrderStatus = async (order: Order) => {
    if (!authUser) return;
    const firstIncomplete = order.timeline.findIndex((s) => !s.completed);
    if (firstIncomplete === -1) return;

    const statusMap: Record<number, OrderStatus> = {
      0: 'Order Placed',
      1: 'Accepted by Retailer',
      2: 'Material Ready',
      3: 'Out for Delivery',
      4: 'Delivered',
    };
    const nextStatus = statusMap[firstIncomplete] ?? order.status;
    const nextTimeline = order.timeline.map((s, idx) => ({
      ...s,
      completed: idx <= firstIncomplete,
      active: idx === firstIncomplete,
      timestamp:
        idx === firstIncomplete
          ? new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
          : s.timestamp,
    }));

    await updateOrderStatusAndNotify({
      order,
      senderUid: authUser.uid,
      nextStatus,
      nextTimeline,
      liveTrackingActive:
        nextStatus === 'Out for Delivery'
          ? true
          : nextStatus === 'Delivered'
            ? false
            : order.liveTrackingActive,
    });
    showToast(
      t('track.updatedToast', {
        id: order.id,
        status: translateOrderStatus(nextStatus, language),
      })
    );
  };

  const handleAcceptIncomingOrder = async (order: Order) => {
    if (!authUser) return;
    const nextTimeline = order.timeline.map((t, idx) =>
      idx <= 1
        ? {
            ...t,
            completed: true,
            active: idx === 1,
            timestamp:
              idx === 1
                ? new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
                : t.timestamp,
          }
        : t
    );

    await updateOrderStatusAndNotify({
      order,
      senderUid: authUser.uid,
      nextStatus: 'Accepted by Retailer',
      nextTimeline,
    });

    void recordWalletTransaction({
      id: `rtx-${Date.now()}`,
      ownerUid: authUser.uid,
      role: 'retailer',
      orderId: order.id,
      title: t('wallet.orderAccepted', { id: order.id }),
      date: new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      amount: order.totalAmount,
      type: 'credit',
      category: 'order',
    }).catch(() => undefined);

    setShowNewOrderModal(false);
    setActiveOrderId(order.id);
    setBillOrderId(order.id);
    showToast(t('orders.acceptedToast', { id: order.id }));
    navigate('track-order');
  };

  const handleDownloadBillForOrder = async (order: Order) => {
    const shop = shops.find((s) => s.id === order.shopId) ?? myRetailerShop;
    const { downloadOrderBill } = await import('./utils/invoice');
    const fileName = downloadOrderBill(order, shop);
    showToast(t('bill.savedToast', { file: fileName }));
  };

  const handleRejectIncomingOrder = async (order: Order) => {
    if (!authUser) return;
    await updateOrderStatusAndNotify({
      order,
      senderUid: authUser.uid,
      nextStatus: 'Rejected',
      nextTimeline: order.timeline,
    });
    setShowNewOrderModal(false);
    showToast(t('orders.declinedToast', { id: order.id }));
  };

  const handleBroadcastLiveGps = async (
    orderId: string,
    lat: number,
    lng: number,
    active: boolean
  ) => {
    await updateOrderLiveLocation(orderId, lat, lng, active);
  };

  const handleUpdateShopCategory = async (nextCategory: string) => {
    if (!authUser || !myRetailerShop) {
      showToast(t('product.registerShopFirstErr'));
      throw new Error(t('product.registerShopFirstErr'));
    }
    await auth.currentUser?.getIdToken(false);
    await updateShopCategory(myRetailerShop.id, nextCategory);
    setRetailerProfile((prev) => ({ ...prev, shopType: nextCategory }));
    setShops((prev) =>
      prev.map((s) => (s.id === myRetailerShop.id ? { ...s, shopType: nextCategory } : s))
    );
    showToast(t('cat.savedToast', { category: nextCategory }));
  };

  const handleEditMaterial = (mat: MaterialItem) => {
    setEditingMaterial(mat);
    navigate('add-material');
  };

  const handleDeleteMaterial = async (mat: MaterialItem) => {
    if (!authUser || authUser.isAnonymous || !myRetailerShop) {
      const msg = t('product.registerShopFirstErr');
      showToast(msg);
      throw new Error(msg);
    }
    if (
      myRetailerShop.ownerUid &&
      myRetailerShop.ownerUid !== authUser.uid &&
      !isAuthorizedAdmin
    ) {
      const msg = t('product.onlyOwnShop');
      showToast(msg);
      throw new Error(msg);
    }
    await auth.currentUser?.getIdToken(false);
    await deleteMaterialFromShop(myRetailerShop.id, mat.id);
    if (liveHeadMaterialsByShopRef.current[myRetailerShop.id]) {
      liveHeadMaterialsByShopRef.current[myRetailerShop.id] = liveHeadMaterialsByShopRef.current[
        myRetailerShop.id
      ].filter((existing) => existing.id !== mat.id);
    }
    if (extraMaterialsByShopRef.current[myRetailerShop.id]) {
      extraMaterialsByShopRef.current[myRetailerShop.id] = extraMaterialsByShopRef.current[
        myRetailerShop.id
      ].filter((existing) => existing.id !== mat.id);
    }
    syncMergedShopMaterials(myRetailerShop.id);
    if (editingMaterial?.id === mat.id) {
      setEditingMaterial(null);
    }
    showToast(t('shopDetails.deletedToast', { name: mat.name }));
  };

  const handleSaveMaterial = async (mat: MaterialItem) => {
    if (!authUser || authUser.isAnonymous || !myRetailerShop) {
      const msg = t('product.registerShopFirstErr');
      showToast(msg);
      throw new Error(msg);
    }
    const currentShopOwnerUid = String(myRetailerShop.ownerUid || '').trim();
    if (!isAuthorizedAdmin && (!currentShopOwnerUid || currentShopOwnerUid !== authUser.uid)) {
      const msg = t('product.onlyOwnShop');
      showToast(msg);
      throw new Error(msg);
    }
    if (!isAuthorizedAdmin && !isApprovedOwnerShop(myRetailerShop)) {
      const info = getBusinessRestrictionInfo(myRetailerShop, 'retailer');
      const msg = isHi ? info.messageHi : info.messageEn;
      showToast(msg);
      throw new Error(msg);
    }
    await auth.currentUser?.getIdToken(false);
    const existingList = liveMaterialsByShopRef.current[myRetailerShop.id] ?? myRetailerShop.materials;
    const isEdit =
      Boolean(editingMaterial && editingMaterial.id === mat.id) ||
      existingList.some((existing) => existing.id === mat.id);
    const savedItem: MaterialItem = {
      ...mat,
      shopId: myRetailerShop.id,
      ownerUid: isAuthorizedAdmin
        ? currentShopOwnerUid || mat.ownerUid || authUser.uid
        : authUser.uid,
    };
    if (isEdit) {
      await updateShopMaterial(savedItem);
    } else {
      await addShopMaterial(savedItem);
    }
    void syncProductBarcodeLink(savedItem, myRetailerShop.name).catch(() => undefined);
    if (!myRetailerShop.inStock) {
      void markShopInStock(myRetailerShop.id);
    }
    const baseHead = liveHeadMaterialsByShopRef.current[myRetailerShop.id] ?? myRetailerShop.materials;
    liveHeadMaterialsByShopRef.current[myRetailerShop.id] = [
      savedItem,
      ...baseHead.filter((existing) => existing.id !== savedItem.id),
    ];
    if (extraMaterialsByShopRef.current[myRetailerShop.id]) {
      extraMaterialsByShopRef.current[myRetailerShop.id] = extraMaterialsByShopRef.current[
        myRetailerShop.id
      ].filter((existing) => existing.id !== savedItem.id);
    }
    syncMergedShopMaterials(myRetailerShop.id);
    if (!myRetailerShop.inStock) {
      setShops((prev) =>
        prev.map((s) => (s.id === myRetailerShop.id ? { ...s, inStock: true } : s))
      );
    }
    setEditingMaterial(null);
    showToast(
      t(isEdit ? 'product.updatedToast' : 'product.savedToast', {
        name: mat.name,
        shop: myRetailerShop.name,
      })
    );
  };

  const handleWithdraw = async (amount: number, method: string) => {
    if (!authUser) return;
    await recordWalletTransaction({
      id: `wtx-${Date.now()}`,
      ownerUid: authUser.uid,
      role: role === 'retailer' ? 'retailer' : 'customer',
      title: t('wallet.withdrawalTitle', { method: method.split(' ')[0] }),
      date: new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      amount,
      type: 'debit',
      category: 'payout',
    });
    showToast(t('wallet.recordedToast', { amount: amount.toLocaleString('en-IN') }));
  };

  const activeConnectionIssue =
    firebaseConn.status === 'offline' || firebaseConn.status === 'error'
      ? firebaseConn.error
      : profileSyncError;

  const renderAppContent = () => {
    // Never block brand-new unauthenticated visitors behind "Connecting Firebase" before Language Onboarding
    if (needsOnboarding && !authUser) {
    return (
      <LanguageSelectorView
        mode="onboarding"
        onLanguageApplied={handleLanguageApplied}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#1F00B5] text-white flex flex-col items-center justify-center gap-3 px-4 text-center">
        <div className="w-20 h-16 rounded-2xl bg-white p-2 shadow-lg flex items-center justify-center">
          {!logoFailed ? (
            <img
              src={OPM_LOGO_SM_SRC}
              alt={t('brand.fullName')}
              decoding="async"
              onError={() => setLogoFailed(true)}
              className="w-full h-full object-contain"
            />
          ) : (
            <span className="font-display font-extrabold text-2xl text-[#2800B8]">M</span>
          )}
        </div>
        <Loader2 className="w-6 h-6 animate-spin text-indigo-100" />
        <p className="text-sm font-semibold text-indigo-100">{t('auth.connectingFirebase')}</p>
        {activeConnectionIssue && (
          <div className="mt-2 max-w-xs rounded-2xl bg-white/10 border border-white/25 p-3 space-y-2">
            <p className="text-xs text-rose-100">{activeConnectionIssue}</p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void handleRetryConnection()}
                className="px-3.5 py-1.5 rounded-xl bg-white text-[#2800B8] text-xs font-bold cursor-pointer"
              >
                {t('common.retry')}
              </button>
              <button
                type="button"
                onClick={() => setAuthReady(true)}
                className="px-3.5 py-1.5 rounded-xl bg-white/20 text-white text-xs font-bold cursor-pointer"
              >
                {t('nav.continueToLogin')}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (needsOnboarding) {
    return (
      <LanguageSelectorView
        mode="onboarding"
        onLanguageApplied={handleLanguageApplied}
      />
    );
  }

  const languageSelectorModal = isSelectorOpen ? (
    <LanguageSelectorView
      mode="modal"
      onClose={closeLanguageSelector}
      onLanguageApplied={handleLanguageApplied}
    />
  ) : null;

  // Require login and enforce strict role authorization on protected screens
  const activeScreen: AppScreen =
    !authUser &&
    screen !== 'welcome' &&
    screen !== 'customer-register' &&
    screen !== 'retailer-register' &&
    screen !== 'distributor-register'
      ? 'welcome'
      : screen === 'welcome' ||
          screen === 'customer-register' ||
          screen === 'retailer-register' ||
          screen === 'distributor-register' ||
          screen === 'access-denied'
        ? screen
        : resolveSafeScreenForRole(screen, role, roleAuthContext);

  if (activeScreen === 'role-select' && authUser && isAuthorizedAdmin && authorizedRoles.length > 1) {
    return (
      <>
        <RoleSelectionScreen
          authorizedRoles={authorizedRoles}
          userName={
            customerProfile.fullName ||
            retailerProfile.fullName ||
            myDistributor?.fullName ||
            authUser.displayName ||
            authUser.email ||
            'User'
          }
          userIdentifier={authUser.email || authUser.phoneNumber || ''}
          onSelectRole={(chosenRole) => handleSwitchPortalMode(chosenRole)}
          onSignOut={handleSignOut}
        />
        {languageSelectorModal}
        {toastMsg && (
          <div className="fixed bottom-6 right-4 z-50 bg-slate-900 text-white text-xs sm:text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-slate-700 max-w-sm">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  if (activeScreen === 'access-denied' && authUser && accessDeniedEval) {
    return (
      <>
        <AccessDeniedView
          evaluation={accessDeniedEval}
          hasMultipleModes={isAuthorizedAdmin && authorizedRoles.length > 1}
          onGoHome={() => {
            setAccessDeniedEval(null);
            const fallbackRole: UserRole = canAccessRole(role, roleAuthContext)
              ? role
              : authorizedRoles[0] || 'customer';
            setRole(fallbackRole);
            setScreen(getHomeScreenForRole(fallbackRole));
          }}
          onOpenRoleSelector={() => {
            setAccessDeniedEval(null);
            setScreen(isAuthorizedAdmin && authorizedRoles.length > 1 ? 'role-select' : getHomeScreenForRole(authorizedRoles[0] || 'customer'));
          }}
          onSignOut={handleSignOut}
          onRetry={async () => {
            if (!auth.currentUser) return;
            try {
              const targetRetryRole: UserRole =
                accessDeniedEval.requiredRole === 'retailer' ||
                accessDeniedEval.requiredRole === 'distributor'
                  ? accessDeniedEval.requiredRole
                  : storedAccountRole === 'retailer' || storedAccountRole === 'distributor'
                    ? storedAccountRole
                    : 'customer';
              await handleAuthenticatedRole(targetRetryRole, undefined, { forceRefresh: true });
            } catch (err) {
              showToast(formatFirestorePermissionError(err));
            }
          }}
        />
        {languageSelectorModal}
      </>
    );
  }

  if (activeScreen === 'welcome') {
    return (
      <>
        <WelcomeScreen
          adminEmail={ADMIN_EMAIL}
          isAuthorizedAdmin={isAuthorizedAdmin}
          currentAuthEmail={authUser?.email ?? null}
          currentAuthPhone={authUser?.phoneNumber ?? null}
          currentAuthVerified={Boolean(
            authUser?.emailVerified || (authUser?.phoneNumber && authUser.phoneNumber.length >= 10)
          )}
          hasPendingSharedLink={Boolean(pendingSharedTarget?.shopId)}
          connectionIssue={activeConnectionIssue}
          connectionChecking={firebaseConn.status === 'checking'}
          onRetryConnection={() => void handleRetryConnection()}
          onBeginAuthTransition={() => {
            authTransitionInFlightRef.current = true;
          }}
          onCancelAuthTransition={() => {
            authTransitionInFlightRef.current = false;
          }}
          onAuthenticatedRole={handleAuthenticatedRole}
          onSignOutSession={handleSignOut}
          onGoCustomerRegister={() => navigate('customer-register')}
          onGoRetailerRegister={() => navigate('retailer-register')}
          onGoDistributorRegister={() => navigate('distributor-register')}
        />
        {languageSelectorModal}
        {toastMsg && (
          <div className="fixed bottom-6 right-4 z-50 bg-slate-900 text-white text-xs sm:text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-slate-700 max-w-sm">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  if (
    authUser &&
    !isAuthorizedAdmin &&
    (userAccountStatus === 'blocked' || userAccountStatus === 'deactivated')
  ) {
    return (
      <div className="min-h-screen bg-[#F4F6FB] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-rose-200 shadow-lg p-7 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-rose-600">
              {t('nav.blockedTitle')} · {translateAccountStatus(userAccountStatus, language)}
            </p>
            <h1 className="text-xl font-extrabold text-slate-900 mt-1">
              {t('nav.blockedHeading')}
            </h1>
            <p className="text-sm text-slate-600 mt-2">
              {t('nav.blockedDesc', {
                status: translateAccountStatus(userAccountStatus, language),
              })}
            </p>
            {userAdminNote && (
              <div className="mt-3 rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 font-medium text-left">
                {isHi ? 'कारण:' : 'Reason:'} {userAdminNote}
              </div>
            )}
          </div>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={async () => {
                if (!auth.currentUser) return;
                try {
                  const targetRole: UserRole =
                    storedAccountRole === 'retailer' || storedAccountRole === 'distributor'
                      ? storedAccountRole
                      : 'customer';
                  await handleAuthenticatedRole(targetRole, undefined, { forceRefresh: true });
                } catch (err) {
                  showToast(formatFirestorePermissionError(err));
                }
              }}
              className="w-full py-3 rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm cursor-pointer"
            >
              {isHi ? 'स्वीकृति स्थिति पुनः जाँचें' : 'Check Approval Status'}
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm cursor-pointer"
            >
              {t('nav.signOut')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeScreen === 'customer-register') {
    return (
      <>
        <Suspense
          fallback={
            <ScreenSuspenseFallback
              fullScreen
              label={t('boot.loadingRegistration')}
              onFallbackAction={() => setScreen('welcome')}
              fallbackActionLabel={isHi ? 'लॉगिन पर वापस जाएँ' : 'Back to Login'}
            />
          }
        >
          <CustomerRegistration
            profile={customerProfile}
            authUid={authUser?.uid ?? null}
            authEmail={authUser?.email ?? null}
            authPhone={authUser?.phoneNumber ?? null}
            onBack={() => setScreen('welcome')}
            onComplete={async (updated, croppedPhoto) => {
              const user = auth.currentUser;
              if (!user || user.isAnonymous) {
                showToast(t('auth.pleaseVerifyFirst'));
                return;
              }
              authTransitionInFlightRef.current = true;
              try {
                await user.getIdToken(true).catch(() => user.getIdToken(false));
                void initializeAndSyncFcmToken({
                  uid: user.uid,
                  role: 'customer',
                  userName: updated.fullName || user.displayName || user.email || undefined,
                  email: updated.email || user.email || undefined,
                  requestPermissionIfDefault: true,
                })
                  .then((syncRes) => {
                    setFcmSyncStatus(syncRes);
                    return getFcmClientDiagnostics().then(setFcmDiagnostics);
                  })
                  .catch(() => undefined);
                const cleanAddr = composeIndianAddressLine({
                  houseNo: updated.houseNo,
                  address: updated.address,
                  landmark: updated.landmark,
                }) || updated.address;

                let finalPhotoUrl = (updated.photoUrl || '').trim();
                if (croppedPhoto) {
                  const uploaded = await saveCustomerProfilePhotoToStorage(
                    user.uid,
                    croppedPhoto.blob,
                    croppedPhoto.dataUrl
                  );
                  finalPhotoUrl = uploaded.photoUrl;
                }

                await saveUserProfile(user.uid, {
                  role: resolvePersistableProfileRole(
                    storedAccountRole,
                    roleAuthContext.ownedShop,
                    roleAuthContext.ownedDistributor
                  ),
                  preferredLanguage: language,
                  fullName: updated.fullName,
                  mobile: updated.mobile,
                  email: updated.email,
                  gender: updated.gender,
                  dob: updated.dob,
                  address: cleanAddr,
                  state: updated.state,
                  district: updated.district,
                  tehsil: updated.tehsil,
                  villageLocality: updated.villageLocality,
                  town: updated.town,
                  city: updated.city,
                  pincode: updated.pincode,
                  country: updated.country || 'India',
                  locationSource: updated.locationSource,
                  lat: updated.lat,
                  lng: updated.lng,
                  locationConfirmed: true,
                  photoUrl: finalPhotoUrl,
                });
                writeBootHint(user.uid, { role: 'customer' });
                setCustomerProfile({ ...updated, address: cleanAddr, photoUrl: finalPhotoUrl });
                setRole('customer');
                setHistory([]);
                if (pendingSharedTargetRef.current?.shopId) {
                  setSelectedShopId(pendingSharedTargetRef.current.shopId);
                  setDirectoryBrowseMode(true);
                  setScreen('shop-details');
                } else {
                  setScreen('nearby-shops');
                }
                showToast(
                  t('reg.cust.savedToast', {
                    place: updated.city || updated.district || updated.pincode,
                  })
                );
              } finally {
                authTransitionInFlightRef.current = false;
              }
            }}
          />
        </Suspense>
        {languageSelectorModal}
        {toastMsg && (
          <div className="fixed bottom-6 right-4 z-50 bg-slate-900 text-white text-xs sm:text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-slate-700 max-w-sm">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  if (activeScreen === 'retailer-register') {
    return (
      <>
        <Suspense
          fallback={
            <ScreenSuspenseFallback
              fullScreen
              label={t('boot.loadingRegistration')}
              onFallbackAction={() => setScreen('welcome')}
              fallbackActionLabel={isHi ? 'लॉगिन पर वापस जाएँ' : 'Back to Login'}
            />
          }
        >
          <RetailerRegistration
            profile={retailerProfile}
            authUid={authUser?.uid ?? null}
            authEmail={authUser?.email ?? null}
            authPhone={authUser?.phoneNumber ?? null}
            onBack={() => setScreen('welcome')}
            onComplete={async (updated) => {
              const user = auth.currentUser;
              if (!user || user.isAnonymous) {
                showToast(t('auth.pleaseVerifyFirst'));
                return;
              }
              authTransitionInFlightRef.current = true;
              try {
                await user.getIdToken(true).catch(() => user.getIdToken(false));
                void initializeAndSyncFcmToken({
                  uid: user.uid,
                  role: 'retailer',
                  userName: updated.fullName || user.displayName || user.email || undefined,
                  email: updated.email || user.email || undefined,
                  requestPermissionIfDefault: true,
                })
                  .then((syncRes) => {
                    setFcmSyncStatus(syncRes);
                    return getFcmClientDiagnostics().then(setFcmDiagnostics);
                  })
                  .catch(() => undefined);
                const shopDraftScope = `retailer_shop:${user.uid}`;
                // Prevent duplicate shop registrations for the same Firebase UID
                const existingOwnedOnServer = await getShopByOwnerUid(user.uid, {
                  forceRefresh: true,
                }).catch(() => null);
                if (existingOwnedOnServer?.id) {
                  clearStableDraftId(shopDraftScope);
                  setOwnedShop(existingOwnedOnServer);
                  setActiveRetailerShopId(existingOwnedOnServer.id);
                  setSelectedShopId(existingOwnedOnServer.id);
                  setStoredAccountRole('retailer');
                  if (isApprovedOwnerShop(existingOwnedOnServer)) {
                    writeBootHint(user.uid, {
                      role: 'retailer',
                      shopId: existingOwnedOnServer.id,
                    });
                    setRole('retailer');
                    setAccessDeniedEval(null);
                    setScreen('home');
                    showToast(
                      isHi
                        ? `${existingOwnedOnServer.name} पहले से पंजीकृत और सक्रिय है। आपका Retailer Dashboard खुल रहा है।`
                        : `${existingOwnedOnServer.name} is already registered and approved. Opening your Retailer Dashboard.`
                    );
                  } else {
                    const existingInfo = getBusinessRestrictionInfo(
                      existingOwnedOnServer,
                      'retailer'
                    );
                    writeBootHint(user.uid, {
                      role: 'customer',
                      shopId: existingOwnedOnServer.id,
                    });
                    setRole('customer');
                    setAccessDeniedEval({
                      allowed: false,
                      requiredRole: 'retailer',
                      targetScreen: 'home',
                      deniedReason: 'pending_retailer',
                      statusKind:
                        existingInfo.reasonCode === 'pending'
                          ? 'pending'
                          : existingInfo.reasonCode === 'missing_business'
                            ? 'missing'
                            : 'restricted',
                      detailMessage: isHi ? existingInfo.messageHi : existingInfo.messageEn,
                    });
                    setScreen('access-denied');
                    showToast(isHi ? existingInfo.messageHi : existingInfo.messageEn);
                  }
                  return;
                }

                const newShopId = getOrCreateStableDraftId(
                  shopDraftScope,
                  () => `shop-${Date.now()}`
                );
                const handleSlug = updated.shopName
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '_')
                  .replace(/^_|_$/g, '');

                const streetLine = composeIndianAddressLine({
                  houseNo: updated.houseNo,
                  address: updated.landmark,
                  landmark: updated.ward,
                });
                const formattedAddress = formatFullCustomerAddress({
                  address: streetLine || updated.city,
                  city: updated.city,
                  tehsil: updated.tehsil,
                  district: updated.district,
                  state: updated.state,
                  pincode: updated.pincode,
                });

                const newShopPayload: Omit<Shop, 'materials' | 'distanceKm' | 'mapCoords'> = {
                  id: newShopId,
                  ownerUid: user.uid,
                  name: updated.shopName,
                  handle: handleSlug || 'my_opg_shop',
                  ownerName: updated.fullName,
                  shopType: updated.shopType,
                  ownerPhoto: updated.ownerPhoto,
                  shopPhoto: updated.shopPhoto,
                  bio: updated.bio,
                  verified: false,
                  kycStatus: 'pending',
                  accountStatus: 'active',
                  rating: 5.0,
                  reviewCount: 0,
                  lat: updated.lat,
                  lng: updated.lng,
                  address: formattedAddress,
                  villageLocality: updated.villageLocality,
                  town: updated.town,
                  city: updated.city,
                  tehsil: updated.tehsil,
                  district: updated.district,
                  state: updated.state,
                  pincode: updated.pincode,
                  country: updated.country || 'India',
                  locationSource: updated.locationSource,
                  gstNumber: updated.gstNumber,
                  panNumber: updated.panNumber,
                  upiId: updated.upiId,
                  contact: updated.mobile,
                  inStock: true,
                  coverageAreaKm: updated.coverageAreaKm,
                  deliveryBaseFee: updated.fare5Km,
                  deliveryBaseKm: 5,
                  deliveryExtraPerKm: updated.deliveryExtraPerKm,
                  fare5Km: updated.fare5Km,
                  fare10Km: updated.fare10Km,
                  fare15Km: updated.fare15Km,
                  rentalEnabled: true,
                  minCharge: INITIAL_RENTAL_SETTINGS.minCharge,
                  maxCharge: INITIAL_RENTAL_SETTINGS.maxCharge,
                };

                const createdShop = await registerRetailerShopAndProfile(
                  user.uid,
                  newShopPayload,
                  {
                    role: 'retailer',
                    preferredLanguage: language,
                    fullName: updated.fullName,
                    fatherName: updated.fatherName,
                    mobile: updated.mobile,
                    email: updated.email,
                    dob: updated.dob,
                    address: formattedAddress,
                    state: updated.state,
                    district: updated.district,
                    tehsil: updated.tehsil,
                    block: updated.block,
                    villageLocality: updated.villageLocality,
                    town: updated.town,
                    city: updated.city,
                    pincode: updated.pincode,
                    country: updated.country || 'India',
                    locationSource: updated.locationSource,
                    bankAccount: updated.bankAccount,
                    ifscCode: updated.ifscCode,
                    lat: updated.lat,
                    lng: updated.lng,
                    locationConfirmed: true,
                    shopId: newShopId,
                  }
                );

                clearStableDraftId(shopDraftScope);
                const approvedNow = isApprovedOwnerShop(createdShop);
                writeBootHint(user.uid, {
                  role: approvedNow ? 'retailer' : 'customer',
                  shopId: createdShop.id,
                });
                setShops((prev) => [createdShop, ...prev.filter((s) => s.id !== createdShop.id)]);
                setOwnedShop(createdShop);
                setRetailerProfile(updated);
                setActiveRetailerShopId(createdShop.id);
                setSelectedShopId(createdShop.id);
                setStoredAccountRole('retailer');
                setHistory([]);
                if (approvedNow) {
                  setRole('retailer');
                  setAccessDeniedEval(null);
                  setScreen('home');
                  showToast(
                    isHi
                      ? `${createdShop.name} सक्रिय हो गई! आपका Retailer Dashboard तैयार है।`
                      : `${createdShop.name} is active! Welcome to your Retailer Dashboard.`
                  );
                } else {
                  const pendingInfo = getBusinessRestrictionInfo(createdShop, 'retailer');
                  setRole('customer');
                  setAccessDeniedEval({
                    allowed: false,
                    requiredRole: 'retailer',
                    targetScreen: 'home',
                    deniedReason: 'pending_retailer',
                    statusKind:
                      pendingInfo.reasonCode === 'pending'
                        ? 'pending'
                        : pendingInfo.reasonCode === 'missing_business'
                          ? 'missing'
                          : 'restricted',
                    detailMessage: isHi ? pendingInfo.messageHi : pendingInfo.messageEn,
                  });
                  setScreen('access-denied');
                  showToast(
                    isHi
                      ? `${createdShop.name} का पंजीकरण सफलतापूर्वक जमा हो गया है और एडमिन की स्वीकृति के लिए लंबित है।`
                      : `${createdShop.name} registration submitted! Waiting for Admin approval.`
                  );
                }
              } finally {
                authTransitionInFlightRef.current = false;
              }
            }}
          />
        </Suspense>
        {languageSelectorModal}
        {toastMsg && (
          <div className="fixed bottom-6 right-4 z-50 bg-slate-900 text-white text-xs sm:text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-slate-700 max-w-sm">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  if (activeScreen === 'distributor-register') {
    return (
      <>
        <Suspense
          fallback={
            <ScreenSuspenseFallback
              fullScreen
              label={t('boot.loadingRegistration')}
              onFallbackAction={() => setScreen('welcome')}
              fallbackActionLabel={isHi ? 'लॉगिन पर वापस जाएँ' : 'Back to Login'}
            />
          }
        >
          <DistributorRegistrationView
            existing={myDistributor}
            authUid={authUser?.uid ?? null}
            authEmail={authUser?.email ?? null}
            authPhone={authUser?.phoneNumber ?? null}
            onBack={() => setScreen('welcome')}
            onComplete={async (distRecord, isNew) => {
              const user = auth.currentUser;
              if (!user || user.isAnonymous) {
                showToast(t('auth.pleaseVerifyFirst'));
                return;
              }
              authTransitionInFlightRef.current = true;
              try {
                await user.getIdToken(true).catch(() => user.getIdToken(false));
                void initializeAndSyncFcmToken({
                  uid: user.uid,
                  role: 'distributor',
                  userName: distRecord.fullName || user.displayName || user.email || undefined,
                  email: distRecord.email || user.email || undefined,
                  requestPermissionIfDefault: true,
                })
                  .then((syncRes) => {
                    setFcmSyncStatus(syncRes);
                    return getFcmClientDiagnostics().then(setFcmDiagnostics);
                  })
                  .catch(() => undefined);

                await saveDistributor(distRecord, isNew);
                await saveUserProfile(user.uid, {
                  role: 'distributor',
                  preferredLanguage: language,
                  fullName: distRecord.fullName,
                  mobile: distRecord.mobile,
                  email: distRecord.email,
                  address: distRecord.officeAddress,
                  state: distRecord.state,
                  district: distRecord.district,
                  tehsil: distRecord.tehsil,
                  villageLocality: distRecord.villageLocality,
                  town: distRecord.town,
                  city: distRecord.city,
                  pincode: distRecord.pincode,
                  country: distRecord.country || 'India',
                  locationSource: distRecord.locationSource,
                  lat: distRecord.lat,
                  lng: distRecord.lng,
                  locationConfirmed: true,
                  distributorId: distRecord.id,
                });

                const activeDistRecord: Distributor = isNew
                  ? {
                      ...distRecord,
                      verified: true,
                      kycStatus: 'verified',
                      active: true,
                      accountStatus: 'active',
                    }
                  : distRecord;
                const keepActiveDist = isApprovedOwnerDistributor(activeDistRecord);
                writeBootHint(user.uid, {
                  role: keepActiveDist ? 'distributor' : 'customer',
                  distributorId: activeDistRecord.id,
                });
                setOwnedDistributor(activeDistRecord);
                setDistributors((prev) => [
                  activeDistRecord,
                  ...prev.filter((d) => d.id !== activeDistRecord.id),
                ]);
                setStoredAccountRole('distributor');
                setRole(keepActiveDist ? 'distributor' : 'customer');
                setHistory([]);
                if (keepActiveDist) {
                  setAccessDeniedEval(null);
                  setScreen('distributor-dashboard');
                } else {
                  setAccessDeniedEval({
                    allowed: false,
                    requiredRole: 'distributor',
                    targetScreen: 'distributor-dashboard',
                    deniedReason: 'pending_distributor',
                  });
                  setScreen('access-denied');
                }
                showToast(
                  isHi
                    ? keepActiveDist
                      ? `${activeDistRecord.companyName} (${activeDistRecord.district}) सक्रिय हो गया! आपका Distributor Dashboard तैयार है।`
                      : `${activeDistRecord.companyName} वर्तमान में अवरुद्ध/निष्क्रिय है। कृपया एडमिन से संपर्क करें।`
                    : keepActiveDist
                      ? `${activeDistRecord.companyName} (${activeDistRecord.district}) is now active! Welcome to your Distributor Dashboard.`
                      : `${activeDistRecord.companyName} is currently restricted by Admin.`
                );
              } finally {
                authTransitionInFlightRef.current = false;
              }
            }}
          />
        </Suspense>
        {languageSelectorModal}
        {toastMsg && (
          <div className="fixed bottom-6 right-4 z-50 bg-slate-900 text-white text-xs sm:text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-slate-700 max-w-sm">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  const activeUserName =
    role === 'distributor'
      ? myDistributor?.fullName || myDistributor?.companyName || authUser?.displayName || t('nav.distributor')
      : role === 'retailer'
        ? retailerProfile.fullName || authUser?.displayName || t('nav.retailer')
        : role === 'admin'
          ? t('nav.admin')
          : customerProfile.fullName || authUser?.displayName || t('nav.customer');

  const screenTitles: Record<AppScreen, string> = {
    welcome: t('brand.fullName'),
    'customer-register': t('nav.customerRegister'),
    'retailer-register': t('nav.retailerRegister'),
    'distributor-register': t('nav.distributorRegister'),
    home: t('brand.fullName'),
    'nearby-shops': t('nav.nearbyShops'),
    'city-discovery': t('nav.cityDiscovery'),
    'shop-details': t('nav.shopProfile'),
    projects: t('nav.projects'),
    'add-material': editingMaterial ? t('product.editTitle') : t('nav.addProductFull'),
    'confirm-order': t('nav.confirmOrder'),
    'track-order': t('nav.trackOrder'),
    'orders-list': t('nav.myOrders'),
    wallet: t('nav.myWallet'),
    profile: t('nav.myProfile'),
    'rental-service': t('nav.rentalSettings'),
    'admin-dashboard': t('nav.adminConsole'),
    'distributor-dashboard': myDistributor?.companyName || t('nav.distributorDashboard'),
    'distributor-catalog': t('nav.distributorCatalog'),
    'distributor-orders': t('nav.distributorOrders'),
    'distributor-profile': t('nav.distributorProfile'),
    'retailer-distributors': t('dist.marketTitle'),
    'role-select': isHi ? 'डैशबोर्ड चुनें' : 'Choose Dashboard',
    'access-denied': isHi ? 'पहुंच अस्वीकृत' : 'Access Denied',
  };

  const isTopTabScreen = [
    'home',
    'projects',
    'orders-list',
    'wallet',
    'profile',
    'admin-dashboard',
    'distributor-dashboard',
    'distributor-catalog',
    'distributor-orders',
    'distributor-profile',
    'retailer-distributors',
  ].includes(activeScreen);

  const unreadNotifCount = notifications.filter((n) => !n.read).length;
  const visibleOrders =
    role === 'retailer' ? retailerOrders : role === 'admin' ? orders : customerOrders;
  const newDistributorWholesaleCount = wholesaleOrders.filter(
    (o) => o.status === 'New Order'
  ).length;

  return (
    <div
      className={
        role === 'distributor'
          ? 'min-h-screen bg-[#F7FAFF] text-[#172B4D] flex flex-col lg:flex-row'
          : 'min-h-screen bg-[#F4F6FB] flex flex-col lg:flex-row'
      }
    >
      {/* Desktop Left Navigation Sidebar */}
      <aside
        className={`hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r z-30 ${
          role === 'distributor' ? 'border-[#CFE2FF]' : 'border-slate-200'
        }`}
      >
        <div
          className={`p-5 border-b flex items-center justify-center ${
            role === 'distributor'
              ? 'border-[#CFE2FF] bg-gradient-to-r from-[#0D47A1] to-[#1565C0]'
              : 'border-slate-100'
          }`}
        >
          <button
            type="button"
            onClick={() =>
              navigate(
                role === 'admin'
                  ? 'admin-dashboard'
                  : role === 'distributor'
                    ? 'distributor-dashboard'
                    : 'home'
              )
            }
            className={`cursor-pointer ${
              role === 'distributor' ? 'bg-white rounded-2xl px-3.5 py-2 shadow-sm' : ''
            }`}
          >
            <OpmLogo size="sm" showTagline />
          </button>
        </div>

        {/* Role Switcher — strictly visible ONLY to verified Super Admin (aadeshmourya65@gmail.com) */}
        {isAuthorizedAdmin && authorizedRoles.length > 1 && (
          <div
            className={`p-3 border-b ${
              role === 'distributor' ? 'border-[#EAF3FF]' : 'border-slate-100'
            }`}
          >
            <div
              className={`text-[11px] font-bold px-2 mb-1.5 ${
                role === 'distributor' ? 'text-[#1565C0]' : 'text-slate-400'
              }`}
            >
              {t('nav.switchPortal')}
            </div>
            <div
              className={`grid grid-cols-2 gap-1 p-1 rounded-xl ${
                role === 'distributor' ? 'bg-[#EAF3FF]' : 'bg-slate-100'
              }`}
            >
              {authorizedRoles.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleSwitchPortalMode(r)}
                  className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                    role === r
                      ? role === 'distributor'
                        ? 'bg-gradient-to-r from-[#1565C0] to-[#0D47A1] text-white shadow-xs'
                        : 'bg-[#2800B8] text-white shadow-xs'
                      : role === 'distributor'
                        ? 'text-[#172B4D]/75 hover:text-[#0D47A1]'
                        : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {translateRoleLabel(r, language)}
                </button>
              ))}
            </div>
          </div>
        )}

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {role === 'admin' && isAuthorizedAdmin ? (
            <>
              <button
                type="button"
                onClick={() => navigate('admin-dashboard')}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer ${
                  activeScreen === 'admin-dashboard'
                    ? 'bg-[#2800B8] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{t('nav.adminConsole')}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('track-order')}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer ${
                  activeScreen === 'track-order'
                    ? 'bg-[#2800B8] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Truck className="w-4 h-4" />
                <span>{t('nav.trackOrders')}</span>
              </button>
            </>
          ) : role === 'distributor' ? (
            <>
              {[
                { id: 'distributor-dashboard' as const, label: t('nav.distributorDashboard'), icon: Home },
                { id: 'distributor-catalog' as const, label: t('nav.distributorCatalog'), icon: Package },
                {
                  id: 'distributor-orders' as const,
                  label:
                    newDistributorWholesaleCount > 0
                      ? `${t('nav.distributorOrders')} (${newDistributorWholesaleCount})`
                      : t('nav.distributorOrders'),
                  icon: ClipboardList,
                },
                { id: 'distributor-profile' as const, label: t('nav.distributorProfile'), icon: Building2 },
              ].map((item) => {
                const Icon = item.icon;
                const active = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                      active
                        ? 'bg-gradient-to-r from-[#1565C0] to-[#0D47A1] text-white shadow-sm'
                        : 'text-[#172B4D] hover:bg-[#EAF3FF] hover:text-[#0D47A1]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#1565C0]'}`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </>
          ) : role === 'retailer' ? (
            <>
              {[
                { id: 'home' as const, label: t('nav.myShopHome'), icon: Home },
                { id: 'add-material' as const, label: t('nav.addProduct'), icon: PlusSquare },
                { id: 'projects' as const, label: t('nav.projects'), icon: FolderKanban },
                { id: 'orders-list' as const, label: t('nav.myOrders'), icon: ShoppingBag },
                { id: 'rental-service' as const, label: t('nav.rentalService'), icon: Truck },
                { id: 'track-order' as const, label: t('nav.trackOrder'), icon: Store },
                { id: 'wallet' as const, label: t('nav.myWallet'), icon: Wallet },
                { id: 'profile' as const, label: t('nav.myProfile'), icon: User },
              ].map((item) => {
                const Icon = item.icon;
                const active = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                      active ? 'bg-[#2800B8] text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => navigate('retailer-distributors')}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                  activeScreen === 'retailer-distributors'
                    ? 'bg-emerald-700 text-white'
                    : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                }`}
              >
                <Building2 className="w-4 h-4 shrink-0" />
                <span className="truncate">{t('home.browseDistributorsBtn')}</span>
              </button>

              {myRetailerShop ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedShopId(myRetailerShop.id);
                    navigate('shop-details');
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                    activeScreen === 'shop-details'
                      ? 'bg-[#2800B8] text-white'
                      : 'text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100'
                  }`}
                >
                  <Store className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t('nav.myIgShop')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('retailer-register')}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <Store className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t('nav.registerMyShop')}</span>
                </button>
              )}

              {pendingRetailerOrder && (
                <button
                  type="button"
                  onClick={() => setShowNewOrderModal(true)}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Bell className="w-4 h-4" />
                    <span>{t('nav.newOrder')}</span>
                  </span>
                  <span className="text-[11px] bg-emerald-600 text-white px-2 py-0.5 rounded-full">
                    1
                  </span>
                </button>
              )}
            </>
          ) : (
            <>
              {[
                { id: 'home' as const, label: t('nav.home'), icon: Home },
                {
                  id: 'nearby-shops' as const,
                  label: isHi ? 'नज़दीकी दुकानें (१५ किमी)' : 'Nearby Shops (15 KM)',
                  icon: MapPin,
                },
                { id: 'city-discovery' as const, label: t('nav.cityDiscoveryShort'), icon: Compass },
                { id: 'projects' as const, label: t('nav.projects'), icon: FolderKanban },
                { id: 'orders-list' as const, label: t('nav.myOrders'), icon: ShoppingBag },
                { id: 'track-order' as const, label: t('nav.trackOrder'), icon: Truck },
                { id: 'wallet' as const, label: t('nav.myWallet'), icon: Wallet },
                { id: 'profile' as const, label: t('nav.myProfile'), icon: User },
              ].map((item) => {
                const Icon = item.icon;
                const active = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                      active ? 'bg-[#2800B8] text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </>
          )}
        </nav>

        <div
          className={`p-3 border-t space-y-1 ${
            role === 'distributor' ? 'border-[#EAF3FF]' : 'border-slate-100'
          }`}
        >
          <button
            type="button"
            onClick={openLanguageSelector}
            className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              role === 'distributor'
                ? 'text-[#1565C0] bg-[#EAF3FF] hover:bg-[#DBEAFE]'
                : 'text-[#2800B8] bg-indigo-50/70 hover:bg-indigo-100'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Globe className="w-4 h-4" />
              <span>{t('lang.switchLabel')}</span>
            </span>
            <span className="text-[11px] font-extrabold">{languageInfo.nativeName}</span>
          </button>
          <button
            type="button"
            onClick={() => setScreen('welcome')}
            className={`w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              role === 'distributor'
                ? 'text-[#172B4D] hover:bg-[#EAF3FF] hover:text-[#0D47A1]'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <LayoutGrid className={`w-4 h-4 ${role === 'distributor' ? 'text-[#1565C0]' : ''}`} />
            <span>{t('nav.switchAccount')}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('nav.signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Top Mobile & Desktop App Header */}
        <header
          className={
            role === 'distributor'
              ? 'sticky top-0 z-30 bg-gradient-to-r from-[#0D47A1] via-[#1565C0] to-[#1976D2] text-white border-b border-[#0D47A1]/25 px-4 h-14 flex items-center justify-between gap-3 shadow-sm'
              : role === 'customer' && (activeScreen === 'home' || activeScreen === 'city-discovery')
                ? 'hidden lg:flex sticky top-0 z-30 bg-white text-slate-900 border-b border-slate-200 px-4 h-14 items-center justify-between gap-2'
                : 'sticky top-0 z-30 bg-[#1F00B5] lg:bg-white text-white lg:text-slate-900 border-b border-indigo-900/20 lg:border-slate-200 px-4 h-14 flex items-center justify-between gap-3 shadow-xs'
          }
        >
          <div className="flex items-center gap-2 min-w-0">
            {isTopTabScreen ? (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer shrink-0"
                aria-label={t('nav.openMenu')}
              >
                <Menu className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={goBack}
                className={`min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center cursor-pointer ${
                  role === 'distributor'
                    ? 'hover:bg-white/15'
                    : 'hover:bg-white/10 lg:hover:bg-slate-100'
                }`}
                aria-label={t('nav.goBack')}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}

            {role === 'customer' && activeScreen === 'home' ? (
              <div className="flex items-center gap-2 min-w-0">
                <div className="lg:hidden flex items-center gap-1.5 min-w-0">
                  <ShoppingCart className="w-6 h-6 text-white shrink-0" strokeWidth={2.2} aria-hidden="true" />
                  <div className="min-w-0 leading-none">
                    <div className="font-display font-black italic tracking-tight text-lg sm:text-xl flex items-baseline gap-1 whitespace-nowrap">
                      <span className="text-white">OPM</span>
                      <span className="text-[#FACC15]">MART</span>
                    </div>
                    <div className="text-[9px] text-blue-100 font-semibold tracking-wide whitespace-nowrap mt-0.5">
                      — All India Real Time —
                    </div>
                  </div>
                </div>
                <h1 className="hidden lg:block font-display font-bold text-lg truncate">
                  {t('nav.homeTitle')}
                </h1>
              </div>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <div className="lg:hidden w-9 h-8 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-xs">
                  {!logoFailed ? (
                    <img
                      src={OPM_LOGO_SM_SRC}
                      alt={t('brand.fullName')}
                      decoding="async"
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (!img.dataset.fallback) {
                          img.dataset.fallback = '1';
                          img.src = OPM_LOGO_PNG_FALLBACK;
                        } else {
                          setLogoFailed(true);
                        }
                      }}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span
                      className={`font-display font-extrabold text-sm ${
                        role === 'distributor' ? 'text-[#1565C0]' : 'text-[#2800B8]'
                      }`}
                    >
                      M
                    </span>
                  )}
                </div>
                <h1 className="font-display font-bold text-base sm:text-lg truncate">
                  {activeScreen === 'home'
                    ? role === 'retailer'
                      ? myRetailerShop?.name || t('nav.retailerHome')
                      : t('nav.homeTitle')
                    : screenTitles[activeScreen]}
                </h1>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative">
            {role === 'customer' && activeScreen === 'home' && (
              <button
                type="button"
                onClick={() => navigate('nearby-shops')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/15 lg:bg-blue-50 hover:bg-white/25 lg:hover:bg-blue-100 text-white lg:text-[#0B47B8] text-xs font-bold max-w-[140px] sm:max-w-[190px] cursor-pointer transition-colors"
                title={isHi ? 'अपना स्थान चुनें या बदलें' : 'Select or update location'}
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {customerProfile.town ||
                    customerProfile.city ||
                    customerProfile.district ||
                    (isHi ? 'स्थान चुनें' : 'Location')}
                </span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-85" />
              </button>
            )}

            <div className={role === 'customer' && activeScreen === 'home' ? 'hidden sm:flex items-center gap-2' : 'flex items-center gap-2'}>
              <PWAInstallButton compact />
              <LanguageQuickToggle
                variant={role === 'distributor' ? 'dark' : 'light'}
                onOpenModal={openLanguageSelector}
              />
            </div>

            {cart.length > 0 && role === 'customer' && activeScreen !== 'home' && (
              <button
                type="button"
                onClick={() => navigate('confirm-order')}
                className="relative min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center bg-white/15 lg:bg-indigo-50 lg:text-[#2800B8] cursor-pointer"
                aria-label={t('nav.viewCart')}
              >
                <ShoppingCart className="w-4 h-4" />
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-400 text-slate-900 text-[10px] font-extrabold flex items-center justify-center">
                  {cart.length}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowNotifDropdown((v) => !v)}
              className={`relative min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                role === 'distributor'
                  ? 'bg-white/15 hover:bg-white/25 text-white'
                  : role === 'customer' && activeScreen === 'home'
                    ? 'hover:bg-white/15 text-white lg:bg-indigo-50 lg:text-[#2800B8]'
                    : 'bg-white/15 lg:bg-indigo-50 lg:text-[#2800B8]'
              }`}
              aria-label={t('nav.notifications')}
            >
              <Bell className="w-5 h-5 lg:w-4 lg:h-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs">
                  {unreadNotifCount}
                </span>
              )}
            </button>

            {showNotifDropdown && (
              <div
                className={`absolute right-0 top-12 w-80 max-w-[90vw] bg-white rounded-2xl border shadow-2xl p-3 space-y-2 z-50 ${
                  role === 'distributor'
                    ? 'text-[#172B4D] border-[#CFE2FF]'
                    : 'text-slate-900 border-slate-200'
                }`}
              >
                <div
                  className={`flex items-center justify-between gap-2 pb-2 border-b ${
                    role === 'distributor' ? 'border-[#EAF3FF]' : 'border-slate-100'
                  }`}
                >
                  <span className="font-display font-bold text-xs">
                    {t('nav.notifications')}
                    {notifications.length > 0 && (
                      <span className="ml-1 text-[10px] font-semibold text-slate-400">
                        ({notifications.length})
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-2">
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        disabled={clearingNotifs}
                        onClick={() => void handleClearAllNotifications()}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 hover:text-rose-700 disabled:opacity-50 cursor-pointer"
                        title={isHi ? 'सभी नोटिफिकेशन हटाएं (ऑर्डर सुरक्षित रहेंगे)' : 'Clear all notifications (orders remain safe)'}
                      >
                        <Trash2 className="w-3 h-3" />
                        {isHi ? 'सभी हटाएं' : 'Clear All'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await handleEnablePushNotifications(true);
                        if (!res) {
                          const perm = await requestNotificationPermission();
                          showToast(
                            perm === 'granted'
                              ? t('nav.pushEnabled')
                              : t('nav.pushStatus', { perm })
                          );
                          return;
                        }
                        showToast(res.ok ? t('nav.pushEnabled') : res.message);
                      }}
                      className={`text-[11px] font-bold cursor-pointer ${
                        role === 'distributor' ? 'text-[#1565C0]' : 'text-[#2800B8]'
                      }`}
                    >
                      {fcmSyncStatus?.ok
                        ? isHi
                          ? 'पुश सक्रिय ✓'
                          : 'Push Active ✓'
                        : t('nav.enablePushAlerts')}
                    </button>
                  </div>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    {t('nav.noNotifications')}
                  </p>
                ) : (
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`flex items-start gap-2 py-2 px-1.5 rounded-lg hover:bg-slate-50 ${
                          n.read
                            ? 'opacity-75'
                            : role === 'distributor'
                              ? 'bg-[#EAF3FF]/70'
                              : 'bg-indigo-50/40'
                        }`}
                      >
                        {n.imageUrl ? (
                          <img
                            src={n.imageUrl}
                            alt={n.productName || n.title}
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = '/pwa-192x192.png';
                            }}
                            className="w-11 h-11 rounded-lg object-cover shrink-0 border border-slate-200 bg-slate-100"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-lg shrink-0 bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400">
                            <Bell className="w-4 h-4" />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            if (!n.read) await markNotificationRead(n.id);
                            setShowNotifDropdown(false);
                            setPendingDeepLinkOrder({
                              orderId: n.orderId || '',
                              notifType: n.type,
                              targetRole: activeFcmRole,
                            });
                          }}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`font-bold text-xs truncate ${
                                role === 'distributor' ? 'text-[#172B4D]' : 'text-slate-900'
                              }`}
                            >
                              {n.title}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {n.createdAtLabel === 'Just now' ? t('common.justNow') : n.createdAtLabel}
                            </span>
                          </div>
                          {(n.productName || n.orderType) && (
                            <p className="text-[10px] font-semibold text-indigo-700 truncate mt-0.5">
                              {n.orderType === 'retailer_to_distributor'
                                ? isHi ? 'सप्लाई ऑर्डर' : 'Supply Order'
                                : n.orderType === 'customer_to_retailer'
                                  ? isHi ? 'कस्टमर ऑर्डर' : 'Customer Order'
                                  : ''}
                              {n.productName ? `${n.orderType ? ' · ' : ''}${n.productName}` : ''}
                              {n.productQty ? ` × ${n.productQty}` : ''}
                              {typeof n.productPrice === 'number' && n.productPrice > 0
                                ? ` @ ₹${n.productPrice.toLocaleString('en-IN')}`
                                : ''}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">{n.body}</p>
                        </button>
                        <button
                          type="button"
                          aria-label={isHi ? 'नोटिफिकेशन हटाएं' : 'Delete notification'}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteNotificationItem(n.id);
                          }}
                          className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold ${
                role === 'distributor'
                  ? 'bg-white/15 text-white border border-white/20'
                  : 'bg-white/15 lg:bg-indigo-50 lg:text-[#2800B8]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              {translateRoleLabel(role, language)}
            </span>
          </div>
        </header>

        {role === 'customer' && activeScreen === 'home' && (
          <>
            {/* Mobile Royal-Blue Marketplace Header */}
            <div className="lg:hidden bg-gradient-to-b from-[#063494] via-[#0B47B8] to-[#1158D6] text-white relative z-20 shadow-sm">
              {/* Row 1: 4 Quick Action Tiles (includes dedicated Shop List button) */}
              <div className="grid grid-cols-4 gap-2 px-3 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDiscoveryCategoryId('all');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="bg-[#FDE047] hover:bg-[#FACC15] text-[#0B47B8] rounded-2xl py-2 px-1 flex flex-col items-center justify-center gap-0.5 shadow-sm active:scale-[0.97] transition-transform cursor-pointer min-h-[58px]"
                >
                  <ShoppingCart className="w-5 h-5" strokeWidth={2.5} />
                  <span className="font-display font-black italic text-[11px] leading-none tracking-tight whitespace-nowrap">
                    OPM MART
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('nearby-shops')}
                  className="bg-white hover:bg-blue-50 text-slate-900 rounded-2xl py-2 px-1 flex flex-col items-center justify-center gap-0.5 shadow-sm active:scale-[0.97] transition-transform cursor-pointer min-h-[58px]"
                >
                  <Store className="w-5 h-5 text-[#0B47B8]" strokeWidth={2.3} />
                  <span className="font-display font-extrabold italic text-[11px] leading-none tracking-tight whitespace-nowrap">
                    {isHi ? 'दुकानें' : 'Shops'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedDiscoveryCategoryId('kirana');
                    navigate('city-discovery');
                  }}
                  className="bg-white hover:bg-blue-50 text-slate-900 rounded-2xl py-2 px-1 flex flex-col items-center justify-center gap-0.5 shadow-sm active:scale-[0.97] transition-transform cursor-pointer min-h-[58px]"
                >
                  <ShoppingBasket className="w-5 h-5 text-emerald-600" strokeWidth={2.3} />
                  <span className="font-display font-extrabold italic text-[11px] leading-none tracking-tight whitespace-nowrap">
                    {isHi ? 'किराना' : 'Grocery'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('projects')}
                  className="bg-white hover:bg-blue-50 text-slate-900 rounded-2xl py-2 px-1 flex flex-col items-center justify-center gap-0.5 shadow-sm active:scale-[0.97] transition-transform cursor-pointer min-h-[58px]"
                >
                  <FolderKanban className="w-5 h-5 text-orange-500" strokeWidth={2.3} />
                  <span className="font-display font-extrabold italic text-[11px] leading-none tracking-tight whitespace-nowrap">
                    {isHi ? 'प्रोजेक्ट्स' : 'Projects'}
                  </span>
                </button>
              </div>

              {/* Row 2: Location Bar + Alerts + Wallet */}
              <div className="flex items-center gap-2 px-3 mt-2.5 relative">
                <button
                  type="button"
                  onClick={() => navigate('nearby-shops')}
                  className="flex-1 min-w-0 bg-[#05276E]/90 hover:bg-[#041E56] border border-white/10 rounded-xl px-3 py-2 flex items-center gap-1.5 text-xs font-semibold text-white cursor-pointer transition-colors min-h-[38px]"
                  title={isHi ? 'अपना स्थान चुनें या बदलें' : 'Select or update location'}
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0 text-blue-100" />
                  <span className="truncate flex-1 text-left">
                    {[customerProfile.villageLocality, customerProfile.town || customerProfile.city, customerProfile.district]
                      .filter(Boolean)
                      .join(', ') ||
                      (isHi ? 'अपना स्थान चुनें' : 'Select delivery location')}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 text-blue-100" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowNotifDropdown((v) => !v)}
                  className="relative min-w-[38px] h-[38px] rounded-xl bg-[#05276E]/90 hover:bg-[#041E56] border border-white/10 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  aria-label={t('nav.notifications')}
                >
                  <Bell className="w-4 h-4 text-fuchsia-200" />
                  {unreadNotifCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs tabular-nums">
                      {unreadNotifCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => navigate('wallet')}
                  className="h-[38px] px-2.5 rounded-xl bg-[#05276E]/90 hover:bg-[#041E56] border border-white/10 text-white flex items-center gap-1.5 text-xs font-bold shrink-0 cursor-pointer transition-colors tabular-nums"
                  aria-label={t('home.myWallet')}
                >
                  <span className="w-5 h-5 rounded-full bg-amber-400 text-[#063494] flex items-center justify-center shrink-0">
                    <Zap className="w-3 h-3 fill-current" />
                  </span>
                  <span>₹{computedWalletBalance.toLocaleString('en-IN')}</span>
                </button>

                {showNotifDropdown && (
                  <div className="lg:hidden absolute right-3 top-11 w-80 max-w-[92vw] bg-white rounded-2xl border border-slate-200 shadow-2xl p-3 space-y-2 z-50 text-slate-900">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <span className="font-display font-bold text-xs">
                        {t('nav.notifications')}
                        {notifications.length > 0 && (
                          <span className="ml-1 text-[10px] font-semibold text-slate-400">
                            ({notifications.length})
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        {notifications.length > 0 && (
                          <button
                            type="button"
                            disabled={clearingNotifs}
                            onClick={() => void handleClearAllNotifications()}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 hover:text-rose-700 disabled:opacity-50 cursor-pointer"
                            title={isHi ? 'सभी नोटिफिकेशन हटाएं (ऑर्डर सुरक्षित रहेंगे)' : 'Clear all notifications (orders remain safe)'}
                          >
                            <Trash2 className="w-3 h-3" />
                            {isHi ? 'सभी हटाएं' : 'Clear All'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await handleEnablePushNotifications(true);
                            if (!res) {
                              const perm = await requestNotificationPermission();
                              showToast(
                                perm === 'granted'
                                  ? t('nav.pushEnabled')
                                  : t('nav.pushStatus', { perm })
                              );
                              return;
                            }
                            showToast(res.ok ? t('nav.pushEnabled') : res.message);
                          }}
                          className="text-[11px] font-bold text-[#0B47B8] cursor-pointer"
                        >
                          {fcmSyncStatus?.ok
                            ? isHi
                              ? 'पुश सक्रिय ✓'
                              : 'Push Active ✓'
                            : t('nav.enablePushAlerts')}
                        </button>
                      </div>
                    </div>
                    {notifications.length === 0 ? (
                      <p className="text-xs text-slate-500 py-3 text-center">
                        {t('nav.noNotifications')}
                      </p>
                    ) : (
                      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                        {notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`flex items-start gap-2 py-2 px-1.5 rounded-lg hover:bg-slate-50 ${
                              n.read ? 'opacity-75' : 'bg-indigo-50/40'
                            }`}
                          >
                            {n.imageUrl ? (
                              <img
                                src={n.imageUrl}
                                alt={n.productName || n.title}
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = '/pwa-192x192.png';
                                }}
                                className="w-11 h-11 rounded-lg object-cover shrink-0 border border-slate-200 bg-slate-100"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-lg shrink-0 bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400">
                                <Bell className="w-4 h-4" />
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                if (!n.read) await markNotificationRead(n.id);
                                setShowNotifDropdown(false);
                                setPendingDeepLinkOrder({
                                  orderId: n.orderId || '',
                                  notifType: n.type,
                                  targetRole: activeFcmRole,
                                });
                              }}
                              className="flex-1 min-w-0 text-left cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-xs truncate text-slate-900">
                                  {n.title}
                                </span>
                                <span className="text-[10px] text-slate-400 shrink-0">
                                  {n.createdAtLabel === 'Just now' ? t('common.justNow') : n.createdAtLabel}
                                </span>
                              </div>
                              {(n.productName || n.orderType) && (
                                <p className="text-[10px] font-semibold text-indigo-700 truncate mt-0.5">
                                  {n.orderType === 'retailer_to_distributor'
                                    ? isHi ? 'सप्लाई ऑर्डर' : 'Supply Order'
                                    : n.orderType === 'customer_to_retailer'
                                      ? isHi ? 'कस्टमर ऑर्डर' : 'Customer Order'
                                      : ''}
                                  {n.productName ? `${n.orderType ? ' · ' : ''}${n.productName}` : ''}
                                  {n.productQty ? ` × ${n.productQty}` : ''}
                                  {typeof n.productPrice === 'number' && n.productPrice > 0
                                    ? ` @ ₹${n.productPrice.toLocaleString('en-IN')}`
                                    : ''}
                                </p>
                              )}
                              <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">{n.body}</p>
                            </button>
                            <button
                              type="button"
                              aria-label={isHi ? 'नोटिफिकेशन हटाएं' : 'Delete notification'}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteNotificationItem(n.id);
                              }}
                              className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Row 3: Search Bar + Scan Button */}
              <div className="px-3 mt-2.5">
                <CustomerSmartSearchBar
                  variant="hero"
                  shops={shops}
                  nearbyShops={nearbyCustomerShops}
                  strictNearbyOnly={Boolean(
                    customerProfile.locationConfirmed &&
                      customerProfile.locationSource !== 'pincode-centroid' &&
                      isValidLatLng(customerProfile.lat, customerProfile.lng)
                  )}
                  liveMaterialShopIds={liveMaterialShopIds}
                  onFocusSearch={() => setShowNotifDropdown(false)}
                  onSelectProduct={(product, shop) => {
                    const liveShop =
                      nearbyCustomerShops.find((s) => s.id === shop.id) ??
                      shops.find((s) => s.id === shop.id) ??
                      shop;
                    const liveProd =
                      liveShop.materials.find((m) => m.id === product.id) ?? product;
                    setSmartSearchProduct({ product: liveProd, shop: liveShop });
                  }}
                  onSelectShop={(shop) => {
                    if (nearbyCustomerShops.some((s) => s.id === shop.id)) {
                      handleOpenCustomerShop(shop);
                    } else {
                      handleOpenDirectoryShop(shop);
                    }
                  }}
                  onSelectCategory={(category) => {
                    setSelectedDiscoveryCategoryId(category.id);
                    navigate('city-discovery');
                  }}
                  onBrowseAllShops={() => {
                    setSelectedDiscoveryCategoryId('all');
                    navigate('city-discovery');
                  }}
                />
              </div>

              {/* Row 4: White Outline Icon Category Strip */}
              <div
                className="flex items-stretch gap-4 overflow-x-auto px-3 pt-3 pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                role="navigation"
                aria-label={isHi ? 'श्रेणियाँ' : 'Categories'}
              >
                {[
                  { id: 'for-you', label: isHi ? 'आपके लिए' : 'For You', icon: ShoppingBag, active: true, onClick: () => setSelectedDiscoveryCategoryId('all') },
                  { id: 'shops', label: isHi ? 'दुकानें' : 'Shops', icon: Store, active: false, onClick: () => navigate('nearby-shops') },
                  { id: 'kirana', label: isHi ? 'किराना' : 'Grocery', icon: ShoppingBasket, active: false, onClick: () => { setSelectedDiscoveryCategoryId('kirana'); navigate('city-discovery'); } },
                  { id: 'building_material', label: isHi ? 'निर्माण' : 'Building', icon: Building2, active: false, onClick: () => { setSelectedDiscoveryCategoryId('building_material'); navigate('city-discovery'); } },
                  { id: 'vegetable', label: isHi ? 'सब्ज़ी' : 'Produce', icon: Leaf, active: false, onClick: () => { setSelectedDiscoveryCategoryId('vegetable'); navigate('city-discovery'); } },
                  { id: 'restaurant', label: isHi ? 'खाना' : 'Food', icon: UtensilsCrossed, active: false, onClick: () => { setSelectedDiscoveryCategoryId('restaurant'); navigate('city-discovery'); } },
                  { id: 'clothing', label: isHi ? 'कपड़े' : 'Fashion', icon: Shirt, active: false, onClick: () => { setSelectedDiscoveryCategoryId('clothing'); navigate('city-discovery'); } },
                  { id: 'electronics', label: isHi ? 'मोबाइल' : 'Mobiles', icon: Smartphone, active: false, onClick: () => { setSelectedDiscoveryCategoryId('electronics'); navigate('city-discovery'); } },
                  { id: 'hardware', label: isHi ? 'हार्डवेयर' : 'Hardware', icon: Wrench, active: false, onClick: () => { setSelectedDiscoveryCategoryId('hardware'); navigate('city-discovery'); } },
                  { id: 'furniture', label: isHi ? 'फ़र्नीचर' : 'Home', icon: Armchair, active: false, onClick: () => { setSelectedDiscoveryCategoryId('furniture'); navigate('city-discovery'); } },
                ].map((catItem) => {
                  const Icon = catItem.icon;
                  return (
                    <button
                      key={catItem.id}
                      type="button"
                      onClick={catItem.onClick}
                      className={`flex flex-col items-center gap-1 pb-2.5 shrink-0 cursor-pointer border-b-[3px] transition-colors ${
                        catItem.active
                          ? 'border-white text-white'
                          : 'border-transparent text-blue-100 hover:text-white'
                      }`}
                    >
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                          catItem.active
                            ? 'bg-white/20 border border-white/60 text-white'
                            : 'text-white/95'
                        }`}
                      >
                        <Icon className="w-5 h-5" strokeWidth={catItem.active ? 2.2 : 1.75} />
                      </span>
                      <span className={`text-[11px] leading-tight whitespace-nowrap ${catItem.active ? 'font-bold text-white' : 'font-medium text-blue-50'}`}>
                        {catItem.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Desktop Search Bar */}
            <div className="hidden lg:block">
              <CustomerSmartSearchBar
                shops={shops}
                nearbyShops={nearbyCustomerShops}
                strictNearbyOnly={Boolean(
                  customerProfile.locationConfirmed &&
                    customerProfile.locationSource !== 'pincode-centroid' &&
                    isValidLatLng(customerProfile.lat, customerProfile.lng)
                )}
                liveMaterialShopIds={liveMaterialShopIds}
                onFocusSearch={() => setShowNotifDropdown(false)}
                onSelectProduct={(product, shop) => {
                  const liveShop =
                    nearbyCustomerShops.find((s) => s.id === shop.id) ??
                    shops.find((s) => s.id === shop.id) ??
                    shop;
                  const liveProd =
                    liveShop.materials.find((m) => m.id === product.id) ?? product;
                  setSmartSearchProduct({ product: liveProd, shop: liveShop });
                }}
                onSelectShop={(shop) => {
                  if (nearbyCustomerShops.some((s) => s.id === shop.id)) {
                    handleOpenCustomerShop(shop);
                  } else {
                    handleOpenDirectoryShop(shop);
                  }
                }}
                onSelectCategory={(category) => {
                  setSelectedDiscoveryCategoryId(category.id);
                  navigate('city-discovery');
                }}
                onBrowseAllShops={() => {
                  setSelectedDiscoveryCategoryId('all');
                  navigate('city-discovery');
                }}
              />
            </div>
          </>
        )}

        {/* Scrollable Workspace Body */}
        <main
          className={`flex-1 w-full mx-auto ${
            role === 'customer' && activeScreen === 'city-discovery'
              ? 'max-w-7xl p-0 pb-[72px] lg:px-4 lg:py-4 lg:pb-6 bg-white lg:bg-transparent'
              : `max-w-6xl px-3 sm:px-4 py-4 sm:py-5 pb-24 lg:pb-8 ${
                  role === 'customer' && activeScreen === 'home' ? 'bg-white lg:bg-transparent' : ''
                }`
          }`}
        >
          {activeConnectionIssue && (
            <div className="mb-4 px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-rose-800">
                  {t('auth.connectionIssue')}
                </p>
                <p className="text-[11px] text-rose-700">{activeConnectionIssue}</p>
              </div>
              <button
                type="button"
                disabled={firebaseConn.status === 'checking'}
                onClick={() => void handleRetryConnection()}
                className="px-3.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
              >
                {firebaseConn.status === 'checking' ? t('auth.checkingConnection') : t('common.retry')}
              </button>
            </div>
          )}

          {/* Restricted Retailer / Distributor notice if an account was explicitly rejected/suspended by Admin */}
          {role === 'customer' &&
            !isAuthorizedAdmin &&
            (() => {
              const shopRestriction = roleAuthContext.ownedShop?.id
                ? getBusinessRestrictionInfo(roleAuthContext.ownedShop, 'retailer')
                : null;
              const distRestriction = roleAuthContext.ownedDistributor?.id
                ? getBusinessRestrictionInfo(roleAuthContext.ownedDistributor, 'distributor')
                : null;
              const activeNotice =
                shopRestriction && (shopRestriction.restricted || shopRestriction.reasonCode === 'pending')
                  ? { kind: 'retailer' as const, info: shopRestriction }
                  : distRestriction && (distRestriction.restricted || distRestriction.reasonCode === 'pending')
                    ? { kind: 'distributor' as const, info: distRestriction }
                    : null;
              if (!activeNotice) return null;
              const isPendingNotice = activeNotice.info.reasonCode === 'pending';
              return (
                <div
                  className={`mb-4 px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
                    isPendingNotice
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-rose-50 border-rose-200'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p
                      className={`text-xs font-extrabold ${
                        isPendingNotice ? 'text-amber-900' : 'text-rose-900'
                      }`}
                    >
                      {isPendingNotice
                        ? activeNotice.kind === 'retailer'
                          ? isHi
                            ? 'रिटेलर आवेदन एडमिन स्वीकृति के लिए लंबित है'
                            : 'Retailer Application Pending Admin Approval'
                          : isHi
                            ? 'डिस्ट्रीब्यूटर आवेदन एडमिन स्वीकृति के लिए लंबित है'
                            : 'Distributor Application Pending Admin Approval'
                        : activeNotice.kind === 'retailer'
                          ? isHi
                            ? `रिटेलर खाता प्रतिबंधित (${activeNotice.info.statusLabelHi})`
                            : `Retailer Account Restricted by Admin (${activeNotice.info.statusLabelEn})`
                          : isHi
                            ? `डिस्ट्रीब्यूटर खाता प्रतिबंधित (${activeNotice.info.statusLabelHi})`
                            : `Distributor Account Restricted by Admin (${activeNotice.info.statusLabelEn})`}
                    </p>
                    <p
                      className={`text-[11px] leading-snug ${
                        isPendingNotice ? 'text-amber-800' : 'text-rose-800'
                      }`}
                    >
                      {isHi ? activeNotice.info.messageHi : activeNotice.info.messageEn}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleAuthenticatedRole(activeNotice.kind, undefined, {
                        forceRefresh: true,
                      }).catch((err) => showToast(formatFirestorePermissionError(err)))
                    }
                    className={`px-3 py-1.5 rounded-xl text-white text-[11px] font-bold shrink-0 cursor-pointer ${
                      isPendingNotice
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : 'bg-rose-700 hover:bg-rose-800'
                    }`}
                  >
                    {isHi ? 'स्वीकृति स्थिति पुनः जाँचें' : 'Check Approval Status'}
                  </button>
                </div>
              );
            })()}
          {authUser &&
            !pushBannerDismissed &&
            fcmDiagnostics?.isSupported &&
            fcmDiagnostics.permission === 'default' && (
              <div className="mb-4 px-4 py-3 rounded-2xl bg-indigo-50 border border-indigo-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Bell className="w-4 h-4 text-[#2800B8] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">
                      {isHi
                        ? 'मोबाइल पर तुरंत ऑर्डर Push Notifications चालू करें'
                        : 'Enable Real-Time Mobile Push Notifications'}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {isHi
                        ? 'ऐप बैकग्राउंड या बंद होने पर भी ऑर्डर अपडेट लॉक स्क्रीन पर पाएँ।'
                        : 'Receive instant lock-screen order alerts even when the app is closed.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await handleEnablePushNotifications(true);
                      if (res) {
                        showToast(res.message);
                      }
                      setPushBannerDismissed(true);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-[#2800B8] hover:bg-[#1E0096] text-white text-xs font-bold cursor-pointer"
                  >
                    {isHi ? 'अनुमति दें' : 'Enable Alerts'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPushBannerDismissed(true)}
                    aria-label="Dismiss push prompt"
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-indigo-100 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          <Suspense
            fallback={
              <ScreenSuspenseFallback
                label={t('common.loadingScreen')}
                onFallbackAction={() => setScreen('welcome')}
                fallbackActionLabel={isHi ? 'लॉगिन पर वापस जाएँ' : 'Back to Login'}
              />
            }
          >
          {activeScreen === 'home' && (
            <HomeDashboard
              role={role}
              userName={activeUserName}
              myShop={myRetailerShop}
              customerProfile={customerProfile}
              gpsDenied={gpsDenied}
              gpsNotice={gpsNotice}
              onUpdateCustomerLocation={(patch) => void handleUpdateCustomerLocation(patch)}
              onUpdateShopLocation={handleUpdateShopLocation}
              projectsCount={projects.length}
              ordersCount={visibleOrders.length}
              walletBalance={computedWalletBalance}
              pendingOrder={pendingRetailerOrder}
              nearbyShops={nearbyCustomerShops}
              liveMaterialShopIds={liveMaterialShopIds}
              cart={cart}
              shopsLoading={shopsLoading}
              shopsError={shopsError}
              roadDistanceLoading={roadDistanceLoading}
              roadDistanceError={roadDistanceError}
              isAuthorizedAdmin={isAuthorizedAdmin}
              onNavigate={navigate}
              onSelectShop={handleOpenCustomerShop}
              onAddProductToCart={handleAddProductToCart}
              onQuickBuyProduct={handleQuickBuyProduct}
              onOpenNewOrderModal={() => setShowNewOrderModal(true)}
              onShowSupport={() => showToast(t('brand.supportToast'))}
              onSelectDiscoveryCategory={(categoryId) => {
                setSelectedDiscoveryCategoryId(categoryId);
                navigate('city-discovery');
              }}
              onEditMaterial={role === 'retailer' ? handleEditMaterial : undefined}
              onDeleteMaterial={role === 'retailer' ? handleDeleteMaterial : undefined}
            />
          )}

          {activeScreen === 'nearby-shops' && (
            <NearbyShopsView
              shops={shops}
              liveMaterialShopIds={liveMaterialShopIds}
              cart={cart}
              roadMetricsByShop={roadMetricsByShop}
              roadDistanceLoading={roadDistanceLoading}
              roadDistanceError={roadDistanceError}
              shopsLoading={shopsLoading}
              shopsError={shopsError}
              myShop={myRetailerShop}
              isAuthorizedAdmin={isAuthorizedAdmin}
              customerProfile={customerProfile}
              geoapifyConfigured={geoapifyConfigured}
              gpsDenied={gpsDenied}
              gpsNotice={gpsNotice}
              onUpdateCustomerLocation={(patch) => void handleUpdateCustomerLocation(patch)}
              onSelectShop={handleOpenCustomerShop}
              onAddProductToCart={handleAddProductToCart}
              onQuickBuyProduct={handleQuickBuyProduct}
              onNavigate={navigate}
            />
          )}

          {activeScreen === 'city-discovery' && (
            <CityCategoryDiscoveryView
              shops={directoryShops}
              distributors={[]}
              customerProfile={customerProfile}
              shopsLoading={shopsLoading}
              initialCategoryId={selectedDiscoveryCategoryId}
              cartCount={cart.length}
              onOpenCart={() => navigate(cart.length > 0 ? 'confirm-order' : 'orders-list')}
              onOpenRetailerShop={handleOpenDirectoryShop}
              onOpenNearby15Km={() => navigate('nearby-shops')}
              onSelectProduct={(product, shop) => setSmartSearchProduct({ product, shop })}
            />
          )}

          {activeScreen === 'shop-details' &&
            (selectedShop ? (
              <ShopDetailsView
                shop={selectedShop}
                cart={cart}
                isOwnShop={Boolean(myRetailerShop && selectedShop.id === myRetailerShop.id && role === 'retailer')}
                isRangeLocked={isShopRangeLocked}
                allowDirectoryView={directoryBrowseMode}
                initialProduct={
                  sharedInitialProduct && sharedInitialProduct.shopId === selectedShop.id
                    ? sharedInitialProduct
                    : null
                }
                onInitialProductConsumed={() => setSharedInitialProduct(null)}
                onNotify={showToast}
                hasMoreMaterials={Boolean(materialPaginationMeta[selectedShop.id]?.hasMore)}
                loadingMoreMaterials={Boolean(materialPaginationMeta[selectedShop.id]?.loadingMore)}
                onLoadMoreMaterials={() => handleLoadMoreShopMaterials(selectedShop.id)}
                onSetCartQty={handleSetShopCartQty}
                onProceedToOrder={handleProceedToOrder}
                onGoAddMaterial={() => navigate('add-material')}
                onEditMaterial={
                  myRetailerShop && selectedShop.id === myRetailerShop.id && role === 'retailer'
                    ? handleEditMaterial
                    : undefined
                }
                onDeleteMaterial={
                  myRetailerShop && selectedShop.id === myRetailerShop.id && role === 'retailer'
                    ? handleDeleteMaterial
                    : undefined
                }
                onBackToShops={() => navigate(directoryBrowseMode ? 'city-discovery' : 'nearby-shops')}
              />
            ) : sharedShopStatus === 'loading' ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 flex flex-col items-center justify-center gap-3 text-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#2800B8]" />
                <p className="text-sm font-semibold text-slate-700">
                  {isHi ? 'साझा की गई दुकान लोड हो रही है...' : 'Loading shared shop...'}
                </p>
              </div>
            ) : (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  {sharedShopStatus === 'pending-kyc'
                    ? isHi
                      ? 'यह दुकान अभी Admin KYC सत्यापन के अधीन है, स्वीकृति के बाद सभी को दिखाई देगी।'
                      : 'This shop is awaiting Admin KYC approval before it can be viewed by customers.'
                    : sharedShopStatus === 'not-found' || sharedShopStatus === 'error'
                      ? isHi
                        ? 'यह साझा किया गया दुकान लिंक उपलब्ध नहीं है या हटा दिया गया है।'
                        : 'This shared shop link is unavailable or no longer exists.'
                      : t('shops.selectWithin15KmFirst')}
                </p>
                <button
                  type="button"
                  onClick={() => navigate('nearby-shops')}
                  className="px-5 py-2.5 rounded-2xl bg-[#2800B8] text-white text-xs font-bold cursor-pointer"
                >
                  {t('shops.find15KmBtn')}
                </button>
              </div>
            ))}

          {activeScreen === 'projects' && (
            <MyProjectsView
              projects={projects}
              hasMoreProjects={hasMoreProjects}
              loadingMoreProjects={loadingMoreProjects}
              onLoadMoreProjects={handleLoadMoreProjects}
              defaultCustomerName={
                role === 'retailer'
                  ? retailerProfile.fullName || myRetailerShop?.ownerName || ''
                  : customerProfile.fullName
              }
              defaultAddress={
                role === 'retailer'
                  ? myRetailerShop?.address || ''
                  : formatFullCustomerAddress(customerProfile)
              }
              onAddProject={async (p) => {
                if (!authUser || authUser.isAnonymous) return;
                try {
                  await saveProjectToFirestore({ ...p, ownerUid: authUser.uid }, true);
                  showToast(t('projects.savedToast', { title: p.title }));
                } catch (err) {
                  showToast(formatFirestorePermissionError(err) || t('projects.saveError'));
                  throw err;
                }
              }}
              onUpdateProject={async (updated) => {
                if (!authUser || authUser.isAnonymous) return;
                try {
                  await saveProjectToFirestore(updated, false);
                  showToast(t('projects.updatedToast', { title: updated.title }));
                } catch (err) {
                  showToast(formatFirestorePermissionError(err) || t('projects.saveError'));
                  throw err;
                }
              }}
              onDeleteProject={async (proj) => {
                if (!authUser || authUser.isAnonymous) return;
                try {
                  await deleteProjectFromFirestore(proj.id);
                  projectsHeadRef.current = projectsHeadRef.current.filter((item) => item.id !== proj.id);
                  projectsExtraRef.current = projectsExtraRef.current.filter((item) => item.id !== proj.id);
                  setProjects((prev) => prev.filter((item) => item.id !== proj.id));
                  showToast(t('projects.deletedToast', { title: proj.title }));
                } catch (err) {
                  showToast(formatFirestorePermissionError(err) || t('projects.deleteError'));
                  throw err;
                }
              }}
            />
          )}

          {activeScreen === 'add-material' &&
            (myRetailerShop && authUser ? (
              <AddMaterialView
                shopId={myRetailerShop.id}
                ownerUid={myRetailerShop.ownerUid || authUser.uid}
                shopName={myRetailerShop.name}
                shopType={myRetailerShop.shopType}
                existingMaterials={myRetailerShop.materials}
                editingMaterial={editingMaterial}
                onCancelEdit={() => {
                  setEditingMaterial(null);
                  goBack();
                }}
                onUpdateShopCategory={handleUpdateShopCategory}
                onSaveMaterial={handleSaveMaterial}
                onViewMyShop={() => {
                  setEditingMaterial(null);
                  setSelectedShopId(myRetailerShop.id);
                  navigate('shop-details');
                }}
              />
            ) : (
              <div className="max-w-md mx-auto bg-white rounded-3xl border border-slate-200 p-7 text-center space-y-3">
                <h2 className="font-display font-bold text-base text-slate-900">
                  {t('product.registerFirstTitle')}
                </h2>
                <p className="text-xs text-slate-600">
                  {t('product.registerFirstDesc')}
                </p>
                <button
                  type="button"
                  onClick={() => navigate('retailer-register')}
                  className="px-5 py-2.5 rounded-2xl bg-[#2800B8] text-white text-xs font-bold cursor-pointer"
                >
                  {t('product.openRegisterBtn')}
                </button>
              </div>
            ))}

          {activeScreen === 'rental-service' &&
            (myRetailerShop ? (
              <RentalServiceView
                key={myRetailerShop.id}
                settings={{
                  ...rentalSettings,
                  baseFee: myRetailerShop.fare5Km ?? myRetailerShop.deliveryBaseFee,
                  baseKm: 5,
                  distanceRatePerKm: myRetailerShop.deliveryExtraPerKm,
                  fare5Km: myRetailerShop.fare5Km ?? myRetailerShop.deliveryBaseFee,
                  fare10Km: myRetailerShop.fare10Km ?? 100,
                  fare15Km: myRetailerShop.fare15Km ?? 150,
                  coverageAreaKm: myRetailerShop.coverageAreaKm,
                  enabled: myRetailerShop.rentalEnabled,
                  minCharge: myRetailerShop.minCharge ?? rentalSettings.minCharge,
                  maxCharge: myRetailerShop.maxCharge ?? rentalSettings.maxCharge,
                  loadingChargeEnabled: Boolean(myRetailerShop.loadingChargeEnabled),
                  loadingCharge: myRetailerShop.loadingCharge ?? rentalSettings.loadingCharge,
                  unloadingChargeEnabled: Boolean(myRetailerShop.unloadingChargeEnabled),
                  unloadingCharge: myRetailerShop.unloadingCharge ?? rentalSettings.unloadingCharge,
                  returnChargeEnabled: Boolean(myRetailerShop.returnChargeEnabled),
                  returnCharge: myRetailerShop.returnCharge ?? rentalSettings.returnCharge,
                }}
                onSave={async (s) => {
                  setRentalSettings(s);
                  await saveShop(
                    {
                      ...myRetailerShop,
                      deliveryBaseFee: s.fare5Km,
                      deliveryBaseKm: 5,
                      deliveryExtraPerKm: s.distanceRatePerKm,
                      fare5Km: s.fare5Km,
                      fare10Km: s.fare10Km,
                      fare15Km: s.fare15Km,
                      coverageAreaKm: s.coverageAreaKm,
                      rentalEnabled: s.enabled,
                      minCharge: s.minCharge,
                      maxCharge: s.maxCharge,
                      loadingChargeEnabled: s.loadingChargeEnabled,
                      loadingCharge: s.loadingCharge,
                      unloadingChargeEnabled: s.unloadingChargeEnabled,
                      unloadingCharge: s.unloadingCharge,
                      returnChargeEnabled: s.returnChargeEnabled,
                      returnCharge: s.returnCharge,
                    },
                    false
                  );
                  showToast(
                    t('rental.savedToast', {
                      range: s.coverageAreaKm,
                      f5: s.fare5Km,
                      f10: s.fare10Km,
                      f15: s.fare15Km,
                    })
                  );
                }}
              />
            ) : (
              <div className="max-w-md mx-auto bg-white rounded-3xl border border-slate-200 p-7 text-center space-y-3">
                <p className="text-xs text-slate-600">{t('rental.registerFirstDesc')}</p>
                <button
                  type="button"
                  onClick={() => navigate('retailer-register')}
                  className="px-5 py-2.5 rounded-2xl bg-[#2800B8] text-white text-xs font-bold cursor-pointer"
                >
                  {t('rental.registerShopBtn')}
                </button>
              </div>
            ))}

          {activeScreen === 'confirm-order' &&
            (selectedShop ? (
              <ConfirmOrderView
                shop={selectedShop}
                cart={cart}
                projects={projects}
                defaultAddress={formatFullCustomerAddress(customerProfile)}
                buyerState={customerProfile.state}
                stripeConfigured={stripeConfigured}
                onSetCartQty={handleSetCartItemQty}
                onRemoveCartItem={(lineKeyOrId) =>
                  setCart((prev) =>
                    prev.filter((i) =>
                      lineKeyOrId.includes('::')
                        ? getCartLineKey(i) !== lineKeyOrId
                        : i.materialId !== lineKeyOrId
                    )
                  )
                }
                onPlaceOrder={handlePlaceOrder}
                onGoToShops={() => navigate('nearby-shops')}
              />
            ) : (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center">
                <p className="text-sm text-slate-600">{t('cart.chooseShopNotice')}</p>
              </div>
            ))}

          {activeScreen === 'track-order' && (
            <TrackOrderView
              orders={visibleOrders}
              activeOrderId={activeOrderId}
              role={role}
              shops={shops}
              geoapifyConfigured={geoapifyConfigured}
              onSelectOrder={setActiveOrderId}
              onAdvanceOrderStatus={handleAdvanceOrderStatus}
              onBroadcastLiveGps={handleBroadcastLiveGps}
              onPersistOrderShadowfax={async (order, deliveryProvider, shadowfax, booking) => {
                await saveOrderShadowfaxState(order, deliveryProvider, shadowfax, booking);
                setOrders((prev) =>
                  prev.map((o) =>
                    o.id === order.id
                      ? { ...o, deliveryProvider, shadowfax: shadowfax ?? o.shadowfax }
                      : o
                  )
                );
              }}
              onPersistSelfDelivery={async (payload) => {
                await saveOrderSelfDeliveryState(payload);
                setOrders((prev) =>
                  prev.map((o) =>
                    o.id === payload.order.id
                      ? {
                          ...o,
                          deliveryProvider: 'self',
                          selfDelivery: payload.selfDelivery,
                          ...(payload.deliveryPartnerName !== undefined
                            ? { deliveryPartnerName: payload.deliveryPartnerName }
                            : {}),
                          ...(payload.deliveryPartnerPhone !== undefined
                            ? { deliveryPartnerPhone: payload.deliveryPartnerPhone }
                            : {}),
                          ...(payload.vehicleNumber !== undefined
                            ? { vehicleNumber: payload.vehicleNumber }
                            : {}),
                          ...(payload.nextStatus !== undefined ? { status: payload.nextStatus } : {}),
                          ...(payload.nextTimeline !== undefined
                            ? { timeline: payload.nextTimeline }
                            : {}),
                          ...(payload.liveTrackingActive !== undefined
                            ? { liveTrackingActive: payload.liveTrackingActive }
                            : {}),
                        }
                      : o
                  )
                );
              }}
              onViewBill={(order) => setBillOrderId(order.id)}
              onDownloadBill={handleDownloadBillForOrder}
            />
          )}

          {activeScreen === 'orders-list' && (
            <OrdersListView
              orders={visibleOrders}
              role={role}
              onTrackOrder={(id) => {
                setActiveOrderId(id);
                navigate('track-order');
              }}
              onAcceptOrder={handleAcceptIncomingOrder}
              onRejectOrder={handleRejectIncomingOrder}
              onReviewIncoming={(order) => {
                setActiveOrderId(order.id);
                setShowNewOrderModal(true);
              }}
              onViewBill={(order) => setBillOrderId(order.id)}
              onDownloadBill={handleDownloadBillForOrder}
            />
          )}

          {activeScreen === 'wallet' && (
            <MyWalletView
              role={role}
              balance={computedWalletBalance}
              transactions={roleTransactions}
              upiId={retailerProfile.upiId || undefined}
              bankLabel={retailerProfile.bankAccount ? `•••• ${retailerProfile.bankAccount.slice(-4)}` : undefined}
              onWithdraw={(amount, method) => void handleWithdraw(amount, method)}
            />
          )}

          {activeScreen === 'profile' && (
            <MyProfileView
              role={role}
              myShop={myRetailerShop}
              customerProfile={customerProfile}
              retailerProfile={retailerProfile}
              projectsCount={projects.length}
              ordersCount={visibleOrders.length}
              orders={visibleOrders}
              totalSpent={totalCustomerSpent}
              onUpdateCustomer={async (p) => {
                const preservedPhoto = p.photoUrl ?? customerProfile.photoUrl ?? '';
                const nextCustomer = { ...p, photoUrl: preservedPhoto };
                setCustomerProfile(nextCustomer);
                if (authUser) {
                  await saveUserProfile(authUser.uid, {
                    role: resolvePersistableProfileRole(
                      storedAccountRole,
                      roleAuthContext.ownedShop,
                      roleAuthContext.ownedDistributor
                    ),
                    fullName: nextCustomer.fullName,
                    mobile: nextCustomer.mobile,
                    email: nextCustomer.email,
                    gender: nextCustomer.gender,
                    dob: nextCustomer.dob,
                    address: nextCustomer.address,
                    villageLocality: nextCustomer.villageLocality,
                    town: nextCustomer.town,
                    state: nextCustomer.state,
                    district: nextCustomer.district,
                    tehsil: nextCustomer.tehsil,
                    city: nextCustomer.city,
                    pincode: nextCustomer.pincode,
                    country: nextCustomer.country,
                    locationSource: nextCustomer.locationSource,
                    lat: nextCustomer.lat,
                    lng: nextCustomer.lng,
                    locationConfirmed: Boolean(nextCustomer.locationConfirmed),
                    photoUrl: preservedPhoto,
                  });
                }
                showToast(t('profile.syncedCustomerToast'));
              }}
              onSaveCustomerPhoto={handleSaveCustomerPhoto}
              onRemoveCustomerPhoto={handleRemoveCustomerPhoto}
              onUpdateRetailer={async (p) => {
                setRetailerProfile(p);
                if (authUser) {
                  await saveUserProfile(authUser.uid, {
                    role: resolvePersistableProfileRole(
                      storedAccountRole,
                      myRetailerShop,
                      roleAuthContext.ownedDistributor
                    ),
                    fullName: p.fullName,
                    mobile: p.mobile,
                    email: p.email,
                    dob: p.dob,
                    address: [p.houseNo, p.landmark, p.ward, p.villageLocality, p.town || p.city]
                      .filter(Boolean)
                      .join(', '),
                    villageLocality: p.villageLocality,
                    town: p.town,
                    state: p.state,
                    district: p.district,
                    tehsil: p.tehsil,
                    city: p.city,
                    pincode: p.pincode,
                    country: p.country,
                    locationSource: p.locationSource,
                    lat: p.lat,
                    lng: p.lng,
                    locationConfirmed: true,
                    shopId: myRetailerShop?.id,
                  });
                }
                showToast(t('profile.syncedRetailerToast'));
              }}
              onNavigate={navigate}
              onPreviewShopProfile={() => {
                if (myRetailerShop) {
                  setSelectedShopId(myRetailerShop.id);
                  navigate('shop-details');
                } else {
                  navigate('retailer-register');
                }
              }}
              onViewOrderBill={(order) => setBillOrderId(order.id)}
              onDownloadOrderBill={handleDownloadBillForOrder}
              onSubmitComplaint={async (payload) => {
                const senderRole =
                  role === 'retailer'
                    ? 'retailer'
                    : role === 'distributor'
                      ? 'distributor'
                      : 'customer';
                const id = await createSupportComplaint({
                  complaintId: payload.complaintId,
                  userRole: senderRole,
                  userName: activeUserName,
                  userPhone:
                    role === 'retailer'
                      ? retailerProfile.mobile
                      : customerProfile.mobile || authUser?.phoneNumber || undefined,
                  shopId: role === 'retailer' ? myRetailerShop?.id : undefined,
                  shopName: role === 'retailer' ? myRetailerShop?.name : undefined,
                  orderId: payload.orderId,
                  category: payload.category,
                  subject: payload.subject,
                  message: payload.message,
                });
                showToast(
                  isHi
                    ? 'सहायता टिकट ओपीएम मार्ट प्रशासक को भेजा गया!'
                    : 'Support ticket sent to OPM Mart Admin!'
                );
                return id;
              }}
              onSwitchRole={() => void handleSignOut()}
            />
          )}

          {activeScreen === 'distributor-dashboard' && (
            <DistributorDashboardView
              distributor={myDistributor}
              matchingRetailers={
                isApprovedActiveDistributor(myDistributor) ? matchingRetailersForDistributor : []
              }
              diagnosticShops={
                isApprovedActiveDistributor(myDistributor) ? rawDiagnosticShopsForDistributor : []
              }
              districtSyncError={districtShopsSyncError || shopsError || undefined}
              products={distributorProducts}
              orders={wholesaleOrders}
              geoapifyConfigured={geoapifyConfigured}
              hasMoreRetailersInDb={
                distShopCursors.initialized
                  ? distShopCursors.hasMore
                  : districtShops.length >= 450
              }
              loadingMoreRetailers={loadingMoreDistShops}
              onLoadMoreRetailersFromDb={handleLoadMoreDistributorRetailers}
              onChangeLocation={async ({ state, district, officeAddress, pincode }) => {
                if (!myDistributor) return;
                const trimmedState = state.trim();
                const trimmedDistrict = district.trim();
                const trimmedAddress = officeAddress.trim();
                const trimmedPin = (pincode || myDistributor.pincode || '').trim();
                const updatedDist: Distributor = {
                  ...myDistributor,
                  state: trimmedState,
                  district: trimmedDistrict,
                  city: trimmedDistrict,
                  officeAddress: trimmedAddress,
                  pincode: trimmedPin,
                };
                await saveDistributor(updatedDist, false);
                if (authUser) {
                  await saveUserProfile(authUser.uid, {
                    role: 'distributor',
                    fullName: updatedDist.fullName,
                    mobile: updatedDist.mobile,
                    email: updatedDist.email,
                    address: trimmedAddress,
                    state: trimmedState,
                    district: trimmedDistrict,
                    city: trimmedDistrict,
                    pincode: trimmedPin,
                    country: updatedDist.country || 'India',
                    lat: updatedDist.lat,
                    lng: updatedDist.lng,
                    locationConfirmed: isValidLatLng(updatedDist.lat, updatedDist.lng),
                    distributorId: updatedDist.id,
                  });
                }
                setOwnedDistributor(updatedDist);
                setDistributors((prev) =>
                  prev.map((d) => (d.id === updatedDist.id ? updatedDist : d))
                );
                showToast(
                  isHi
                    ? `स्थान अपडेट हो गया: ${trimmedDistrict}, ${trimmedState}`
                    : `Location updated to ${trimmedDistrict}, ${trimmedState}!`
                );
              }}
              onChangeDistrict={async (nextDistrict, nextState) => {
                if (!myDistributor) return;
                const trimmedDistrict = nextDistrict.trim();
                const trimmedState = (nextState || myDistributor.state || '').trim();
                const updatedDist: Distributor = {
                  ...myDistributor,
                  district: trimmedDistrict,
                  state: trimmedState,
                  city: trimmedDistrict,
                };
                await saveDistributor(updatedDist, false);
                if (authUser) {
                  await saveUserProfile(authUser.uid, {
                    role: 'distributor',
                    fullName: updatedDist.fullName,
                    mobile: updatedDist.mobile,
                    email: updatedDist.email,
                    address: updatedDist.officeAddress,
                    state: trimmedState,
                    district: trimmedDistrict,
                    city: trimmedDistrict,
                    pincode: updatedDist.pincode,
                    country: updatedDist.country || 'India',
                    lat: updatedDist.lat,
                    lng: updatedDist.lng,
                    locationConfirmed: isValidLatLng(updatedDist.lat, updatedDist.lng),
                    distributorId: updatedDist.id,
                  });
                }
                setOwnedDistributor(updatedDist);
                setDistributors((prev) =>
                  prev.map((d) => (d.id === updatedDist.id ? updatedDist : d))
                );
                showToast(
                  isHi
                    ? `जिला "${trimmedDistrict}" पर अपडेट किया गया!`
                    : `District updated to "${trimmedDistrict}"!`
                );
              }}
              onChangeCategories={async (nextCategories) => {
                if (!myDistributor) return;
                const normCats = normalizeCategoryIds(nextCategories);
                const updatedDist: Distributor = {
                  ...myDistributor,
                  categories: normCats,
                  categoryLabels: resolveCategoryLabels(normCats),
                };
                await saveDistributor(updatedDist, false);
                setOwnedDistributor(updatedDist);
                setDistributors((prev) =>
                  prev.map((d) => (d.id === updatedDist.id ? updatedDist : d))
                );
                showToast(
                  isHi
                    ? 'व्यापार श्रेणियाँ अपडेट की गईं! संबंधित दुकानें रिफ़्रेश हो गई हैं।'
                    : 'Business categories updated! Matching shops refreshed.'
                );
              }}
              onNavigate={(next) => navigate(next)}
            />
          )}

          {activeScreen === 'distributor-catalog' && (
            <DistributorCatalogView
              distributor={myDistributor}
              products={distributorProducts}
              onSaveProduct={async (product, isNew) => {
                if (isNew) {
                  await addDistributorProduct(product);
                  setDistributorProducts((prev) => [
                    product,
                    ...prev.filter((p) => p.id !== product.id),
                  ]);
                  showToast(
                    isHi
                      ? `${product.name} थोक सूची में जोड़ा गया!`
                      : `${product.name} added to wholesale catalog!`
                  );
                } else {
                  await updateDistributorProduct(product);
                  setDistributorProducts((prev) =>
                    prev.map((p) => (p.id === product.id ? product : p))
                  );
                  showToast(
                    isHi ? `${product.name} अपडेट हो गया!` : `${product.name} updated!`
                  );
                }
              }}
              onDeleteProduct={async (productId) => {
                if (!myDistributor) return;
                await deleteDistributorProduct(myDistributor.id, productId);
                setDistributorProducts((prev) => prev.filter((p) => p.id !== productId));
                showToast(isHi ? 'थोक उत्पाद हटा दिया गया।' : 'Wholesale product deleted.');
              }}
            />
          )}

          {activeScreen === 'distributor-orders' && (
            <DistributorOrdersView
              orders={wholesaleOrders}
              highlightedOrderId={highlightedWholesaleOrderId}
              onUpdateStatus={async ({ order, nextStatus, nextTimeline, dispatchNote }) => {
                if (!authUser) return;
                await updateWholesaleOrderStatusAndNotify({
                  order,
                  senderUid: authUser.uid,
                  nextStatus,
                  nextTimeline,
                  dispatchNote,
                });
                const localizedStatus = translateWholesaleOrderStatus(nextStatus, language);
                showToast(
                  isHi
                    ? `थोक ऑर्डर ${order.id} की स्थिति "${localizedStatus}" पर अपडेट की गई!`
                    : `Wholesale order ${order.id} updated to "${localizedStatus}"!`
                );
              }}
            />
          )}

          {activeScreen === 'distributor-profile' && (
            <DistributorProfileView
              distributor={myDistributor}
              matchingRetailersCount={
                isApprovedActiveDistributor(myDistributor)
                  ? matchingRetailersForDistributor.length
                  : 0
              }
              productsCount={distributorProducts.length}
              orders={wholesaleOrders}
              payoutInfo={distributorPayoutInfo}
              onNavigate={(next) => navigate(next)}
              onUpdate={async (updatedDist, payoutPatch) => {
                const nextPayout = payoutPatch ?? distributorPayoutInfo;
                await saveDistributor(updatedDist, false);
                if (authUser) {
                  await saveUserProfile(authUser.uid, {
                    role: 'distributor',
                    fullName: updatedDist.fullName,
                    mobile: updatedDist.mobile,
                    email: updatedDist.email,
                    address: updatedDist.officeAddress,
                    state: updatedDist.state,
                    district: updatedDist.district,
                    tehsil: updatedDist.tehsil,
                    villageLocality: updatedDist.villageLocality,
                    town: updatedDist.town,
                    city: updatedDist.city,
                    pincode: updatedDist.pincode,
                    country: updatedDist.country || 'India',
                    locationSource: updatedDist.locationSource,
                    bankAccount: nextPayout.bankAccount,
                    ifscCode: nextPayout.ifscCode,
                    upiId: nextPayout.upiId,
                    panNumber: nextPayout.panNumber,
                    photoUrl: updatedDist.photoUrl,
                    lat: updatedDist.lat,
                    lng: updatedDist.lng,
                    locationConfirmed: isValidLatLng(updatedDist.lat, updatedDist.lng),
                    distributorId: updatedDist.id,
                  });
                }
                setOwnedDistributor(updatedDist);
                setDistributors((prev) =>
                  prev.map((d) => (d.id === updatedDist.id ? updatedDist : d))
                );
                if (payoutPatch) {
                  setDistributorPayoutInfo(payoutPatch);
                }
                showToast(
                  isHi
                    ? 'वितरक प्रोफ़ाइल और व्यवसाय विवरण सहेजे गए!'
                    : 'Distributor profile & business details saved!'
                );
              }}
              onSubmitComplaint={async (payload) => {
                const id = await createSupportComplaint({
                  complaintId: payload.complaintId,
                  userRole: 'distributor',
                  userName: activeUserName,
                  userPhone:
                    myDistributor?.mobile || authUser?.phoneNumber || undefined,
                  shopId: myDistributor?.id,
                  shopName: myDistributor?.companyName,
                  orderId: payload.orderId,
                  category: payload.category,
                  subject: payload.subject,
                  message: payload.message,
                });
                showToast(
                  isHi
                    ? 'सहायता टिकट ओपीएम मार्ट प्रशासक को भेजा गया!'
                    : 'Support ticket sent to OPM Mart Admin!'
                );
                return id;
              }}
              onSignOut={() => void handleSignOut()}
            />
          )}

          {activeScreen === 'retailer-distributors' && (
            <RetailerDistributorMarketView
              retailerUid={authUser?.uid ?? null}
              myShop={myRetailerShop}
              retailerProfile={retailerProfile}
              distributors={distributors}
              orders={wholesaleOrders}
              highlightedOrderId={highlightedWholesaleOrderId}
              onPlaceWholesaleOrder={async (order, notifMeta) => {
                await createWholesaleOrderAndNotify(order, notifMeta);
                showToast(
                  t('dist.wholesaleOrderSentToast', {
                    id: order.id,
                    company: order.distributorCompanyName,
                  }),
                  notifMeta?.imageUrl
                );
              }}
              onGoRegisterShop={() => navigate('retailer-register')}
            />
          )}

          {activeScreen === 'admin-dashboard' && (
            <AdminDashboard
              isAuthorizedAdmin={isAuthorizedAdmin}
              adminEmail={ADMIN_EMAIL}
              currentAuthEmail={authUser?.email ?? null}
              currentAuthVerified={Boolean(authUser?.emailVerified)}
              firebaseProjectId={firebaseConfig.projectId}
              firestoreDatabaseId={firebaseConfig.firestoreDatabaseId}
              serverVerified={adminServerVerified}
              syncErrors={adminSyncErrors}
              shops={shops}
              orders={orders}
              users={allUsers}
              distributors={distributors}
              materials={adminMaterials}
              distributorProducts={adminDistProducts}
              wholesaleOrders={wholesaleOrders}
              subscriptions={adminSubscriptions}
              complaints={adminComplaints}
              auditLogs={adminAuditLogs}
              notifications={notifications}
              fcmTokens={adminFcmTokens}
              fcmDiagnostics={fcmDiagnostics}
              fcmSyncStatus={fcmSyncStatus}
              onRefreshFcmSetup={() => handleEnablePushNotifications(true)}
              onSignOut={handleSignOut}
              onRefreshSession={async () => {
                const user = auth.currentUser;
                if (!user) {
                  setAdminServerVerified(false);
                  recordAdminSyncError(
                    'server',
                    isHi ? 'सक्रिय फ़ायरबेस सत्र नहीं मिला।' : 'No active Firebase session.'
                  );
                  return;
                }
                await user.reload();
                await user.getIdToken(true);
                const normalizedEmail = (user.email || '').trim().toLowerCase();
                if (!user.emailVerified || normalizedEmail !== ADMIN_EMAIL.toLowerCase()) {
                  setAdminServerVerified(false);
                  recordAdminSyncError(
                    'server',
                    isHi
                      ? 'सत्यापित प्रशासक ईमेल खाता आवश्यक है।'
                      : 'Verified administrator email required.'
                  );
                  return;
                }
                await getDocFromServer(doc(db, 'users', user.uid));
                const headers = await getAuthHeader();
                const { res, data: payload } = await fetchApiJson<{
                  authorized?: boolean;
                  error?: string;
                }>('/api/admin/verify', { headers, timeoutMs: 8000 });
                if (!res.ok || payload?.authorized === false) {
                  setAdminServerVerified(false);
                  recordAdminSyncError(
                    'server',
                    payload?.error ||
                      (isHi
                        ? `प्रशासक बैकएंड सत्यापन विफल (${res.status})`
                        : `Backend admin verify failed (${res.status})`)
                  );
                  return;
                }
                setAdminServerVerified(true);
                recordAdminSyncError('server', null);
                showToast(
                  isHi
                    ? 'प्रशासक सत्र, Firestore और बैकएंड API सत्यापित हो गए।'
                    : 'Admin session, Firestore & backend API verified.'
                );
              }}
              onToggleShopVerification={async (shopId, nextVerified, kycStatus) => {
                await adminToggleShopKyc(shopId, nextVerified, kycStatus);
                showToast(
                  nextVerified
                    ? t('admin.approvedToast')
                    : kycStatus === 'rejected'
                      ? t('admin.rejectedToast')
                      : t('admin.pendingToast')
                );
              }}
              onUpdateShopModeration={async (shop, patch) => {
                await adminUpdateShopModeration(shop, patch);
                showToast(
                  patch.accountStatus === 'active'
                    ? isHi
                      ? `रिटेलर "${shop.name}" पुनः सक्रिय हो गया।`
                      : `Retailer "${shop.name}" reactivated.`
                    : patch.accountStatus === 'suspended'
                      ? isHi
                        ? `रिटेलर "${shop.name}" निलंबित कर दिया गया।`
                        : `Retailer "${shop.name}" suspended.`
                      : patch.kycStatus === 'rejected'
                        ? isHi
                          ? `रिटेलर "${shop.name}" अस्वीकार कर दिया गया।`
                          : `Retailer "${shop.name}" rejected.`
                        : isHi
                          ? `दुकान "${shop.name}" अपडेट हो गई।`
                          : `Updated retailer shop "${shop.name}".`
                );
              }}
              onUpdateUserAccountStatus={async (userRecord, accountStatus, adminNote) => {
                await adminUpdateUserAccountStatus(userRecord, accountStatus, adminNote);
                const statusLabel = translateAccountStatus(accountStatus, language);
                const userName = userRecord.fullName || userRecord.email || userRecord.uid;
                showToast(
                  isHi
                    ? `उपयोगकर्ता "${userName}" की स्थिति "${statusLabel}" की गई।`
                    : `User "${userName}" marked ${statusLabel}.`
                );
              }}
              onUpdateDistributorManagement={async (distributor, patch) => {
                await adminUpdateDistributorManagement(distributor, patch);
                showToast(
                  isHi
                    ? `वितरक "${distributor.companyName}" अपडेट हो गया।`
                    : `Updated distributor "${distributor.companyName}".`
                );
              }}
              onAdminUpdateOrderStatus={async (order, nextStatus, note) => {
                await adminUpdateOrderStatus(order, nextStatus, note);
                const statusLabel = translateOrderStatus(nextStatus, language);
                showToast(
                  isHi
                    ? `ऑर्डर ${order.id} की स्थिति "${statusLabel}" पर अपडेट हुई।`
                    : `Order ${order.id} updated to "${statusLabel}".`
                );
              }}
              onUpsertRetailerSubscription={async (params) => {
                await adminUpsertRetailerSubscription(params);
                showToast(
                  isHi
                    ? `"${params.shop.name}" की सदस्यता (${params.billingMonth}) अपडेट हो गई।`
                    : `Subscription (${params.billingMonth}) for "${params.shop.name}" updated.`
                );
              }}
              onResolveComplaint={async (complaint, nextStatus, adminResponse) => {
                await adminResolveComplaint(complaint, nextStatus, adminResponse);
                showToast(
                  isHi
                    ? `शिकायत ${complaint.id} अपडेट हो गई।`
                    : `Ticket ${complaint.id} updated.`
                );
              }}
              onVerifyFinanceOnServer={async (targetOrders, targetSubs) => {
                const user = auth.currentUser;
                if (!user) {
                  throw new Error(
                    isHi ? 'वित्तीय सत्यापन के लिए लॉगिन आवश्यक है।' : 'Sign in required to verify financial totals.'
                  );
                }
                // Re-read admin user doc directly from Firestore to confirm live connectivity
                await getDocFromServer(doc(db, 'users', user.uid));
                const report = computeFinancialSummaryReport(
                  targetOrders.slice(0, 2000).map((o) => ({
                    id: o.id,
                    paymentMethod: o.paymentMethod,
                    paymentStatus: o.paymentStatus,
                    status: o.status,
                    totalAmount: Number(o.totalAmount || 0),
                    gstAmount: Number(o.gstAmount || 0),
                    deliveryCharge: Number(o.deliveryCharge || 0),
                  })),
                  targetSubs.slice(0, 1000).map((s) => ({
                    status: s.status,
                    planAmount: Number(s.planAmount ?? 199),
                  }))
                );
                const generatedAt = new Date().toISOString();
                showToast(
                  isHi
                    ? `लाइव Firestore से ${report.totalOrdersCount} ऑर्डर और ₹${report.totalPlatformEarnings.toFixed(2)} कुल आय सत्यापित!`
                    : `Verified ${report.totalOrdersCount} orders & ₹${report.totalPlatformEarnings.toFixed(2)} total earnings from live Firestore!`
                );
                return {
                  verifiedByServer: false,
                  generatedAt,
                };
              }}
              onPreviewFinancialReset={async () => {
                const currentUser = auth.currentUser;
                return fetchFinancialResetPreview(
                  currentUser?.uid || authUser?.uid || '',
                  currentUser?.email || authUser?.email || undefined
                );
              }}
              onResetFinancialStats={async (options) => {
                const currentUser = auth.currentUser;
                const summary = await resetFinancialStatistics(
                  currentUser?.uid || authUser?.uid || '',
                  currentUser?.email || authUser?.email || undefined,
                  options
                );
                if (!options || options.deleteOrders) {
                  if (options?.selectedOrderIds) {
                    const removedSet = new Set(options.selectedOrderIds);
                    setOrders((prev) => prev.filter((o) => !removedSet.has(o.id)));
                  } else {
                    setOrders([]);
                  }
                }
                if (!options || options.deleteWholesaleOrders) {
                  setWholesaleOrders([]);
                }
                if (!options || options.deleteRetailerSubscriptions) {
                  setAdminSubscriptions([]);
                }
                if (!options || options.deleteWalletTransactions) {
                  setTransactions([]);
                }
                showToast(
                  isHi
                    ? `वित्तीय रिकॉर्ड रीसेट! ${summary.totalDeleted} चयनित लेन-देन हटाए गए (सभी खाते व उत्पाद सुरक्षित)।`
                    : `Financial reset complete! ${summary.totalDeleted} selected transactions removed (all accounts & products preserved).`
                );
                return summary;
              }}
              onInspectOrder={(id) => {
                setActiveOrderId(id);
                navigate('track-order');
              }}
            />
          )}
          </Suspense>
        </main>
      </div>

      {/* Mobile Fixed Bottom Bar */}
      {role !== 'admin' && (
        <nav
          aria-label={isHi ? 'मुख्य मोबाइल नेविगेशन' : 'Primary Mobile Navigation'}
          className={`lg:hidden fixed z-40 grid ${
            role === 'distributor'
              ? 'bottom-0 left-0 right-0 grid-cols-4 h-16 px-1 border-t bg-white/95 backdrop-blur-sm border-[#CFE2FF] shadow-[0_-4px_16px_rgba(21,101,192,0.08)]'
              : role === 'customer'
                ? 'bottom-2.5 left-3 right-3 grid-cols-5 h-[60px] px-1.5 rounded-full bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-[0_8px_28px_rgba(15,23,42,0.16)]'
                : 'bottom-0 left-0 right-0 grid-cols-5 h-16 px-1 border-t bg-white border-slate-200'
          }`}
        >
          {(role === 'distributor'
            ? [
                {
                  id: 'distributor-dashboard' as const,
                  label: isHi ? 'दुकानदार' : 'Retailers',
                  icon: Home,
                },
                {
                  id: 'distributor-catalog' as const,
                  label: isHi ? 'सूची' : 'Catalog',
                  icon: Package,
                },
                {
                  id: 'distributor-orders' as const,
                  label: t('nav.orders'),
                  icon: ClipboardList,
                },
                {
                  id: 'distributor-profile' as const,
                  label: t('nav.profile'),
                  icon: User,
                },
              ]
            : role === 'retailer'
              ? [
                  { id: 'home' as const, label: t('nav.myShop'), icon: Home, badge: 0 },
                  { id: 'add-material' as const, label: t('nav.addItemShort'), icon: PlusSquare, badge: 0 },
                  { id: 'orders-list' as const, label: t('nav.orders'), icon: ShoppingBag, badge: 0 },
                  { id: 'wallet' as const, label: t('nav.wallet'), icon: Wallet, badge: 0 },
                  { id: 'profile' as const, label: t('nav.profile'), icon: User, badge: 0 },
                ]
              : [
                  { id: 'home' as const, label: isHi ? 'होम' : t('nav.home'), icon: Home, badge: 0 },
                  {
                    id: 'city-discovery' as const,
                    label: isHi ? 'श्रेणियाँ' : 'Categories',
                    icon: LayoutGrid,
                    badge: 0,
                  },
                  {
                    id: 'nearby-shops' as const,
                    label: isHi ? 'दुकानें' : 'Shops',
                    icon: Store,
                    badge: 0,
                  },
                  { id: 'profile' as const, label: isHi ? 'खाता' : 'Account', icon: User, badge: 0 },
                  {
                    id: 'customer-cart' as const,
                    label: cart.length > 0 ? (isHi ? 'कार्ट' : 'Cart') : isHi ? 'ऑर्डर' : t('nav.orders'),
                    icon: ShoppingCart,
                    badge: cart.length,
                  },
                ]
          ).map((tab) => {
            const Icon = tab.icon;
            const badge = 'badge' in tab ? Number(tab.badge || 0) : 0;
            const active =
              activeScreen === tab.id ||
              (tab.id === 'customer-cart' &&
                (activeScreen === 'confirm-order' ||
                  activeScreen === 'orders-list' ||
                  activeScreen === 'track-order')) ||
              (tab.id === 'orders-list' &&
                (activeScreen === 'track-order' || activeScreen === 'confirm-order'));

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'customer-cart') {
                    navigate(cart.length > 0 ? 'confirm-order' : 'orders-list');
                    return;
                  }
                  if (tab.id === 'city-discovery') {
                    setSelectedDiscoveryCategoryId('all');
                  }
                  navigate(tab.id);
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  active
                    ? role === 'distributor'
                      ? 'text-[#0D47A1] bg-[#EAF3FF] rounded-xl my-1 mx-1'
                      : role === 'customer'
                        ? 'text-[#0B47B8] bg-slate-100/90 rounded-full my-1.5 mx-0.5'
                        : 'text-[#0B47B8]'
                    : role === 'distributor'
                      ? 'text-[#172B4D]/70 hover:text-[#1565C0]'
                      : 'text-slate-700 hover:text-[#0B47B8]'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.85} />
                  {badge > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-2xs tabular-nums">
                      {badge}
                    </span>
                  )}
                </div>
                <span className={`text-[10px] leading-tight tracking-tight ${active ? 'font-bold text-[#0B47B8]' : 'font-medium'}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/55"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col z-10">
            <div
              className={`p-4 border-b flex items-center justify-between ${
                role === 'distributor'
                  ? 'border-[#0D47A1]/25 bg-gradient-to-r from-[#0D47A1] to-[#1565C0] text-white'
                  : 'border-slate-100'
              }`}
            >
              <div
                className={
                  role === 'distributor' ? 'bg-white rounded-xl px-2.5 py-1 shadow-xs' : ''
                }
              >
                <OpmLogo size="sm" />
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                  role === 'distributor'
                    ? 'bg-white/15 hover:bg-white/25 text-white'
                    : 'bg-slate-100'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isAuthorizedAdmin && authorizedRoles.length > 1 && (
              <div
                className={`p-4 border-b ${
                  role === 'distributor' ? 'border-[#EAF3FF]' : 'border-slate-100'
                }`}
              >
                <p
                  className={`text-xs font-bold mb-2 ${
                    role === 'distributor' ? 'text-[#1565C0]' : 'text-slate-400'
                  }`}
                >
                  {t('nav.switchPortal')}
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {authorizedRoles.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => handleSwitchPortalMode(r)}
                      className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
                        role === r
                          ? role === 'distributor'
                            ? 'bg-gradient-to-r from-[#1565C0] to-[#0D47A1] text-white'
                            : 'bg-[#2800B8] text-white'
                          : role === 'distributor'
                            ? 'bg-[#EAF3FF] text-[#172B4D]'
                            : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {translateRoleLabel(r, language)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex-1 p-3 space-y-1 overflow-y-auto">
              {role === 'admin' && isAuthorizedAdmin ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('admin-dashboard')}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                      activeScreen === 'admin-dashboard'
                        ? 'bg-[#2800B8] text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{t('nav.adminConsole')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('track-order')}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                      activeScreen === 'track-order'
                        ? 'bg-[#2800B8] text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <Truck className="w-4 h-4" />
                    <span>{t('nav.trackOrders')}</span>
                  </button>
                </>
              ) : role === 'distributor' ? (
                <>
                  {[
                    {
                      id: 'distributor-dashboard' as const,
                      label: t('nav.distributorDashboard'),
                      icon: Home,
                    },
                    {
                      id: 'distributor-catalog' as const,
                      label: t('nav.distributorCatalog'),
                      icon: Package,
                    },
                    {
                      id: 'distributor-orders' as const,
                      label: t('nav.distributorOrders'),
                      icon: ClipboardList,
                    },
                    {
                      id: 'distributor-profile' as const,
                      label: t('nav.distributorProfile'),
                      icon: Building2,
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = activeScreen === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(item.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                          active
                            ? 'bg-gradient-to-r from-[#1565C0] to-[#0D47A1] text-white shadow-xs'
                            : 'text-[#172B4D] hover:bg-[#EAF3FF]'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 ${active ? 'text-white' : 'text-[#1565C0]'}`}
                        />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </>
              ) : role === 'retailer' ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('retailer-distributors')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                  >
                    <Building2 className="w-4 h-4 text-emerald-700" />
                    <span>{t('home.browseDistributorsBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('add-material')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <PlusSquare className="w-4 h-4 text-[#2800B8]" />
                    <span>{t('nav.addProductFull')}</span>
                  </button>
                  {myRetailerShop ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedShopId(myRetailerShop.id);
                        navigate('shop-details');
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                    >
                      <Store className="w-4 h-4 text-[#2800B8]" />
                      <span>{t('nav.myIgShopFull')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate('retailer-register')}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-amber-800 bg-amber-50 cursor-pointer"
                    >
                      <Store className="w-4 h-4" />
                      <span>{t('nav.registerMyShop')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('projects')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <FolderKanban className="w-4 h-4 text-[#2800B8]" />
                    <span>{t('nav.projects')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('rental-service')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <Truck className="w-4 h-4 text-[#2800B8]" />
                    <span>{t('nav.rentalService')}</span>
                  </button>
                  {pendingRetailerOrder && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setShowNewOrderModal(true);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold bg-emerald-50 text-emerald-800 cursor-pointer"
                    >
                      <Bell className="w-4 h-4" />
                      <span>{t('nav.newOrderAlert', { id: pendingRetailerOrder.id })}</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('nearby-shops')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <MapPin className="w-4 h-4 text-[#2800B8]" />
                    <span>{isHi ? 'नज़दीकी दुकानें (१५ किमी)' : 'Nearby Shops (15 KM)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('city-discovery')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <Compass className="w-4 h-4 text-[#2800B8]" />
                    <span>{t('nav.cityDiscovery')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('projects')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <FolderKanban className="w-4 h-4 text-[#2800B8]" />
                    <span>{t('nav.projects')}</span>
                  </button>
                </>
              )}
              {role !== 'distributor' && (
                <button
                  type="button"
                  onClick={() => navigate('track-order')}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4 text-[#2800B8]" />
                  <span>{t('nav.trackOrder')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openLanguageSelector();
                }}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-[#1565C0] bg-[#EAF3FF] hover:bg-[#DBEAFE] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Globe className="w-4 h-4 text-[#1565C0]" />
                  <span>{t('profile.languageRowTitle')}</span>
                </span>
                <span className="text-xs font-extrabold">{languageInfo.nativeName}</span>
              </button>
            </div>

            <div className="p-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{t('nav.signOut')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Order Received Modal */}
      {showNewOrderModal && pendingRetailerOrder && (
        <Suspense fallback={null}>
          <NewOrderNotificationModal
            order={pendingRetailerOrder}
            onAccept={handleAcceptIncomingOrder}
            onReject={handleRejectIncomingOrder}
            onClose={() => setShowNewOrderModal(false)}
          />
        </Suspense>
      )}

      {/* Order Bill / Invoice Modal */}
      {billOrder && (
        <Suspense fallback={null}>
          <OrderBillModal
            order={billOrder}
            shop={shops.find((s) => s.id === billOrder.shopId) ?? myRetailerShop}
            onClose={() => setBillOrderId(null)}
            onDownloaded={(fileName) => showToast(t('bill.savedDeviceToast', { file: fileName }))}
          />
        </Suspense>
      )}

      {/* Smart Search Product Details Modal */}
      {smartSearchProduct && (() => {
        const liveShop =
          nearbyCustomerShops.find((s) => s.id === smartSearchProduct.shop.id) ??
          shops.find((s) => s.id === smartSearchProduct.shop.id) ??
          smartSearchProduct.shop;
        const liveProd =
          liveShop.materials.find((m) => m.id === smartSearchProduct.product.id) ??
          smartSearchProduct.product;
        const isOutside15Km = !nearbyCustomerShops.some((s) => s.id === liveShop.id);
        return (
          <Suspense fallback={null}>
            <ProductDetailsModal
              product={liveProd}
              shop={liveShop}
              isDirectoryOutside15Km={isOutside15Km}
              initialQty={
                cart.find((c) => c.materialId === liveProd.id && c.shopId === liveShop.id)
                  ?.quantity ?? 1
              }
              onClose={() => setSmartSearchProduct(null)}
              onAddToCart={(prod, qty, targetShop, selectedVar, sellingUnit) => {
                if (isOutside15Km) {
                  setSmartSearchProduct(null);
                  handleOpenDirectoryShop(targetShop);
                  return;
                }
                handleAddProductToCart(prod, qty, targetShop, selectedVar, sellingUnit);
                setSmartSearchProduct(null);
              }}
              onBuyNow={(prod, qty, targetShop, selectedVar, sellingUnit) => {
                if (isOutside15Km) {
                  setSmartSearchProduct(null);
                  handleOpenDirectoryShop(targetShop);
                  return;
                }
                handleQuickBuyProduct(prod, qty, targetShop, selectedVar, sellingUnit);
                setSmartSearchProduct(null);
              }}
            />
          </Suspense>
        );
      })()}

      {/* Subtle Toast Banner with optional corner product thumbnail */}
      {toastMsg && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 bg-slate-900 text-white text-xs sm:text-sm font-semibold px-3.5 py-2.5 rounded-2xl shadow-xl border border-slate-700 max-w-sm flex items-center gap-3">
          {toastImageUrl && (
            <img
              src={toastImageUrl}
              alt="Ordered product"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = '/pwa-192x192.png';
              }}
              className="w-11 h-11 rounded-xl object-cover shrink-0 border border-white/20 bg-slate-800"
            />
          )}
          <span className="flex-1 leading-snug">{toastMsg}</span>
        </div>
      )}
    </div>
    );
  };

  return (
    <>
      {renderAppContent()}
      {!splashDone && <SplashScreen onFinish={handleSplashFinish} readyToDismiss={authReady} />}
    </>
  );
}
