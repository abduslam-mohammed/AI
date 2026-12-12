import path from 'node:path';
import { createRequire } from 'node:module';
import mammoth from 'mammoth';

const require = createRequire(import.meta.url);

export interface ExtractedDocument {
  text: string;
  fileType: 'pdf' | 'docx' | 'txt' | 'md';
}

const SUPPORTED_EXTENSIONS = new Set(['.pdf', '.docx', '.txt', '.md', '.markdown']);

export function isSupportedFile(filename: string): boolean {
  const ext = path.extname(filename).toLowerCase();
  return SUPPORTED_EXTENSIONS.has(ext);
}

export async function extractTextFromBuffer(
  buffer: Buffer,
  originalFilename: string
): Promise<ExtractedDocument> {
  const safeName = path.basename(originalFilename);
  const ext = path.extname(safeName).toLowerCase();

  if (ext === '.pdf') {
    // Load pdf-parse internal implementation directly to avoid its legacy debug test runner
    const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
      data: Buffer
    ) => Promise<{ text: string }>;
    const parsed = await pdfParse(buffer);
    return {
      text: (parsed.text ?? '').trim(),
      fileType: 'pdf',
    };
  }

  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer });
    return {
      text: (result.value ?? '').trim(),
      fileType: 'docx',
    };
  }

  if (ext === '.md' || ext === '.markdown') {
    return {
      text: buffer.toString('utf8').trim(),
      fileType: 'md',
    };
  }

  if (ext === '.txt') {
    return {
      text: buffer.toString('utf8').trim(),
      fileType: 'txt',
    };
  }

  throw new Error(
    `Unsupported file format "${ext}". Supported formats: PDF, DOCX, TXT, Markdown.`
  );
}
