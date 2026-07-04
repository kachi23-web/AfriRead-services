import { IsString, IsNotEmpty } from 'class-validator';

export class CreateDocumentPasteDto {
  @IsString()
  @IsNotEmpty()
  text!: string;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsString()
  @IsNotEmpty()
  langCode!: string;
}
