import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtGuard, Roles, StaffPayload } from '../auth/jwt.guard';
import { StaffService } from './staff.service';
import { ParentAdminService } from './parent-admin.service';
import { ParentNotifyService } from '../parent/parent-notify.service';
import {
  AdminPasswordDto,
  CreateInviteDto,
  UpdateParentDto,
  DeleteAccountDto,
  InternalNoteDto,
  ListReportsQuery,
  StaffMessageDto,
  UpdateAccountDto,
  UpdateStatusDto,
} from './staff.dto';

type StaffRequest = { staff: StaffPayload };

/**
 * RESPONSABLE + ADMIN : dossiers (signalements, messages, notes, PJ).
 * ADMIN seul : validation / désactivation des comptes + journal d’audit.
 */
@Controller('staff')
@UseGuards(JwtGuard)
export class StaffController {
  constructor(
    private readonly staff: StaffService,
    private readonly parents: ParentAdminService,
    private readonly notify: ParentNotifyService,
  ) {}

  /** Temps réel personnel (EventSource) — Bearer ou ?token= */
  @Get('events')
  @Roles('RESPONSABLE', 'ADMIN')
  events(@Req() req: StaffRequest, @Res() res: Response) {
    this.notify.attachStaffSse(req.staff.sub, res);
  }

  @Post('reports/:id/typing')
  @HttpCode(204)
  @Roles('RESPONSABLE', 'ADMIN')
  typing(@Param('id', ParseUUIDPipe) id: string) {
    this.notify.emitTyping(id, 'STAFF');
  }

  @Get('reports')
  @Roles('RESPONSABLE', 'ADMIN')
  list(@Query() q: ListReportsQuery) {
    return this.staff.list(q);
  }

  @Get('reports/:id')
  @Roles('RESPONSABLE', 'ADMIN')
  detail(@Param('id', ParseUUIDPipe) id: string, @Req() req: StaffRequest) {
    return this.staff.detail(id, req.staff.sub);
  }

  @Get('reports/:id/attachments/:attachmentId')
  @Roles('RESPONSABLE', 'ADMIN')
  async attachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Req() req: StaffRequest,
  ) {
    const file = await this.staff.getAttachment(id, attachmentId, req.staff.sub);
    if (!file) throw new NotFoundException();
    const safeName = file.name.replace(/[\r\n"]/g, '_') || 'image';
    return new StreamableFile(Buffer.from(file.buffer), {
      type: file.mimeType,
      disposition: `inline; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      length: file.buffer.length,
    });
  }

  @Patch('reports/:id/status')
  @Roles('RESPONSABLE', 'ADMIN')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStatusDto,
    @Req() req: StaffRequest,
  ) {
    return this.staff.updateStatus(id, dto, req.staff.sub);
  }

  @Post('reports/:id/messages')
  @Roles('RESPONSABLE', 'ADMIN')
  reply(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StaffMessageDto,
    @Req() req: StaffRequest,
  ) {
    return this.staff.reply(id, dto.content, req.staff.sub);
  }

  @Post('reports/:id/notes')
  @Roles('RESPONSABLE', 'ADMIN')
  addNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InternalNoteDto,
    @Req() req: StaffRequest,
  ) {
    return this.staff.addInternalNote(id, dto.content, req.staff.sub);
  }

  @Get('audit')
  @Roles('ADMIN')
  audit() {
    return this.staff.auditLogs();
  }

  @Get('accounts')
  @Roles('ADMIN')
  accounts() {
    return this.staff.listAccounts();
  }

  /** Admin valide, désactive ou réactive — mot de passe admin requis. */
  @Patch('accounts/:id')
  @Roles('ADMIN')
  updateAccount(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAccountDto,
    @Req() req: StaffRequest,
  ) {
    return this.staff.updateAccount(id, dto, req.staff.sub);
  }

  /* ——— Parents : invitations, comptes, identité (ADMIN, mot de passe requis pour agir) ——— */

  @Get('parent-invites')
  @Roles('ADMIN')
  invites() {
    return this.parents.listInvites();
  }

  /** Crée un code d'invitation (affiché une seule fois). */
  @Post('parent-invites')
  @Roles('ADMIN')
  createInvite(@Body() dto: CreateInviteDto, @Req() req: StaffRequest) {
    return this.parents.createInvite(dto, req.staff.sub);
  }

  @Patch('parent-invites/:id/revoke')
  @Roles('ADMIN')
  revokeInvite(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminPasswordDto,
    @Req() req: StaffRequest,
  ) {
    return this.parents.revokeInvite(id, dto.adminPassword, req.staff.sub);
  }

  @Get('parents')
  @Roles('ADMIN')
  parentAccounts() {
    return this.parents.listParents();
  }

  @Patch('parents/:id')
  @Roles('ADMIN')
  setParentActive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateParentDto,
    @Req() req: StaffRequest,
  ) {
    return this.parents.setParentActive(id, dto.active, dto.adminPassword, req.staff.sub);
  }

  /** Lève le pseudonyme parent d'un dossier — journalisé dans l'audit. */
  @Post('reports/:id/parent-identity')
  @HttpCode(200)
  @Roles('ADMIN')
  revealParent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminPasswordDto,
    @Req() req: StaffRequest,
  ) {
    return this.parents.revealIdentity(id, dto.adminPassword, req.staff.sub);
  }

  /** Suppression définitive — mot de passe admin requis. */
  @Delete('accounts/:id')
  @Roles('ADMIN')
  deleteAccount(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeleteAccountDto,
    @Req() req: StaffRequest,
  ) {
    return this.staff.deleteAccount(id, dto.adminPassword, req.staff.sub);
  }
}
