import { MockTTSProvider } from './mock-tts.provider';

describe('MockTTSProvider', () => {
  let provider: MockTTSProvider;

  beforeEach(() => {
    provider = new MockTTSProvider();
  });

  it('should have id "mock"', () => {
    expect(provider.id).toBe('mock');
  });

  it('should support all target languages', () => {
    expect(provider.languages).toContain('yor');
    expect(provider.languages).toContain('hau');
    expect(provider.languages).toContain('ibo');
    expect(provider.languages).toContain('pcm');
    expect(provider.languages).toContain('swa');
    expect(provider.languages).toContain('eng');
  });

  it('should return a 3-second audio buffer', async () => {
    const result = await provider.synthesize('Hello world', 'eng', 'voice-1', 1.0);

    expect(result.durationMs).toBe(3000);
    expect(result.audioBuffer).toBeInstanceOf(Buffer);
    expect(result.audioBuffer.length).toBeGreaterThan(0);
  });

  it('should return deterministic results for same input', async () => {
    const result1 = await provider.synthesize('Test text', 'yor', 'voice-1', 1.0);
    const result2 = await provider.synthesize('Test text', 'yor', 'voice-1', 1.0);

    expect(result1.audioBuffer.equals(result2.audioBuffer)).toBe(true);
    expect(result1.durationMs).toBe(result2.durationMs);
  });

  it('should return word timestamps matching input words', async () => {
    const text = 'Hello beautiful world';
    const result = await provider.synthesize(text, 'eng', 'voice-1', 1.0);

    expect(result.wordTimestamps).toBeDefined();
    expect(result.wordTimestamps).toHaveLength(3);
    expect(result.wordTimestamps![0].word).toBe('Hello');
    expect(result.wordTimestamps![1].word).toBe('beautiful');
    expect(result.wordTimestamps![2].word).toBe('world');
  });

  it('should have timestamps spanning the full 3-second duration', async () => {
    const result = await provider.synthesize('One two three', 'eng', 'voice-1', 1.0);

    expect(result.wordTimestamps![0].startMs).toBe(0);
    expect(result.wordTimestamps![2].endMs).toBe(3000);
  });

  it('should return empty timestamps for empty text', async () => {
    const result = await provider.synthesize('', 'eng', 'voice-1', 1.0);

    expect(result.wordTimestamps).toEqual([]);
  });

  it('should start buffer with valid MP3 frame header', async () => {
    const result = await provider.synthesize('test', 'eng', 'voice-1', 1.0);

    // MP3 sync word: 0xFF 0xFB
    expect(result.audioBuffer[0]).toBe(0xff);
    expect(result.audioBuffer[1]).toBe(0xfb);
  });
});
