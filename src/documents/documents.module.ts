import { Module } from '@nestjs/common';
import { PdfParser, UrlParser, TextParser } from './parsers/index.js';
import { TextChunkerService } from './text-chunker.service.js';
import { DocumentsService } from './documents.service.js';
import { DocumentsController } from './documents.controller.js';
import { ListeningPositionService } from './listening-position.service.js';
import { ListeningPositionController } from './listening-position.controller.js';

@Module({
  controllers: [DocumentsController, ListeningPositionController],
  providers: [
    DocumentsService,
    TextChunkerService,
    PdfParser,
    UrlParser,
    TextParser,
    ListeningPositionService,
  ],
  exports: [DocumentsService, PdfParser, UrlParser, TextParser, ListeningPositionService],
})
export class DocumentsModule {}
