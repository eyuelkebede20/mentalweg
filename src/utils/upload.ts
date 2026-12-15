import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getPrivateReceiptsDir, getUploadsDir } from './paths';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

type AllowedImageExt = 'jpg' | 'png' | 'webp';
type AllowedDocExt = AllowedImageExt | 'pdf' | 'docx' | 'doc' | 'csv' | 'txt';

function detectImageExtension(buf: Buffer): AllowedImageExt | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function detectDocumentExtension(buf: Buffer, hintExt: string): AllowedDocExt | null {
  const img = detectImageExtension(buf);
  if (img) return img;

  // PDF: %PDF-
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'pdf';
  }
  // DOCX (ZIP): PK\x03\x04
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    return 'docx';
  }
  // Legacy DOC (OLE2): D0 CF 11 E0 A1 B1 1A E1
  if (
    buf.length >= 8 &&
    buf[0] === 0xd0 &&
    buf[1] === 0xcf &&
    buf[2] === 0x11 &&
    buf[3] === 0xe0
  ) {
    return 'doc';
  }

  // Plain text / CSV only if hint is csv or txt and payload has no binary null bytes or HTML/script tags
  if (hintExt === 'csv' || hintExt === 'txt') {
    if (buf.includes(0)) return null;
    const sample = buf.subarray(0, 4096).toString('utf8');
    if (/<(?:!doctype|html|script|svg|iframe)/i.test(sample)) {
      return null;
    }
    return hintExt;
  }

  return null;
}

export function saveReceiptScreenshot(dataUri: string): string {
  const match = dataUri.match(/^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new Error('Invalid receipt screenshot. Only PNG, JPG, and WebP images are allowed.');
  }

  const buffer = Buffer.from(match[1].replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('Receipt screenshot must be between 1 byte and 5 MB.');
  }

  const ext = detectImageExtension(buffer);
  if (!ext) {
    throw new Error('Invalid image file contents. Only PNG, JPG, and WebP images are allowed.');
  }

  const dir = getPrivateReceiptsDir();
  const filename = `receipt_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return `/api/admin/receipts/${filename}`;
}

export function saveAdminImageUpload(dataUri: string, fileName?: string): string {
  const match = dataUri.match(/^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new Error('Invalid image format. Only PNG, JPG, and WebP images are allowed.');
  }

  const buffer = Buffer.from(match[1].replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('Image must be 5 MB or smaller.');
  }

  const ext = detectImageExtension(buffer);
  if (!ext) {
    throw new Error('File content is not a valid PNG, JPG, or WebP image.');
  }

  const uploadsDir = getUploadsDir();
  const cleanBase = fileName ? path.basename(fileName, path.extname(fileName)).replace(/[^a-zA-Z0-9_-]/g, '') || 'img' : 'img';
  const fileTarget = `${cleanBase}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(uploadsDir, fileTarget), buffer);
  return `/uploads/${fileTarget}`;
}

export function saveAdminDocumentUpload(fileBase64: string, fileName: string) {
  const nameExt = path.extname(fileName).replace('.', '').toLowerCase();
  let hintExt = nameExt;
  let base64Data = fileBase64;

  const dataUriMatch = fileBase64.match(/^data:([^;]+);base64,(.+)$/s);
  if (dataUriMatch) {
    const mime = dataUriMatch[1].toLowerCase();
    base64Data = dataUriMatch[2];
    if (mime.includes('pdf')) hintExt = 'pdf';
    else if (mime.includes('wordprocessingml') || mime.includes('docx')) hintExt = 'docx';
    else if (mime.includes('msword')) hintExt = 'doc';
    else if (mime.includes('png')) hintExt = 'png';
    else if (mime.includes('jpeg') || mime.includes('jpg')) hintExt = 'jpg';
    else if (mime.includes('webp')) hintExt = 'webp';
    else if (mime.includes('csv')) hintExt = 'csv';
    else if (mime.includes('text/plain')) hintExt = 'txt';
  }

  const buffer = Buffer.from(base64Data.replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('Uploaded file must be 5 MB or smaller.');
  }

  const verifiedExt = detectDocumentExtension(buffer, hintExt);
  if (!verifiedExt) {
    throw new Error('Unsupported or unsafe file type. Allowed: PDF, DOCX, DOC, CSV, TXT, PNG, JPG, WebP.');
  }

  const uploadsDir = getUploadsDir();
  const safeBase = path.basename(fileName, path.extname(fileName)).replace(/[^a-zA-Z0-9_-]/g, '_') || 'document';
  const fileTarget = `${safeBase}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${verifiedExt}`;
  fs.writeFileSync(path.join(uploadsDir, fileTarget), buffer);

  const sizeKb = buffer.length / 1024;
  const fileSize = sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${Math.round(sizeKb)} KB`;

  return {
    url: `/uploads/${fileTarget}`,
    fileName: `${safeBase}.${verifiedExt}`,
    fileSize,
    fileType: verifiedExt,
  };
}
