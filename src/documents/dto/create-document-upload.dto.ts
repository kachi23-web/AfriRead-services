import { IsString, IsNotEmpty } from 'class-validator';

export class CreateDocumentUploadDto {
  @IsString()
  @IsNotEmpty()
  langCode!: string;
}
