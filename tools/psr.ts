// Grava os ritmos do PSR-E353 em psr/: npx vite-node tools/psr.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { build, STYLES } from './psr-styles';

mkdirSync('psr', { recursive: true });
for (const s of STYLES) { const b = build(s); writeFileSync(`psr/${s.file}`, b); console.log(s.file, b.length, 'bytes'); }
