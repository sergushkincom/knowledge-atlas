import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Fails a pull request if this static site would start billing for a server:
// middleware or proxy on every visit, a route marked force-dynamic, or Next.js
// image optimization left on.
const root = process.cwd();
const errors = [];

const requestFiles = [];
for (const dir of ['', 'src']) {
  for (const name of ['middleware', 'proxy']) {
    for (const ext of ['.ts', '.tsx', '.js', '.jsx', '.mjs']) {
      requestFiles.push(path.join(dir, `${name}${ext}`));
    }
  }
}
for (const file of requestFiles) {
  if (existsSync(path.join(root, file))) {
    errors.push(`${file} runs on every visit. Remove it.`);
  }
}

const skipDirs = new Set(['.git', '.next', 'coverage', 'node_modules', 'out']);
const sourceExts = new Set(['.cjs', '.js', '.jsx', '.mjs', '.ts', '.tsx']);
const forceDynamic = /force-dynamic/;

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      walk(full);
      continue;
    }
    if (!sourceExts.has(path.extname(entry.name))) continue;
    const relative = path.relative(root, full);
    if (relative === path.join('scripts', 'cost-guard.mjs')) continue;
    const text = readFileSync(full, 'utf8');
    if (forceDynamic.test(text)) {
      errors.push(`${relative} uses force-dynamic, so that route would render on a server.`);
    }
  }
}

walk(root);

const configNames = ['next.config.ts', 'next.config.js', 'next.config.mjs', 'next.config.cjs'];
const configPath = configNames.find((name) => existsSync(path.join(root, name)));
if (!configPath) {
  errors.push('next.config is missing.');
} else {
  const config = readFileSync(path.join(root, configPath), 'utf8');
  if (!/output\s*:\s*['"]export['"]/.test(config)) {
    errors.push(`${configPath} must keep output: 'export'.`);
  }
  if (!/unoptimized\s*:\s*true/.test(config)) {
    errors.push(
      `${configPath} must set images.unoptimized to true. Default Next.js image optimization needs a server.`,
    );
  }
}

if (errors.length > 0) {
  console.error('Cost guard failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Cost guard passed. No middleware, proxy, force-dynamic route, or image optimization.');
