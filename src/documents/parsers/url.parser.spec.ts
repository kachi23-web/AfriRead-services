const mockReadabilityParse = jest.fn();
const mockJSDOMResult = jest.fn();

jest.mock('jsdom', () => ({
  JSDOM: class {
    window: { document: unknown };
    constructor(...args: unknown[]) {
      const result = mockJSDOMResult(...args);
      this.window = result.window;
    }
  },
}));

jest.mock('@mozilla/readability', () => ({
  Readability: class {
    private doc: unknown;
    constructor(doc: unknown) {
      this.doc = doc;
    }
    parse() {
      return mockReadabilityParse(this.doc);
    }
  },
}));

jest.mock('axios');

import { UrlParser } from './url.parser';
import axios from 'axios';

const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('UrlParser', () => {
  let parser: UrlParser;

  beforeEach(() => {
    parser = new UrlParser();
    jest.clearAllMocks();
  });

  it('should extract article content and title from a URL', async () => {
    const html = '<html><body><p>Article content</p></body></html>';
    mockedAxios.get.mockResolvedValue({ data: html });

    const mockDocument = { body: 'mock' };
    mockJSDOMResult.mockReturnValue({ window: { document: mockDocument } });
    mockReadabilityParse.mockReturnValue({
      textContent: '  Article content  ',
      title: 'Article Title',
    });

    const result = await parser.parse('https://example.com/article');

    expect(result.text).toBe('Article content');
    expect(result.title).toBe('Article Title');
    expect(mockedAxios.get).toHaveBeenCalledWith(
      'https://example.com/article',
      expect.objectContaining({
        timeout: 15_000,
        responseType: 'text',
      }),
    );
    expect(mockJSDOMResult).toHaveBeenCalledWith(html, { url: 'https://example.com/article' });
  });

  it('should throw when content cannot be extracted', async () => {
    mockedAxios.get.mockResolvedValue({ data: '<html></html>' });
    mockJSDOMResult.mockReturnValue({ window: { document: {} } });
    mockReadabilityParse.mockReturnValue(null);

    await expect(parser.parse('https://example.com/empty')).rejects.toThrow(
      'Could not extract article content from the provided URL',
    );
  });

  it('should return undefined title when article has no title', async () => {
    mockedAxios.get.mockResolvedValue({ data: '<html><body>Text</body></html>' });
    mockJSDOMResult.mockReturnValue({ window: { document: {} } });
    mockReadabilityParse.mockReturnValue({
      textContent: 'Some text',
      title: '',
    });

    const result = await parser.parse('https://example.com/no-title');

    expect(result.text).toBe('Some text');
    expect(result.title).toBeUndefined();
  });
});
