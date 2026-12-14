import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

export type StaffRoleT = 'RESPONSABLE' | 'ADMIN';
export interface StaffPayload {
  sub: string;
  email: string;
  role: StaffRoleT;
  name: string;
  /** Présent uniquement sur les jetons parent (rejetés ici) */
  typ?: string;
}

export const ROLES_KEY = 'roles';
export const Roles = (...roles: StaffRoleT[]) => SetMetadata(ROLES_KEY, roles);

@Injectable()
export class JwtGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    const qToken = typeof req.query?.token === 'string' ? req.query.token.trim() : '';
    const token = header?.startsWith('Bearer ') ? header.slice(7) : qToken || null;
    if (!token) throw new UnauthorizedException();
    try {
      req.staff = await this.jwt.verifyAsync<StaffPayload>(token);
    } catch {
      throw new UnauthorizedException('Session expirée');
    }
    // Un jeton parent n'ouvre jamais l'espace personnel
    if (req.staff.typ === 'parent' || !req.staff.role) {
      throw new UnauthorizedException('Session expirée');
    }
    const roles = this.reflector.getAllAndOverride<StaffRoleT[]>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (roles && !roles.includes(req.staff.role)) {
      throw new ForbiddenException('Accès non autorisé pour ce rôle');
    }
    return true;
  }
}
