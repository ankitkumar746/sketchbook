import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const shipped = readFileSync(new URL('public/LICENSES.txt', root), 'utf8');

test('every library that ships with the page has its current licence text in LICENSES.txt', () => {
  const { dependencies } = JSON.parse(readFileSync(new URL('package.json', root)));
  // meshoptimizer is a build tool here, but three.js carries its decoder into the page
  for (const name of [...Object.keys(dependencies), 'meshoptimizer']) {
    const dir = new URL(`node_modules/${name}/`, root);
    const file = readdirSync(dir).find((f) => /^licen[sc]e/i.test(f));
    assert.ok(shipped.includes(readFileSync(new URL(file, dir), 'utf8').trim()), `${name}: licence missing or out of date`);
  }
});
