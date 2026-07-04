import { IsString, IsNotEmpty, IsUrl } from 'class-validator';

export class CreateDocumentUrlDto {
  @IsString()
  @IsNotEmpty()
  @IsUrl()
  url!: string;

  @IsString()
  @IsNotEmpty()
  langCode!: string;
}
