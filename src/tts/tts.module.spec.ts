import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { TtsModule } from './tts.module';
import { TTS_PROVIDERS } from './interfaces';
import { IntronProvider } from './providers/intron.provider';
import { ElevenLabsProvider } from './providers/elevenlabs.provider';
import { GoogleProvider } from './providers/google.provider';
import { LelapaProvider } from './providers/lelapa.provider';
import { MockTTSProvider } from './providers/mock-tts.provider';
import type { TTSProvider } from './interfaces';

describe('TtsModule', () => {
  let module: TestingModule;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true }),
        TtsModule,
      ],
    }).compile();
  });

  afterAll(async () => {
    await module.close();
  });

  it('should resolve IntronProvider', () => {
    const provider = module.get(IntronProvider);
    expect(provider).toBeDefined();
    expect(provider.id).toBe('intron');
    expect(provider.languages).toContain('yor');
  });

  it('should resolve ElevenLabsProvider', () => {
    const provider = module.get(ElevenLabsProvider);
    expect(provider).toBeDefined();
    expect(provider.id).toBe('elevenlabs');
    expect(provider.languages).toContain('eng');
  });

  it('should resolve GoogleProvider', () => {
    const provider = module.get(GoogleProvider);
    expect(provider).toBeDefined();
    expect(provider.id).toBe('google');
    expect(provider.languages).toContain('swa');
  });

  it('should resolve LelapaProvider', () => {
    const provider = module.get(LelapaProvider);
    expect(provider).toBeDefined();
    expect(provider.id).toBe('lelapa');
    expect(provider.languages).toContain('zul');
  });

  it('should resolve MockTTSProvider', () => {
    const provider = module.get(MockTTSProvider);
    expect(provider).toBeDefined();
    expect(provider.id).toBe('mock');
  });

  it('should provide TTS_PROVIDERS array with all production providers', () => {
    const providers = module.get<TTSProvider[]>(TTS_PROVIDERS);
    expect(providers).toHaveLength(4);

    const ids = providers.map((p) => p.id);
    expect(ids).toContain('intron');
    expect(ids).toContain('elevenlabs');
    expect(ids).toContain('google');
    expect(ids).toContain('lelapa');
  });

  it('all providers should implement the TTSProvider interface', () => {
    const providers = module.get<TTSProvider[]>(TTS_PROVIDERS);
    for (const provider of providers) {
      expect(provider.id).toBeDefined();
      expect(provider.languages).toBeInstanceOf(Array);
      expect(typeof provider.synthesize).toBe('function');
    }
  });
});
