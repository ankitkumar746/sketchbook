import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the font that ships with the page has its current licence text in LICENSES.txt', () => {
  assert.ok(read('public/LICENSES.txt').includes(read('node_modules/@fontsource-variable/familjen-grotesk/LICENSE').trim()));
});
