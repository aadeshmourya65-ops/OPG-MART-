import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canAccessRole,
  evaluateUrlAccess,
  isScreenAuthorizedForRole,
  isVerifiedOwnerAdmin,
  OWNER_ADMIN_EMAIL,
  parseRequestedDashboardFromLocation,
  resolveAuthorizedRoles,
  resolvePersistableProfileRole,
  resolvePostLoginRole,
  resolveSafeScreenForRole,
} from '../src/utils/roleAccess';
import type { Distributor, Shop } from '../src/types/opm';

const approvedShop: Partial<Shop> = {
  id: 'shop-1',
  ownerUid: 'ret-uid',
  verified: true,
  kycStatus: 'verified',
  inStock: true,
  accountStatus: 'active',
};

const pendingShop: Partial<Shop> = {
  id: 'shop-pending',
  ownerUid: 'ret-pending',
  verified: false,
  kycStatus: 'pending',
  inStock: true,
};

const rejectedShop: Partial<Shop> = {
  id: 'shop-rejected',
  ownerUid: 'ret-rejected',
  verified: false,
  kycStatus: 'rejected',
  inStock: true,
};

const approvedDistributor: Partial<Distributor> = {
  id: 'dist-1',
  ownerUid: 'dist-uid',
  verified: true,
  kycStatus: 'verified',
  active: true,
  accountStatus: 'active',
};

const pendingDistributor: Partial<Distributor> = {
  id: 'dist-pending',
  ownerUid: 'dist-pending',
  verified: false,
  kycStatus: 'pending',
  active: true,
};

// Scenario 1: Customer login -> Customer only
test('Scenario 1: Customer login receives Customer option only (no Retailer, Distributor, or Admin)', () => {
  const ctx = {
    isAuthorizedAdmin: false,
    storedAccountRole: 'customer' as const,
    hasExistingProfile: true,
    locationConfirmed: true,
  };
  assert.deepEqual(resolveAuthorizedRoles(ctx), ['customer']);
  assert.equal(canAccessRole('customer', ctx), true);
  assert.equal(canAccessRole('retailer', ctx), false);
  assert.equal(canAccessRole('distributor', ctx), false);
  assert.equal(canAccessRole('admin', ctx), false);

  const res = resolvePostLoginRole('customer', ctx);
  assert.equal(res.targetRole, 'customer');
  assert.equal(res.targetScreen, 'home');
  assert.equal(res.showRoleSelector, false);
  assert.deepEqual(res.authorizedRoles, ['customer']);
});

// Scenario 2: Approved Retailer login -> strictly locked to Retailer ONLY
test('Scenario 2: Approved Retailer login is strictly locked to Retailer only (no Customer, Distributor, or Admin)', () => {
  const ctx = {
    isAuthorizedAdmin: false,
    storedAccountRole: 'retailer' as const,
    ownedShop: approvedShop,
    hasExistingProfile: true,
  };
  assert.deepEqual(resolveAuthorizedRoles(ctx), ['retailer']);
  assert.equal(canAccessRole('retailer', ctx), true);
  assert.equal(canAccessRole('customer', ctx), false);
  assert.equal(canAccessRole('distributor', ctx), false);
  assert.equal(canAccessRole('admin', ctx), false);

  for (const portal of ['customer', 'retailer'] as const) {
    const res = resolvePostLoginRole(portal, ctx);
    assert.equal(res.showRoleSelector, false);
    assert.equal(res.targetRole, 'retailer');
    assert.equal(res.targetScreen, 'home');
    assert.deepEqual(res.authorizedRoles, ['retailer']);
  }
});

// Scenario 3: Approved Distributor login -> strictly locked to Distributor ONLY
test('Scenario 3: Approved Distributor login is strictly locked to Distributor only (no Customer, Retailer, or Admin)', () => {
  const ctx = {
    isAuthorizedAdmin: false,
    storedAccountRole: 'distributor' as const,
    ownedDistributor: approvedDistributor,
    hasExistingProfile: true,
  };
  assert.deepEqual(resolveAuthorizedRoles(ctx), ['distributor']);
  assert.equal(canAccessRole('distributor', ctx), true);
  assert.equal(canAccessRole('customer', ctx), false);
  assert.equal(canAccessRole('retailer', ctx), false);
  assert.equal(canAccessRole('admin', ctx), false);

  for (const portal of ['customer', 'distributor'] as const) {
    const res = resolvePostLoginRole(portal, ctx);
    assert.equal(res.showRoleSelector, false);
    assert.equal(res.targetRole, 'distributor');
    assert.equal(res.targetScreen, 'distributor-dashboard');
    assert.deepEqual(res.authorizedRoles, ['distributor']);
  }
});

// Scenario 4: Owner login -> Admin + Customer + Retailer + Distributor
test('Scenario 4: Verified Owner login receives Admin + Customer + Retailer + Distributor', () => {
  assert.equal(isVerifiedOwnerAdmin(OWNER_ADMIN_EMAIL, true), true);
  assert.equal(isVerifiedOwnerAdmin(OWNER_ADMIN_EMAIL.toUpperCase(), true), true);
  assert.equal(isVerifiedOwnerAdmin(OWNER_ADMIN_EMAIL, false), false);
  assert.equal(isVerifiedOwnerAdmin('other@example.com', true), false);

  for (const portal of ['customer', 'retailer', 'distributor', 'admin'] as const) {
    const res = resolvePostLoginRole(portal, {
      isAuthorizedAdmin: true,
      hasExistingProfile: true,
    });
    assert.equal(res.targetRole, 'admin');
    assert.equal(res.targetScreen, 'role-select');
    assert.equal(res.showRoleSelector, true);
    assert.deepEqual(res.authorizedRoles, ['admin', 'customer', 'retailer', 'distributor']);
  }
});

// Scenario 5: Pending Retailer -> NO Retailer dashboard
test('Scenario 5: Pending or rejected Retailer cannot access Retailer dashboard', () => {
  for (const shop of [pendingShop, rejectedShop]) {
    const ctx = {
      isAuthorizedAdmin: false,
      storedAccountRole: 'retailer' as const,
      ownedShop: shop,
      hasExistingProfile: true,
      locationConfirmed: true,
    };
    assert.deepEqual(resolveAuthorizedRoles(ctx), ['customer']);
    const loginRes = resolvePostLoginRole('retailer', ctx);
    assert.equal(loginRes.targetRole, 'customer');
    assert.equal(loginRes.showRoleSelector, false);
    assert.equal(loginRes.pendingApprovalPortal, 'retailer');
    assert.equal(isScreenAuthorizedForRole('add-material', 'retailer', ctx), false);

    const urlTarget = parseRequestedDashboardFromLocation({ pathname: '/retailer' });
    assert.ok(urlTarget);
    const urlEval = evaluateUrlAccess(urlTarget, ctx);
    assert.equal(urlEval.allowed, false);
    assert.equal(urlEval.deniedReason, 'pending_retailer');
  }
});

// Scenario 6: Pending Distributor -> NO Distributor dashboard
test('Scenario 6: Pending Distributor cannot access Distributor dashboard', () => {
  const ctx = {
    isAuthorizedAdmin: false,
    storedAccountRole: 'distributor' as const,
    ownedDistributor: pendingDistributor,
    hasExistingProfile: true,
    locationConfirmed: true,
  };
  assert.deepEqual(resolveAuthorizedRoles(ctx), ['customer']);
  const loginRes = resolvePostLoginRole('distributor', ctx);
  assert.equal(loginRes.targetRole, 'customer');
  assert.equal(loginRes.showRoleSelector, false);
  assert.equal(loginRes.pendingApprovalPortal, 'distributor');
  assert.equal(isScreenAuthorizedForRole('distributor-dashboard', 'distributor', ctx), false);

  const urlTarget = parseRequestedDashboardFromLocation({ pathname: '/distributor' });
  assert.ok(urlTarget);
  const urlEval = evaluateUrlAccess(urlTarget, ctx);
  assert.equal(urlEval.allowed, false);
  assert.equal(urlEval.deniedReason, 'pending_distributor');
});

// Scenario 7: Customer attempting to access Retailer URL -> Access Denied
test('Scenario 7: Customer attempting to access Retailer or Admin URLs gets Access Denied', () => {
  const custCtx = {
    isAuthorizedAdmin: false,
    storedAccountRole: 'customer' as const,
  };

  for (const loc of [
    { pathname: '/retailer' },
    { pathname: '/retailer-dashboard' },
    { search: '?mode=retailer' },
    { pathname: '/add-material' },
    { pathname: '/retailer-distributors' },
    { hash: '#/admin' },
  ]) {
    const target = parseRequestedDashboardFromLocation(loc);
    assert.ok(target, `Expected target for ${JSON.stringify(loc)}`);
    const evalRes = evaluateUrlAccess(target, custCtx);
    assert.equal(evalRes.allowed, false, `Expected Access Denied for ${JSON.stringify(loc)}`);
    assert.equal(evalRes.deniedReason, 'unauthorized');
  }

  // Selecting Retailer login without a shop sends them to Retailer registration (never promotes or dumps silently into Customer Dashboard).
  const resRet = resolvePostLoginRole('retailer', {
    ...custCtx,
    hasExistingProfile: true,
    locationConfirmed: true,
  });
  assert.equal(resRet.targetRole, 'customer');
  assert.equal(resRet.targetScreen, 'retailer-register');
  assert.equal(resRet.needsRegistrationPortal, 'retailer');
  assert.equal(resRet.showRoleSelector, false);

  const resDist = resolvePostLoginRole('distributor', {
    ...custCtx,
    hasExistingProfile: true,
    locationConfirmed: true,
  });
  assert.equal(resDist.targetRole, 'customer');
  assert.equal(resDist.targetScreen, 'distributor-register');
  assert.equal(resDist.needsRegistrationPortal, 'distributor');
  assert.equal(resDist.showRoleSelector, false);
});

// Scenario 8: Retailer attempting to access Distributor URL -> Access Denied
test('Scenario 8: Approved Retailer attempting to access Distributor URLs gets Access Denied', () => {
  const retCtx = {
    isAuthorizedAdmin: false,
    storedAccountRole: 'retailer' as const,
    ownedShop: approvedShop,
  };

  for (const loc of [
    { pathname: '/distributor' },
    { pathname: '/distributor-dashboard' },
    { pathname: '/distributor-catalog' },
    { pathname: '/distributor-orders' },
    { search: '?dashboard=distributor' },
  ]) {
    const target = parseRequestedDashboardFromLocation(loc);
    assert.ok(target, `Expected target for ${JSON.stringify(loc)}`);
    const evalRes = evaluateUrlAccess(target, retCtx);
    assert.equal(evalRes.allowed, false);
    assert.equal(evalRes.deniedReason, 'cross_role_retailer_only');
  }

  const adminTarget = parseRequestedDashboardFromLocation({ pathname: '/admin' });
  assert.ok(adminTarget);
  assert.equal(evaluateUrlAccess(adminTarget, retCtx).allowed, false);

  const retEscalation = resolvePostLoginRole('distributor', {
    ...retCtx,
    hasExistingProfile: true,
  });
  assert.equal(retEscalation.targetRole, 'retailer');
  assert.equal(retEscalation.deniedPortal, 'distributor');
  assert.deepEqual(retEscalation.authorizedRoles, ['retailer']);
});

// Scenario 9: Distributor attempting to access Retailer URL -> Access Denied
test('Scenario 9: Approved Distributor attempting to access Retailer URLs gets Access Denied', () => {
  const distCtx = {
    isAuthorizedAdmin: false,
    storedAccountRole: 'distributor' as const,
    ownedDistributor: approvedDistributor,
  };

  for (const loc of [
    { pathname: '/retailer' },
    { pathname: '/retailer-dashboard' },
    { pathname: '/add-material' },
    { pathname: '/retailer-distributors' },
    { hash: '#/retailer' },
  ]) {
    const target = parseRequestedDashboardFromLocation(loc);
    assert.ok(target, `Expected target for ${JSON.stringify(loc)}`);
    const evalRes = evaluateUrlAccess(target, distCtx);
    assert.equal(evalRes.allowed, false);
    assert.equal(evalRes.deniedReason, 'cross_role_distributor_only');
  }

  const adminTarget = parseRequestedDashboardFromLocation({ pathname: '/admin' });
  assert.ok(adminTarget);
  assert.equal(evaluateUrlAccess(adminTarget, distCtx).allowed, false);

  const distEscalation = resolvePostLoginRole('retailer', {
    ...distCtx,
    hasExistingProfile: true,
  });
  assert.equal(distEscalation.targetRole, 'distributor');
  assert.equal(distEscalation.deniedPortal, 'retailer');
  assert.deepEqual(distEscalation.authorizedRoles, ['distributor']);
});

test('Brand-new applicants clicking Retailer/Distributor login start with role customer and KYC screen', () => {
  const retNew = resolvePostLoginRole('retailer', {
    isAuthorizedAdmin: false,
    hasExistingProfile: false,
  });
  assert.equal(retNew.targetRole, 'customer');
  assert.equal(retNew.targetScreen, 'retailer-register');
  assert.equal(retNew.showRoleSelector, false);

  const distNew = resolvePostLoginRole('distributor', {
    isAuthorizedAdmin: false,
    hasExistingProfile: false,
  });
  assert.equal(distNew.targetRole, 'customer');
  assert.equal(distNew.targetScreen, 'distributor-register');
  assert.equal(distNew.showRoleSelector, false);
});

test('Profile saves in Customer Mode never downgrade Retailer or Distributor role', () => {
  assert.equal(resolvePersistableProfileRole('retailer', approvedShop, null), 'retailer');
  assert.equal(resolvePersistableProfileRole('distributor', null, approvedDistributor), 'distributor');
  assert.equal(resolvePersistableProfileRole('customer', null, null), 'customer');
});

test('Screen guards block unauthorized screens and sidebar restricts Switch Portal & Admin Console to Super Admin only', () => {
  const custCtx = { isAuthorizedAdmin: false, storedAccountRole: 'customer' as const };
  assert.equal(isScreenAuthorizedForRole('admin-dashboard', 'customer', custCtx), false);
  assert.equal(isScreenAuthorizedForRole('distributor-dashboard', 'customer', custCtx), false);
  assert.equal(isScreenAuthorizedForRole('add-material', 'customer', custCtx), false);
  assert.equal(isScreenAuthorizedForRole('role-select', 'customer', custCtx), false);
  assert.equal(resolveSafeScreenForRole('admin-dashboard', 'customer', custCtx), 'home');

  const retCtx = {
    isAuthorizedAdmin: false,
    storedAccountRole: 'retailer' as const,
    ownedShop: approvedShop,
  };
  assert.equal(isScreenAuthorizedForRole('role-select', 'retailer', retCtx), false);
  assert.equal(isScreenAuthorizedForRole('add-material', 'retailer', retCtx), true);
  assert.equal(isScreenAuthorizedForRole('distributor-dashboard', 'retailer', retCtx), false);
  assert.equal(resolveSafeScreenForRole('distributor-dashboard', 'retailer', retCtx), 'home');

  const distCtx = {
    isAuthorizedAdmin: false,
    storedAccountRole: 'distributor' as const,
    ownedDistributor: approvedDistributor,
  };
  assert.equal(isScreenAuthorizedForRole('role-select', 'distributor', distCtx), false);
  assert.equal(isScreenAuthorizedForRole('distributor-orders', 'distributor', distCtx), true);
  assert.equal(isScreenAuthorizedForRole('add-material', 'distributor', distCtx), false);
  assert.equal(
    resolveSafeScreenForRole('retailer-distributors', 'distributor', distCtx),
    'distributor-dashboard'
  );

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /\{isAuthorizedAdmin && authorizedRoles\.length > 1 && \(/);
  assert.match(appSrc, /\{role === 'admin' && isAuthorizedAdmin \? \(/);
  assert.match(appSrc, /if \(!isAuthorizedAdmin \|\| !canAccessRole\(targetRole, roleAuthContext\)\)/);
  assert.match(appSrc, /activeScreen === 'role-select' && authUser && isAuthorizedAdmin && authorizedRoles\.length > 1/);

  const adminCtx = { isAuthorizedAdmin: true, storedAccountRole: 'admin' as const };
  assert.equal(isScreenAuthorizedForRole('role-select', 'admin', adminCtx), true);
  assert.deepEqual(resolveAuthorizedRoles(adminCtx), ['admin', 'customer', 'retailer', 'distributor']);
});

test('Welcome screen shows owner-gated Admin Console portal without exposing owner email and Firestore rules block unapproved business actions', () => {
  const welcomeSrc = fs.readFileSync(path.resolve('src/components/WelcomeAndAuth.tsx'), 'utf8');
  assert.match(welcomeSrc, /if \(activePortal === 'admin'\)/);
  assert.match(welcomeSrc, /openPortal\('admin'\)/);
  assert.match(welcomeSrc, /defaultEmail=\{isAuthorizedAdmin \? adminEmail : ''\}/);
  assert.doesNotMatch(welcomeSrc, /`Google Sign-In as Admin \(\$\{adminEmail\}\)`/);

  const deniedSrc = fs.readFileSync(path.resolve('src/components/RoleAccessScreens.tsx'), 'utf8');
  assert.doesNotMatch(deniedSrc, /aadeshmourya65@gmail\.com/);

  const rulesSrc = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  assert.doesNotMatch(rulesSrc, /incoming\(\)\.role in \['customer', 'retailer', 'distributor'\]/);
  assert.match(rulesSrc, /existsAfter\(\/databases\/\$\(database\)\/documents\/shops\/\$\(incoming\(\)\.shopId\)\)/);
  assert.match(
    rulesSrc,
    /existsAfter\(\/databases\/\$\(database\)\/documents\/distributors\/\$\(incoming\(\)\.distributorId\)\)/
  );
  assert.match(rulesSrc, /kycStatus == 'verified'/);
  assert.match(rulesSrc, /kycStatus != 'rejected'/);
});
