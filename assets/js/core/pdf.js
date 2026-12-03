/**
 * Minimal single-page PDF writer for one raster image (no dependencies).
 *
 * The image is stored losslessly as DeviceRGB compressed with FlateDecode
 * (CompressionStream 'deflate' produces the zlib stream PDF expects), so lines
 * and text stay as crisp as the PNG export. Works in browsers and Node 18+.
 */

const encoder = new TextEncoder();

/** Drop the alpha channel of canvas ImageData (RGBA) -> packed RGB bytes. */
export function rgbFromRgba(rgba) {
  const rgb = new Uint8Array((rgba.length / 4) * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    rgb[j] = rgba[i];
    rgb[j + 1] = rgba[i + 1];
    rgb[j + 2] = rgba[i + 2];
  }
  return rgb;
}

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * @param {{ rgb: Uint8Array, width: number, height: number, pageWidth: number, pageHeight: number, title?: string }} image
 *        pixel size of the image and page size in PDF points (1/72 inch); the image fills the page.
 * @returns {Promise<Blob>} application/pdf
 */
export async function imagePdf({ rgb, width, height, pageWidth, pageHeight, title = '' }) {
  if (rgb.length !== width * height * 3) throw new Error('RGB data does not match the image size');
  const data = await deflate(rgb);
  const parts = [], offsets = [];
  let length = 0;
  const push = chunk => {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id, dictionary, stream) => {
    offsets[id] = length;
    push(`${id} 0 obj\n${dictionary}\n`);
    if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); }
    push('endobj\n');
  };
  const pw = pageWidth.toFixed(2), ph = pageHeight.toFixed(2);
  const content = encoder.encode(`q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`);
  // Title as UTF-16BE (BOM + code units), written as \ddd octal escapes so the file header stays ASCII.
  const utf16 = [0xfe, 0xff, ...title.split('').flatMap(ch => { const c = ch.charCodeAt(0); return [c >> 8, c & 0xff]; })];
  const pdfTitle = utf16.map(b => `\\${b.toString(8).padStart(3, '0')}`).join('');

  push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // %PDF-1.4 + binary marker
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  object(4, `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${data.length} >>`, data);
  object(5, `<< /Length ${content.length} >>`, content);
  object(6, `<< /Title (${pdfTitle}) /Producer (FloorSet Visualizer) >>`);

  const xref = length;
  push(`xref\n0 7\n0000000000 65535 f \n${offsets.slice(1).map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
