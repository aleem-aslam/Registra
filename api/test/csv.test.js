import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, parseCsv, parseCsvObjects } from '../src/csv.js';

const columns = [
  { key: 'name', header: 'name' },
  { key: 'note', header: 'note' },
];

test('toCsv quotes commas, quotes and newlines', () => {
  const csv = toCsv([{ name: 'Khan, Ali', note: 'said "hi"\nbye' }], columns);
  assert.equal(csv, '﻿name,note\r\n"Khan, Ali","said ""hi""\nbye"\r\n');
});

test('toCsv neutralises spreadsheet formulas', () => {
  const csv = toCsv([{ name: '=HYPERLINK("x")', note: '+92-300' }], columns);
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  assert.match(csv, /"'\+92-300"/);
});

test('round trip through toCsv and parseCsvObjects keeps values', () => {
  const rows = [
    { name: 'Ayesha Khan', note: '+92-300-1234567' },
    { name: 'Comma, Inside', note: 'multi\nline' },
    { name: '', note: null },
  ];
  const parsed = parseCsvObjects(toCsv(rows, columns));
  assert.deepEqual(parsed.headers, ['name', 'note']);
  assert.deepEqual(parsed.rows.map((r) => r.data), [
    { name: 'Ayesha Khan', note: '+92-300-1234567' },
    { name: 'Comma, Inside', note: 'multi\nline' },
  ]);
});

test('parseCsv handles CRLF, LF, blank lines and reports line numbers', () => {
  const records = parseCsv('a,b\r\n1,2\n\n3,"x\ny"\n4,5');
  assert.deepEqual(records.map((r) => r.cells), [['a', 'b'], ['1', '2'], ['3', 'x\ny'], ['4', '5']]);
  assert.deepEqual(records.map((r) => r.line), [1, 2, 4, 6]);
});

test('parseCsv rejects an unclosed quote', () => {
  assert.throws(() => parseCsv('a,b\n"open,1'), /Unclosed quote/);
});

test('parseCsvObjects lower-cases headers and trims cells', () => {
  const { headers, rows } = parseCsvObjects(' Enrollment_No , City \n 01-135231-001 , Lahore ');
  assert.deepEqual(headers, ['enrollment_no', 'city']);
  assert.deepEqual(rows[0].data, { enrollment_no: '01-135231-001', city: 'Lahore' });
});
