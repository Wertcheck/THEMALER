/** Content-based type detection and metadata removal. Client-declared types are never trusted. */
export type MediaType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic' | 'application/pdf';

export function detectType(b: Buffer): MediaType | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 4, 8) === 'ftyp' && /^(heic|heix|hevc|mif1|heim|heis)$/.test(b.toString('latin1', 8, 12))) return 'image/heic';
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

/**
 * Removes location and camera metadata from JPEG, PNG and WebP.
 * HEIC and PDF are stored unchanged (documented limitation). Throws on malformed structure.
 */
export function stripMetadata(data: Buffer, type: MediaType): Buffer {
  if (type === 'image/jpeg') return stripJpeg(data);
  if (type === 'image/png') return stripPng(data);
  if (type === 'image/webp') return stripWebp(data);
  return data;
}

export class MalformedFileError extends Error {}

/** Upper bound for segments/chunks; real photos stay far below it. */
const MAX_PARTS = 5000;

function stripJpeg(b: Buffer): Buffer {
  const out: Buffer[] = [b.subarray(0, 2)];
  let orientation = 1;
  let scanned = false;
  let parts = 0;
  let i = 2;
  while (i + 1 < b.length) {
    if (++parts > MAX_PARTS || b[i] !== 0xff) throw new MalformedFileError('jpeg marker');
    const marker = b[i + 1]!;
    if (marker === 0xff) { i += 1; continue; }
    // End of the primary image: whatever follows (second images, video, private data) is dropped.
    if (marker === 0xd9) break;
    if (i + 4 > b.length) throw new MalformedFileError('jpeg segment');
    const length = b.readUInt16BE(i + 2);
    if (length < 2 || i + 2 + length > b.length) throw new MalformedFileError('jpeg segment');
    let end = i + 2 + length;
    const segment = b.subarray(i, end);
    if (marker === 0xda) {
      // Entropy-coded data runs to the next marker that is neither stuffing nor a restart marker.
      let next = b.indexOf(0xff, end);
      while (next >= 0 && next + 1 < b.length && (b[next + 1] === 0 || (b[next + 1]! >= 0xd0 && b[next + 1]! <= 0xd7))) {
        next = b.indexOf(0xff, next + 2);
      }
      end = next >= 0 && next + 1 < b.length ? next : b.length;
      out.push(b.subarray(i, end));
      scanned = true;
    } else if (marker === 0xe1) {
      orientation = readOrientation(segment) ?? orientation;
    } else if (marker === 0xe0) {
      // JFIF header without its embedded thumbnail, which may show the uncropped picture.
      if (segment.toString('latin1', 4, 9) === 'JFIF\0' && segment.length >= 18) out.push(withoutThumbnail(segment));
    } else if (keepJpegSegment(marker, segment)) {
      out.push(segment);
    }
    i = end;
  }
  if (!scanned) throw new MalformedFileError('jpeg without image data');
  out.push(Buffer.from([0xff, 0xd9]));
  if (orientation > 1) out.splice(1, 0, orientationSegment(orientation));
  return Buffer.concat(out);
}

/** Of the application segments only JFIF, the colour profile and Adobe's colour transform survive. */
function keepJpegSegment(marker: number, segment: Buffer): boolean {
  if (marker === 0xfe) return false;
  if (marker < 0xe0 || marker > 0xef) return true;
  if (marker === 0xe2) return segment.toString('latin1', 4, 16) === 'ICC_PROFILE\0';
  return marker === 0xee && segment.toString('latin1', 4, 9) === 'Adobe';
}

function withoutThumbnail(segment: Buffer): Buffer {
  const header = Buffer.from(segment.subarray(0, 18));
  header.writeUInt16BE(16, 2);
  header.writeUInt16BE(0, 16); // thumbnail width and height
  return header;
}

function readOrientation(segment: Buffer): number | null {
  if (segment.toString('latin1', 4, 10) !== 'Exif\0\0') return null;
  const tiff = segment.subarray(10);
  if (tiff.length < 8) return null;
  const le = tiff.toString('latin1', 0, 2) === 'II';
  const u16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o: number) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return null;
  const count = u16(ifd);
  for (let n = 0; n < count; n++) {
    const entry = ifd + 2 + n * 12;
    if (entry + 12 > tiff.length) return null;
    if (u16(entry) === 0x0112) {
      const value = u16(entry + 8);
      return value >= 1 && value <= 8 ? value : null;
    }
  }
  return null;
}

function orientationSegment(orientation: number): Buffer {
  const segment = Buffer.from([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d, 0x00, 0x2a,
    0x00, 0x00, 0x00, 0x08, 0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);
  segment.writeUInt16BE(orientation, 28);
  return segment;
}

function stripPng(b: Buffer): Buffer {
  const keep = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'pHYs', 'bKGD']);
  const out: Buffer[] = [b.subarray(0, 8)];
  let i = 8;
  let parts = 0;
  while (i + 12 <= b.length) {
    if (++parts > MAX_PARTS) throw new MalformedFileError('png chunks');
    const length = b.readUInt32BE(i);
    const end = i + 12 + length;
    if (end > b.length) break;
    const type = b.toString('latin1', i + 4, i + 8);
    if (keep.has(type)) out.push(b.subarray(i, end));
    if (type === 'IEND') return Buffer.concat(out);
    i = end;
  }
  throw new MalformedFileError('png structure');
}

function stripWebp(b: Buffer): Buffer {
  const out: Buffer[] = [];
  let i = 12;
  let parts = 0;
  while (i + 8 <= b.length) {
    if (++parts > MAX_PARTS) throw new MalformedFileError('webp chunks');
    const type = b.toString('latin1', i, i + 4);
    const length = b.readUInt32LE(i + 4);
    const end = i + 8 + length + (length % 2);
    if (i + 8 + length > b.length) throw new MalformedFileError('webp chunk');
    if (['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP'].includes(type)) {
      const chunk = Buffer.from(b.subarray(i, end));
      if (type === 'VP8X' && chunk.length > 8) chunk[8] = chunk[8]! & ~0x0c; // clear EXIF and XMP flags
      out.push(chunk);
    }
    i = end;
  }
  if (out.length === 0) throw new MalformedFileError('webp without chunks');
  const body = Buffer.concat(out);
  const head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1');
  head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}
