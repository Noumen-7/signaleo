import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma.service';
import { CryptoService } from '../common/crypto.service';
import { AuditService } from '../common/audit.service';
import { StorageService } from '../common/storage.service';
import { ListReportsQuery, UpdateAccountDto, UpdateStatusDto } from './staff.dto';
import { ParentNotifyService } from '../parent/parent-notify.service';

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly notify: ParentNotifyService,
  ) {}

  /** Liste sans contenu sensible (métadonnées uniquement) */
  async list(q: ListReportsQuery) {
    const where: Prisma.ReportWhereInput = {};
    if (q.type) where.type = q.type;
    if (q.gravity) where.gravity = q.gravity;
    if (q.status) where.status = q.status;
    if (q.from || q.to) {
      where.createdAt = {};
      if (q.from) where.createdAt.gte = new Date(q.from);
      if (q.to) where.createdAt.lte = new Date(new Date(q.to).getTime() + 86_399_999);
    }

    const order = q.order ?? 'desc';
    const sort = q.sort ?? 'gravity';
    // Tri par défaut : urgents d'abord puis plus récents
    const orderBy: Prisma.ReportOrderByWithRelationInput[] =
      sort === 'gravity'
        ? [{ gravity: order }, { createdAt: 'desc' }]
        : [{ [sort]: order }, { createdAt: 'desc' }];

    const reports = await this.prisma.report.findMany({
      where,
      orderBy,
      select: {
        id: true,
        type: true,
        authorOrigin: true,
        gravity: true,
        status: true,
        incidentDate: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { messages: true, attachments: true } },
        parentLinks: {
          where: { kind: 'AUTHOR' },
          select: { parent: { select: { pseudonym: true } } },
        },
      },
    });
    return reports.map(({ _count, parentLinks, ...r }) => ({
      ...r,
      ...this.originInfo(r.authorOrigin, parentLinks[0]?.parent.pseudonym),
      messageCount: _count.messages,
      attachmentCount: _count.attachments,
    }));
  }

  /**
   * Origine lisible par le staff : un « parent » n'est vérifié que si le dépôt vient d'un compte parent.
   * Les anciens dossiers « PARENT » sans compte restent signalés comme non vérifiés.
   */
  private originInfo(origin: string, pseudonym?: string) {
    return {
      originVerified: origin === 'PARENT' && !!pseudonym,
      parentPseudonym: pseudonym ?? null,
    };
  }

  async detail(id: string, staffId: string) {
    const r = await this.prisma.report.findUnique({
      where: { id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          include: { parent: { select: { pseudonym: true } } },
        },
        internalNotes: {
          orderBy: { createdAt: 'asc' },
          include: { staff: { select: { displayName: true, email: true } } },
        },
        parentLinks: {
          orderBy: { createdAt: 'asc' },
          select: { kind: true, parent: { select: { pseudonym: true } } },
        },
      },
    });
    if (!r) throw new NotFoundException('Signalement introuvable');
    await this.audit.log('VIEW_REPORT', { staffId, reportId: id });
    const attachments = await this.storage.listMeta(id);
    const authorLink = r.parentLinks.find((l) => l.kind === 'AUTHOR');
    return {
      id: r.id,
      type: r.type,
      authorOrigin: r.authorOrigin,
      ...this.originInfo(r.authorOrigin, authorLink?.parent.pseudonym),
      /** Parents rattachés via le code de l'élève (pseudonymes uniquement) */
      linkedParents: r.parentLinks
        .filter((l) => l.kind === 'LINKED')
        .map((l) => l.parent.pseudonym),
      gravity: r.gravity,
      status: r.status,
      incidentDate: r.incidentDate,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      lieu: this.crypto.decrypt(r.lieuEnc),
      personnes: this.crypto.decrypt(r.personnesEnc),
      description: this.crypto.decrypt(r.descriptionEnc),
      attachments,
      messages: r.messages.map((m) => ({
        id: m.id,
        author: m.author,
        /** Message de parent authentifié : pseudonyme ; sinon (ancien message) = non vérifié */
        parentPseudonym: m.parent?.pseudonym ?? null,
        content: this.crypto.decrypt(m.contentEnc),
        createdAt: m.createdAt,
      })),
      internalNotes: r.internalNotes.map((n) => ({
        id: n.id,
        content: this.crypto.decrypt(n.contentEnc),
        author: n.staff.displayName,
        createdAt: n.createdAt,
      })),
    };
  }

  async getAttachment(reportId: string, attachmentId: string, staffId: string) {
    const meta = await this.prisma.attachment.findFirst({
      where: { id: attachmentId, reportId },
    });
    if (!meta) throw new NotFoundException('Pièce jointe introuvable');
    const file = await this.storage.readDecrypted(attachmentId);
    if (!file) throw new NotFoundException('Pièce jointe introuvable');
    await this.audit.log('VIEW_ATTACHMENT', { staffId, reportId });
    return file;
  }

  async updateStatus(id: string, dto: UpdateStatusDto, staffId: string) {
    const before = await this.prisma.report.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Signalement introuvable');
    const updated = await this.prisma.report.update({
      where: { id },
      data: { status: dto.status, ...(dto.gravity ? { gravity: dto.gravity } : {}) },
      select: { id: true, status: true, gravity: true, updatedAt: true },
    });
    const changes = [`statut ${before.status} → ${updated.status}`];
    if (dto.gravity && dto.gravity !== before.gravity) {
      changes.push(`gravité ${before.gravity} → ${updated.gravity}`);
    }
    await this.audit.log('UPDATE_STATUS', { staffId, reportId: id, details: changes.join(', ') });
    if (before.status !== updated.status) {
      void this.notify.notifyStatusChange(id, updated.status);
    }
    return updated;
  }

  async reply(id: string, content: string, staffId: string) {
    const r = await this.prisma.report.findUnique({ where: { id }, select: { id: true } });
    if (!r) throw new NotFoundException('Signalement introuvable');
    const m = await this.prisma.message.create({
      data: { reportId: id, author: 'STAFF', contentEnc: this.crypto.encrypt(content) },
    });
    await this.audit.log('STAFF_REPLY', { staffId, reportId: id });
    void this.notify.notifyStaffMessage(id);
    return { id: m.id, author: m.author, content, createdAt: m.createdAt };
  }

  /** Note interne — jamais renvoyée par le suivi public */
  async addInternalNote(id: string, content: string, staffId: string) {
    const r = await this.prisma.report.findUnique({ where: { id }, select: { id: true } });
    if (!r) throw new NotFoundException('Signalement introuvable');
    const n = await this.prisma.internalNote.create({
      data: { reportId: id, staffId, contentEnc: this.crypto.encrypt(content) },
      include: { staff: { select: { displayName: true } } },
    });
    await this.audit.log('INTERNAL_NOTE', { staffId, reportId: id });
    return {
      id: n.id,
      content,
      author: n.staff.displayName,
      createdAt: n.createdAt,
    };
  }

  async auditLogs() {
    const logs = await this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { staff: { select: { email: true } } },
    });
    return logs.map((l) => ({
      id: l.id,
      action: l.action,
      reportId: l.reportId,
      details: l.details,
      staff: l.staff?.email ?? null,
      createdAt: l.createdAt,
    }));
  }

  /** Liste des comptes (responsable + admin) — jamais les mots de passe */
  async listAccounts() {
    return this.prisma.staffUser.findMany({
      orderBy: [{ approvedAt: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        email: true,
        displayName: true,
        role: true,
        active: true,
        approvedAt: true,
        createdAt: true,
        lockedUntil: true,
      },
    });
  }

  /** Vérifie le mot de passe de l’admin connecté avant toute action sensible. */
  async assertAdminPassword(adminId: string, password: string) {
    if (!password?.trim()) {
      throw new BadRequestException('Mot de passe administrateur requis');
    }
    const admin = await this.prisma.staffUser.findUnique({
      where: { id: adminId },
      select: { passwordHash: true, active: true, role: true },
    });
    if (!admin?.active || admin.role !== 'ADMIN') {
      throw new ForbiddenException('Action réservée à un administrateur actif');
    }
    const ok = await bcrypt.compare(password, admin.passwordHash);
    if (!ok) throw new BadRequestException('Mot de passe incorrect');
  }

  async updateAccount(id: string, dto: UpdateAccountDto, adminId: string) {
    await this.assertAdminPassword(adminId, dto.adminPassword);

    const user = await this.prisma.staffUser.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Compte introuvable');
    if (id === adminId && dto.active === false) {
      throw new BadRequestException('Vous ne pouvez pas désactiver votre propre compte');
    }

    const data: Prisma.StaffUserUpdateInput = {};
    if (dto.displayName) data.displayName = dto.displayName.trim();

    if (dto.approve === true) {
      data.active = true;
      data.approvedAt = user.approvedAt ?? new Date();
    } else if (dto.active === true) {
      if (!user.approvedAt) {
        throw new BadRequestException('Validez d’abord ce compte (approbation admin)');
      }
      data.active = true;
    } else if (dto.active === false) {
      data.active = false;
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Aucune modification');
    }

    const updated = await this.prisma.staffUser.update({
      where: { id },
      data,
      select: {
        id: true,
        email: true,
        displayName: true,
        role: true,
        active: true,
        approvedAt: true,
      },
    });
    await this.audit.log(dto.approve ? 'ACCOUNT_APPROVE' : 'ACCOUNT_UPDATE', {
      staffId: adminId,
      details: `${updated.email} active=${updated.active} approved=${!!updated.approvedAt}`,
    });
    return updated;
  }

  async deleteAccount(id: string, adminPassword: string, adminId: string) {
    await this.assertAdminPassword(adminId, adminPassword);

    if (id === adminId) {
      throw new BadRequestException('Vous ne pouvez pas supprimer votre propre compte');
    }

    const user = await this.prisma.staffUser.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Compte introuvable');

    if (user.role === 'ADMIN') {
      const adminCount = await this.prisma.staffUser.count({ where: { role: 'ADMIN' } });
      if (adminCount <= 1) {
        throw new BadRequestException('Impossible de supprimer le dernier administrateur');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.auditLog.updateMany({ where: { staffId: id }, data: { staffId: null } });
      await tx.internalNote.updateMany({ where: { staffId: id }, data: { staffId: adminId } });
      await tx.staffUser.delete({ where: { id } });
    });

    await this.audit.log('ACCOUNT_DELETE', {
      staffId: adminId,
      details: `${user.email} (${user.role}) — compte effacé`,
    });

    return { ok: true };
  }
}
