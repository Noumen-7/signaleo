import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ReportsService } from './reports.service';
import { AuthorMessageDto, CreateReportDto } from './reports.dto';
import { OptionalParentGuard, ParentRequest } from '../parent/parent.guard';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /**
   * JSON ou multipart (fichier image optionnel `file`).
   * Sans session parent → signalement anonyme d'élève ; avec session parent → « parent vérifié ».
   */
  @Post()
  @UseGuards(OptionalParentGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  create(
    @Body() dto: CreateReportDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: ParentRequest,
  ) {
    return this.reports.create(dto, file, req.parent?.id);
  }

  /** Code invalide ou inconnu → 200 + message neutre */
  @Get('track/:code')
  track(@Param('code') code: string) {
    return this.reports.track(code);
  }

  @Post('track/:code/messages')
  @HttpCode(200)
  addMessage(@Param('code') code: string, @Body() dto: AuthorMessageDto) {
    return this.reports.addAuthorMessage(code, dto);
  }

  @Post('track/:code/typing')
  @HttpCode(204)
  typing(@Param('code') code: string) {
    return this.reports.emitTyping(code);
  }
}
