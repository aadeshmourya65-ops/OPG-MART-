import { Distributor, DistributorProduct, Shop, UserRole } from '../types/opm';

export interface AuthenticLocationInput {
  villageLocality?: string;
  town?: string;
  city?: string;
  tehsil?: string;
  district?: string;
  state?: string;
  pincode?: string;
  country?: string;
}

export type NormalizedAccountStatus = 'active' | 'deactivated' | 'suspended';
export type NormalizedKycStatus = 'verified' | 'pending' | 'rejected';

export function normalizeBusinessAccountStatus(
  raw: unknown
): NormalizedAccountStatus {
  const token = String(raw ?? '').trim().toLowerCase();
  if (token === 'suspended') return 'suspended';
  if (token === 'deactivated' || token === 'blocked') return 'deactivated';
  return 'active';
}

export function normalizeBusinessKycStatus(
  raw: unknown,
  verified?: boolean
): NormalizedKycStatus {
  const token = String(raw ?? '').trim().toLowerCase();
  if (token === 'rejected') return 'rejected';
  if (token === 'verified' || token === 'approved') return 'verified';
  if (token === 'pending') return 'pending';
  return verified ? 'verified' : 'pending';
}

export function isRestrictedBusinessStatus(raw: unknown): boolean {
  const token = String(raw ?? '').trim().toLowerCase();
  return token === 'suspended' || token === 'deactivated' || token === 'blocked';
}

export interface BusinessRestrictionInfo {
  restricted: boolean;
  reasonCode: 'pending' | 'rejected' | 'suspended' | 'deactivated' | 'missing_business' | null;
  statusLabelEn: string;
  statusLabelHi: string;
  adminNote?: string;
  messageEn: string;
  messageHi: string;
}

export function getBusinessRestrictionInfo(
  entity:
    | {
        id?: string;
        name?: string;
        companyName?: string;
        verified?: boolean;
        kycStatus?: string;
        accountStatus?: string;
        adminNote?: string;
      }
    | null
    | undefined,
  kind: 'retailer' | 'distributor'
): BusinessRestrictionInfo {
  const isRetailer = kind === 'retailer';
  const roleEn = isRetailer ? 'Retailer' : 'Distributor';
  const roleHi = isRetailer ? 'रिटेलर' : 'डिस्ट्रीब्यूटर';
  const docEn = isRetailer ? 'shop profile' : 'distributor profile';
  const docHi = isRetailer ? 'दुकान प्रोफ़ाइल' : 'डिस्ट्रीब्यूटर प्रोफ़ाइल';

  if (!entity || !entity.id) {
    return {
      restricted: false,
      reasonCode: 'missing_business',
      statusLabelEn: 'Profile Not Found',
      statusLabelHi: 'प्रोफ़ाइल नहीं मिली',
      messageEn: `Your ${roleEn} ${docEn} could not be found in Firestore. It has not been marked restricted by Admin. Please tap Check Approval Status or contact support.`,
      messageHi: `आपकी ${roleHi} ${docHi} Firestore में नहीं मिली। इसे एडमिन द्वारा प्रतिबंधित नहीं किया गया है। कृपया स्थिति पुनः जाँचें या सहायता से संपर्क करें।`,
    };
  }

  const kyc = normalizeBusinessKycStatus(entity.kycStatus, entity.verified);
  const rawAcc = String(entity.accountStatus ?? '').trim().toLowerCase();
  const note = entity.adminNote ? String(entity.adminNote).trim() : '';

  if (kyc === 'rejected') {
    return {
      restricted: true,
      reasonCode: 'rejected',
      statusLabelEn: 'KYC Rejected',
      statusLabelHi: 'KYC अस्वीकृत',
      adminNote: note || undefined,
      messageEn: note
        ? `Your ${roleEn} account was rejected by Admin. Reason: ${note}`
        : `Your ${roleEn} account KYC was rejected by Admin. Please contact Admin support to review or reactivate your account.`,
      messageHi: note
        ? `आपका ${roleHi} खाता एडमिन द्वारा अस्वीकृत किया गया है। कारण: ${note}`
        : `आपके ${roleHi} खाते का KYC एडमिन द्वारा अस्वीकृत किया गया है। समीक्षा या पुनः सक्रिय कराने के लिए एडमिन से संपर्क करें।`,
    };
  }

  if (rawAcc === 'suspended') {
    return {
      restricted: true,
      reasonCode: 'suspended',
      statusLabelEn: 'Suspended by Admin',
      statusLabelHi: 'एडमिन द्वारा निलंबित',
      adminNote: note || undefined,
      messageEn: note
        ? `Your ${roleEn} account is currently suspended by Admin. Reason: ${note}`
        : `Your ${roleEn} account is currently suspended by Admin. Please contact Admin support to reactivate it.`,
      messageHi: note
        ? `आपका ${roleHi} खाता वर्तमान में एडमिन द्वारा निलंबित है। कारण: ${note}`
        : `आपका ${roleHi} खाता वर्तमान में एडमिन द्वारा निलंबित है। पुनः सक्रिय कराने के लिए एडमिन से संपर्क करें।`,
    };
  }

  if (rawAcc === 'deactivated' || rawAcc === 'blocked') {
    return {
      restricted: true,
      reasonCode: 'deactivated',
      statusLabelEn: rawAcc === 'blocked' ? 'Blocked by Admin' : 'Deactivated by Admin',
      statusLabelHi: rawAcc === 'blocked' ? 'एडमिन द्वारा अवरुद्ध' : 'एडमिन द्वारा निष्क्रिय',
      adminNote: note || undefined,
      messageEn: note
        ? `Your ${roleEn} account is currently ${rawAcc} by Admin. Reason: ${note}`
        : `Your ${roleEn} account is currently ${rawAcc} by Admin. Please contact Admin support to reactivate it.`,
      messageHi: note
        ? `आपका ${roleHi} खाता वर्तमान में एडमिन द्वारा ${rawAcc === 'blocked' ? 'अवरुद्ध' : 'निष्क्रिय'} है। कारण: ${note}`
        : `आपका ${roleHi} खाता वर्तमान में एडमिन द्वारा ${rawAcc === 'blocked' ? 'अवरुद्ध' : 'निष्क्रिय'} है। पुनः सक्रिय कराने के लिए एडमिन से संपर्क करें।`,
    };
  }

  if (kyc === 'pending' && entity.verified !== true) {
    return {
      restricted: false,
      reasonCode: 'pending',
      statusLabelEn: 'Pending Admin Approval',
      statusLabelHi: 'एडमिन स्वीकृति लंबित',
      adminNote: note || undefined,
      messageEn: note
        ? `Your ${roleEn} registration is pending Admin approval. Note: ${note}`
        : `Your ${roleEn} registration has been received and is pending Admin approval. You will be able to access your dashboard and publish products once Admin approves your account. Tap Check Approval Status after approval.`,
      messageHi: note
        ? `आपका ${roleHi} पंजीकरण एडमिन स्वीकृति के लिए लंबित है। नोट: ${note}`
        : `आपका ${roleHi} पंजीकरण प्राप्त हो गया है और एडमिन की स्वीकृति के लिए लंबित है। एडमिन द्वारा स्वीकृत होते ही आप अपना डैशबोर्ड खोल सकेंगे और उत्पाद जोड़ सकेंगे। स्वीकृति के बाद 'स्वीकृति स्थिति पुनः जाँचें' दबाएँ।`,
    };
  }

  return {
    restricted: false,
    reasonCode: null,
    statusLabelEn: 'Active',
    statusLabelHi: 'सक्रिय',
    adminNote: note || undefined,
    messageEn: `Your ${roleEn} account is active.`,
    messageHi: `आपका ${roleHi} खाता सक्रिय है।`,
  };
}

/**
 * Approved & active retailer check.
 * Customers, Distributors, and public discovery must NEVER see unverified, rejected,
 * out-of-stock/inactive, deactivated, or suspended retailer storefronts.
 */
export function isApprovedActiveRetailer(shop?: Partial<Shop> | null): boolean {
  if (!shop || !shop.id) return false;
  const kyc = normalizeBusinessKycStatus(shop.kycStatus, shop.verified);
  const approved = (shop.verified === true || kyc === 'verified') && kyc !== 'rejected';
  const active =
    shop.inStock !== false && !isRestrictedBusinessStatus(shop.accountStatus);
  return approved && active;
}

/**
 * Approved retailer check for OWNER login & dashboard authorization.
 * New retailers remain in Pending Approval until Admin approves them.
 * Once approved (verified === true || kycStatus === 'verified') and not rejected,
 * suspended, deactivated, or blocked, owners can access their dashboard even if inStock === false.
 */
export function isApprovedOwnerShop(shop?: Partial<Shop> | null): boolean {
  if (!shop || !shop.id) return false;
  const kyc = normalizeBusinessKycStatus(shop.kycStatus, shop.verified);
  const approved = (shop.verified === true || kyc === 'verified') && kyc !== 'rejected';
  const notBlocked = !isRestrictedBusinessStatus(shop.accountStatus);
  return approved && notBlocked;
}

/**
 * Approved & active distributor check.
 * Distributors only unlock directory access and B2B retailer visibility when approved & active.
 */
export function isApprovedActiveDistributor(dist?: Partial<Distributor> | null): boolean {
  if (!dist || !dist.id) return false;
  const kyc = normalizeBusinessKycStatus(dist.kycStatus, dist.verified);
  const approved = (dist.verified === true || kyc === 'verified') && kyc !== 'rejected';
  const active =
    dist.active !== false && !isRestrictedBusinessStatus(dist.accountStatus);
  return approved && active;
}

/**
 * Active distributor check for OWNER login & dashboard authorization.
 * Manual approval is removed: newly registered and legacy non-rejected distributors
 * immediately access the Distributor Dashboard. Only Admin-rejected, suspended,
 * deactivated, or blocked accounts are blocked.
 */
export function isApprovedOwnerDistributor(dist?: Partial<Distributor> | null): boolean {
  if (!dist || !dist.id) return false;
  const kyc = normalizeBusinessKycStatus(dist.kycStatus, dist.verified);
  const notRejected = kyc !== 'rejected';
  const notBlocked = !isRestrictedBusinessStatus(dist.accountStatus);
  return notRejected && notBlocked;
}

/**
 * When a user owns duplicate/legacy shop docs, never let a stale restricted record
 * shadow a genuinely approved & active shop owned by the same UID.
 */
export function pickPreferredOwnedShop<T extends Partial<Shop>>(
  shops: T[],
  ownerUid: string,
  preferredShopId?: string | null
): T | null {
  if (!ownerUid) return null;
  const owned = shops.filter((s) => s.ownerUid === ownerUid);
  if (owned.length === 0) return null;
  if (owned.length === 1) return owned[0];

  const byPreferred = (list: T[]) =>
    preferredShopId ? list.find((s) => s.id === preferredShopId) ?? list[0] : list[0];

  const approvedActive = owned.filter((s) => isApprovedActiveRetailer(s));
  if (approvedActive.length > 0) return byPreferred(approvedActive);

  const ownerPermitted = owned.filter((s) => isApprovedOwnerShop(s));
  if (ownerPermitted.length > 0) return byPreferred(ownerPermitted);

  const pendingShops = owned.filter((s) => {
    const info = getBusinessRestrictionInfo(s, 'retailer');
    return info.reasonCode === 'pending';
  });
  if (pendingShops.length > 0) return byPreferred(pendingShops);

  return byPreferred(owned);
}

/**
 * When a user owns duplicate/legacy distributor docs, never let a stale restricted record
 * shadow a genuinely approved & active distributor owned by the same UID.
 */
export function pickPreferredOwnedDistributor<T extends Partial<Distributor>>(
  distributors: T[],
  ownerUid: string,
  preferredDistributorId?: string | null
): T | null {
  if (!ownerUid) return null;
  const owned = distributors.filter((d) => d.ownerUid === ownerUid);
  if (owned.length === 0) return null;
  if (owned.length === 1) return owned[0];

  const byPreferred = (list: T[]) =>
    preferredDistributorId
      ? list.find((d) => d.id === preferredDistributorId) ?? list[0]
      : list[0];

  const approvedActive = owned.filter((d) => isApprovedActiveDistributor(d));
  if (approvedActive.length > 0) return byPreferred(approvedActive);

  const ownerPermitted = owned.filter((d) => isApprovedOwnerDistributor(d));
  if (ownerPermitted.length > 0) return byPreferred(ownerPermitted);

  return byPreferred(owned);
}

export function filterApprovedActiveRetailers(shops: Shop[]): Shop[] {
  return shops.filter((shop) => isApprovedActiveRetailer(shop));
}

export function filterPermittedDistributorsForRetailer(
  distributors: Distributor[],
  viewerRole: UserRole | 'guest' = 'retailer'
): Distributor[] {
  if (viewerRole === 'customer' || viewerRole === 'guest') {
    return [];
  }
  return distributors.filter((dist) => isApprovedActiveDistributor(dist));
}

/**
 * Role-based Business Image Separation helpers:
 * - Retailer images belong strictly to approved/active Retailer profiles & storefronts.
 * - Distributor images belong strictly to Distributor profiles & permitted Retailer B2B views.
 */
export function getRetailerShopImage(
  shop?: Partial<Shop> | null,
  options?: { allowUnapprovedOwnerView?: boolean }
): string {
  if (!shop) return '';
  if (!options?.allowUnapprovedOwnerView && !isApprovedActiveRetailer(shop)) {
    return '';
  }
  return (shop.shopPhoto || shop.ownerPhoto || '').trim();
}

export function getRetailerOwnerImage(
  shop?: Partial<Shop> | null,
  options?: { allowUnapprovedOwnerView?: boolean }
): string {
  if (!shop) return '';
  if (!options?.allowUnapprovedOwnerView && !isApprovedActiveRetailer(shop)) {
    return '';
  }
  return (shop.ownerPhoto || '').trim();
}

export function getDistributorBusinessImage(
  dist?: Partial<Distributor> | null,
  viewerRole: UserRole | 'guest' = 'retailer',
  options?: { allowUnapprovedOwnerView?: boolean }
): string {
  if (!dist || viewerRole === 'customer' || viewerRole === 'guest') {
    return '';
  }
  if (!options?.allowUnapprovedOwnerView && !isApprovedActiveDistributor(dist)) {
    return '';
  }
  return (dist.photoUrl || '').trim();
}

export function getDistributorProductImage(
  product?: Partial<DistributorProduct> | null,
  viewerRole: UserRole | 'guest' = 'retailer'
): string {
  if (!product || viewerRole === 'customer' || viewerRole === 'guest') {
    return '';
  }
  return (product.photoUrl || '').trim();
}

function cleanToken(val?: string): string {
  return String(val ?? '').trim();
}

function equalsIgnoreCase(a?: string, b?: string): boolean {
  return cleanToken(a).toLowerCase() === cleanToken(b).toLowerCase();
}

/**
 * Formats authentic local place hierarchy WITHOUT replacing a smaller town/village
 * (e.g. Fatehganj) with a nearby city/district name (e.g. Bareilly).
 */
export function getAuthenticLocalPlaceName(loc: AuthenticLocationInput): string {
  const village = cleanToken(loc.villageLocality);
  const town = cleanToken(loc.town);
  const city = cleanToken(loc.city);
  const tehsil = cleanToken(loc.tehsil);
  const district = cleanToken(loc.district);

  if (village && town && !equalsIgnoreCase(village, town)) {
    return `${village}, ${town}`;
  }
  return village || town || city || tehsil || district || '';
}

export function formatAuthenticLocationLabel(
  loc: AuthenticLocationInput,
  options?: { includeCountry?: boolean; includePincode?: boolean }
): string {
  const localPrimary = cleanToken(loc.villageLocality) || cleanToken(loc.town) || cleanToken(loc.city);
  const secondaryTown =
    cleanToken(loc.town) && !equalsIgnoreCase(loc.town, localPrimary)
      ? cleanToken(loc.town)
      : cleanToken(loc.city) && !equalsIgnoreCase(loc.city, localPrimary)
        ? cleanToken(loc.city)
        : '';
  const tehsil =
    cleanToken(loc.tehsil) &&
    !equalsIgnoreCase(loc.tehsil, localPrimary) &&
    !equalsIgnoreCase(loc.tehsil, secondaryTown)
      ? cleanToken(loc.tehsil)
      : '';
  const district =
    cleanToken(loc.district) &&
    !equalsIgnoreCase(loc.district, localPrimary) &&
    !equalsIgnoreCase(loc.district, secondaryTown) &&
    !equalsIgnoreCase(loc.district, tehsil)
      ? cleanToken(loc.district)
      : '';
  const state = cleanToken(loc.state);
  const country = options?.includeCountry ? cleanToken(loc.country) : '';

  const parts = [localPrimary, secondaryTown, tehsil, district, state, country].filter(Boolean);
  const base = parts.join(', ');
  const pin = options?.includePincode ? cleanToken(loc.pincode) : '';
  if (pin) {
    return base ? `${base} - ${pin}` : pin;
  }
  return base;
}
