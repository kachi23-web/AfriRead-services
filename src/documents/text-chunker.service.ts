import { Injectable } from '@nestjs/common';
import { TextChunk } from './interfaces/text-chunk.interface.js';

/** Maximum characters per chunk */
const MAX_CHUNK_CHARS = 900;

/** Maximum characters for prev/next context fields */
const CONTEXT_CHARS = 150;

/** Sentence boundary pattern: splits after `.`, `!`, `?`, `።` (Ethiopic), `。` (CJK) */
const SENTENCE_BOUNDARY_RE = /(?<=[.!?።。])\s+/;

/** Language codes that require NFC normalization for diacritics preservation */
const TONAL_LANG_CODES = new Set(['yor', 'ewe', 'twi', 'igb']);

@Injectable()
export class TextChunkerService {
  /**
   * Splits raw text into chunks of at most 900 characters on sentence boundaries,
   * applying NFC normalization for tonal African languages.
   */
  chunkText(rawText: string, langCode: string): TextChunk[] {
    if (!rawText || rawText.trim().length === 0) {
      return [];
    }

    const isTonal = TONAL_LANG_CODES.has(langCode);
    const normalizedText = isTonal ? this.preserveDiacritics(rawText) : rawText;

    const sentences = this.splitSentences(normalizedText);
    const rawChunks = this.buildChunks(sentences);

    return rawChunks.map((text, index, arr) => ({
      index,
      text,
      charCount: text.length,
      prev: index > 0 ? arr[index - 1].slice(-CONTEXT_CHARS) : '',
      next: index < arr.length - 1 ? arr[index + 1].slice(0, CONTEXT_CHARS) : '',
    }));
  }

  /**
   * Applies NFC Unicode normalization to preserve diacritical marks
   * for tonal African languages (Yoruba, Ewe, Twi, Igbo).
   */
  preserveDiacritics(text: string): string {
    return text.normalize('NFC');
  }

  /**
   * Splits text on sentence boundaries while preserving the delimiters.
   */
  private splitSentences(text: string): string[] {
    const parts = text.split(SENTENCE_BOUNDARY_RE);
    return parts.filter((part) => part.length > 0);
  }

  /**
   * Groups sentences into chunks respecting the max 900 character limit.
   * If a single sentence exceeds the limit, it is split at character boundaries.
   */
  private buildChunks(sentences: string[]): string[] {
    const chunks: string[] = [];
    let current = '';

    for (const sentence of sentences) {
      // If adding this sentence would exceed the limit
      if (current.length > 0 && current.length + 1 + sentence.length > MAX_CHUNK_CHARS) {
        chunks.push(current.trim());
        current = '';
      }

      // Handle sentences longer than MAX_CHUNK_CHARS by splitting them
      if (sentence.length > MAX_CHUNK_CHARS) {
        if (current.length > 0) {
          chunks.push(current.trim());
          current = '';
        }
        // Split the oversized sentence into MAX_CHUNK_CHARS pieces
        let remaining = sentence;
        while (remaining.length > MAX_CHUNK_CHARS) {
          chunks.push(remaining.slice(0, MAX_CHUNK_CHARS));
          remaining = remaining.slice(MAX_CHUNK_CHARS);
        }
        if (remaining.length > 0) {
          current = remaining;
        }
      } else {
        current = current.length > 0 ? `${current} ${sentence}` : sentence;
      }
    }

    if (current.trim().length > 0) {
      chunks.push(current.trim());
    }

    return chunks;
  }
}
