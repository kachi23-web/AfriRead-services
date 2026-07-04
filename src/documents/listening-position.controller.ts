import {
  Controller,
  Get,
  Put,
  Param,
  Body,
  Req,
  NotFoundException,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ListeningPositionService } from './listening-position.service.js';
import {
  UpsertListeningPositionDto,
  ListeningPositionResponseDto,
} from './dto/listening-position.dto.js';

@Controller('documents/:id/position')
export class ListeningPositionController {
  constructor(
    private readonly listeningPositionService: ListeningPositionService,
  ) {}

  @Get()
  async getPosition(
    @Param('id', ParseUUIDPipe) documentId: string,
    @Req() req: { user: { userId: string } },
  ): Promise<ListeningPositionResponseDto> {
    const position = await this.listeningPositionService.getPosition(
      req.user.userId,
      documentId,
    );

    if (!position) {
      throw new NotFoundException(
        'No listening position found for this document',
      );
    }

    return position;
  }

  @Put()
  async upsertPosition(
    @Param('id', ParseUUIDPipe) documentId: string,
    @Body() dto: UpsertListeningPositionDto,
    @Req() req: { user: { userId: string } },
  ): Promise<ListeningPositionResponseDto> {
    return this.listeningPositionService.upsertPosition(
      req.user.userId,
      documentId,
      dto,
    );
  }
}
