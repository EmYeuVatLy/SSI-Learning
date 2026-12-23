import {test} from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import sharp from 'sharp';
import {renderMaterial} from '../server/material-preview.ts';

test('DOCX preview preserves visible paragraphs without deleted text', async () => {
  const doc = new JSZip();
  doc.file('word/document.xml','<w:document><w:body><w:p><w:r><w:t>Học liệu QA</w:t></w:r></w:p><w:p><w:del><w:t>old</w:t></w:del><w:r><w:t>Đợt 1</w:t></w:r></w:p></w:body></w:document>');
  const preview = await renderMaterial(await doc.generateAsync({type:'nodebuffer',compression:'DEFLATE'}),'application/vnd.openxmlformats-officedocument.wordprocessingml.document',1);
  assert.deepEqual(preview,{kind:'text',text:'Học liệu QA\nĐợt 1\n',page:1,pages:1});
});

test('XLSX preview includes visible cells without hidden sheets, columns or rows', async () => {
  const sheet = new JSZip();
  sheet.file('xl/workbook.xml','<workbook><sheets><sheet name="Kết quả" r:id="r1"/><sheet name="Khác" state="hidden" r:id="r2"/></sheets></workbook>');
  sheet.file('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Target="/xl/worksheets/sheet2.xml"/></Relationships>');
  sheet.file('xl/worksheets/sheet1.xml','<worksheet><cols><col min="2" max="2" hidden="1"/></cols><sheetData><row><c r="A1" t="inlineStr"><is><t>Điểm</t></is></c><c r="B1"><v>9</v></c></row><row hidden="1"><c r="A2"><v>10</v></c></row></sheetData></worksheet>');
  const preview = await renderMaterial(await sheet.generateAsync({type:'nodebuffer'}),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',1);
  assert.deepEqual(preview,{kind:'text',text:'Kết quả\nĐiểm',page:1,pages:1});
});

test('image previews are re-encoded and text previews paginate',async()=>{
  const bytes=await sharp({create:{width:20,height:10,channels:3,background:'red'}}).png().toBuffer();
  const preview=await renderMaterial(bytes,'image/png',1);
  assert.equal(preview.kind,'image');
  assert.equal((await sharp(Buffer.from(preview.jpeg,'base64')).metadata()).format,'jpeg');
  assert.deepEqual(await renderMaterial(Buffer.from('a'.repeat(12000)+'b'),'text/csv',2),{kind:'text',page:2,pages:2,text:'b'});
  await assert.rejects(renderMaterial(bytes,'image/png',2));
});
