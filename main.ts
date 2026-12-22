// main.ts — build step for the make.fun entry.
// Copies game/ and screenshots/ from this repository into the output
// directory, then writes dossier.json describing exactly what was copied,
// using the vendored make.fun library. Node 22 standard library only, no
// install step: `node main.ts` (MAKEFUN_OUTPUT_DIR overrides /output).
// Running it twice produces byte-identical output: stale copies of the two
// trees and any previous dossier are removed first, and the copy walks
// entries in sorted order.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
};

function copyTree(name: string): void {
  const from = join(repoRoot, name);
  const to = join(outputDir, name);
  if (!existsSync(from)) {
    throw new Error('missing required directory: ' + name);
  }
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true, dereference: false });
}

mkdirSync(outputDir, { recursive: true });
copyTree('game');
copyTree('screenshots');
rmSync(join(outputDir, 'dossier.json'), { force: true });
writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, CAPS));
console.log('Turbo Tumble GP: wrote game/, screenshots/ and dossier.json to ' + outputDir);
