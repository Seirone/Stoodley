import JSZip from 'jszip';
import sharp from 'sharp';

/** In-code fixtures for the ingest tests (no binary files in the repo). */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * A tiny hand-written PDF. Each entry is the text of one page (Helvetica, one line per "\n"), or null for a
 * page with no text and no image (a blank page), or `{ image: true }` for a page that only draws an image (a scan).
 */
export type FakePdfPage = string | null | { image: true };

export function makePdf(pages: FakePdfPage[], paddingBytes = 0): Buffer {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body) && objects.length; // 1-based object number
  const catalog = add('');
  const pagesObj = add('');
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const image = add('<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\n\x80\nendstream');
  // Filler referenced by every page so a page subset keeps it (used to cross the base64 size limit).
  const pad =
    paddingBytes > 0 ? add(`<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${paddingBytes} >>
stream
${'x'.repeat(paddingBytes)}
endstream`) : 0;
  const kids: number[] = [];
  for (const text of pages) {
    const lines = (typeof text === 'string' ? text : '').split('\n').filter(Boolean);
    const stream =
      typeof text === 'object' && text !== null
        ? 'q 612 0 0 792 0 0 cm /Im1 Do Q'
        : lines.length
      ? `BT /F1 12 Tf 14 TL 50 740 Td ${lines.map((l) => `(${l.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ')} ET`
      : '';
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> /XObject << /Im1 ${image} 0 R${pad ? ` /Pad ${pad} 0 R` : ''} >> >> /Contents ${content} 0 R >>`));
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

export interface FakeSlide {
  /** Paragraphs of the slide body; each may hold several runs. */
  paragraphs: string[][];
  notes?: string[];
  /** File name number, to prove the order comes from presentation.xml and not from the names. */
  fileNumber: number;
}

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

const paragraphXml = (runs: string[]) => `<a:p>${runs.map((r) => `<a:r><a:rPr lang="en-US"/><a:t>${esc(r)}</a:t></a:r>`).join('')}</a:p>`;

/** A .pptx whose slides appear in `slides` order in presentation.xml (file numbers may be shuffled). */
export async function makePptx(slides: FakeSlide[]): Promise<Buffer> {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>');
  const sldIds = slides.map((s, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 10}"/>`).join('');
  zip.file('ppt/presentation.xml', `<?xml version="1.0"?><p:presentation ${NS}><p:sldMasterIdLst/><p:sldIdLst>${sldIds}</p:sldIdLst></p:presentation>`);
  const rels = slides
    .map((s, i) => `<Relationship Id="rId${i + 10}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${s.fileNumber}.xml"/>`)
    .join('');
  zip.file('ppt/_rels/presentation.xml.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`);
  for (const s of slides) {
    const body = s.paragraphs.map(paragraphXml).join('');
    // A slide-number field must not leak into the text.
    const field = '<a:p><a:fld id="{1}" type="slidenum"><a:t>9</a:t></a:fld></a:p>';
    zip.file(`ppt/slides/slide${s.fileNumber}.xml`, `<?xml version="1.0"?><p:sld ${NS}><p:cSld><p:spTree><p:sp><p:txBody>${body}${field}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`);
    if (s.notes) {
      zip.file(
        `ppt/slides/_rels/slide${s.fileNumber}.xml.rels`,
        `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${s.fileNumber}.xml"/></Relationships>`,
      );
      zip.file(
        `ppt/notesSlides/notesSlide${s.fileNumber}.xml`,
        `<?xml version="1.0"?><p:notes ${NS}><p:cSld><p:spTree><p:sp><p:txBody>${s.notes.map((n) => paragraphXml([n])).join('')}${field}</p:txBody></p:sp></p:spTree></p:cSld></p:notes>`,
      );
    }
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

/** A .docx with one paragraph per entry. */
export async function makeDocx(paragraphs: string[]): Promise<Buffer> {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const body = paragraphs.map((p) => `<w:p><w:r><w:t xml:space="preserve">${esc(p)}</w:t></w:r></w:p>`).join('');
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer' });
}

/** A solid-colour PNG of the given size. */
export async function makePng(width = 64, height = 48, color = '#3a7bd5'): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();
}
