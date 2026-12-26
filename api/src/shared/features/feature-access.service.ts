import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EdgeConfigService } from '../edge/edge-config.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import {
  APP_FUNCTION_CODES,
  BusinessType,
  CORE_FEATURES,
  DEFAULT_ON_FEATURES,
  FEATURE_CODES,
  FeatureCode,
  isBusinessType,
  parseCodeList,
  parseOverrides,
  resolveFeatures,
} from './feature-catalog';
import { FeatureDisabled } from './feature-disabled.error';

const TTL_MS = 30_000;

/**
 * APPFN-1 — Organization.enabledFeatures as stored (and synced to hubs): the
 * enabled codes plus "-CODE" for every per-app function that is switched off.
 * A hub whose synced list predates a function (neither form present) therefore
 * keeps it ON, as before the function became switchable.
 */
function toStored(effective: readonly string[]): string[] {
  const off = APP_FUNCTION_CODES.filter((c) => !effective.includes(c)).map((c) => `-${c}`);
  return [...effective, ...off];
}

function fromStored(stored: readonly string[]): string[] {
  const list = stored.filter((c) => !c.startsWith('-'));
  for (const code of APP_FUNCTION_CODES) {
    if (!list.includes(code) && !stored.includes(`-${code}`)) list.push(code);
  }
  return list;
}

export interface OrganizationFeatureState {
  /** Plan's enabledModules (null = no subscription/plan). */
  planModules: string[] | null;
  planName: string | null;
  overrides: Record<string, boolean>;
  businessType: BusinessType;
  effective: FeatureCode[];
}

/** What the apps need: enabled codes + the business type (wording, home layout). */
export interface FeatureProfile {
  codes: Set<string>;
  businessType: BusinessType;
}

/**
 * FEATURES-1 — answers "is feature X on for this organization?".
 *
 * CLOUD: effective = plan enabledModules + Organization.featureOverrides,
 * cached 30 s per org and written to Organization.enabledFeatures whenever it
 * changes (that row syncs to EDGE hubs with the config snapshot).
 * EDGE: reads the synced Organization.enabledFeatures; never computed yet → all on.
 */
@Injectable()
export class FeatureAccessService {
  private readonly logger = new Logger(FeatureAccessService.name);
  private readonly cache = new Map<string, FeatureProfile & { at: number }>();
  private readonly restaurantOrg = new Map<string, string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly edge: EdgeConfigService,
  ) {}

  /** Enabled codes (switchable ones that are on + the core ones). */
  async enabled(organizationId: string): Promise<Set<string>> {
    return (await this.profile(organizationId)).codes;
  }

  /** Enabled codes + business type (cached 30 s). */
  async profile(organizationId: string): Promise<FeatureProfile> {
    const hit = this.cache.get(organizationId);
    if (hit && Date.now() - hit.at < TTL_MS) return hit;

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { enabledFeatures: true, businessType: true },
    });
    const businessType: BusinessType = isBusinessType(org?.businessType)
      ? org!.businessType
      : 'RESTAURANT';
    let list: string[];
    if (this.edge.isEdge) {
      const stored = parseCodeList(org?.enabledFeatures);
      list = stored ? fromStored(stored) : [...DEFAULT_ON_FEATURES];
    } else {
      list = await this.recompute(organizationId);
    }
    const profile = { codes: new Set<string>([...CORE_FEATURES, ...list]), businessType };
    this.cache.set(organizationId, { ...profile, at: Date.now() });
    return profile;
  }

  async isEnabled(organizationId: string, feature: FeatureCode): Promise<boolean> {
    return (await this.enabled(organizationId)).has(feature);
  }

  async assertEnabled(organizationId: string, ...features: FeatureCode[]): Promise<void> {
    const codes = await this.enabled(organizationId);
    const off = features.find((f) => !codes.has(f));
    if (off) throw FeatureDisabled(off);
  }

  /** For public routes that only know the restaurant (QR menu, online booking). */
  async isEnabledForRestaurant(restaurantId: string, feature: FeatureCode): Promise<boolean> {
    const orgId = await this.organizationOf(restaurantId);
    return orgId === null ? true : this.isEnabled(orgId, feature);
  }

  async assertEnabledForRestaurant(
    restaurantId: string,
    ...features: FeatureCode[]
  ): Promise<void> {
    const orgId = await this.organizationOf(restaurantId);
    if (orgId !== null) await this.assertEnabled(orgId, ...features);
  }

  /** Full picture for Platform Admin. CLOUD only. */
  async state(organizationId: string): Promise<OrganizationFeatureState | null> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        featureOverrides: true,
        businessType: true,
        subscription: { select: { plan: { select: { name: true, features: true } } } },
      },
    });
    if (!org) return null;
    const plan = org.subscription?.plan ?? null;
    const planModules = plan
      ? (parseCodeList((plan.features as Record<string, unknown> | null)?.enabledModules) ?? [])
      : null;
    const overrides = parseOverrides(org.featureOverrides);
    const businessType: BusinessType = isBusinessType(org.businessType)
      ? org.businessType
      : 'RESTAURANT';
    return {
      planModules,
      planName: plan?.name ?? null,
      overrides,
      businessType,
      effective: resolveFeatures(planModules, overrides, businessType),
    };
  }

  /**
   * Recompute + persist Organization.enabledFeatures (only written when it
   * changed, so the org row — and the hub snapshot — isn't touched needlessly).
   */
  async recompute(organizationId: string): Promise<FeatureCode[]> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { enabledFeatures: true },
    });
    if (!org) return [...DEFAULT_ON_FEATURES];
    const st = await this.state(organizationId);
    const effective = st?.effective ?? [...DEFAULT_ON_FEATURES];
    const stored = parseCodeList(org.enabledFeatures);
    const next = toStored(effective);
    const same =
      stored !== null && stored.length === next.length && next.every((c) => stored.includes(c));
    if (!same) {
      try {
        await this.prisma.organization.update({
          where: { id: organizationId },
          data: { enabledFeatures: next as unknown as Prisma.InputJsonValue },
        });
      } catch (e) {
        this.logger.warn(`could not persist enabledFeatures for ${organizationId}: ${String(e)}`);
      }
    }
    this.invalidate(organizationId);
    return effective;
  }

  /** After a plan's modules change: refresh every organization on it. */
  async recomputeForPlan(planId: string): Promise<void> {
    const subs = await this.prisma.subscription.findMany({
      where: { planId },
      select: { organizationId: true },
    });
    for (const s of subs) await this.recompute(s.organizationId);
  }

  /** Super admin: set (true/false) or clear (null) overrides, then recompute. */
  async setOverrides(
    organizationId: string,
    changes: Record<string, boolean | null>,
  ): Promise<OrganizationFeatureState | null> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { featureOverrides: true },
    });
    if (!org) return null;
    const next = parseOverrides(org.featureOverrides);
    for (const [code, v] of Object.entries(changes)) {
      if (!(FEATURE_CODES as readonly string[]).includes(code)) continue;
      if (v === null) delete next[code];
      else next[code] = v;
    }
    await this.prisma.organization.update({
      where: { id: organizationId },
      data: { featureOverrides: next as Prisma.InputJsonValue },
    });
    await this.recompute(organizationId);
    return this.state(organizationId);
  }

  /** BIZTYPE-1: change the kind of business (owner settings / Platform Admin). CLOUD only. */
  async setBusinessType(
    organizationId: string,
    businessType: BusinessType,
  ): Promise<OrganizationFeatureState | null> {
    const updated = await this.prisma.organization.updateMany({
      where: { id: organizationId },
      data: { businessType },
    });
    if (updated.count === 0) return null;
    await this.recompute(organizationId);
    return this.state(organizationId);
  }

  invalidate(organizationId: string): void {
    this.cache.delete(organizationId);
  }

  private async organizationOf(restaurantId: string): Promise<string | null> {
    const cached = this.restaurantOrg.get(restaurantId);
    if (cached) return cached;
    const r = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { organizationId: true },
    });
    if (!r) return null;
    this.restaurantOrg.set(restaurantId, r.organizationId);
    return r.organizationId;
  }
}
