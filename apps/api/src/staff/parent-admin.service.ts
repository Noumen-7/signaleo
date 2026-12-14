import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { CryptoService } from '../common/crypto.service';
import { AuditService } from '../common/audit.service';
import { StaffService } from './staff.service';
import { CreateInviteDto } from './staff.dto';

const MAX_VALIDITY_MS = 2 * 366 * 24 * 3600 * 1000;

/**
 * Fin d'année scolaire : 31 août (dès juillet on vise la rentrée suivante).
 * Midi UTC : la date affichée reste « 31/08 » quel que soit le fuseau horaire.
 */
export function schoolYearEnd(now = new Date()): Date {
  const year = now.getUTCMonth() >= 6 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
  return new Date(Date.UTC(year, 7, 31, 12, 0, 0));
}

type InviteState = 'available' | 'used' | 'revoked' | 'expired';

@Injectable()
export class ParentAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly staff: StaffService,
  ) {}

  private inviteState(i: { usedAt: Date | null; revokedAt: Date | null; expiresAt: Date }): InviteState {
    if (i.revokedAt) return 'revoked';
    if (i.usedAt) return 'used';
    if (i.expiresAt.getTime() <= Date.now()) return 'expired';
    return 'available';
  }

  async listInvites() {
    const invites = await this.prisma.parentInvite.findMany({
      orderBy: { createdAt: 'desc' },
      include: { parent: { select: { pseudonym: true } } },
    });
    return invites.map((i) => ({
      id: i.id,
      label: i.label,
      expiresAt: i.expiresAt,
      createdAt: i.createdAt,
      usedAt: i.usedAt,
      revokedAt: i.revokedAt,
      state: this.inviteState(i),
      parentPseudonym: i.parent?.pseudonym ?? null,
    }));
  }

  /** Le code en clair n'est renvoyé qu'une seule fois : seul son hash est conservé. */
  async createInvite(dto: CreateInviteDto, adminId: string) {
    await this.staff.assertAdminPassword(adminId, dto.adminPassword);

    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : schoolYearEnd();
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('La date de fin de validité doit être dans le futur');
    }
    if (expiresAt.getTime() - Date.now() > MAX_VALIDITY_MS) {
      throw new BadRequestException('Validité maximale : 2 ans');
    }

    for (let i = 0; i < 5; i++) {
      const code = this.crypto.generateInviteCode();
      try {
        const invite = await this.prisma.parentInvite.create({
          data: {
            codeHash: this.crypto.hashInviteCode(code),
            label: dto.label?.trim() || null,
            expiresAt,
            createdById: adminId,
          },
        });
        await this.audit.log('PARENT_INVITE_CREATE', {
          staffId: adminId,
          details: `Invitation ${invite.id}${invite.label ? ` (${invite.label})` : ''} valable jusqu’au ${expiresAt.toISOString().slice(0, 10)}`,
        });
        return { id: invite.id, code, label: invite.label, expiresAt: invite.expiresAt };
      } catch (e: any) {
        if (e?.code !== 'P2002') throw e;
      }
    }
    throw new Error('Impossible de générer un code d’invitation');
  }

  async revokeInvite(id: string, adminPassword: string, adminId: string) {
    await this.staff.assertAdminPassword(adminId, adminPassword);
    const invite = await this.prisma.parentInvite.findUnique({ where: { id } });
    if (!invite) throw new NotFoundException('Invitation introuvable');
    if (invite.usedAt) {
      throw new BadRequestException('Code déjà utilisé : désactivez plutôt le compte parent');
    }
    if (invite.revokedAt) return { ok: true };
    await this.prisma.parentInvite.update({ where: { id }, data: { revokedAt: new Date() } });
    await this.audit.log('PARENT_INVITE_REVOKE', { staffId: adminId, details: `Invitation ${id}` });
    return { ok: true };
  }

  /** Comptes parents (identité complète : réservé à l'admin). */
  async listParents() {
    const parents = await this.prisma.parentUser.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        pseudonym: true,
        displayName: true,
        email: true,
        active: true,
        accessUntil: true,
        createdAt: true,
        lockedUntil: true,
        invite: { select: { label: true } },
        _count: { select: { reportLinks: true } },
      },
    });
    return parents.map(({ invite, _count, ...p }) => ({
      ...p,
      inviteLabel: invite.label,
      reportCount: _count.reportLinks,
      expired: p.accessUntil.getTime() <= Date.now(),
    }));
  }

  async setParentActive(id: string, active: boolean, adminPassword: string, adminId: string) {
    await this.staff.assertAdminPassword(adminId, adminPassword);
    const parent = await this.prisma.parentUser.findUnique({ where: { id } });
    if (!parent) throw new NotFoundException('Compte parent introuvable');
    await this.prisma.parentUser.update({
      where: { id },
      data: { active, ...(active ? { failedAttempts: 0, lockedUntil: null } : {}) },
    });
    await this.audit.log(active ? 'PARENT_REACTIVATE' : 'PARENT_DEACTIVATE', {
      staffId: adminId,
      details: parent.pseudonym,
    });
    return { ok: true };
  }

  /** Lever le pseudonyme d'un dossier : admin + mot de passe, toujours journalisé. */
  async revealIdentity(reportId: string, adminPassword: string, adminId: string) {
    await this.staff.assertAdminPassword(adminId, adminPassword);
    const links = await this.prisma.parentReportLink.findMany({
      where: { reportId },
      orderBy: { createdAt: 'asc' },
      select: {
        kind: true,
        parent: {
          select: {
            pseudonym: true,
            displayName: true,
            email: true,
            invite: { select: { label: true } },
          },
        },
      },
    });
    if (links.length === 0) throw new NotFoundException('Aucun parent vérifié sur ce dossier');
    await this.audit.log('REVEAL_PARENT_IDENTITY', {
      staffId: adminId,
      reportId,
      details: links.map((l) => l.parent.pseudonym).join(', '),
    });
    return links.map((l) => ({
      kind: l.kind,
      pseudonym: l.parent.pseudonym,
      displayName: l.parent.displayName,
      email: l.parent.email,
      inviteLabel: l.parent.invite.label,
    }));
  }
}
