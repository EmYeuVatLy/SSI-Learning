import {test} from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {importQuizFile,parseWordQuestions,parseXlsxQuestions} from '../server/quiz-import.ts';

test('Word import keeps answer keys for single and multiple choice, and rejects missing keys',()=>{
  const questions=parseWordQuestions('Câu 1. SSI là gì?\nA. Công ty chứng khoán\nB. Ngân hàng\nĐáp án: A\nCâu 2. Chọn hai mục đúng\nA. Một\nB. Hai\nC. Ba\nĐáp án: A,C');
  assert.equal(questions.length,2);
  assert.deepEqual(questions.map(q=>q.correctIndices),[[0],[0,2]]);
  assert.equal(questions[1].questionType,'multi_choice');
  assert.throws(()=>parseWordQuestions('Câu 1. Thiếu đáp án\nA. Đúng\nB. Sai'),/đáp án/i);
});

test('Excel import maps shared strings and answer letters without changing option order',async()=>{
  const zip=new JSZip();
  zip.file('xl/sharedStrings.xml','<sst><si><t>Câu hỏi</t></si><si><t>A</t></si><si><t>B</t></si><si><t>Đáp án</t></si><si><t>Điểm</t></si><si><t>Chọn đáp án</t></si><si><t>Sai</t></si><si><t>Đúng</t></si></sst>');
  zip.file('xl/worksheets/sheet1.xml','<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c></row><row r="2"><c r="A2" t="s"><v>5</v></c><c r="B2" t="s"><v>6</v></c><c r="C2" t="s"><v>7</v></c><c r="D2" t="inlineStr"><is><t>B</t></is></c><c r="E2"><v>2,25</v></c></row></sheetData></worksheet>');
  const questions=await parseXlsxQuestions(await zip.generateAsync({type:'nodebuffer'}));
  assert.equal(questions.length,1);
  assert.deepEqual(questions[0].options,['Sai','Đúng']);
  assert.deepEqual(questions[0].correctIndices,[1]);
  assert.equal(questions[0].points,2.25);
});

test('Word accepts individual weights in either decimal notation, defaults only when omitted',()=>{
  const q='Câu 1. Chọn một\nA. Một\nB. Hai\nĐáp án: A\n';
  assert.deepEqual(parseWordQuestions(q+'Điểm: 2,5\n'+q+'Points: 0.25\n'+q).map(item=>item.points),[2.5,0.25,1]);
  for(const invalid of ['','0','-2','1.123','1001','abc','2\nĐiểm: 3']) {
    assert.throws(()=>parseWordQuestions(q+'Điểm: '+invalid),/điểm/i);
  }
});

test('DOCX paragraphs deliver two distinct question weights through the file importer',async()=>{
  const zip=new JSZip();
  const lines=['Câu 1. Chọn số một','A. Một','B. Hai','Đáp án: A','Điểm: 2,5',
               'Câu 2. Chọn số hai','Điểm: 7.5','A. Một','B. Hai','Đáp án: B'];
  zip.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+
    lines.map(text=>'<w:p><w:r><w:t>'+text+'</w:t></w:r></w:p>').join('')+'</w:body></w:document>');
  const questions=await importQuizFile('QA.docx',await zip.generateAsync({type:'nodebuffer'}));
  assert.deepEqual(questions.map(q=>[q.points,q.correctIndices]),[[2.5,[0]],[7.5,[1]]]);
});
