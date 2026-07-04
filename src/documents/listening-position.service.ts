import { Injectable } from '@nestjs/common';
import { eq, and } from 'drizzle-orm';
import { DrizzleService } from '../database/drizzle.service.js';
import { listeningPositions } from '../database/schema/documents.js';
import {
  UpsertListeningPositionDto,
  ListeningPositionResponseDto,
} from './dto/listening-position.dto.js';

@Injectable()
export class ListeningPositionService {
  constructor(private readonly drizzle: DrizzleService) {}

  async getPosition(
    userId: string,
    documentId: string,
  ): Promise<ListeningPositionResponseDto | null> {
    const rows = await this.drizzle.db
      .select()
      .from(listeningPositions)
      .where(
        and(
          eq(listeningPositions.userId, userId),
          eq(listeningPositions.documentId, documentId),
        ),
      )
      .limit(1);

    if (rows.length === 0) {
      return null;
    }

    return this.toResponseDto(rows[0]);
  }

  async upsertPosition(
    userId: string,
    documentId: string,
    dto: UpsertListeningPositionDto,
  ): Promise<ListeningPositionResponseDto> {
    const now = new Date();

    const existing = await this.drizzle.db
      .select()
      .from(listeningPositions)
      .where(
        and(
          eq(listeningPositions.userId, userId),
          eq(listeningPositions.documentId, documentId),
        ),
      )
      .limit(1);

    let row: typeof listeningPositions.$inferSelect;

    if (existing.length > 0) {
      // Per Req 7.3: retain the position with the latest timestamp.
      // Since the client is sending this update "now", treat it as the latest.
      const updated = await this.drizzle.db
        .update(listeningPositions)
        .set({
          chunkIndex: dto.chunkIndex,
          charOffset: dto.charOffset,
          audioOffsetMs: dto.audioOffsetMs,
          progressPct: dto.progressPct,
          voiceId: dto.voiceId ?? null,
          updatedAt: now,
        })
        .where(
          and(
            eq(listeningPositions.userId, userId),
            eq(listeningPositions.documentId, documentId),
          ),
        )
        .returning();
      row = updated[0];
    } else {
      const inserted = await this.drizzle.db
        .insert(listeningPositions)
        .values({
          userId,
          documentId,
          chunkIndex: dto.chunkIndex,
          charOffset: dto.charOffset,
          audioOffsetMs: dto.audioOffsetMs,
          progressPct: dto.progressPct,
          voiceId: dto.voiceId ?? null,
          updatedAt: now,
        })
        .returning();
      row = inserted[0];
    }

    return this.toResponseDto(row);
  }

  private toResponseDto(
    row: typeof listeningPositions.$inferSelect,
  ): ListeningPositionResponseDto {
    const dto = new ListeningPositionResponseDto();
    dto.chunkIndex = row.chunkIndex;
    dto.charOffset = row.charOffset;
    dto.audioOffsetMs = row.audioOffsetMs;
    dto.progressPct = row.progressPct;
    dto.voiceId = row.voiceId;
    dto.updatedAt = row.updatedAt.toISOString();
    return dto;
  }
}
