import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EdgeConfigService } from '../edge/edge-config.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import {
  CORE_FEATURES,
  FEATURE_CODES,
  FeatureCode,
  parseCodeList,
  parseOverrides,
  resolveFeatures,
} from './feature-catalog';
import { FeatureDisabled } from './feature-disabled.error';

const TTL_MS = 30_000;

export interface OrganizationFeatureState {
  /** Plan's enabledModules (null = no subscription/plan). */
  planModules: string[] | null;
  planName: string | null;
  overrides: Record<string, boolean>;
  effective: FeatureCode[];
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
  private readonly cache = new Map<string, { codes: Set<string>; at: number }>();
  private readonly restaurantOrg = new Map<string, string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly edge: EdgeConfigService,
  ) {}

  /** Enabled codes (switchable ones that are on + the core ones). */
  async enabled(organizationId: string): Promise<Set<string>> {
    const hit = this.cache.get(organizationId);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.codes;

    let list: string[];
    if (this.edge.isEdge) {
      const org = await this.prisma.organization.findUnique({
        where: { id: organizationId },
        select: { enabledFeatures: true },
      });
      list = parseCodeList(org?.enabledFeatures) ?? [...FEATURE_CODES];
    } else {
      list = await this.recompute(organizationId);
    }
    const codes = new Set<string>([...CORE_FEATURES, ...list]);
    this.cache.set(organizationId, { codes, at: Date.now() });
    return codes;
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
        subscription: { select: { plan: { select: { name: true, features: true } } } },
      },
    });
    if (!org) return null;
    const plan = org.subscription?.plan ?? null;
    const planModules = plan
      ? (parseCodeList((plan.features as Record<string, unknown> | null)?.enabledModules) ?? [])
      : null;
    const overrides = parseOverrides(org.featureOverrides);
    return {
      planModules,
      planName: plan?.name ?? null,
      overrides,
      effective: resolveFeatures(planModules, overrides),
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
    if (!org) return [...FEATURE_CODES];
    const st = await this.state(organizationId);
    const effective = st?.effective ?? [...FEATURE_CODES];
    const stored = parseCodeList(org.enabledFeatures);
    const same =
      stored !== null &&
      stored.length === effective.length &&
      effective.every((c) => stored.includes(c));
    if (!same) {
      try {
        await this.prisma.organization.update({
          where: { id: organizationId },
          data: { enabledFeatures: effective as unknown as Prisma.InputJsonValue },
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
