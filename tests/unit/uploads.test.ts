import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectType, MalformedFileError, stripMetadata } from '../../src/modules/uploads/inspect.ts';
import { jpegWithGps, pdf } from '../helpers.ts';

test('types are recognised from content only', () => {
  assert.equal(detectType(jpegWithGps()), 'image/jpeg');
  assert.equal(detectType(pdf()), 'application/pdf');
  assert.equal(detectType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')), null);
  assert.equal(detectType(Buffer.from('<!doctype html><script>alert(1)</script>')), null);
  assert.equal(detectType(Buffer.from('MZ\x90\0\x03\0\0\0\x04\0\0\0')), null);
  assert.equal(detectType(Buffer.alloc(3)), null);
});

test('JPEG loses GPS, comments and appended data but keeps its orientation', () => {
  const clean = stripMetadata(jpegWithGps(), 'image/jpeg');
  assert.ok(!clean.includes('SECRET'));
  assert.ok(clean.includes('JFIF'));
  const exif = clean.indexOf('Exif');
  assert.ok(exif > 0);
  assert.equal(clean.readUInt16BE(exif + 24), 6);
  assert.deepEqual(clean.subarray(-2), Buffer.from([0xff, 0xd9]));
});

test('PNG and WebP metadata chunks are removed', () => {
  const chunk = (type: string, data: string) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); b.write(data, 8, 'latin1');
    return b;
  };
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', '0'.repeat(13)), chunk('eXIf', 'SECRET'), chunk('tEXt', 'SECRET'), chunk('IDAT', 'xx'), chunk('IEND', '')]);
  const cleanPng = stripMetadata(png, 'image/png');
  assert.ok(!cleanPng.includes('SECRET') && cleanPng.includes('IDAT'));

  const riff = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, 'latin1'); head.writeUInt32LE(data.length, 4);
    return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
  };
  const body = Buffer.concat([riff('VP8X', Buffer.from([0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0])), riff('VP8 ', Buffer.from('pixels')), riff('EXIF', Buffer.from('SECRET'))]);
  const webp = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'), body]);
  const cleanWebp = stripMetadata(webp, 'image/webp');
  assert.ok(!cleanWebp.includes('SECRET') && cleanWebp.includes('pixels'));
  assert.equal(cleanWebp.readUInt32LE(4), cleanWebp.length - 8);
  assert.equal(cleanWebp[20], 0);
});

test('broken files are rejected, never passed through', () => {
  assert.throws(() => stripMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0, 0, 0, 0, 0, 0]), 'image/jpeg'), MalformedFileError);
  assert.throws(() => stripMetadata(jpegWithGps().subarray(0, 40), 'image/jpeg'), MalformedFileError);
  assert.throws(() => stripMetadata(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]), 'image/png'), MalformedFileError);
});

test('mutated input never crashes with anything but MalformedFileError', () => {
  const original = jpegWithGps();
  for (let i = 0; i < 3000; i++) {
    const copy = Buffer.from(original);
    copy[2 + ((i * 7) % (copy.length - 2))] = (i * 37) % 256;
    try { stripMetadata(copy, 'image/jpeg'); } catch (e) { assert.ok(e instanceof MalformedFileError, String(e)); }
  }
});

test('JPEG: metadata between scans and in appended images is removed', () => {
  const app1 = Buffer.from([0xff, 0xe1, 0x00, 0x0d, ...Buffer.from('GPS-BETWEEN')]);
  const scan = (body: number[]) => Buffer.from([0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 63, 0, ...body]);
  const first = Buffer.concat([Buffer.from([0xff, 0xd8]), scan([0x11, 0xff, 0x00, 0xff, 0xd0, 0x22]), app1, scan([0x33]), Buffer.from([0xff, 0xd9])]);
  const appended = Buffer.concat([Buffer.from([0xff, 0xd8]), app1, scan([0x44]), Buffer.from([0xff, 0xd9])]);
  const clean = stripMetadata(Buffer.concat([first, appended]), 'image/jpeg');
  assert.ok(!clean.includes('GPS-BETWEEN'));
  assert.deepEqual(clean, Buffer.concat([Buffer.from([0xff, 0xd8]), scan([0x11, 0xff, 0x00, 0xff, 0xd0, 0x22]), scan([0x33]), Buffer.from([0xff, 0xd9])]));
});

test('a flood of tiny segments is rejected', () => {
  const flood = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(4 * 6000).fill(Buffer.from([0xff, 0xfe, 0x00, 0x02]))]);
  assert.throws(() => stripMetadata(flood, 'image/jpeg'), MalformedFileError);
});

test('JPEG: the JFIF thumbnail is dropped', () => {
  const jfif = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, 0x1b]), Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\x01\x01', 'latin1'), Buffer.from('THUMBSECRET')]);
  const image = Buffer.concat([Buffer.from([0xff, 0xd8]), jfif, Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0xff, 0xd9])]);
  const clean = stripMetadata(image, 'image/jpeg');
  assert.ok(clean.includes('JFIF') && !clean.includes('THUMBSECRET'));
  assert.equal(clean.readUInt16BE(4), 16);
});
