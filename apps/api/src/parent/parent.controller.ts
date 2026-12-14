import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { ParentGuard, ParentRequest } from './parent.guard';
import { ParentService } from './parent.service';
import { ParentNotifyService } from './parent-notify.service';
import {
  LinkReportDto,
  ParentLoginDto,
  ParentMessageDto,
  ParentRegisterDto,
  PushSubscribeDto,
  PushUnsubscribeDto,
} from './parent.dto';

type Req_ = ParentRequest & Record<string, unknown>;

/** Espace parent : compte créé avec un code d'invitation de l'établissement. */
@Controller('parent')
export class ParentController {
  constructor(
    private readonly parents: ParentService,
    private readonly notify: ParentNotifyService,
  ) {}

  @Post('register')
  @HttpCode(201)
  register(@Body() dto: ParentRegisterDto) {
    return this.parents.register(dto);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() dto: ParentLoginDto) {
    return this.parents.login(dto.email, dto.password);
  }

  @Get('me')
  @UseGuards(ParentGuard)
  me(@Req() req: Req_) {
    return this.parents.me(req.parent!.id);
  }

  /** Temps réel in-app (EventSource). Auth via Bearer ou ?token= */
  @Get('events')
  @UseGuards(ParentGuard)
  events(@Req() req: Req_, @Res() res: Response) {
    this.notify.attachSse(req.parent!.id, res);
  }

  @Get('push/config')
  @UseGuards(ParentGuard)
  pushConfig() {
    return this.notify.pushConfig;
  }

  @Post('push/subscribe')
  @HttpCode(200)
  @UseGuards(ParentGuard)
  pushSubscribe(@Body() dto: PushSubscribeDto, @Req() req: Req_) {
    return this.notify.saveSubscription(req.parent!.id, dto);
  }

  @Delete('push/subscribe')
  @HttpCode(200)
  @UseGuards(ParentGuard)
  pushUnsubscribe(@Body() dto: PushUnsubscribeDto, @Req() req: Req_) {
    return this.notify.removeSubscription(req.parent!.id, dto.endpoint);
  }

  @Get('reports')
  @UseGuards(ParentGuard)
  reports(@Req() req: Req_) {
    return this.parents.listReports(req.parent!.id);
  }

  @Post('reports/link')
  @HttpCode(200)
  @UseGuards(ParentGuard)
  link(@Body() dto: LinkReportDto, @Req() req: Req_) {
    return this.parents.linkByCode(req.parent!.id, dto.code);
  }

  @Get('reports/:id')
  @UseGuards(ParentGuard)
  detail(@Param('id', ParseUUIDPipe) id: string, @Req() req: Req_) {
    return this.parents.detail(req.parent!.id, id);
  }

  @Post('reports/:id/messages')
  @HttpCode(200)
  @UseGuards(ParentGuard)
  message(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ParentMessageDto,
    @Req() req: Req_,
  ) {
    return this.parents.addMessage(req.parent!.id, id, dto.content);
  }

  @Post('reports/:id/typing')
  @HttpCode(204)
  @UseGuards(ParentGuard)
  typing(@Param('id', ParseUUIDPipe) id: string, @Req() req: Req_) {
    this.notify.emitTyping(id, 'PARENT', { excludeParentId: req.parent!.id });
  }
}
