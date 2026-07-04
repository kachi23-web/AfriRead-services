import {
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Min,
  Max,
} from 'class-validator';

export class UpsertListeningPositionDto {
  @IsInt()
  @Min(0)
  chunkIndex!: number;

  @IsInt()
  @Min(0)
  charOffset!: number;

  @IsInt()
  @Min(0)
  audioOffsetMs!: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  progressPct!: number;

  @IsOptional()
  @IsUUID()
  voiceId?: string;
}

export class ListeningPositionResponseDto {
  chunkIndex!: number;
  charOffset!: number;
  audioOffsetMs!: number;
  progressPct!: number;
  voiceId?: string | null;
  updatedAt!: string;
}
