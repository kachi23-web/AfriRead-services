import { IsString, IsOptional, IsUrl } from 'class-validator';

export class UpdateDocumentDto {
  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  langCode?: string;

  @IsUrl()
  @IsOptional()
  coverUrl?: string;
}
