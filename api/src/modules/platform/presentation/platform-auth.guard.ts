import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import {
  PLATFORM_TOKEN_SERVICE,
  PlatformAccessTokenPayload,
  PlatformTokenService,
} from '../application/ports/platform-token.service';
import { PlatformPrincipalService } from '../application/services/platform-principal.service';
import { PLATFORM_SECTIONS } from '../domain/platform-permissions';
import {
  PLATFORM_ACCESS_KEY,
  PlatformAccessSpec,
  requiredPermissions,
} from './platform-access.decorator';

/**
 * Protects ALL /platform/* routes. Validates the platform access token
 * (verified with PLATFORM_JWT_ACCESS_SECRET, scope must be "platform") and sets
 * request.platformUser. A tenant token fails here (different secret + scope).
 *
 * TEAM-1: then loads the admin (briefly cached) and enforces the route's
 * @PlatformSection / @PlatformAnyOf / @PlatformAuthenticated metadata:
 *  - blocked or removed accounts are rejected at once (401 → client signs out);
 *  - a pending forced password change only allows @PlatformAuthenticated routes;
 *  - SUPER_ADMIN passes everything; routes without metadata are SUPER_ADMIN-only.
 *
 * Platform routes are also marked @Public() so the GLOBAL tenant guards skip
 * them — they are protected SOLELY by this guard.
 */
@Injectable()
export class PlatformAuthGuard implements CanActivate {
  constructor(
    @Inject(PLATFORM_TOKEN_SERVICE) private readonly tokens: PlatformTokenService,
    private readonly reflector: Reflector,
    private readonly principals: PlatformPrincipalService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractBearer(request);
    if (!token) {
      throw new UnauthorizedException({
        code: 'PLATFORM_UNAUTHENTICATED',
        message: 'Missing or malformed Authorization header.',
      });
    }
    let payload: PlatformAccessTokenPayload;
    try {
      payload = this.tokens.verifyAccessToken(token);
      if (payload.scope !== 'platform') {
        throw new Error('wrong scope');
      }
    } catch {
      throw new UnauthorizedException({
        code: 'PLATFORM_INVALID_TOKEN',
        message: 'Platform access token is invalid or expired.',
      });
    }

    const user = await this.principals.load(payload.sub);
    if (!user || !user.isActive()) {
      throw new UnauthorizedException({
        code: 'PLATFORM_ACCOUNT_INACTIVE',
        message: 'This platform account is blocked or was removed.',
      });
    }
    // Keep the token's role claim in step with the live account.
    request.platformUser = { ...payload, role: user.role };

    const spec = this.reflector.getAllAndOverride<PlatformAccessSpec | undefined>(
      PLATFORM_ACCESS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (spec?.kind === 'authenticated') return true;

    if (user.mustChangePassword) {
      throw new ForbiddenException({
        code: 'PLATFORM_PASSWORD_CHANGE_REQUIRED',
        message: 'Set a new password before continuing.',
      });
    }
    if (user.isSuperAdmin()) return true;

    const required = requiredPermissions(spec, request.method);
    if (required && (required.length === 0 || required.some((p) => user.can(p)))) return true;

    throw new ForbiddenException({
      code: 'PLATFORM_FORBIDDEN',
      message: required
        ? `You don't have access to ${describe(required)}. Ask a super admin to grant it.`
        : 'Only a super admin can do this.',
      details: { required: required ?? ['SUPER_ADMIN'] },
    });
  }

  private extractBearer(request: Request): string | null {
    const header = request.headers.authorization;
    if (!header) {
      return null;
    }
    const [scheme, value] = header.split(' ');
    return scheme === 'Bearer' && value ? value : null;
  }
}

function describe(permissions: string[]): string {
  const p = permissions[0] ?? '';
  const [section, action] = p.split('.');
  const label = PLATFORM_SECTIONS.find((s) => s.id === section)?.label ?? section;
  return `${action === 'manage' ? 'change' : 'view'} ${label}`;
}
