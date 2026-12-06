/**
 * TEAM-1 — what a platform admin may do, per Platform Admin section. Pure
 * domain code (no framework imports).
 *
 * A permission is "<section>.view" or "<section>.manage"; manage implies view.
 * SUPER_ADMIN has every permission and is the only role that can manage the
 * team itself, so nobody can grant themselves more than they were given.
 */

export type PlatformAction = 'view' | 'manage';

export interface PlatformSectionDef {
  id: string;
  label: string;
  description: string;
  actions: PlatformAction[];
}

export const PLATFORM_SECTIONS: readonly PlatformSectionDef[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Platform totals and recent activity.',
    actions: ['view'],
  },
  {
    id: 'organizations',
    label: 'Organizations & billing',
    description:
      'Organizations, restaurants, subscriptions and payments. Manage: create, approve, suspend, change plans, features, fiscal (HDM) settings.',
    actions: ['view', 'manage'],
  },
  {
    id: 'plans',
    label: 'Plans',
    description: 'Subscription plans and prices. Manage: create, edit, deactivate.',
    actions: ['view', 'manage'],
  },
  {
    id: 'users',
    label: 'Users',
    description: 'Staff accounts of every restaurant (read-only list).',
    actions: ['view'],
  },
  {
    id: 'monitoring',
    label: 'Monitoring',
    description:
      'Activity and error log of the API and every app: user actions, failed requests, crashes, with the steps that led to them. Read-only.',
    actions: ['view'],
  },
  {
    id: 'attributes',
    label: 'Attributes',
    description: 'Consumer-app filter tags. Manage: add, edit, delete.',
    actions: ['view', 'manage'],
  },
  {
    id: 'catalog',
    label: 'Catalog',
    description: 'Shared product catalog. Manage: add, edit, import.',
    actions: ['view', 'manage'],
  },
  {
    id: 'content',
    label: 'Content',
    description: 'Website text in every language. Manage: edit and translate with Gemini.',
    actions: ['view', 'manage'],
  },
  {
    id: 'ai',
    label: 'AI & translation settings',
    description: 'Gemini connection. Manage: change the API key and model.',
    actions: ['view', 'manage'],
  },
  {
    id: 'mailbox',
    label: 'Mailbox',
    description: 'Inbox and sent mail (via Resend). Manage: send, reply and change mailbox settings.',
    actions: ['view', 'manage'],
  },
  {
    id: 'email',
    label: 'Email settings',
    description: 'Outbound email (Resend). Manage: change the key and sender addresses.',
    actions: ['view', 'manage'],
  },
];

export const ALL_PLATFORM_PERMISSIONS: readonly string[] = PLATFORM_SECTIONS.flatMap((s) =>
  s.actions.map((a) => `${s.id}.${a}`),
);

const KNOWN = new Set(ALL_PLATFORM_PERMISSIONS);

/** Keeps only known permissions, deduplicated and in catalog order. */
export function normalizePermissions(input: readonly string[]): string[] {
  const wanted = new Set(input.filter((p) => KNOWN.has(p)));
  // "manage" implies "view": store the view permission too so lists read clearly.
  for (const p of [...wanted]) {
    if (p.endsWith('.manage')) {
      const view = p.replace(/\.manage$/, '.view');
      if (KNOWN.has(view)) wanted.add(view);
    }
  }
  return ALL_PLATFORM_PERMISSIONS.filter((p) => wanted.has(p));
}

export function unknownPermissions(input: readonly string[]): string[] {
  return input.filter((p) => !KNOWN.has(p));
}

/** True when `granted` satisfies `required` ("x.manage" satisfies "x.view"). */
export function grants(granted: readonly string[], required: string): boolean {
  if (granted.includes(required)) return true;
  if (required.endsWith('.view')) return granted.includes(required.replace(/\.view$/, '.manage'));
  return false;
}
