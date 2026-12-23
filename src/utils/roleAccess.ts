import type { AppScreen, Distributor, Shop, UserRole } from '../types/opm';
import { isApprovedActiveDistributor, isApprovedActiveRetailer } from './businessRoleGuards';

export interface RoleAuthorizationContext {
  isAuthorizedAdmin: boolean;
  storedAccountRole?: UserRole | null;
  ownedShop?: Partial<Shop> | null;
  ownedDistributor?: Partial<Distributor> | null;
}

export interface PostLoginResolution {
  targetRole: UserRole;
  targetScreen: AppScreen;
  authorizedRoles: UserRole[];
  showRoleSelector: boolean;
  deniedPortal?: Exclude<UserRole, 'customer'>;
  pendingApprovalPortal?: 'retailer' | 'distributor';
  needsRegistrationPortal?: 'retailer' | 'distributor';
}

export interface RequestedDashboardTarget {
  requiredRole: UserRole;
  targetScreen: AppScreen;
  rawPath: string;
}

export interface UrlAccessEvaluation {
  allowed: boolean;
  requiredRole: UserRole;
  targetScreen: AppScreen;
  deniedReason?:
    | 'unauthorized'
    | 'pending_retailer'
    | 'pending_distributor'
    | 'cross_role_retailer_only'
    | 'cross_role_distributor_only';
}

export const OWNER_ADMIN_EMAIL = 'aadeshmourya65@gmail.com';

export function isVerifiedOwnerAdmin(
  email?: string | null,
  emailVerified?: boolean | null,
  adminEmail: string = OWNER_ADMIN_EMAIL
): boolean {
  if (!email || emailVerified !== true) return false;
  return email.trim().toLowerCase() === adminEmail.trim().toLowerCase();
}

export function isApprovedRetailerAccount(ownedShop?: Partial<Shop> | null): boolean {
  return Boolean(ownedShop && isApprovedActiveRetailer(ownedShop));
}

export function isApprovedDistributorAccount(ownedDistributor?: Partial<Distributor> | null): boolean {
  return Boolean(ownedDistributor && isApprovedActiveDistributor(ownedDistributor));
}

/**
 * Exact authorized role combinations:
 * - Verified Owner / Super Admin: ['admin', 'customer', 'retailer', 'distributor']
 * - Approved Retailer (non-owner): ['customer', 'retailer'] (EXACTLY TWO — no Distributor, no Admin)
 * - Approved Distributor (non-owner): ['customer', 'distributor'] (EXACTLY TWO — no Retailer, no Admin)
 * - Customer or Pending/Rejected applicant: ['customer'] (Customer ONLY)
 */
export function resolveAuthorizedRoles(ctx: RoleAuthorizationContext): UserRole[] {
  if (ctx.isAuthorizedAdmin) {
    return ['admin', 'customer', 'retailer', 'distributor'];
  }

  const approvedRetailer = isApprovedRetailerAccount(ctx.ownedShop);
  const approvedDistributor = isApprovedDistributorAccount(ctx.ownedDistributor);

  if (approvedRetailer && approvedDistributor) {
    // Enforce strict separation: Retailer accounts never see Distributor and vice versa.
    return ctx.storedAccountRole === 'distributor'
      ? ['customer', 'distributor']
      : ['customer', 'retailer'];
  }

  if (approvedRetailer) {
    return ['customer', 'retailer'];
  }

  if (approvedDistributor) {
    return ['customer', 'distributor'];
  }

  return ['customer'];
}

export function canAccessRole(targetRole: UserRole, ctx: RoleAuthorizationContext): boolean {
  return resolveAuthorizedRoles(ctx).includes(targetRole);
}

/**
 * Preserves the user's real stored business role when saving profile/location changes
 * while browsing in Customer Mode. Never promotes to Admin.
 */
export function resolvePersistableProfileRole(
  storedAccountRole: UserRole | null | undefined,
  ownedShop?: Partial<Shop> | null,
  ownedDistributor?: Partial<Distributor> | null
): 'customer' | 'retailer' | 'distributor' {
  if (storedAccountRole === 'distributor' || ownedDistributor?.id) {
    return 'distributor';
  }
  if (storedAccountRole === 'retailer' || ownedShop?.id) {
    return 'retailer';
  }
  return 'customer';
}

/**
 * Resolves the safe post-login role, selector display, and screen.
 * - Customer -> Customer Dashboard directly (only Customer option).
 * - Approved Retailer -> Role selector with EXACTLY TWO options: Customer + Retailer.
 * - Approved Distributor -> Role selector with EXACTLY TWO options: Customer + Distributor.
 * - Owner / Super Admin -> Role selector with ALL FOUR options: Admin, Customer, Retailer, Distributor.
 * - Pending Retailer / Distributor -> Kept in Customer role; NO business dashboard access.
 * - Existing user picking an unauthorized portal -> NEVER promoted.
 */
export function resolvePostLoginRole(
  selectedPortal: UserRole,
  ctx: RoleAuthorizationContext & {
    hasExistingProfile: boolean;
    locationConfirmed?: boolean;
  }
): PostLoginResolution {
  const authorizedRoles = resolveAuthorizedRoles(ctx);
  const customerHome: AppScreen = ctx.locationConfirmed ? 'home' : 'nearby-shops';

  // Verified Owner signing in from ANY portal gets Owner access with all 4 choices.
  if (ctx.isAuthorizedAdmin) {
    return {
      targetRole: 'admin',
      targetScreen: 'role-select',
      authorizedRoles,
      showRoleSelector: true,
    };
  }

  // Ordinary users can never enter Admin regardless of portal choice.
  if (selectedPortal === 'admin') {
    const fallbackRole: UserRole = authorizedRoles.includes('retailer')
      ? 'retailer'
      : authorizedRoles.includes('distributor')
        ? 'distributor'
        : 'customer';
    return {
      targetRole: fallbackRole,
      targetScreen:
        authorizedRoles.length > 1 ? 'role-select' : customerHome,
      authorizedRoles,
      showRoleSelector: authorizedRoles.length > 1,
      deniedPortal: 'admin',
    };
  }

  // Approved Retailer logging in from Customer or Retailer portal -> show Customer + Retailer chooser.
  if (authorizedRoles.includes('retailer')) {
    if (selectedPortal === 'distributor') {
      return {
        targetRole: 'retailer',
        targetScreen: 'role-select',
        authorizedRoles,
        showRoleSelector: true,
        deniedPortal: 'distributor',
      };
    }
    return {
      targetRole: 'retailer',
      targetScreen: 'role-select',
      authorizedRoles,
      showRoleSelector: true,
    };
  }

  // Approved Distributor logging in from Customer or Distributor portal -> show Customer + Distributor chooser.
  if (authorizedRoles.includes('distributor')) {
    if (selectedPortal === 'retailer') {
      return {
        targetRole: 'distributor',
        targetScreen: 'role-select',
        authorizedRoles,
        showRoleSelector: true,
        deniedPortal: 'retailer',
      };
    }
    return {
      targetRole: 'distributor',
      targetScreen: 'role-select',
      authorizedRoles,
      showRoleSelector: true,
    };
  }

  // From here, the user is NOT an approved Retailer, NOT an approved Distributor, and NOT Owner.
  // Pending Retailer or Distributor MUST NOT access Retailer or Distributor dashboards.
  if (selectedPortal === 'retailer') {
    if (ctx.ownedShop?.id) {
      return {
        targetRole: 'customer',
        targetScreen: customerHome,
        authorizedRoles,
        showRoleSelector: false,
        pendingApprovalPortal: 'retailer',
      };
    }
    if (ctx.hasExistingProfile) {
      return {
        targetRole: 'customer',
        targetScreen: customerHome,
        authorizedRoles,
        showRoleSelector: false,
        deniedPortal: 'retailer',
        needsRegistrationPortal: 'retailer',
      };
    }
    return {
      targetRole: 'customer',
      targetScreen: 'retailer-register',
      authorizedRoles,
      showRoleSelector: false,
      needsRegistrationPortal: 'retailer',
    };
  }

  if (selectedPortal === 'distributor') {
    if (ctx.ownedDistributor?.id) {
      return {
        targetRole: 'customer',
        targetScreen: customerHome,
        authorizedRoles,
        showRoleSelector: false,
        pendingApprovalPortal: 'distributor',
      };
    }
    if (ctx.hasExistingProfile) {
      return {
        targetRole: 'customer',
        targetScreen: customerHome,
        authorizedRoles,
        showRoleSelector: false,
        deniedPortal: 'distributor',
        needsRegistrationPortal: 'distributor',
      };
    }
    return {
      targetRole: 'customer',
      targetScreen: 'distributor-register',
      authorizedRoles,
      showRoleSelector: false,
      needsRegistrationPortal: 'distributor',
    };
  }

  // Ordinary Customer (or pending applicant logging in via Customer portal) -> Customer only.
  return {
    targetRole: 'customer',
    targetScreen: customerHome,
    authorizedRoles,
    showRoleSelector: false,
    pendingApprovalPortal: ctx.ownedShop?.id
      ? 'retailer'
      : ctx.ownedDistributor?.id
        ? 'distributor'
        : undefined,
  };
}

export function getHomeScreenForRole(targetRole: UserRole): AppScreen {
  if (targetRole === 'admin') return 'admin-dashboard';
  if (targetRole === 'distributor') return 'distributor-dashboard';
  return 'home';
}

const DISTRIBUTOR_ONLY_SCREENS: ReadonlySet<AppScreen> = new Set([
  'distributor-dashboard',
  'distributor-catalog',
  'distributor-orders',
  'distributor-profile',
]);

const RETAILER_ONLY_SCREENS: ReadonlySet<AppScreen> = new Set([
  'add-material',
  'retailer-distributors',
  'rental-service',
]);

export function isScreenAuthorizedForRole(
  screen: AppScreen,
  activeRole: UserRole,
  ctx: RoleAuthorizationContext
): boolean {
  if (screen === 'admin-dashboard') {
    return ctx.isAuthorizedAdmin;
  }

  if (screen === 'role-select') {
    return resolveAuthorizedRoles(ctx).length > 1;
  }

  if (screen === 'access-denied') {
    return true;
  }

  if (DISTRIBUTOR_ONLY_SCREENS.has(screen)) {
    if (ctx.isAuthorizedAdmin) return true;
    return activeRole === 'distributor' && canAccessRole('distributor', ctx);
  }

  if (RETAILER_ONLY_SCREENS.has(screen)) {
    if (ctx.isAuthorizedAdmin) return true;
    return activeRole === 'retailer' && canAccessRole('retailer', ctx);
  }

  return true;
}

export function resolveSafeScreenForRole(
  screen: AppScreen,
  activeRole: UserRole,
  ctx: RoleAuthorizationContext
): AppScreen {
  if (screen === 'home' && activeRole === 'distributor') {
    return canAccessRole('distributor', ctx) ? 'distributor-dashboard' : 'home';
  }
  if (screen === 'home' && activeRole === 'admin') {
    return ctx.isAuthorizedAdmin ? 'admin-dashboard' : 'home';
  }
  if (isScreenAuthorizedForRole(screen, activeRole, ctx)) {
    return screen;
  }
  if (ctx.isAuthorizedAdmin) return 'admin-dashboard';
  const allowed = resolveAuthorizedRoles(ctx);
  if (allowed.includes(activeRole)) {
    return getHomeScreenForRole(activeRole);
  }
  return getHomeScreenForRole(allowed[0] || 'customer');
}

function matchDashboardToken(rawToken: string): RequestedDashboardTarget | null {
  const clean = rawToken.trim().toLowerCase().replace(/^#?\/+|\/+$/g, '');
  if (!clean) return null;

  if (clean === 'admin' || clean === 'admin-dashboard' || clean.startsWith('admin/')) {
    return { requiredRole: 'admin', targetScreen: 'admin-dashboard', rawPath: `/${clean}` };
  }
  if (
    clean === 'distributor' ||
    clean === 'distributor-dashboard' ||
    clean.startsWith('distributor/')
  ) {
    return {
      requiredRole: 'distributor',
      targetScreen: 'distributor-dashboard',
      rawPath: `/${clean}`,
    };
  }
  if (clean === 'distributor-catalog') {
    return {
      requiredRole: 'distributor',
      targetScreen: 'distributor-catalog',
      rawPath: `/${clean}`,
    };
  }
  if (clean === 'distributor-orders') {
    return {
      requiredRole: 'distributor',
      targetScreen: 'distributor-orders',
      rawPath: `/${clean}`,
    };
  }
  if (clean === 'distributor-profile') {
    return {
      requiredRole: 'distributor',
      targetScreen: 'distributor-profile',
      rawPath: `/${clean}`,
    };
  }
  if (
    clean === 'retailer' ||
    clean === 'retailer-dashboard' ||
    clean.startsWith('retailer/')
  ) {
    return { requiredRole: 'retailer', targetScreen: 'home', rawPath: `/${clean}` };
  }
  if (clean === 'retailer-distributors') {
    return {
      requiredRole: 'retailer',
      targetScreen: 'retailer-distributors',
      rawPath: `/${clean}`,
    };
  }
  if (clean === 'add-material') {
    return { requiredRole: 'retailer', targetScreen: 'add-material', rawPath: `/${clean}` };
  }
  if (clean === 'rental-service') {
    return { requiredRole: 'retailer', targetScreen: 'rental-service', rawPath: `/${clean}` };
  }
  if (clean === 'customer' || clean === 'customer-dashboard') {
    return { requiredRole: 'customer', targetScreen: 'home', rawPath: `/${clean}` };
  }
  return null;
}

/**
 * Parses manually entered dashboard URLs (pathname, query params, or hash routes)
 * so unauthorized navigation is caught and blocked with an explicit Access Denied screen.
 */
export function parseRequestedDashboardFromLocation(loc: {
  pathname?: string;
  search?: string;
  hash?: string;
}): RequestedDashboardTarget | null {
  const fromPath = loc.pathname ? matchDashboardToken(loc.pathname) : null;
  if (fromPath) return fromPath;

  if (loc.hash) {
    const fromHash = matchDashboardToken(loc.hash);
    if (fromHash) return fromHash;
  }

  if (loc.search) {
    try {
      const params = new URLSearchParams(loc.search);
      const candidates = [
        params.get('screen'),
        params.get('role'),
        params.get('mode'),
        params.get('dashboard'),
        params.get('portal'),
      ];
      for (const value of candidates) {
        if (!value) continue;
        const matched = matchDashboardToken(value);
        if (matched) return matched;
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function evaluateUrlAccess(
  target: RequestedDashboardTarget,
  ctx: RoleAuthorizationContext
): UrlAccessEvaluation {
  if (target.requiredRole === 'customer') {
    return {
      allowed: true,
      requiredRole: 'customer',
      targetScreen: target.targetScreen,
    };
  }

  if (canAccessRole(target.requiredRole, ctx)) {
    return {
      allowed: true,
      requiredRole: target.requiredRole,
      targetScreen: target.targetScreen,
    };
  }

  if (target.requiredRole === 'retailer') {
    if (canAccessRole('distributor', ctx)) {
      return {
        allowed: false,
        requiredRole: 'retailer',
        targetScreen: target.targetScreen,
        deniedReason: 'cross_role_distributor_only',
      };
    }
    if (ctx.ownedShop?.id) {
      return {
        allowed: false,
        requiredRole: 'retailer',
        targetScreen: target.targetScreen,
        deniedReason: 'pending_retailer',
      };
    }
  }

  if (target.requiredRole === 'distributor') {
    if (canAccessRole('retailer', ctx)) {
      return {
        allowed: false,
        requiredRole: 'distributor',
        targetScreen: target.targetScreen,
        deniedReason: 'cross_role_retailer_only',
      };
    }
    if (ctx.ownedDistributor?.id) {
      return {
        allowed: false,
        requiredRole: 'distributor',
        targetScreen: target.targetScreen,
        deniedReason: 'pending_distributor',
      };
    }
  }

  return {
    allowed: false,
    requiredRole: target.requiredRole,
    targetScreen: target.targetScreen,
    deniedReason: 'unauthorized',
  };
}
