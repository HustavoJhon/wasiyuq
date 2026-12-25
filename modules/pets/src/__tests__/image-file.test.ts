import { describe, expect, test } from "bun:test";
import { sanitizeImage } from "../domain/image-file";
import { jpeg, jpegProgressive, png, webp, webpLossless } from "./fixtures";

const text = (value: string) => new TextEncoder().encode(value);
const join = (...parts: Uint8Array[]) => Uint8Array.from(Buffer.concat(parts));
const contains = (bytes: Uint8Array, needle: string) => Buffer.from(bytes).includes(needle);
const SECRET = "GPS-13.5167-71.9781";

const u16 = (n: number) => Uint8Array.from([n >> 8, n & 0xff]);
const u32 = (n: number) => Uint8Array.from([n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]);
const u32le = (n: number) => u32(n).reverse();
const jpegSegment = (marker: number, payload: Uint8Array) => join(Uint8Array.from([0xff, marker]), u16(payload.length + 2), payload);
/** Little-endian EXIF block (as phones write it) with an orientation tag followed by a fake location. */
const exif = (orientation: number) =>
  join(text("Exif\0\0II"), Uint8Array.from([0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0, 0, 0, 0]), text(SECRET));
const withSegments = (...segments: Uint8Array[]) => join(jpeg.subarray(0, 2), ...segments, jpeg.subarray(2));

describe("image sanitizer", () => {
  test("recognizes each format by content and reads its size", () => {
    expect(sanitizeImage(jpeg)).toMatchObject({ contentType: "image/jpeg", width: 3, height: 2 });
    expect(sanitizeImage(png)).toMatchObject({ contentType: "image/png", width: 3, height: 2 });
    expect(sanitizeImage(webp)).toMatchObject({ contentType: "image/webp", width: 3, height: 2 });
    expect(sanitizeImage(webpLossless)).toMatchObject({ contentType: "image/webp", width: 3, height: 2 });
    expect(sanitizeImage(jpegProgressive)).toMatchObject({ width: 40, height: 30 });
  });

  test("files without metadata survive untouched", () => {
    for (const file of [jpeg, jpegProgressive, webp]) expect(sanitizeImage(file)!.bytes).toEqual(file);
  });

  test("JPEG: location, comments and trailing data are removed", () => {
    const dirty = join(withSegments(jpegSegment(0xe1, exif(1)), jpegSegment(0xfe, text(SECRET)), jpegSegment(0xed, text(SECRET))), text(SECRET));
    expect(contains(dirty, SECRET)).toBe(true);
    expect(sanitizeImage(dirty)!.bytes).toEqual(jpeg);
  });

  test("JPEG: orientation is kept, so rotated phone photos still display upright", () => {
    const clean = sanitizeImage(withSegments(jpegSegment(0xe1, exif(6))))!;
    expect(clean).toMatchObject({ width: 2, height: 3 });
    expect(contains(clean.bytes, SECRET)).toBe(false);
    // Sanitizing again reads the same orientation back from the rebuilt tag.
    expect(sanitizeImage(clean.bytes)).toMatchObject({ width: 2, height: 3 });
  });

  test("PNG: text and EXIF chunks are removed", () => {
    const chunk = (type: string, data: Uint8Array) => join(u32(data.length), text(type), data, u32(0));
    const dirty = join(png.subarray(0, 33), chunk("tEXt", text(SECRET)), chunk("eXIf", text(SECRET)), png.subarray(33));
    const clean = sanitizeImage(dirty)!;
    expect(contains(clean.bytes, SECRET)).toBe(false);
    expect(clean.bytes).toEqual(sanitizeImage(png)!.bytes);
  });

  test("WebP: EXIF and XMP chunks are removed and their flags cleared", () => {
    const chunk = (type: string, data: Uint8Array) => join(text(type), u32le(data.length), data, new Uint8Array(data.length % 2));
    const body = join(
      text("WEBP"),
      chunk("VP8X", Uint8Array.from([0x0c, 0, 0, 0, 2, 0, 0, 1, 0, 0])),
      webp.subarray(12),
      chunk("EXIF", text(SECRET)),
      chunk("XMP ", text(SECRET)),
    );
    const clean = sanitizeImage(join(text("RIFF"), u32le(body.length), body))!;
    expect(clean).toMatchObject({ contentType: "image/webp", width: 3, height: 2 });
    expect(contains(clean.bytes, SECRET)).toBe(false);
    expect(clean.bytes[20]).toBe(0);
    expect(new DataView(clean.bytes.buffer).getUint32(4, true)).toBe(clean.bytes.length - 8);
  });

  test("everything else is rejected: other types, disguised scripts, truncated files and bombs", () => {
    expect(sanitizeImage(text("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"))).toBeNull();
    expect(sanitizeImage(text("GIF89a.........................."))).toBeNull();
    expect(sanitizeImage(new Uint8Array())).toBeNull();
    for (const file of [jpeg, jpegProgressive, png, webp, webpLossless]) {
      for (let length = 0; length < file.length - 1; length++) expect(sanitizeImage(file.slice(0, length))).toBeNull();
    }
    const bomb = png.slice();
    bomb.set(u32(60_000), 16);
    expect(sanitizeImage(bomb)).toBeNull();
  });
});
