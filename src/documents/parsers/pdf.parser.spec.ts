import { PdfParser } from './pdf.parser';
import { PDFParse } from 'pdf-parse';

jest.mock('pdf-parse', () => ({
  PDFParse: jest.fn(),
}));

const MockedPDFParse = PDFParse as jest.MockedClass<typeof PDFParse>;

describe('PdfParser', () => {
  let parser: PdfParser;

  beforeEach(() => {
    parser = new PdfParser();
    jest.clearAllMocks();
  });

  it('should extract text and title from a PDF buffer', async () => {
    const mockDestroy = jest.fn();
    const mockGetText = jest.fn().mockResolvedValue({ text: 'Extracted PDF text', pages: [], total: 1 });
    const mockGetInfo = jest.fn().mockResolvedValue({
      info: { Title: 'My PDF Title' },
      total: 1,
    });

    MockedPDFParse.mockImplementation(() => ({
      getText: mockGetText,
      getInfo: mockGetInfo,
      destroy: mockDestroy,
      progress: { loaded: 0, total: 0 },
      getImage: jest.fn(),
      getScreenshot: jest.fn(),
      getTable: jest.fn(),
    }) as unknown as PDFParse);

    const buffer = Buffer.from('fake pdf data');
    const result = await parser.parse(buffer);

    expect(result.text).toBe('Extracted PDF text');
    expect(result.title).toBe('My PDF Title');
    expect(mockDestroy).toHaveBeenCalled();
  });

  it('should return undefined title when PDF has no title metadata', async () => {
    const mockDestroy = jest.fn();
    const mockGetText = jest.fn().mockResolvedValue({ text: 'Some text', pages: [], total: 1 });
    const mockGetInfo = jest.fn().mockResolvedValue({
      info: {},
      total: 1,
    });

    MockedPDFParse.mockImplementation(() => ({
      getText: mockGetText,
      getInfo: mockGetInfo,
      destroy: mockDestroy,
      progress: { loaded: 0, total: 0 },
      getImage: jest.fn(),
      getScreenshot: jest.fn(),
      getTable: jest.fn(),
    }) as unknown as PDFParse);

    const buffer = Buffer.from('fake pdf data');
    const result = await parser.parse(buffer);

    expect(result.text).toBe('Some text');
    expect(result.title).toBeUndefined();
  });
});
