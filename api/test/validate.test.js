import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, idParam, pagination, likePattern } from '../src/validate.js';
import { HttpError } from '../src/errors.js';

const schema = {
  name: { type: 'string', required: true, max: 5 },
  email: { type: 'email' },
  age: { type: 'int', min: 1, max: 8 },
  score: { type: 'number', min: 0, max: 100 },
  born: { type: 'date', past: true },
  kind: { type: 'string', enum: ['a', 'b'], default: 'a' },
  active: { type: 'boolean', default: true },
};

test('validate cleans and converts valid input', () => {
  const out = validate(schema, {
    name: '  Ali ', email: 'ALI@Example.COM', age: '3', score: '87.5', born: '2004-02-29', active: 'false',
  });
  assert.deepEqual(out, {
    name: 'Ali', email: 'ali@example.com', age: 3, score: 87.5, born: '2004-02-29', kind: 'a', active: false,
  });
});

test('validate collects one message per invalid field', () => {
  try {
    validate(schema, { name: 'toolong', email: 'nope', age: 2.5, score: 101, born: '2023-02-30', kind: 'c', active: 'yes' });
    assert.fail('should have thrown');
  } catch (err) {
    assert.ok(err instanceof HttpError);
    assert.equal(err.status, 422);
    assert.deepEqual(Object.keys(err.details).sort(), ['active', 'age', 'born', 'email', 'kind', 'name', 'score']);
  }
});

test('validate requires required fields and rejects future dates', () => {
  assert.throws(() => validate(schema, {}), (err) => err.details.name === 'name is required');
  assert.throws(() => validate(schema, { name: 'A', born: '2999-01-01' }), (err) => /future/.test(err.details.born));
});

test('idParam accepts positive integers only', () => {
  assert.equal(idParam('42'), 42);
  for (const bad of ['0', '-1', '1.5', 'abc', '99999999999']) {
    assert.throws(() => idParam(bad), (err) => err.status === 404);
  }
});

test('pagination clamps page and page size', () => {
  assert.deepEqual(pagination({}), { page: 1, pageSize: 20, offset: 0 });
  assert.deepEqual(pagination({ page: '3', pageSize: '500' }), { page: 3, pageSize: 100, offset: 200 });
  assert.deepEqual(pagination({ page: '-4', pageSize: '0' }), { page: 1, pageSize: 20, offset: 0 });
});

test('likePattern escapes wildcard characters', () => {
  assert.equal(likePattern('50%_off\\'), '%50\\%\\_off\\\\%');
});
