import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeFor, computeGpa, standing, termSortKey } from '../src/grades.js';

test('gradeFor maps marks to letter grades at every boundary', () => {
  const cases = [
    [100, 'A', 4], [85, 'A', 4], [84.99, 'A-', 3.67], [80, 'A-', 3.67], [75, 'B+', 3.33], [71, 'B', 3],
    [68, 'B-', 2.67], [64, 'C+', 2.33], [61, 'C', 2], [58, 'C-', 1.67], [54, 'D+', 1.33], [50, 'D', 1],
    [49.99, 'F', 0], [0, 'F', 0],
  ];
  for (const [marks, letter, points] of cases) {
    assert.deepEqual(gradeFor(marks), { letter, points }, `marks ${marks}`);
  }
});

test('gradeFor returns null for missing or invalid marks', () => {
  assert.equal(gradeFor(null), null);
  assert.equal(gradeFor(undefined), null);
  assert.equal(gradeFor(''), null);
  assert.equal(gradeFor('abc'), null);
});

test('computeGpa weights by credit hours and ignores ungraded courses', () => {
  const result = computeGpa([
    { marks: 90, creditHours: 4 }, // A  4.00 x 4
    { marks: 72, creditHours: 3 }, // B  3.00 x 3
    { marks: null, creditHours: 3 }, // in progress
  ]);
  assert.equal(result.credits, 7);
  assert.equal(result.gpa, 3.57); // (16 + 9) / 7 = 3.571
});

test('computeGpa returns null when nothing is graded', () => {
  assert.deepEqual(computeGpa([{ marks: null, creditHours: 3 }]), { gpa: null, credits: 0 });
  assert.deepEqual(computeGpa([]), { gpa: null, credits: 0 });
});

test('standing labels', () => {
  assert.equal(standing(3.8), 'Excellent');
  assert.equal(standing(3.0), 'Good');
  assert.equal(standing(2.0), 'Satisfactory');
  assert.equal(standing(1.99), 'Probation');
  assert.equal(standing(null), null);
});

test('termSortKey orders terms chronologically', () => {
  const terms = ['Fall 2025', 'Spring 2026', 'Spring 2025', 'Summer 2025'];
  terms.sort((a, b) => termSortKey(a) - termSortKey(b));
  assert.deepEqual(terms, ['Spring 2025', 'Summer 2025', 'Fall 2025', 'Spring 2026']);
});
