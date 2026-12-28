import path from 'node:path';
import { BadRequestException } from '@nestjs/common';
import { MediaType } from '../../generated/prisma/enums.js';

export const MAX_UPLOAD_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export const SAFE_STORAGE_KEY_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif|mp4|webm|pdf|docx|txt)$/;

export interface UploadedBinaryFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

interface AllowedMimeSpec {
  ext: string;
  mediaType: MediaType;
  matchesSignature: (buf: Buffer) => boolean;
}

function hasPrefix(buf: Buffer, bytes: number[]): boolean {
  if (buf.length < bytes.length) return false;
  return bytes.every((byte, idx) => buf[idx] === byte);
}

function isPlainTextBuffer(buf: Buffer): boolean {
  if (buf.includes(0)) return false;
  const decoded = new TextDecoder('utf-8', { fatal: true });
  try {
    decoded.decode(buf);
    return true;
  } catch {
    return false;
  }
}

const ALLOWED_MIME_SPECS: Record<string, AllowedMimeSpec> = {
  'image/jpeg': {
    ext: 'jpg',
    mediaType: MediaType.IMAGE,
    matchesSignature: (buf) => hasPrefix(buf, [0xff, 0xd8, 0xff]),
  },
  'image/png': {
    ext: 'png',
    mediaType: MediaType.IMAGE,
    matchesSignature: (buf) =>
      hasPrefix(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  'image/webp': {
    ext: 'webp',
    mediaType: MediaType.IMAGE,
    matchesSignature: (buf) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  'image/gif': {
    ext: 'gif',
    mediaType: MediaType.IMAGE,
    matchesSignature: (buf) => {
      if (buf.length < 6) return false;
      const head = buf.subarray(0, 6).toString('ascii');
      return head === 'GIF87a' || head === 'GIF89a';
    },
  },
  'video/mp4': {
    ext: 'mp4',
    mediaType: MediaType.VIDEO,
    matchesSignature: (buf) =>
      buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp',
  },
  'video/webm': {
    ext: 'webm',
    mediaType: MediaType.VIDEO,
    matchesSignature: (buf) => hasPrefix(buf, [0x1a, 0x45, 0xdf, 0xa3]),
  },
  'application/pdf': {
    ext: 'pdf',
    mediaType: MediaType.DOCUMENT,
    matchesSignature: (buf) =>
      buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-',
  },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
    ext: 'docx',
    mediaType: MediaType.DOCUMENT,
    matchesSignature: (buf) => hasPrefix(buf, [0x50, 0x4b, 0x03, 0x04]),
  },
  'text/plain': {
    ext: 'txt',
    mediaType: MediaType.DOCUMENT,
    matchesSignature: (buf) => isPlainTextBuffer(buf),
  },
};

export const ALLOWED_UPLOAD_MIME_TYPES = Object.keys(ALLOWED_MIME_SPECS);

export function sanitizeOriginalFileName(rawName: string): string {
  const base = path.posix.basename(rawName.replace(/\\/g, '/')).trim();
  const unsafeChars = '<>:"/\\|?*';
  const cleaned = Array.from(base)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code < 32 || code === 127 || unsafeChars.includes(ch) ? '_' : ch;
    })
    .join('');
  const trimmed = cleaned.slice(0, 200).trim();
  return trimmed || 'upload';
}

export function validateAndInspectUploadedFile(
  file: UploadedBinaryFile | undefined,
): {
  safeExt: string;
  mimeType: string;
  mediaType: MediaType;
  sanitizedOriginalName: string;
} {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new BadRequestException('A non-empty file upload is required.');
  }

  if (
    file.size > MAX_UPLOAD_FILE_BYTES ||
    file.buffer.length > MAX_UPLOAD_FILE_BYTES
  ) {
    throw new BadRequestException(
      'Uploaded file exceeds the 10 MB size limit.',
    );
  }

  const normalizedMime = (file.mimetype ?? '').trim().toLowerCase();
  const spec = ALLOWED_MIME_SPECS[normalizedMime];
  if (!spec) {
    throw new BadRequestException(
      `Unsupported file MIME type "${normalizedMime}". Allowed types: JPEG, PNG, WebP, GIF, MP4, WebM, PDF, DOCX, TXT.`,
    );
  }

  if (!spec.matchesSignature(file.buffer)) {
    throw new BadRequestException(
      `File binary contents do not match declared MIME type "${normalizedMime}".`,
    );
  }

  return {
    safeExt: spec.ext,
    mimeType: normalizedMime,
    mediaType: spec.mediaType,
    sanitizedOriginalName: sanitizeOriginalFileName(
      file.originalname || 'file',
    ),
  };
}

export function resolveSafeStoragePath(
  uploadRoot: string,
  storageKey: string,
): string {
  if (!SAFE_STORAGE_KEY_REGEX.test(storageKey)) {
    throw new BadRequestException('Invalid media storage key.');
  }
  const rootDir = path.resolve(uploadRoot);
  const targetPath = path.resolve(rootDir, storageKey);
  if (!targetPath.startsWith(`${rootDir}${path.sep}`)) {
    throw new BadRequestException('Invalid media storage path.');
  }
  return targetPath;
}
