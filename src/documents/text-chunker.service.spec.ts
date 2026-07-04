import { TextChunkerService } from './text-chunker.service';
import { TextChunk } from './interfaces/text-chunk.interface';

describe('TextChunkerService', () => {
  let service: TextChunkerService;

  beforeEach(() => {
    service = new TextChunkerService();
  });

  describe('chunkText', () => {
    it('should return an empty array for empty text', () => {
      expect(service.chunkText('', 'eng')).toEqual([]);
      expect(service.chunkText('   ', 'eng')).toEqual([]);
    });

    it('should return a single chunk for short text', () => {
      const result = service.chunkText('Hello world.', 'eng');
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        index: 0,
        text: 'Hello world.',
        charCount: 12,
        prev: '',
        next: '',
      });
    });

    it('should split on period sentence boundaries', () => {
      const sentence1 = 'A'.repeat(500) + '.';
      const sentence2 = 'B'.repeat(500) + '.';
      const text = `${sentence1} ${sentence2}`;

      const result = service.chunkText(text, 'eng');
      expect(result.length).toBeGreaterThan(1);
      result.forEach((chunk) => {
        expect(chunk.charCount).toBeLessThanOrEqual(900);
      });
    });

    it('should split on exclamation mark boundaries', () => {
      const sentence1 = 'A'.repeat(500) + '!';
      const sentence2 = 'B'.repeat(500) + '!';
      const text = `${sentence1} ${sentence2}`;

      const result = service.chunkText(text, 'eng');
      expect(result.length).toBeGreaterThan(1);
    });

    it('should split on question mark boundaries', () => {
      const sentence1 = 'A'.repeat(500) + '?';
      const sentence2 = 'B'.repeat(500) + '?';
      const text = `${sentence1} ${sentence2}`;

      const result = service.chunkText(text, 'eng');
      expect(result.length).toBeGreaterThan(1);
    });

    it('should split on Ethiopic full stop (።)', () => {
      const sentence1 = 'A'.repeat(500) + '።';
      const sentence2 = 'B'.repeat(500) + '።';
      const text = `${sentence1} ${sentence2}`;

      const result = service.chunkText(text, 'amh');
      expect(result.length).toBeGreaterThan(1);
    });

    it('should split on CJK full stop (。)', () => {
      const sentence1 = 'A'.repeat(500) + '。';
      const sentence2 = 'B'.repeat(500) + '。';
      const text = `${sentence1} ${sentence2}`;

      const result = service.chunkText(text, 'zho');
      expect(result.length).toBeGreaterThan(1);
    });

    it('should never exceed 900 characters per chunk', () => {
      // Create a very long sentence with no boundaries
      const longText = 'A'.repeat(2000);
      const result = service.chunkText(longText, 'eng');

      result.forEach((chunk) => {
        expect(chunk.charCount).toBeLessThanOrEqual(900);
      });
    });

    it('should assign correct index values', () => {
      const text = 'First sentence. Second sentence. Third sentence. Fourth sentence. Fifth sentence.';
      const result = service.chunkText(text, 'eng');

      result.forEach((chunk, i) => {
        expect(chunk.index).toBe(i);
      });
    });

    it('should set prev context to last 150 chars of previous chunk', () => {
      const sentence1 = 'A'.repeat(500) + '.';
      const sentence2 = 'B'.repeat(500) + '.';
      const text = `${sentence1} ${sentence2}`;

      const result = service.chunkText(text, 'eng');
      expect(result.length).toBeGreaterThan(1);
      expect(result[0].prev).toBe('');
      expect(result[1].prev).toBe(result[0].text.slice(-150));
    });

    it('should set next context to first 150 chars of next chunk', () => {
      const sentence1 = 'A'.repeat(500) + '.';
      const sentence2 = 'B'.repeat(500) + '.';
      const text = `${sentence1} ${sentence2}`;

      const result = service.chunkText(text, 'eng');
      expect(result.length).toBeGreaterThan(1);
      expect(result[0].next).toBe(result[1].text.slice(0, 150));
      expect(result[result.length - 1].next).toBe('');
    });

    it('should apply NFC normalization for Yoruba (yor)', () => {
      // Yoruba text with decomposed diacritics (NFD)
      const nfdText = 'E\u0323ko\u0301 ni\u0301 ile\u0300.';
      const result = service.chunkText(nfdText, 'yor');

      expect(result[0].text).toBe(nfdText.normalize('NFC'));
    });

    it('should apply NFC normalization for Ewe (ewe)', () => {
      const nfdText = 'E\u0256e ga.';
      const result = service.chunkText(nfdText, 'ewe');

      expect(result[0].text).toBe(nfdText.normalize('NFC'));
    });

    it('should apply NFC normalization for Twi (twi)', () => {
      const nfdText = 'Me\u0300 ko\u0323.';
      const result = service.chunkText(nfdText, 'twi');

      expect(result[0].text).toBe(nfdText.normalize('NFC'));
    });

    it('should apply NFC normalization for Igbo (igb)', () => {
      const nfdText = 'I\u0323 bu\u0323.';
      const result = service.chunkText(nfdText, 'igb');

      expect(result[0].text).toBe(nfdText.normalize('NFC'));
    });

    it('should NOT apply NFC normalization for non-tonal languages', () => {
      // NFD text that should stay as-is for English
      const nfdText = 'cafe\u0301.';
      const result = service.chunkText(nfdText, 'eng');

      expect(result[0].text).toBe(nfdText);
    });

    it('should set charCount correctly', () => {
      const text = 'Hello world.';
      const result = service.chunkText(text, 'eng');

      expect(result[0].charCount).toBe(result[0].text.length);
    });
  });

  describe('preserveDiacritics', () => {
    it('should apply NFC normalization', () => {
      // o + combining acute accent in NFD
      const nfd = 'o\u0301';
      const nfc = nfd.normalize('NFC');

      expect(service.preserveDiacritics(nfd)).toBe(nfc);
    });

    it('should be idempotent for already-NFC text', () => {
      const nfcText = 'Ẹkọ́ ní ilẹ̀.';
      expect(service.preserveDiacritics(nfcText)).toBe(nfcText);
    });
  });
});
