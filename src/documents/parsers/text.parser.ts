import { Injectable } from '@nestjs/common';
import { ParseResult } from '../interfaces/parser.interface.js';

@Injectable()
export class TextParser {
  parse(text: string, title?: string): ParseResult {
    return {
      text,
      title,
    };
  }
}
