import { BadRequestException } from '@nestjs/common';
import path from 'node:path';
import mammoth from 'mammoth';
import { extractText as extractPdfText } from 'unpdf';
import type { UploadedBinaryFile } from '../media/local-file-storage.util.js';

const MAX_KNOWLEDGE_DOC_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_EXTS = new Set(['.txt', '.md', '.pdf', '.docx']);

export const MAX_KNOWLEDGE_UPLOAD_BYTES = MAX_KNOWLEDGE_DOC_BYTES;

export interface ExtractedDocumentResult {
  text: string;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
}

/**
 * Extracts plain text from uploaded TXT, MD, PDF, or DOCX files using pure-JS parsers
 * so Knowledge Base documents can be chunked and vector-embedded immediately.
 */
export async function extractTextFromUploadedDocument(
  file: UploadedBinaryFile | undefined,
): Promise<ExtractedDocumentResult> {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new BadRequestException('Please upload a non-empty document file.');
  }
  if (file.size > MAX_KNOWLEDGE_DOC_BYTES) {
    throw new BadRequestException('Document exceeds the 10 MB size limit.');
  }

  const originalName = (file.originalname || 'document').trim();
  const ext = path.extname(originalName).toLowerCase();
  if (!ALLOWED_EXTS.has(ext)) {
    throw new BadRequestException(
      `Unsupported file format "${ext || 'unknown'}". Allowed formats: TXT, MD, PDF, DOCX.`,
    );
  }

  let extracted = '';
  let fileType = file.mimetype || ext.slice(1).toUpperCase();

  try {
    if (ext === '.txt' || ext === '.md') {
      extracted = file.buffer.toString('utf8');
      fileType = ext === '.md' ? 'text/markdown' : 'text/plain';
    } else if (ext === '.pdf') {
      const result = await extractPdfText(new Uint8Array(file.buffer), {
        mergePages: true,
      });
      extracted = Array.isArray(result.text)
        ? result.text.join('\n\n')
        : String(result.text ?? '');
      fileType = 'application/pdf';
    } else if (ext === '.docx') {
      const result = await mammoth.extractRawText({ buffer: file.buffer });
      extracted = result.value ?? '';
      fileType =
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Parser error';
    throw new BadRequestException(
      `Could not extract text from "${originalName}": ${msg}`,
    );
  }

  const normalized = extracted
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .trim();

  if (!normalized) {
    throw new BadRequestException(
      `No selectable text was found in "${originalName}". If it is a scanned PDF, please paste the text manually.`,
    );
  }

  // Respect CreateKnowledgeSourceDto's 100k char ceiling cleanly.
  const bounded =
    normalized.length > 100_000 ? normalized.slice(0, 100_000) : normalized;

  return {
    text: bounded,
    fileName: originalName.slice(0, 255),
    fileType: fileType.slice(0, 80),
    fileSizeBytes: file.size,
  };
}
