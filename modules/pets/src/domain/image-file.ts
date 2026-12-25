import type { PetImageType } from "@wasiyuq/validation";

/**
 * Validates an uploaded image by its content (never by file name or declared type) and rebuilds it without metadata.
 * Phone photos embed GPS coordinates in EXIF, which would publish where a shelter or a private person lives.
 * Only structural parsing happens here: pixels are not decoded.
 */
export interface SanitizedImage {
  contentType: PetImageType;
  bytes: Uint8Array;
  width: number;
  height: number;
}

/** Guards browsers against decompression bombs. */
const MAX_SIDE = 12_000;
const MAX_PIXELS = 50_000_000;

export function sanitizeImage(input: Uint8Array): SanitizedImage | null {
  let result: SanitizedImage | null = null;
  try {
    result = sanitizeJpeg(input) ?? sanitizePng(input) ?? sanitizeWebp(input);
  } catch (error) {
    // Truncated or malformed structure: reads past the end of the buffer.
    if (!(error instanceof RangeError)) throw error;
  }
  if (!result || result.width < 1 || result.height < 1) return null;
  if (result.width > MAX_SIDE || result.height > MAX_SIDE || result.width * result.height > MAX_PIXELS) return null;
  return result;
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const ascii = (bytes: Uint8Array, start: number, length: number) => String.fromCharCode(...bytes.subarray(start, start + length));

function slice(bytes: Uint8Array, start: number, end: number): Uint8Array {
  if (end > bytes.length || end < start) throw new RangeError("truncated image");
  return bytes.subarray(start, end);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// --- JPEG ---------------------------------------------------------------------------------------------------------

/** APP0 (JFIF) and APP14 (Adobe color transform) affect decoding; APP2 is kept only for ICC profiles. */
function keepJpegSegment(marker: number, payload: Uint8Array): boolean {
  if (marker === 0xfe) return false;
  if (marker < 0xe0 || marker > 0xef) return true;
  return marker === 0xe0 || marker === 0xee || (marker === 0xe2 && ascii(payload, 0, 11) === "ICC_PROFILE");
}

function exifOrientation(payload: Uint8Array): number {
  if (ascii(payload, 0, 6) !== "Exif\0\0") return 1;
  const tiff = payload.subarray(6);
  const view = viewOf(tiff);
  try {
    const little = ascii(tiff, 0, 2) === "II";
    const ifd = view.getUint32(4, little);
    const entries = view.getUint16(ifd, little);
    for (let i = 0; i < entries; i++) {
      const entry = ifd + 2 + i * 12;
      if (view.getUint16(entry, little) === 0x0112) {
        const value = view.getUint16(entry + 8, little);
        return value >= 1 && value <= 8 ? value : 1;
      }
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  return 1;
}

/** The only EXIF tag kept: without it, phone photos would be displayed rotated. */
const orientationSegment = (orientation: number) =>
  Uint8Array.from([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x01,
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);

function sanitizeJpeg(bytes: Uint8Array): SanitizedImage | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  const view = viewOf(bytes);
  const parts: Uint8Array[] = [];
  let width = 0;
  let height = 0;
  let orientation = 1;
  let scans = 0;
  let at = 2;

  for (;;) {
    if (view.getUint8(at) !== 0xff) return null;
    while (view.getUint8(at + 1) === 0xff) at++;
    const marker = view.getUint8(at + 1);
    // Anything after the end marker (embedded previews, motion-photo videos) is dropped.
    if (marker === 0xd9) break;
    const end = at + 2 + view.getUint16(at + 2);
    const segment = slice(bytes, at, end);
    const payload = segment.subarray(4);
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      height = view.getUint16(at + 5);
      width = view.getUint16(at + 7);
    }
    if (marker === 0xe1 && orientation === 1) orientation = exifOrientation(payload);
    if (keepJpegSegment(marker, payload)) parts.push(segment);
    at = end;

    if (marker === 0xda) {
      scans++;
      // Entropy-coded data runs until a marker that is neither a stuffed byte (00) nor a restart (D0-D7).
      const start = at;
      while (view.getUint8(at) !== 0xff || view.getUint8(at + 1) === 0 || (view.getUint8(at + 1) >= 0xd0 && view.getUint8(at + 1) <= 0xd7)) at++;
      parts.push(bytes.subarray(start, at));
    }
  }
  if (scans === 0) return null;

  const rotated = orientation >= 5;
  return {
    contentType: "image/jpeg",
    bytes: concat([Uint8Array.from([0xff, 0xd8]), ...(orientation > 1 ? [orientationSegment(orientation)] : []), ...parts, Uint8Array.from([0xff, 0xd9])]),
    width: rotated ? height : width,
    height: rotated ? width : height,
  };
}

// --- PNG ----------------------------------------------------------------------------------------------------------

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_CHUNKS = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "bKGD", "pHYs"]);

function sanitizePng(bytes: Uint8Array): SanitizedImage | null {
  if (!PNG_SIGNATURE.every((value, index) => bytes[index] === value)) return null;
  const view = viewOf(bytes);
  if (ascii(bytes, 12, 4) !== "IHDR") return null;
  const parts = [bytes.subarray(0, 8)];
  let hasData = false;
  for (let at = 8; ; ) {
    const type = ascii(bytes, at + 4, 4);
    const end = at + 12 + view.getUint32(at);
    const chunk = slice(bytes, at, end);
    if (PNG_CHUNKS.has(type)) parts.push(chunk);
    if (type === "IDAT") hasData = true;
    if (type === "IEND") break;
    at = end;
  }
  if (!hasData) return null;
  return { contentType: "image/png", bytes: concat(parts), width: view.getUint32(16), height: view.getUint32(20) };
}

// --- WebP ---------------------------------------------------------------------------------------------------------

const WEBP_CHUNKS = new Set(["VP8X", "VP8 ", "VP8L", "ALPH", "ICCP", "ANIM", "ANMF"]);
const EXIF_AND_XMP_FLAGS = 0x08 | 0x04;

function sanitizeWebp(bytes: Uint8Array): SanitizedImage | null {
  if (ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") return null;
  const view = viewOf(bytes);
  const riffEnd = 8 + view.getUint32(4, true);
  if (riffEnd > bytes.length) return null;
  const parts: Uint8Array[] = [];
  let size: { width: number; height: number } | null = null;
  let hasData = false;

  for (let at = 12; at + 8 <= riffEnd; ) {
    const type = ascii(bytes, at, 4);
    const length = view.getUint32(at + 4, true);
    const data = at + 8;
    const end = Math.min(data + length + (length % 2), riffEnd);
    const chunk = Uint8Array.from(slice(bytes, at, end));
    if (type === "VP8X") {
      chunk[8] = chunk[8]! & ~EXIF_AND_XMP_FLAGS;
      const uint24 = (offset: number) => view.getUint16(offset, true) | (view.getUint8(offset + 2) << 16);
      size = { width: uint24(data + 4) + 1, height: uint24(data + 7) + 1 };
    } else if (type === "VP8 ") {
      hasData = true;
      size ??= { width: view.getUint16(data + 6, true) & 0x3fff, height: view.getUint16(data + 8, true) & 0x3fff };
    } else if (type === "VP8L") {
      hasData = true;
      const bits = view.getUint32(data + 1, true);
      size ??= { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    } else if (type === "ANMF") hasData = true;
    if (WEBP_CHUNKS.has(type)) parts.push(chunk);
    at = end;
  }
  if (!size || !hasData) return null;

  const body = concat(parts);
  const header = Uint8Array.from(bytes.subarray(0, 12));
  viewOf(header).setUint32(4, body.length + 4, true);
  return { contentType: "image/webp", bytes: concat([header, body]), ...size };
}
