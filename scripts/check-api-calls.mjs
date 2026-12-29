#!/usr/bin/env node
// Checks every `api('/api/...')` call in src/ against the API spec.
//
// It finds each call's path and method, writes them into a scratch
// TypeScript file typed with src/lib/api-client.d.ts (built from the spec
// via src/lib/api-types.d.ts), and type-checks that. So it fails when the
// app calls a path the backend doesn't document, or a method that path
// doesn't take. Bodies and responses aren't checked here (the editor shows
// those as you type, through the same types).
//
// Run: npm run typecheck   (also runs in CI)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'src');
const skip = new Set([path.join(srcDir, 'lib', 'api.js')]);

function* sourceFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(full);
    else if (/\.(jsx?|tsx?)$/.test(entry.name) && !entry.name.endsWith('.d.ts') && !skip.has(full)) yield full;
  }
}

// The text between `(` at `start` and its matching `)`.
function argsText(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return text.slice(start + 1, i);
    }
  }
  return null;
}

const calls = [];
const unchecked = [];
for (const file of sourceFiles(srcDir)) {
  const text = fs.readFileSync(file, 'utf8');
  const re = /(?<![\w.$])api\(/g;
  let match;
  while ((match = re.exec(text))) {
    const line = text.slice(0, match.index).split('\n').length;
    const where = `${path.relative(root, file)}:${line}`;
    const args = argsText(text, match.index + 3);
    if (args === null) continue;
    const first = args.trim().match(/^(['"`])((?:\\.|(?!\1).)*)\1/s);
    if (!first) {
      unchecked.push(where);
      continue;
    }
    // `${anything}` in a template becomes `${s}`, s: string.
    // A query string (`?from=...`) isn't part of the spec's path, so drop it.
    const pathText = (first[1] === '`' ? first[2].replace(/\$\{[^}]*\}/g, '${s}') : first[2]).split('?')[0];
    const method = args.match(/\bmethod\s*:\s*['"]([A-Za-z]+)['"]/)?.[1]?.toUpperCase();
    calls.push({ where, pathText, method });
  }
}

const header = [
  `import type { ApiFn } from ${JSON.stringify(path.join(srcDir, 'lib', 'api-client'))};`,
  'declare const api: ApiFn;',
  'declare const s: string;',
  'declare const body: any;',
];
const lines = [...header];
const lineToCall = new Map();
for (const call of calls) {
  lineToCall.set(lines.length, call);
  const opts = call.method ? `, { method: '${call.method}', body }` : '';
  lines.push(`api(\`${call.pathText}\`${opts});`);
}

const scratch = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'api-calls-')), 'calls.ts');
fs.writeFileSync(scratch, lines.join('\n') + '\n');

const program = ts.createProgram([scratch], {
  noEmit: true,
  strict: true,
  skipLibCheck: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
  types: [],
});

const problems = [];
for (const d of ts.getPreEmitDiagnostics(program)) {
  const message = ts.flattenDiagnosticMessageText(d.messageText, '\n').split('\n').pop();
  if (d.file && path.resolve(d.file.fileName) === scratch) {
    const { line } = d.file.getLineAndCharacterOfPosition(d.start ?? 0);
    const call = lineToCall.get(line);
    if (call) {
      problems.push(`${call.where}: ${call.method || 'GET'} ${call.pathText.replaceAll('${s}', ':param')} is not in the API spec (${message.trim()})`);
      continue;
    }
  }
  problems.push(`${d.file ? d.file.fileName : ''}: ${message}`);
}

fs.rmSync(path.dirname(scratch), { recursive: true, force: true });

for (const where of unchecked) {
  console.warn(`warning ${where}: api() called with a path that isn't a string literal; not checked`);
}
if (problems.length) {
  for (const p of problems) console.error(`error ${p}`);
  console.error(`\n${problems.length} api() call(s) don't match Documentation/api-reference/openapi.yaml.`);
  process.exit(1);
}
console.log(`Checked ${calls.length} api() call(s) against the API spec: all match.`);
