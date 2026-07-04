import { IsString, IsOptional, IsNumberString } from 'class-validator';

export class QueryDocumentsDto {
  @IsString()
  @IsOptional()
  lang?: string;

  @IsString()
  @IsOptional()
  status?: string;

  @IsNumberString()
  @IsOptional()
  page?: string;

  @IsNumberString()
  @IsOptional()
  limit?: string;
}
