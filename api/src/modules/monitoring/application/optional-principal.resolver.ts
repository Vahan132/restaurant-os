import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { CONSUMER_TOKEN_SERVICE } from '../../consumer-identity/application/ports/consumer-token.service';
import { RESTAURANT_KEY_PROVIDER } from '../../identity/application/ports/restaurant-key.provider';
import { TOKEN_SERVICE } from '../../identity/application/ports/token.service';
import { PLATFORM_TOKEN_SERVICE } from '../../platform/application/ports/platform-token.service';
import { MonitorActorType } from './monitor-event';

export interface ResolvedPrincipal {
  actorType: MonitorActorType;
  actorId: string | null;
  organizationId: string | null;
  restaurantId: string | null;
  branchId: string | null;
}

const ANONYMOUS: ResolvedPrincipal = {
  actorType: 'ANONYMOUS',
  actorId: null,
  organizationId: null,
  restaurantId: null,
  branchId: null,
};

interface Verifier<T> {
  verifyAccessToken(token: string, key?: string): T;
}

/**
 * MONITOR-1 — the client-event intake is public (an app must be able to report
 * a crash on its login screen). When the report carries a bearer token we still
 * VERIFY it (never trust ids in the body) to attribute the report to the staff
 * member, platform admin or consumer. Token services are looked up lazily and
 * non-strictly: platform/consumer modules do not exist on an edge hub.
 */
@Injectable()
export class OptionalPrincipalResolver {
  constructor(private readonly moduleRef: ModuleRef) {}

  async resolve(authorization: string | undefined): Promise<ResolvedPrincipal> {
    const token = bearer(authorization);
    if (!token) return ANONYMOUS;

    const staff = await this.tryStaff(token);
    if (staff) return staff;

    const platform = this.tryVerify<{ sub?: string; scope?: string }>(
      PLATFORM_TOKEN_SERVICE,
      token,
    );
    if (platform?.sub && platform.scope === 'platform') {
      return { ...ANONYMOUS, actorType: 'PLATFORM', actorId: platform.sub };
    }

    const consumer = this.tryVerify<{ sub?: string }>(CONSUMER_TOKEN_SERVICE, token);
    if (consumer?.sub) return { ...ANONYMOUS, actorType: 'CONSUMER', actorId: consumer.sub };

    return ANONYMOUS;
  }

  private async tryStaff(token: string): Promise<ResolvedPrincipal | null> {
    try {
      const tokens = this.get<{
        decodeRestaurantId(t: string): string | null;
        verifyAccessToken(
          t: string,
          key: string,
        ): {
          sub: string;
          organizationId: string;
          restaurantId: string | null;
          branchId: string | null;
        };
      }>(TOKEN_SERVICE);
      const keys = this.get<{ getSigningKey(id: string | null): Promise<string | null> }>(
        RESTAURANT_KEY_PROVIDER,
      );
      if (!tokens || !keys) return null;
      const key = await keys.getSigningKey(tokens.decodeRestaurantId(token));
      if (!key) return null;
      const p = tokens.verifyAccessToken(token, key);
      return {
        actorType: 'STAFF',
        actorId: p.sub,
        organizationId: p.organizationId ?? null,
        restaurantId: p.restaurantId ?? null,
        branchId: p.branchId ?? null,
      };
    } catch {
      return null;
    }
  }

  private tryVerify<T>(token: symbol, jwt: string): T | null {
    try {
      const svc = this.get<Verifier<T>>(token);
      return svc ? svc.verifyAccessToken(jwt) : null;
    } catch {
      return null;
    }
  }

  private get<T>(token: symbol): T | null {
    try {
      return this.moduleRef.get<T>(token, { strict: false });
    } catch {
      return null;
    }
  }
}

function bearer(header: string | undefined): string | null {
  if (!header) return null;
  const [scheme, value] = header.split(' ');
  return scheme === 'Bearer' && value ? value : null;
}
