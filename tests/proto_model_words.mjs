// The test game's guard against model names (house rule: none anywhere new, tests included).
// No test spells one out: the pattern is built from the one identifier the repository keeps on
// purpose, Hearthlight's default in src/core/settings.js. It catches any identifier that starts
// with that vendor prefix and that default's family word on its own.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function modelNamePattern() {
  const settings = readFileSync(path.join(ROOT, 'src/core/settings.js'), 'utf8');
  const id = settings.match(/apiModel:\s*'([a-z]+)-([a-z]+)-[0-9][^']*'/);
  if (!id) throw new Error('src/core/settings.js: the default identifier was not found');
  const [, vendor, family] = id;
  return new RegExp(`${vendor}-[0-9a-z]|\\b${family}\\b`, 'i');
}
