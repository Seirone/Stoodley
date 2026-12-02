import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';
import { permanent } from '../../lib/errors';
import { hasText, type PageExtraction, type PageText } from './types';

type XmlNode = Record<string, unknown>;

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
});

const tagOf = (node: XmlNode): string | undefined => Object.keys(node).find((k) => k !== ':@');
const childrenOf = (node: XmlNode): XmlNode[] => {
  const tag = tagOf(node);
  const value = tag ? node[tag] : undefined;
  return Array.isArray(value) ? (value as XmlNode[]) : [];
};
const attrOf = (node: XmlNode, name: string): string | undefined => {
  const attrs = node[':@'] as Record<string, string> | undefined;
  return attrs?.[`@_${name}`];
};

/** Text of the runs inside one `a:p` paragraph (`a:br` is a line break, fields such as slide numbers are skipped). */
function paragraphText(nodes: XmlNode[]): string {
  let out = '';
  for (const node of nodes) {
    const tag = tagOf(node);
    if (tag === '#text') out += String(node['#text'] ?? '');
    else if (tag === 'a:t') out += childrenOf(node).map((t) => String(t['#text'] ?? '')).join('');
    else if (tag === 'a:br') out += '\n';
    else if (tag === 'a:fld') continue;
    else if (tag) out += paragraphText(childrenOf(node));
  }
  return out;
}

/** All paragraphs (`a:p`) of a slide / notes XML in document order; empty ones dropped. */
export function slideParagraphs(xml: string): string[] {
  const out: string[] = [];
  const walk = (nodes: XmlNode[]) => {
    for (const node of nodes) {
      const tag = tagOf(node);
      if (tag === 'a:p') {
        const text = paragraphText(childrenOf(node)).trim();
        if (text) out.push(text);
      } else if (tag) {
        walk(childrenOf(node));
      }
    }
  };
  walk(parser.parse(xml) as XmlNode[]);
  return out;
}

interface Relationship {
  id: string;
  type: string;
  target: string;
}

function relationships(xml: string): Relationship[] {
  const out: Relationship[] = [];
  const walk = (nodes: XmlNode[]) => {
    for (const node of nodes) {
      const tag = tagOf(node);
      if (tag === 'Relationship') {
        const id = attrOf(node, 'Id');
        const target = attrOf(node, 'Target');
        if (id && target) out.push({ id, type: attrOf(node, 'Type') ?? '', target });
      } else if (tag) walk(childrenOf(node));
    }
  };
  walk(parser.parse(xml) as XmlNode[]);
  return out;
}

/** Resolve a relationship target against the part that owns it ("../notesSlides/n.xml" from "ppt/slides/slide1.xml"). */
function resolveTarget(ownerPath: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = ownerPath.split('/').slice(0, -1);
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.' && seg !== '') parts.push(seg);
  }
  return parts.join('/');
}

const relsPathFor = (partPath: string) => {
  const i = partPath.lastIndexOf('/');
  return `${partPath.slice(0, i + 1)}_rels/${partPath.slice(i + 1)}.rels`;
};

/** Slide part paths in presentation order (`p:sldIdLst` r:id -> presentation.xml.rels). */
async function slideOrder(zip: JSZip): Promise<string[]> {
  const presentation = await zip.file('ppt/presentation.xml')?.async('string');
  const rels = await zip.file('ppt/_rels/presentation.xml.rels')?.async('string');
  if (!presentation || !rels) throw permanent('unsupported_file', 'Not a PowerPoint presentation');
  const byId = new Map(relationships(rels).map((r) => [r.id, r]));
  const ids: string[] = [];
  const walk = (nodes: XmlNode[]) => {
    for (const node of nodes) {
      const tag = tagOf(node);
      if (tag === 'p:sldId') {
        const rid = attrOf(node, 'r:id');
        if (rid) ids.push(rid);
      } else if (tag) walk(childrenOf(node));
    }
  };
  walk(parser.parse(presentation) as XmlNode[]);
  const paths: string[] = [];
  for (const id of ids) {
    const rel = byId.get(id);
    if (rel) paths.push(resolveTarget('ppt/presentation.xml', rel.target));
  }
  return paths;
}

/**
 * Slide text from a .pptx: the slide order comes from presentation.xml (not file names), text is every `a:t`
 * run of the slide, speaker notes are appended as "Notes: ...". Slides with no text are skipped but still
 * count towards `pageCount` (so page numbers match what the learner sees).
 */
export async function extractPptx(buffer: Buffer): Promise<PageExtraction> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch (err) {
    throw permanent('unsupported_file', 'The file is not a valid PowerPoint (.pptx) archive', err);
  }
  try {
    const slides = await slideOrder(zip);
    const pages: PageText[] = [];
    for (const [i, path] of slides.entries()) {
      const xml = await zip.file(path)?.async('string');
      if (!xml) continue;
      const parts = slideParagraphs(xml);
      const relsXml = await zip.file(relsPathFor(path))?.async('string');
      const notesRel = relsXml ? relationships(relsXml).find((r) => /\/notesSlide$/.test(r.type)) : undefined;
      if (notesRel) {
        const notesXml = await zip.file(resolveTarget(path, notesRel.target))?.async('string');
        const notes = notesXml ? slideParagraphs(notesXml).join('\n') : '';
        if (notes) parts.push(`Notes: ${notes}`);
      }
      const text = parts.join('\n');
      if (hasText(text)) pages.push({ page: i + 1, text });
    }
    return { pages, pageCount: slides.length };
  } catch (err) {
    if (err instanceof Error && err.name === 'JobError') throw err;
    throw permanent('extraction_failed', `Could not read the slides: ${err instanceof Error ? err.message.slice(0, 200) : String(err)}`, err);
  }
}
