import { Injectable } from '@nestjs/common';
import { PDFParse } from 'pdf-parse';
import { ParseResult } from '../interfaces/parser.interface.js';

@Injectable()
export class PdfParser {
  async parse(buffer: Buffer): Promise<ParseResult> {
    const pdf = new PDFParse({ data: new Uint8Array(buffer) });
    const info = await pdf.getInfo();
    const textResult = await pdf.getText();
    await pdf.destroy();

    return {
      text: textResult.text,
      title: info.info?.Title || undefined,
    };
  }
}
