/**
 * Tests for the dependency-free PDF writer: structure, xref offsets and lossless image data.
 * Run: npm test
 */
import assert from 'node:assert';
import { inflateSync } from 'node:zlib';
import { imagePdf, rgbFromRgba } from '../assets/js/core/pdf.js';

// RGBA -> RGB drops alpha only.
assert.deepStrictEqual([...rgbFromRgba(new Uint8Array([1, 2, 3, 255, 4, 5, 6, 0]))], [1, 2, 3, 4, 5, 6]);

const width = 3, height = 2;
const rgb = Uint8Array.from({ length: width * height * 3 }, (_, i) => (i * 37) % 256);
const bytes = new Uint8Array(await (await imagePdf({ rgb, width, height, pageWidth: 300, pageHeight: 200, title: '測試 Test' })).arrayBuffer());
const text = Buffer.from(bytes).toString('latin1');

assert(text.startsWith('%PDF-1.4\n'));
assert(text.trimEnd().endsWith('%%EOF'));

// Every xref entry must point at "<id> 0 obj", and startxref at the xref table.
const startxref = Number(text.match(/startxref\n(\d+)\n%%EOF/)[1]);
assert.strictEqual(text.slice(startxref, startxref + 4), 'xref');
const entries = text.slice(startxref).split('\n').slice(3, 9);
entries.forEach((line, k) => {
  const offset = Number(line.slice(0, 10));
  assert.strictEqual(text.slice(offset, offset + `${k + 1} 0 obj`.length), `${k + 1} 0 obj`, `xref entry ${k + 1}`);
});

// Image stream length matches /Length and inflates back to the exact pixels.
const imageHeader = text.match(/\/Width 3 \/Height 2 [^>]*\/Length (\d+) >>\nstream\n/);
assert(imageHeader, 'image dictionary present');
const start = imageHeader.index + imageHeader[0].length;
const stream = bytes.slice(start, start + Number(imageHeader[1]));
assert.strictEqual(text.slice(start + stream.length, start + stream.length + 10), '\nendstream');
assert.deepStrictEqual([...inflateSync(stream)], [...rgb]);

// Page size and title.
assert(text.includes('/MediaBox [0 0 300.00 200.00]'));
assert(text.includes('/Title (\\376\\377'), 'UTF-16BE title with BOM');
await assert.rejects(imagePdf({ rgb: new Uint8Array(5), width: 2, height: 2, pageWidth: 1, pageHeight: 1 }));

console.log('pdf tests passed');
