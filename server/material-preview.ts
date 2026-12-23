import type { MaterialPreview } from '../shared/material-access.ts';
import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';
import sharp from 'sharp';
import { PDFiumLibrary } from '@hyzyla/pdfium/inline';

const maxSide = 1800;
async function imagePage(image: ReturnType<typeof sharp>, page: number, pages: number): Promise<MaterialPreview> {
  const data = await image.flatten({ background: 'white' }).jpeg({quality: 86}).toBuffer();
  if (data.length > 3_000_000) throw Error('Page too large');
  return { kind: 'image', jpeg: data.toString('base64'), page, pages };
}

async function pdfPage(buffer: Buffer, page: number): Promise<MaterialPreview> {
  const library = await PDFiumLibrary.init({disableBase64Warning:true});
  try {
    const doc = await library.loadDocument(buffer);
    try {
      const pages = doc.getPageCount();
      if (page > pages) throw RangeError();
      const sheet = doc.getPage(page - 1);
      const { originalWidth, originalHeight } = sheet.getOriginalSize();
      const side = Math.max(originalWidth, originalHeight);
      if (!Number.isFinite(side) || Math.min(originalWidth, originalHeight) <= 0) throw Error('Invalid page');
      const { data, width, height } = await sheet.render({ scale: maxSide / side, colorSpace: 'RGBA', render: 'bitmap' });
      return await imagePage(sharp(data, { raw: { width, height, channels: 4 } }), page, pages);
    } finally { doc.destroy(); }
  } finally { library.destroy(); }
}

const list = <T>(v: T | T[] | undefined): T[] => v == null ? [] : Array.isArray(v) ? v : [v];
function stringValue(node: unknown): string {
  if (Array.isArray(node)) return node.map(stringValue).join('');
  if (node && typeof node === 'object') return Object.entries(node)
    .filter(([k]) => ['r','t','#text'].includes(k)).map(([,v]) => stringValue(v)).join('');
  return String(node ?? '');
}

// Only expand the document parts used for the preview. Never execute formulas,
// open external links or send the uploaded document to a third-party viewer.
async function officeText(buffer: Buffer, word: boolean) {
  const zip = await JSZip.loadAsync(buffer);
  let remaining = 16 * 1024 * 1024;
  const xml = async (name: string) => {
    const file = zip.file(name);
    if (!file) throw Error('Missing part');
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      const stream = file.nodeStream();
      stream.on('data', (chunk: Buffer | string) => {
        const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        remaining -= part.length;
        if (remaining < 0) {
          stream.pause();
          reject(Error('Document too large'));
        } else chunks.push(part);
      }).on('error', reject).on('end', resolve).resume();
    });
    const source = Buffer.concat(chunks).toString('utf8');
    if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error('Invalid XML');
    return source;
  };
  if (word) {
    const parser = new XMLParser({ preserveOrder: true, parseTagValue: false, trimValues: false });
    const parts: string[] = [];
    function walk(nodes: Record<string, unknown>[], depth = 0) {
      if (depth > 80) throw Error('Document too complex');
      for (const node of nodes) for (const [tag, child] of Object.entries(node)) {
        if (tag === 'w:t') parts.push(stringValue(child));
        else if (tag === 'w:tab') parts.push('\t');
        else if (tag === 'w:br') parts.push('\n');
        else if (tag !== 'w:del' && Array.isArray(child)) walk(child, depth + 1);
        if (tag === 'w:p') parts.push('\n');
      }
    }
    walk(parser.parse(await xml('word/document.xml')));
    return parts.join('');
  }
  const parser = new XMLParser({ignoreAttributes:false, parseTagValue:false});
  const shared = zip.file('xl/sharedStrings.xml')
    ? list(parser.parse(await xml('xl/sharedStrings.xml')).sst?.si).map(stringValue) : [];
  const output: string[] = [];
  type Attributes = Record<string,string>;
  const sheets = list<Attributes>(parser.parse(await xml('xl/workbook.xml')).workbook?.sheets?.sheet);
  const rels = list<Attributes>(parser.parse(await xml('xl/_rels/workbook.xml.rels')).Relationships?.Relationship);
  const targets = new Map(rels.map(rel => [rel['@_Id'],rel['@_Target']]));
  let length = 0;
  for (const sheet of sheets) {
    if (sheet['@_state'] && sheet['@_state'] !== 'visible') continue;
    const path = targets.get(sheet['@_r:id'])?.replace(/^\/?(xl\/)?/,'xl/');
    if (!path || !/^xl\/worksheets\/sheet\d+\.xml$/.test(path)) continue;
    const worksheet = parser.parse(await xml(path)).worksheet;
    const rows = worksheet?.sheetData?.row;
    const hidden = list<Attributes>(worksheet?.cols?.col).filter(col => ['true','1'].includes(col['@_hidden']));
    output.push(sheet['@_name']);
    for (const row of list<{c?: Record<string,string>[]; '@_hidden'?: string}>(rows)) {
      if (row['@_hidden'] === '1' || row['@_hidden'] === 'true') continue;
      const cells: string[] = [];
      for (const cell of list(row.c)) {
        const column = [...(cell['@_r']?.match(/^[A-Z]+/)?.[0] ?? '')].reduce((n,c) => n*26+c.charCodeAt(0)-64,0);
        if (hidden.some(col => column>=Number(col['@_min']) && column<=Number(col['@_max']))) continue;
        const value = cell['@_t'] === 's' ? shared[Number(cell.v)] ?? '' : stringValue(cell.is ?? cell.v);
        length += value.length + 1;
        if (length > 8_000_000) throw Error('Sheet too large');
        cells.push(value);
      }
      output.push(cells.join('\t'));
    }
  }
  return output.join('\n');
}

export async function renderMaterial(buffer: Buffer, mime: string, page: number): Promise<MaterialPreview> {
  if (!Number.isSafeInteger(page) || page < 1) throw RangeError();
  if (mime === 'application/pdf') return pdfPage(buffer, page);
  if (mime === 'image/png' || mime === 'image/jpeg') {
    if (page !== 1) throw RangeError();
    const image = sharp(buffer,{limitInputPixels:40_000_000});
    if (!['png','jpeg'].includes((await image.metadata()).format)) throw Error('Invalid image');
    return imagePage(image.rotate().resize(maxSide, maxSide, {fit:'inside',withoutEnlargement:true}), 1, 1);
  }
  let text: string;
  if (mime === 'text/plain' || mime === 'text/csv') text = buffer.toString('utf8');
  else if (mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') text = await officeText(buffer,true);
  else if (mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') text = await officeText(buffer,false);
  else throw Error('Unsupported format');
  if (!text.trim()) throw Error('No readable text');
  const size = 12000;
  const pages = Math.ceil(text.length / size);
  if (page > pages) throw RangeError();
  return {kind:'text', text:text.slice((page-1)*size,page*size), page, pages};
}
