import type { AppScreen, Distributor, Shop, UserRole } from '../types/opm';
import { isApprovedOwnerDistributor, isApprovedOwnerShop } from './businessRoleGuards';

export const VALID_USER_ROLES = ['customer', 'retailer', 'distributor', 'admin'] as const;

export function isValidUserRole(role: unknown): role is UserRole {
  return (
    typeof role === 'string' &&
    (VALID_USER_ROLES as readonly string[]).includes(role)
  );
}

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
  deniedPortal?: UserRole;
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
    | 'cross_role_distributor_only'
    | 'missing_profile'
    | 'invalid_role'
    | 'lookup_failed';
  statusKind?: 'pending' | 'restricted' | 'missing';
  detailMessage?: string;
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
  return Boolean(ownedShop && isApprovedOwnerShop(ownedShop));
}

export function isApprovedDistributorAccount(ownedDistributor?: Partial<Distributor> | null): boolean {
  return Boolean(ownedDistributor && isApprovedOwnerDistributor(ownedDistributor));
}

/**
 * Strict role combinations:
 * - Verified Owner / Super Admin (aadeshmourya65@gmail.com): ['admin', 'customer', 'retailer', 'distributor']
 * - Approved Retailer (non-owner): ['retailer'] (LOCKED single role — no switching)
 * - Approved Distributor (non-owner): ['distributor'] (LOCKED single role — no switching)
 * - Customer or Pending/Rejected applicant: ['customer'] (LOCKED single role — no switching)
 */
export function resolveAuthorizedRoles(ctx: RoleAuthorizationContext): UserRole[] {
  if (ctx.isAuthorizedAdmin) {
    return ['admin', 'customer', 'retailer', 'distributor'];
  }

  const approvedRetailer = isApprovedRetailerAccount(ctx.ownedShop);
  const approvedDistributor = isApprovedDistributorAccount(ctx.ownedDistributor);

  if (approvedRetailer && approvedDistributor) {
    // Strictly lock to the user's stored primary business role.
    return ctx.storedAccountRole === 'distributor' ? ['distributor'] : ['retailer'];
  }

  if (approvedRetailer) {
    return ['retailer'];
  }

  if (approvedDistributor) {
    return ['distributor'];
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
 * - Verified Owner / Super Admin -> Role selector with ALL FOUR options: Admin, Customer, Retailer, Distributor.
 * - Approved Retailer -> Strictly locked to Retailer Dashboard (['retailer'], no role selector).
 * - Approved Distributor -> Strictly locked to Distributor Dashboard (['distributor'], no role selector).
 * - Customer / Pending Retailer / Pending Distributor -> Strictly locked to Customer role (['customer'], no role selector).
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
    const fallbackRole: UserRole = authorizedRoles[0] || 'customer';
    return {
      targetRole: fallbackRole,
      targetScreen: fallbackRole === 'customer' ? customerHome : getHomeScreenForRole(fallbackRole),
      authorizedRoles,
      showRoleSelector: false,
      deniedPortal: 'admin',
    };
  }

  // Approved Retailer -> strictly locked to Retailer role & dashboard (no switching).
  if (authorizedRoles.includes('retailer')) {
    if (selectedPortal === 'distributor') {
      return {
        targetRole: 'retailer',
        targetScreen: 'home',
        authorizedRoles,
        showRoleSelector: false,
        deniedPortal: 'distributor',
      };
    }
    return {
      targetRole: 'retailer',
      targetScreen: 'home',
      authorizedRoles,
      showRoleSelector: false,
      deniedPortal: selectedPortal === 'customer' ? 'customer' : undefined,
    };
  }

  // Approved Distributor -> strictly locked to Distributor role & dashboard (no switching).
  if (authorizedRoles.includes('distributor')) {
    if (selectedPortal === 'retailer') {
      return {
        targetRole: 'distributor',
        targetScreen: 'distributor-dashboard',
        authorizedRoles,
        showRoleSelector: false,
        deniedPortal: 'retailer',
      };
    }
    return {
      targetRole: 'distributor',
      targetScreen: 'distributor-dashboard',
      authorizedRoles,
      showRoleSelector: false,
      deniedPortal: selectedPortal === 'customer' ? 'customer' : undefined,
    };
  }

  // From here, the user is NOT an approved Retailer, NOT an approved Distributor, and NOT Owner.
  // Pending Retailer or Distributor MUST NOT access Retailer or Distributor dashboards,
  // and must NEVER be silently dumped onto the Customer Dashboard when logging in via Retailer/Distributor.
  if (selectedPortal === 'retailer') {
    if (ctx.ownedShop?.id) {
      return {
        targetRole: 'customer',
        targetScreen: 'access-denied',
        authorizedRoles,
        showRoleSelector: false,
        pendingApprovalPortal: 'retailer',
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
        targetScreen: 'access-denied',
        authorizedRoles,
        showRoleSelector: false,
        pendingApprovalPortal: 'distributor',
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
    return ctx.isAuthorizedAdmin && resolveAuthorizedRoles(ctx).length > 1;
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
