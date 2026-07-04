import { TextParser } from './text.parser';

describe('TextParser', () => {
  let parser: TextParser;

  beforeEach(() => {
    parser = new TextParser();
  });

  it('should return the text as-is', () => {
    const result = parser.parse('Hello world');
    expect(result.text).toBe('Hello world');
  });

  it('should include the title when provided', () => {
    const result = parser.parse('Some content', 'My Title');
    expect(result.text).toBe('Some content');
    expect(result.title).toBe('My Title');
  });

  it('should return undefined title when not provided', () => {
    const result = parser.parse('Just text');
    expect(result.title).toBeUndefined();
  });

  it('should handle empty string', () => {
    const result = parser.parse('');
    expect(result.text).toBe('');
  });
});
