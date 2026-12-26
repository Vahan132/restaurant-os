/**
 * FEATURES-1 — the switchable product features.
 *
 * Codes match the plan `enabledModules` codes (prisma/seed/data/plans.ts). A plan
 * lists the codes it includes; a super admin can force any code on/off for one
 * organization (Organization.featureOverrides). Only the codes below are
 * enforced — the API refuses their endpoints with 403 FEATURE_DISABLED and the
 * apps hide their screens. CORE features are never switchable.
 */
export const FEATURE_CODES = [
  'KDS',
  'QR_MENU',
  'RESERVATIONS',
  'ROOMS',
  'FISCAL_HDM',
  'ONLINE_PAYMENTS',
  'EDGE_HUB',
  'INVENTORY',
  'EXPENSES',
  'SALES_IMPORT',
  'AUDIT_LOG',
  'CUSTOM_ROLES',
  'CONSUMER_APP',
  'AI_ASSISTANT',
  'POS_SERVED',
] as const;

export type FeatureCode = (typeof FEATURE_CODES)[number];

/** Apps a function can belong to (APPFN-1). */
export const FEATURE_APPS = ['POS', 'ADMIN', 'KDS', 'QR_MENU', 'STAFF_APP', 'GUEST_APP'] as const;
export type FeatureApp = (typeof FEATURE_APPS)[number];

export interface FeatureDefinition {
  code: FeatureCode;
  name: string;
  description: string;
  group: 'Operations' | 'Guests' | 'Finance' | 'Back office' | 'App functions';
  /**
   * APPFN-1: set for a function of ONE app (a button or step inside it, not a
   * whole module). Platform Admin lists these per app. They are not part of a
   * plan: on unless a super admin switches them off for the account.
   */
  app?: FeatureApp;
}

export const FEATURE_CATALOG: readonly FeatureDefinition[] = [
  {
    code: 'KDS',
    name: 'Kitchen display',
    description: 'Kitchen/bar ticket screens (web KDS and the staff app kitchen mode).',
    group: 'Operations',
  },
  {
    code: 'ROOMS',
    name: 'Rooms by the hour',
    description: 'Rooms rented per hour with a timer (game hubs, karaoke, VIP rooms).',
    group: 'Operations',
  },
  {
    code: 'EDGE_HUB',
    name: 'Local hub',
    description: 'Offline hub in the restaurant (pairing and hub management).',
    group: 'Operations',
  },
  {
    code: 'QR_MENU',
    name: 'QR menu & guest orders',
    description: 'Table QR menu, guest orders/requests from the table.',
    group: 'Guests',
  },
  {
    code: 'RESERVATIONS',
    name: 'Reservations',
    description: 'Bookings, host screen, online booking and the missed-calls app.',
    group: 'Guests',
  },
  {
    code: 'CONSUMER_APP',
    name: 'Guest app listing',
    description: 'Restaurant shown and bookable in the ArtRestOS guest app.',
    group: 'Guests',
  },
  {
    code: 'FISCAL_HDM',
    name: 'Fiscal receipts (HDM)',
    description: 'HDM / e-HDM fiscal receipts, X/Z reports and fiscal settings.',
    group: 'Finance',
  },
  {
    code: 'ONLINE_PAYMENTS',
    name: 'Online payments',
    description: 'Card payment gateway settings and online prepayment.',
    group: 'Finance',
  },
  {
    code: 'EXPENSES',
    name: 'Expenses',
    description: 'Expense tracking and expense categories.',
    group: 'Finance',
  },
  {
    code: 'INVENTORY',
    name: 'Inventory & recipes',
    description: 'Stock, recipes, goods receipts, transfers, production, inventory reports.',
    group: 'Back office',
  },
  {
    code: 'SALES_IMPORT',
    name: 'Sales import',
    description: 'Import sales history from other systems (e.g. iiko).',
    group: 'Back office',
  },
  {
    code: 'AUDIT_LOG',
    name: 'Audit log',
    description: 'History of sensitive actions.',
    group: 'Back office',
  },
  {
    code: 'AI_ASSISTANT',
    name: 'AI assistant',
    description:
      'Chat in the admin that answers questions and, after a confirm, makes changes as the signed-in user. Uses the platform AI key.',
    group: 'Back office',
  },
  {
    code: 'CUSTOM_ROLES',
    name: 'Custom roles',
    description: 'Create and edit staff roles (otherwise the default roles only).',
    group: 'Back office',
  },
  {
    code: 'POS_SERVED',
    name: 'Mark items served',
    description:
      'Waiters mark each dish as served on the POS order screen. Off: the Served button is hidden and dishes stay as the kitchen left them.',
    group: 'App functions',
    app: 'POS',
  },
];

/** APPFN-1 — per-app functions: plan-independent, on by default. */
export const APP_FUNCTION_CODES: readonly FeatureCode[] = FEATURE_CATALOG.filter(
  (f) => f.app !== undefined,
).map((f) => f.code);

export function isAppFunction(code: string): boolean {
  return (APP_FUNCTION_CODES as readonly string[]).includes(code);
}

/**
 * AI-2 — opt-in features: never on "by default". Only a plan that lists them or
 * a super-admin override turns them on (they spend the platform's money).
 */
export const OPT_IN_FEATURES: readonly FeatureCode[] = ['AI_ASSISTANT'];

/** What an account without a plan or a stored list gets: all but the opt-in ones. */
export const DEFAULT_ON_FEATURES: readonly FeatureCode[] = FEATURE_CODES.filter(
  (c) => !OPT_IN_FEATURES.includes(c),
);

/** Always on, not switchable. Reported to clients alongside the enabled codes. */
export const CORE_FEATURES = [
  'POS',
  'ORDERS',
  'TABLES',
  'MENU',
  'PAYMENTS',
  'STAFF',
  'STAFF_PIN',
] as const;

/**
 * BIZTYPE-1 — kinds of business. The type only switches OFF features that kind
 * of place doesn't need by default (defaults, not limits): the plan still caps
 * everything and a super-admin override still wins. MIXED keeps everything.
 */
export const BUSINESS_TYPES = ['RESTAURANT', 'BAR', 'ENTERTAINMENT', 'MIXED'] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const BUSINESS_TYPE_DEFAULT_OFF: Readonly<Record<BusinessType, readonly FeatureCode[]>> = {
  RESTAURANT: ['ROOMS'],
  BAR: ['ROOMS'],
  ENTERTAINMENT: [],
  MIXED: [],
};

export function isBusinessType(v: unknown): v is BusinessType {
  return typeof v === 'string' && (BUSINESS_TYPES as readonly string[]).includes(v);
}

export function isFeatureCode(v: string): v is FeatureCode {
  return (FEATURE_CODES as readonly string[]).includes(v);
}

/**
 * Effective codes: an override wins; otherwise the plan must include it and the
 * business type must not switch it off by default.
 */
export function resolveFeatures(
  planModules: readonly string[] | null,
  overrides: Readonly<Record<string, boolean>>,
  businessType: BusinessType = 'MIXED',
): FeatureCode[] {
  const typeOff = BUSINESS_TYPE_DEFAULT_OFF[businessType] ?? [];
  return FEATURE_CODES.filter((code) => {
    const o = overrides[code];
    if (typeof o === 'boolean') return o;
    // APPFN-1: a per-app function is not sold by plan — on unless forced off.
    if (isAppFunction(code)) return true;
    if (typeOff.includes(code)) return false;
    // No subscription/plan → everything on (legacy and internal accounts),
    // except the opt-in features, which need a plan or an override.
    if (planModules === null) return !OPT_IN_FEATURES.includes(code);
    return planModules.includes(code);
  });
}

/** Defensive parse of the Organization.featureOverrides JSON. */
export function parseOverrides(raw: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (isFeatureCode(k) && typeof v === 'boolean') out[k] = v;
    }
  }
  return out;
}

/** Defensive parse of a JSON string array (Plan.features.enabledModules, enabledFeatures). */
export function parseCodeList(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.filter((x): x is string => typeof x === 'string');
}
