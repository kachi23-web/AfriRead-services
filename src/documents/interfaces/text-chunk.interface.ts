/**
 * Represents a single chunk of text after sentence-boundary splitting.
 */
export interface TextChunk {
  /** Zero-based index of this chunk within the document */
  index: number;

  /** The chunk text content (max 900 characters) */
  text: string;

  /** Character count of the text field */
  charCount: number;

  /** Last 150 characters of the previous chunk (empty string for first chunk) */
  prev: string;

  /** First 150 characters of the next chunk (empty string for last chunk) */
  next: string;
}
