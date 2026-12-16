const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { createWorkbook } = require('../lib/xlsx');

test('creates an XLSX ZIP containing escaped text and valid worksheet parts', () => {
  const workbook = createWorkbook([['Nama', 'Jawaban'], ['Ayu & Budi', '<teks>'], ['Formula', '=HYPERLINK("https://example.com")']]);
  assert.equal(workbook.readUInt32LE(0), 0x04034b50);
  assert.equal(workbook.readUInt32LE(workbook.length - 22), 0x06054b50);

  const directoryOffset = workbook.readUInt32LE(workbook.length - 6);
  const entries = [];
  let cursor = directoryOffset;
  while (workbook.readUInt32LE(cursor) === 0x02014b50) {
    const nameLength = workbook.readUInt16LE(cursor + 28);
    const extraLength = workbook.readUInt16LE(cursor + 30);
    const commentLength = workbook.readUInt16LE(cursor + 32);
    const name = workbook.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    const localOffset = workbook.readUInt32LE(cursor + 42);
    const localNameLength = workbook.readUInt16LE(localOffset + 26);
    const localExtraLength = workbook.readUInt16LE(localOffset + 28);
    const compressedSize = workbook.readUInt32LE(cursor + 20);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const xml = zlib.inflateRawSync(workbook.subarray(dataOffset, dataOffset + compressedSize)).toString('utf8');
    entries.push([name, xml]);
    cursor += 46 + nameLength + extraLength + commentLength;
  }

  assert.equal(entries.length, 5);
  const sheet = entries.find(([name]) => name === 'xl/worksheets/sheet1.xml')[1];
  assert.match(sheet, /Ayu &amp; Budi/);
  assert.match(sheet, /&lt;teks&gt;/);
  assert.match(sheet, /<c r="B2" t="inlineStr">/);
  assert.match(sheet, /<c r="B3" t="inlineStr">/);
  assert.doesNotMatch(sheet, /<f>/);
});
