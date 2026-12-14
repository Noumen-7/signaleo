import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../common/prisma.service';

export interface ParentPayload {
  sub: string;
  typ: 'parent';
  pseudonym: string;
}

export interface ParentContext {
  id: string;
  pseudonym: string;
}

export type ParentRequest = { parent?: ParentContext };

/** Compte parent utilisable : actif, et accès non expiré (fin d'année scolaire). */
export function parentUsable(p: { active: boolean; accessUntil: Date }): boolean {
  return p.active && p.accessUntil.getTime() > Date.now();
}

async function resolveParent(
  jwt: JwtService,
  prisma: PrismaService,
  token: string,
): Promise<ParentContext> {
  let payload: ParentPayload;
  try {
    payload = await jwt.verifyAsync<ParentPayload>(token);
  } catch {
    throw new UnauthorizedException('Session parent expirée');
  }
  // Un jeton personnel (staff) n'ouvre jamais l'espace parent
  if (payload.typ !== 'parent') throw new UnauthorizedException('Session parent invalide');

  const parent = await prisma.parentUser.findUnique({
    where: { id: payload.sub },
    select: { id: true, pseudonym: true, active: true, accessUntil: true },
  });
  if (!parent || !parentUsable(parent)) {
    throw new UnauthorizedException('Compte parent désactivé ou expiré');
  }
  return { id: parent.id, pseudonym: parent.pseudonym };
}

/** Exige une session parent valide. */
@Injectable()
export class ParentGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const token = extractParentToken(req);
    if (!token) throw new UnauthorizedException();
    req.parent = await resolveParent(this.jwt, this.prisma, token);
    return true;
  }
}

/** Bearer header, ou `?token=` (nécessaire pour EventSource / SSE). */
function extractParentToken(req: { headers: Record<string, unknown>; query?: Record<string, unknown> }): string | null {
  const header = req.headers['authorization'];
  if (typeof header === 'string' && header.startsWith('Bearer ')) return header.slice(7);
  const q = req.query?.token;
  if (typeof q === 'string' && q.trim()) return q.trim();
  return null;
}

/**
 * Session parent facultative : sans en-tête → requête anonyme (élève).
 * Avec en-tête → doit être valide (sinon 401), jamais de rétrogradation silencieuse.
 */
@Injectable()
export class OptionalParentGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'] as string | undefined;
    if (!header) return true;
    if (!header.startsWith('Bearer ')) throw new UnauthorizedException();
    req.parent = await resolveParent(this.jwt, this.prisma, header.slice(7));
    return true;
  }
}
