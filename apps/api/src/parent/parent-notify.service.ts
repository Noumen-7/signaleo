import { Injectable, Logger } from '@nestjs/common';
import { Response } from 'express';
import * as webpush from 'web-push';
import { PrismaService } from '../common/prisma.service';
import { env } from '../env';

export type RealtimeEvent =
  | {
      type: 'message' | 'status' | 'new_report';
      reportId: string;
      reportType: string;
      title: string;
      body: string;
      status?: string;
      at: string;
      hrefParent?: string;
      hrefStaff?: string;
    }
  | {
      type: 'typing';
      reportId: string;
      who: 'STAFF' | 'PARENT' | 'ELEVE';
      at: string;
    };

export type ParentNotifyEvent = Extract<RealtimeEvent, { type: 'message' | 'status' | 'new_report' }>;

const STATUS_FR: Record<string, string> = {
  NOUVEAU: 'Nouveau',
  EN_COURS: 'En cours de traitement',
  TRAITE: 'Traité',
  CLOS: 'Clos',
};

const TYPE_FR: Record<string, string> = {
  HARCELEMENT_PHYSIQUE: 'Harcèlement physique',
  HARCELEMENT_VERBAL: 'Harcèlement verbal',
  CYBERHARCELEMENT: 'Cyberharcèlement',
  INTIMIDATION: 'Intimidation',
  AUTRE: 'Autre',
};

type ParentSse = { kind: 'parent'; parentId: string; res: Response };
type StaffSse = { kind: 'staff'; staffId: string; res: Response };
type SseClient = ParentSse | StaffSse;

@Injectable()
export class ParentNotifyService {
  private readonly log = new Logger(ParentNotifyService.name);
  private readonly clients = new Set<SseClient>();
  private readonly pushEnabled: boolean;

  constructor(private readonly prisma: PrismaService) {
    this.pushEnabled = Boolean(env.vapidPublicKey && env.vapidPrivateKey);
    if (this.pushEnabled) {
      webpush.setVapidDetails(env.vapidSubject, env.vapidPublicKey!, env.vapidPrivateKey!);
    } else {
      this.log.warn('VAPID non configuré : Web Push désactivé (SSE seul).');
    }
  }

  get pushConfig() {
    return {
      enabled: this.pushEnabled,
      publicKey: this.pushEnabled ? env.vapidPublicKey : null,
    };
  }

  typeLabel(type: string) {
    return TYPE_FR[type] ?? type;
  }

  statusLabel(status: string) {
    return STATUS_FR[status] ?? status;
  }

  attachParentSse(parentId: string, res: Response) {
    this.attach('parent', parentId, res);
  }

  attachStaffSse(staffId: string, res: Response) {
    this.attach('staff', staffId, res);
  }

  /** Alias historique */
  attachSse(parentId: string, res: Response) {
    this.attachParentSse(parentId, res);
  }

  private attach(kind: 'parent' | 'staff', id: string, res: Response) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(`event: ready\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    const client: SseClient =
      kind === 'parent' ? { kind, parentId: id, res } : { kind, staffId: id, res };
    this.clients.add(client);

    const heartbeat = setInterval(() => {
      try {
        res.write(`: ping\n\n`);
      } catch {
        clearInterval(heartbeat);
        this.clients.delete(client);
      }
    }, 25_000);

    const cleanup = () => {
      clearInterval(heartbeat);
      this.clients.delete(client);
    };
    res.on('close', cleanup);
    res.on('error', cleanup);
  }

  async saveSubscription(
    parentId: string,
    sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  ) {
    if (!this.pushEnabled) return { ok: false as const, message: 'Push non disponible' };
    await this.prisma.parentPushSubscription.upsert({
      where: { endpoint: sub.endpoint },
      create: {
        parentId,
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
      },
      update: {
        parentId,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
      },
    });
    return { ok: true as const };
  }

  async removeSubscription(parentId: string, endpoint: string) {
    await this.prisma.parentPushSubscription.deleteMany({ where: { parentId, endpoint } });
    return { ok: true as const };
  }

  /** « En train d’écrire » — éphémère, pas de push. */
  emitTyping(reportId: string, who: 'STAFF' | 'PARENT' | 'ELEVE', opts?: { excludeParentId?: string }) {
    const event: RealtimeEvent = { type: 'typing', reportId, who, at: new Date().toISOString() };
    this.emitToReportAudience(reportId, event, {
      excludeParentId: opts?.excludeParentId,
      skipPush: true,
      includeStaff: true,
    });
  }

  async notifyLinkedParents(
    reportId: string,
    build: (meta: { type: string; status: string }) => Omit<
      ParentNotifyEvent,
      'reportId' | 'reportType' | 'at' | 'hrefParent' | 'hrefStaff'
    >,
    opts?: { excludeParentId?: string; includeStaff?: boolean },
  ) {
    const report = await this.prisma.report.findUnique({
      where: { id: reportId },
      select: { type: true, status: true, parentLinks: { select: { parentId: true } } },
    });
    if (!report) return;

    const partial = build({ type: report.type, status: report.status });
    const event: ParentNotifyEvent = {
      ...partial,
      reportId,
      reportType: report.type,
      at: new Date().toISOString(),
      hrefParent: `/parent/dossier/${reportId}`,
      hrefStaff: `/responsable/${reportId}`,
    };

    const parentIds = report.parentLinks
      .map((l) => l.parentId)
      .filter((id) => id !== opts?.excludeParentId);

    for (const parentId of parentIds) this.writeToParent(parentId, event);
    if (opts?.includeStaff) this.writeToAllStaff(event);
    if (this.pushEnabled && parentIds.length > 0) await this.emitPush(parentIds, event);
  }

  async notifyStaffMessage(reportId: string) {
    await this.notifyLinkedParents(reportId, ({ type }) => ({
      type: 'message',
      title: 'Nouveau message',
      body: `L’établissement a écrit sur le dossier « ${this.typeLabel(type)} ».`,
    }));
  }

  async notifyAuthorMessage(reportId: string) {
    await this.notifyLinkedParents(
      reportId,
      ({ type }) => ({
        type: 'message',
        title: 'Nouveau message',
        body: `Un message a été ajouté au dossier « ${this.typeLabel(type)} ».`,
      }),
      { includeStaff: true },
    );
  }

  async notifyParentMessage(reportId: string, fromParentId: string) {
    await this.notifyLinkedParents(
      reportId,
      ({ type }) => ({
        type: 'message',
        title: 'Message parent',
        body: `Un parent a écrit sur le dossier « ${this.typeLabel(type)} ».`,
      }),
      { excludeParentId: fromParentId, includeStaff: true },
    );
  }

  async notifyStatusChange(reportId: string, status: string) {
    await this.notifyLinkedParents(reportId, ({ type }) => ({
      type: 'status',
      status,
      title: 'Statut mis à jour',
      body: `Le dossier « ${this.typeLabel(type)} » est maintenant : ${this.statusLabel(status)}.`,
    }));
  }

  /** Nouveau signalement → personnel uniquement. */
  async notifyNewReport(reportId: string, type: string) {
    const event: ParentNotifyEvent = {
      type: 'new_report',
      reportId,
      reportType: type,
      title: 'Nouveau signalement',
      body: `Un dossier « ${this.typeLabel(type)} » vient d’arriver.`,
      at: new Date().toISOString(),
      hrefStaff: `/responsable/${reportId}`,
    };
    this.writeToAllStaff(event);
  }

  private emitToReportAudience(
    reportId: string,
    event: RealtimeEvent,
    opts: { excludeParentId?: string; skipPush?: boolean; includeStaff?: boolean },
  ) {
    void this.prisma.report
      .findUnique({
        where: { id: reportId },
        select: { parentLinks: { select: { parentId: true } } },
      })
      .then((report) => {
        if (!report) return;
        for (const link of report.parentLinks) {
          if (link.parentId === opts.excludeParentId) continue;
          this.writeToParent(link.parentId, event);
        }
        if (opts.includeStaff) this.writeToAllStaff(event);
      })
      .catch(() => undefined);
  }

  private writeToParent(parentId: string, event: RealtimeEvent) {
    const payload = `event: notify\ndata: ${JSON.stringify(event)}\n\n`;
    for (const c of [...this.clients]) {
      if (c.kind !== 'parent' || c.parentId !== parentId) continue;
      try {
        c.res.write(payload);
      } catch {
        this.clients.delete(c);
      }
    }
  }

  private writeToAllStaff(event: RealtimeEvent) {
    const payload = `event: notify\ndata: ${JSON.stringify(event)}\n\n`;
    for (const c of [...this.clients]) {
      if (c.kind !== 'staff') continue;
      try {
        c.res.write(payload);
      } catch {
        this.clients.delete(c);
      }
    }
  }

  private async emitPush(parentIds: string[], event: ParentNotifyEvent) {
    const subs = await this.prisma.parentPushSubscription.findMany({
      where: { parentId: { in: parentIds } },
    });
    if (subs.length === 0) return;

    const payload = JSON.stringify({
      title: event.title,
      body: event.body,
      url: event.hrefParent || `/parent/dossier/${event.reportId}`,
      tag: `${event.type}-${event.reportId}`,
    });

    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
          );
        } catch (err: any) {
          const code = err?.statusCode;
          if (code === 404 || code === 410) {
            await this.prisma.parentPushSubscription.delete({ where: { id: s.id } }).catch(() => null);
          } else {
            this.log.warn(`Push échoué (${code ?? 'err'}) pour ${s.id}`);
          }
        }
      }),
    );
  }
}
