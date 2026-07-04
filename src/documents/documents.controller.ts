import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import * as express from 'express';
import { DocumentsService } from './documents.service.js';
import {
  CreateDocumentUploadDto,
  CreateDocumentUrlDto,
  CreateDocumentPasteDto,
  UpdateDocumentDto,
  QueryDocumentsDto,
} from './dto/index.js';

interface AuthenticatedUser {
  userId: string;
  email: string;
  plan: string | null;
}

@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CreateDocumentUploadDto,
    @Req() req: express.Request,
  ) {
    if (!file) {
      throw new BadRequestException('File is required');
    }

    const user = req.user as AuthenticatedUser;
    return this.documentsService.uploadDocument(
      user.userId,
      user.plan,
      file.buffer,
      file.originalname,
      dto.langCode,
    );
  }

  @Post('import-url')
  async importUrl(
    @Body() dto: CreateDocumentUrlDto,
    @Req() req: express.Request,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.documentsService.importUrl(
      user.userId,
      user.plan,
      dto.url,
      dto.langCode,
    );
  }

  @Post('paste')
  async paste(
    @Body() dto: CreateDocumentPasteDto,
    @Req() req: express.Request,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.documentsService.pasteText(
      user.userId,
      user.plan,
      dto.text,
      dto.title,
      dto.langCode,
    );
  }

  @Get()
  async list(
    @Query() query: QueryDocumentsDto,
    @Req() req: express.Request,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.documentsService.listDocuments(user.userId, {
      lang: query.lang,
      status: query.status,
      page: query.page ? parseInt(query.page, 10) : undefined,
      limit: query.limit ? parseInt(query.limit, 10) : undefined,
    });
  }

  @Get(':id')
  async getOne(
    @Param('id') id: string,
    @Req() req: express.Request,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.documentsService.getDocument(user.userId, id);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateDocumentDto,
    @Req() req: express.Request,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.documentsService.updateDocument(user.userId, id, dto);
  }

  @Delete(':id')
  async archive(
    @Param('id') id: string,
    @Req() req: express.Request,
  ) {
    const user = req.user as AuthenticatedUser;
    await this.documentsService.archiveDocument(user.userId, id);
    return { message: 'Document archived' };
  }

  @Get(':id/chunks')
  async getChunks(
    @Param('id') id: string,
    @Query('chapter') chapter: string | undefined,
    @Req() req: express.Request,
  ) {
    const user = req.user as AuthenticatedUser;
    const chapterIndex = chapter !== undefined ? parseInt(chapter, 10) : undefined;
    return this.documentsService.getChunks(user.userId, id, chapterIndex);
  }
}
