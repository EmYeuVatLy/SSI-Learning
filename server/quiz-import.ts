import mammoth from 'mammoth';
import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';

export interface ImportedQuestion {
  questionType: 'single_choice' | 'multi_choice';
  prompt: string;
  options: string[];
  correctIndices: number[];
  points: number;
  rubricNote: string;
}

const asArray = <T>(value: T | T[] | undefined): T[] => value === undefined ? [] : Array.isArray(value) ? value : [value];
const clean = (value: unknown) => String(value ?? '').trim();
const columnIndex = (reference: string) => {
  let result = 0;
  for (const char of (reference.match(/^[A-Z]+/i)?.[0] || '').toUpperCase()) result = result * 26 + char.charCodeAt(0) - 64;
  return result - 1;
};

function parsePoints(value: string, label: string) {
  const decimal = value.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(decimal)) throw new Error(label + ': điểm phải là số với tối đa hai chữ số thập phân.');
  return Number(decimal);
}

function buildQuestion(prompt: string, options: string[], answer: string, points: number, label: string): ImportedQuestion {
  if (prompt.length < 2) throw new Error(`${label}: thiếu nội dung câu hỏi.`);
  if (options.length < 2 || options.length > 8 || options.some(x => !x.trim())) throw new Error(`${label}: cần 2–8 lựa chọn không rỗng.`);
  const letters = [...new Set((answer.toUpperCase().match(/[A-H]/g) || []))];
  const indices = letters.map(letter => letter.charCodeAt(0) - 65);
  if (!indices.length || indices.some(index => index >= options.length)) throw new Error(`${label}: đáp án phải là chữ A–${String.fromCharCode(64 + options.length)} ứng với lựa chọn.`);
  if (!Number.isFinite(points) || points <= 0 || points > 1000) throw new Error(`${label}: điểm phải lớn hơn 0 và không quá 1000.`);
  return { questionType: indices.length > 1 ? 'multi_choice' : 'single_choice', prompt, options, correctIndices: indices, points, rubricNote: '' };
}

export function parseWordQuestions(text: string): ImportedQuestion[] {
  const lines = text.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const questions: ImportedQuestion[] = [];
  let current: { prompt: string; options: string[]; answer: string; points?: number; label: string } | null = null;
  const finish = () => {
    if (!current) return;
    questions.push(buildQuestion(current.prompt, current.options, current.answer, current.points ?? 1, current.label));
  };
  for (const line of lines) {
    const question = /^(?:câu|question)\s*(\d+)\s*[.:)\-]\s*(.+)$/i.exec(line) || /^(\d+)\s*[.)]\s+(.+)$/.exec(line);
    if (question) { finish(); current = { prompt: question[2].trim(), options: [], answer: '', label: `Câu ${question[1]}` }; continue; }
    if (!current) continue;
    const weight = /^(?:điểm(?:\s+trọng\s+số)?|points?|score)\s*[:：]\s*(.*)$/i.exec(line);
    if (weight) {
      if (current.points !== undefined) throw new Error(current.label + ': lặp dòng điểm.');
      current.points = parsePoints(weight[1], current.label);
      continue;
    }
    const answer = /^(?:đáp\s*án(?:\s*đúng)?|đ\/a|answer|correct)\s*[:：-]\s*(.+)$/i.exec(line);
    if (answer) { current.answer = answer[1]; continue; }
    const option = /^([A-H])\s*[.)]\s+(.+)$/i.exec(line);
    if (option) {
      const expected = String.fromCharCode(65 + current.options.length);
      if (option[1].toUpperCase() !== expected) throw new Error(`${current.label}: thứ tự đáp án cần bắt đầu từ A và liên tục.`);
      current.options.push(option[2].trim());
    } else if (current.options.length && !current.answer) {
      current.options[current.options.length - 1] += ' ' + line;
    } else if (!current.answer) {
      current.prompt += ' ' + line;
    }
  }
  finish();
  if (!questions.length) throw new Error('Không tìm thấy câu hỏi. Dùng mẫu: Câu 1. ..., A. ..., B. ..., Đáp án: A.');
  if (questions.length > 200) throw new Error('Mỗi lần chỉ nhập tối đa 200 câu hỏi.');
  return questions;
}

const xmlParser = new XMLParser({ignoreAttributes:false,attributeNamePrefix:'@_',parseTagValue:false});
function extractXmlText(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractXmlText).join('');
  if (node && typeof node === 'object') return Object.entries(node).filter(([key]) => key === 't' || key === 'r' || key === 'is').map(([,value]) => extractXmlText(value)).join('');
  return '';
}

export async function parseXlsxQuestions(buffer: Buffer): Promise<ImportedQuestion[]> {
  const zip = await JSZip.loadAsync(buffer);
  const sheetName = Object.keys(zip.files).filter(name => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort()[0];
  if (!sheetName) throw new Error('Tệp Excel không có trang dữ liệu.');
  const sharedXml = zip.file('xl/sharedStrings.xml');
  const shared = sharedXml ? asArray(xmlParser.parse(await sharedXml.async('string')).sst?.si).map(extractXmlText) : [];
  const doc = xmlParser.parse(await zip.file(sheetName)!.async('string'));
  const rows = asArray(doc.worksheet?.sheetData?.row).map((row: Record<string, unknown>) => {
    const cells: string[] = [];
    for (const cell of asArray(row.c as Record<string, unknown> | Array<Record<string, unknown>>)) {
      const index = columnIndex(clean(cell['@_r']));
      if (index < 0 || index > 100) continue;
      const value = clean(cell['@_t']) === 's' ? shared[Number(cell.v)] : clean(cell['@_t']) === 'inlineStr' ? extractXmlText(cell.is) : extractXmlText(cell.v);
      cells[index] = clean(value);
    }
    return cells;
  }).filter(row => row.some(Boolean));
  if (rows.length < 2) throw new Error('Bảng Excel cần hàng tiêu đề và ít nhất một câu hỏi.');
  const aliases: Record<string,string[]> = {
    prompt:['câu hỏi','cau hoi','question','prompt'], correct:['đáp án','dap an','correct','answer'], points:['điểm','diem','points','score'],
    A:['a','đáp án a','dap an a'],B:['b','đáp án b','dap an b'],C:['c','đáp án c','dap an c'],D:['d','đáp án d','dap an d'],E:['e'],F:['f'],G:['g'],H:['h'],
  };
  const header = rows[0].map(x => x.toLowerCase().trim());
  const pos = (key: string) => header.findIndex(x => aliases[key]?.includes(x));
  if (pos('prompt') < 0 || pos('correct') < 0 || pos('A') < 0 || pos('B') < 0) throw new Error('Cần các cột: Câu hỏi, A, B, Đáp án; có thể thêm C–H và Điểm.');
  const questions = rows.slice(1).map((row,i) => {
    const options = 'ABCDEFGH'.split('').map(letter => pos(letter) < 0 ? '' : clean(row[pos(letter)])).filter(Boolean);
    return buildQuestion(clean(row[pos('prompt')]),options,clean(row[pos('correct')]),pos('points') < 0 || !row[pos('points')] ? 1 : parsePoints(row[pos('points')], 'Dòng ' + (i + 2)),`Dòng ${i+2}`);
  });
  if (questions.length > 200) throw new Error('Mỗi lần chỉ nhập tối đa 200 câu hỏi.');
  return questions;
}

export async function importQuizFile(name: string, buffer: Buffer): Promise<ImportedQuestion[]> {
  if (buffer.length > 2_000_000) throw new Error('Tệp đề vượt giới hạn 2 MB.');
  if (/\.docx$/i.test(name)) {
    const result = await mammoth.extractRawText({buffer});
    return parseWordQuestions(result.value);
  }
  if (/\.xlsx$/i.test(name)) return parseXlsxQuestions(buffer);
  throw new Error('Chỉ hỗ trợ tệp Word .docx hoặc Excel .xlsx.');
}
