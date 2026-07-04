export class DocumentDto {
  id!: string;
  title!: string;
  author?: string | null;
  sourceType!: string;
  langCode!: string;
  wordCount?: number | null;
  chapterCount!: number;
  status!: string;
  errorMessage?: string | null;
  coverUrl?: string | null;
  createdAt!: string;
  updatedAt!: string;
}
