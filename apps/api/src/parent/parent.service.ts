import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma.service';
import { CryptoService } from '../common/crypto.service';
import { AuditService } from '../common/audit.service';
import { ParentPayload, parentUsable } from './parent.guard';
import { ParentRegisterDto } from './parent.dto';
import { ParentNotifyService } from './parent-notify.service';

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const GENERIC_ERROR = 'Identifiants invalides';
const INVITE_ERROR = 'Code d’invitation invalide, déjà utilisé ou expiré.';
const PARENT_TOKEN_TTL = '4h';

@Injectable()
export class ParentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly notify: ParentNotifyService,
  ) {}

  private async session(parent: {
    id: string;
    email: string;
    displayName: string;
    pseudonym: string;
    accessUntil: Date;
  }) {
    const payload: ParentPayload = { sub: parent.id, typ: 'parent', pseudonym: parent.pseudonym };
    return {
      accessToken: await this.jwt.signAsync(payload, { expiresIn: PARENT_TOKEN_TTL }),
      user: {
        email: parent.email,
        name: parent.displayName,
        pseudonym: parent.pseudonym,
        accessUntil: parent.accessUntil,
      },
    };
  }

  /** Création du compte : exige un code d'invitation valide délivré par l'établissement. */
  async register(dto: ParentRegisterDto) {
    if (!this.crypto.isPlausibleInvite(dto.inviteCode)) {
      throw new BadRequestException(INVITE_ERROR);
    }
    const email = dto.email.toLowerCase().trim();
    const invite = await this.prisma.parentInvite.findUnique({
      where: { codeHash: this.crypto.hashInviteCode(dto.inviteCode) },
    });
    if (!invite || invite.usedAt || invite.revokedAt || invite.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException(INVITE_ERROR);
    }
    if (await this.prisma.parentUser.findUnique({ where: { email } })) {
      throw new ConflictException('Cet e-mail est déjà utilisé');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    for (let i = 0; i < 6; i++) {
      try {
        const parent = await this.prisma.$transaction(async (tx) => {
          // Consommation atomique : un seul compte par code
          const claimed = await tx.parentInvite.updateMany({
            where: { id: invite.id, usedAt: null, revokedAt: null },
            data: { usedAt: new Date() },
          });
          if (claimed.count !== 1) throw new BadRequestException(INVITE_ERROR);
          return tx.parentUser.create({
            data: {
              email,
              passwordHash,
              displayName: dto.displayName.trim(),
              pseudonym: this.crypto.generatePseudonym(),
              accessUntil: invite.expiresAt,
              inviteId: invite.id,
            },
          });
        });
        await this.audit.log('PARENT_REGISTER', {
          details: `${parent.pseudonym} — compte parent créé via invitation`,
        });
        return this.session(parent);
      } catch (e: any) {
        // P2002 : pseudonyme déjà pris → on retente ; e-mail déjà pris → conflit
        if (e?.code === 'P2002') {
          const target = String(e?.meta?.target ?? '');
          if (target.includes('email')) throw new ConflictException('Cet e-mail est déjà utilisé');
          continue;
        }
        throw e;
      }
    }
    throw new Error('Impossible de générer un pseudonyme parent');
  }

  async login(emailRaw: string, password: string) {
    const email = emailRaw.toLowerCase().trim();
    const parent = await this.prisma.parentUser.findUnique({ where: { email } });
    if (!parent) throw new UnauthorizedException(GENERIC_ERROR);

    if (!parent.active) {
      throw new UnauthorizedException('Ce compte a été désactivé. Contactez l’établissement.');
    }
    if (!parentUsable(parent)) {
      throw new UnauthorizedException(
        'Accès expiré. Demande un nouveau code d’invitation à l’établissement.',
      );
    }
    if (parent.lockedUntil && parent.lockedUntil > new Date()) {
      throw new UnauthorizedException(
        `Compte verrouillé après ${MAX_ATTEMPTS} tentatives. Réessaie plus tard.`,
      );
    }

    const ok = await bcrypt.compare(password, parent.passwordHash);
    if (!ok) {
      const attempts = parent.failedAttempts + 1;
      const lock = attempts >= MAX_ATTEMPTS;
      await this.prisma.parentUser.update({
        where: { id: parent.id },
        data: {
          failedAttempts: lock ? 0 : attempts,
          lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
        },
      });
      await this.audit.log(lock ? 'PARENT_LOCKED' : 'PARENT_LOGIN_FAILED', {
        details: parent.pseudonym,
      });
      if (lock) {
        throw new UnauthorizedException(
          `Compte verrouillé pour ${LOCK_MINUTES} minutes après ${MAX_ATTEMPTS} tentatives échouées.`,
        );
      }
      throw new UnauthorizedException(GENERIC_ERROR);
    }

    await this.prisma.parentUser.update({
      where: { id: parent.id },
      data: { failedAttempts: 0, lockedUntil: null },
    });
    await this.audit.log('PARENT_LOGIN', { details: parent.pseudonym });
    return this.session(parent);
  }

  async me(parentId: string) {
    const p = await this.prisma.parentUser.findUnique({
      where: { id: parentId },
      select: { email: true, displayName: true, pseudonym: true, accessUntil: true },
    });
    if (!p) throw new UnauthorizedException();
    return { email: p.email, name: p.displayName, pseudonym: p.pseudonym, accessUntil: p.accessUntil };
  }

  /** Dossiers déposés ou rattachés par ce parent (aucun contenu sensible). */
  async listReports(parentId: string) {
    const links = await this.prisma.parentReportLink.findMany({
      where: { parentId },
      orderBy: { createdAt: 'desc' },
      select: {
        kind: true,
        createdAt: true,
        report: {
          select: {
            id: true,
            type: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            _count: { select: { messages: true } },
          },
        },
      },
    });
    return links.map((l) => ({
      id: l.report.id,
      kind: l.kind,
      type: l.report.type,
      status: l.report.status,
      createdAt: l.report.createdAt,
      updatedAt: l.report.updatedAt,
      linkedAt: l.createdAt,
      messageCount: l.report._count.messages,
    }));
  }

  /** Rattache un dossier d'élève grâce à son code de suivi (consentement de l'élève). */
  async linkByCode(parentId: string, code: string) {
    if (!this.crypto.isPlausibleCode(code)) {
      return { ok: false as const, message: 'Code de suivi introuvable. Vérifie ta saisie.' };
    }
    const report = await this.prisma.report.findUnique({
      where: { trackingCodeHash: this.crypto.hashTrackingCode(code) },
      select: { id: true },
    });
    if (!report) {
      return { ok: false as const, message: 'Code de suivi introuvable. Vérifie ta saisie.' };
    }
    const existing = await this.prisma.parentReportLink.findUnique({
      where: { reportId_parentId: { reportId: report.id, parentId } },
    });
    if (!existing) {
      await this.prisma.parentReportLink.create({
        data: { reportId: report.id, parentId, kind: 'LINKED' },
      });
      await this.audit.log('PARENT_LINK_REPORT', {
        reportId: report.id,
        details: 'Dossier rattaché par un compte parent',
      });
    }
    return { ok: true as const, id: report.id };
  }

  private async assertLinked(parentId: string, reportId: string) {
    const link = await this.prisma.parentReportLink.findUnique({
      where: { reportId_parentId: { reportId, parentId } },
    });
    if (!link) throw new NotFoundException('Dossier introuvable');
    return link;
  }

  async detail(parentId: string, reportId: string) {
    const link = await this.assertLinked(parentId, reportId);
    const report = await this.prisma.report.findUnique({
      where: { id: reportId },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          include: { parent: { select: { id: true } } },
        },
        attachments: { select: { id: true } },
      },
    });
    if (!report) throw new NotFoundException('Dossier introuvable');
    return {
      id: report.id,
      kind: link.kind,
      status: report.status,
      type: report.type,
      createdAt: report.createdAt,
      updatedAt: report.updatedAt,
      hasAttachment: report.attachments.length > 0,
      messages: report.messages.map((m) => ({
        id: m.id,
        author: m.author,
        mine: m.parentId === parentId,
        content: this.crypto.decrypt(m.contentEnc),
        createdAt: m.createdAt,
      })),
    };
  }

  async addMessage(parentId: string, reportId: string, content: string) {
    await this.assertLinked(parentId, reportId);
    const report = await this.prisma.report.findUnique({
      where: { id: reportId },
      select: { status: true },
    });
    if (!report) throw new NotFoundException('Dossier introuvable');
    if (report.status === 'CLOS') {
      return { ok: false, message: 'Ce signalement est clos, la messagerie est fermée.' };
    }
    await this.prisma.message.create({
      data: {
        reportId,
        author: 'PARENT',
        parentId,
        contentEnc: this.crypto.encrypt(content),
      },
    });
    void this.notify.notifyParentMessage(reportId, parentId);
    return { ok: true };
  }
}
