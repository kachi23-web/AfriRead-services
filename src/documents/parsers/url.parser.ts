import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import { ParseResult } from '../interfaces/parser.interface.js';

@Injectable()
export class UrlParser {
  async parse(url: string): Promise<ParseResult> {
    const response = await axios.get<string>(url, {
      headers: { 'User-Agent': 'AfriRead/1.0' },
      timeout: 15_000,
      responseType: 'text',
    });

    const dom = new JSDOM(response.data, { url });
    const reader = new Readability(dom.window.document);
    const article = reader.parse();

    if (!article || !article.textContent) {
      throw new Error('Could not extract article content from the provided URL');
    }

    return {
      text: article.textContent.trim(),
      title: article.title || undefined,
    };
  }
}
