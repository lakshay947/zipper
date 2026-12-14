import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const SRC = path.join(ROOT, 'src');

const BUDGETS = {
  maxDeps: 12,
  maxInitialJsGz: 150 * 1024,
  maxTotalCssGz: 20 * 1024,
  maxRouteChunkGz: 40 * 1024,
  maxIcons: 30
};

const BANNED_DEPS = [
  'tailwindcss',
  '@mui/material',
  '@chakra-ui/react',
  'bootstrap',
  'framer-motion',
  'gsap',
  'chart.js',
  'recharts',
  'moment',
  'lodash',
  'jquery'
];

function gzipSize(filePath) {
  const buf = fs.readFileSync(filePath);
  return zlib.gzipSync(buf, { level: 9 }).byteLength;
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function walkFiles(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

let failed = false;

// 1. Dependency count & banned package check
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const deps = Object.keys(pkg.dependencies ?? {});
console.log(`Dependencies (${deps.length}/${BUDGETS.maxDeps}): ${deps.join(', ')}`);
if (deps.length > BUDGETS.maxDeps) {
  console.error(`FAIL: Dependency count ${deps.length} exceeds ${BUDGETS.maxDeps}`);
  failed = true;
}
for (const dep of deps) {
  if (BANNED_DEPS.includes(dep)) {
    console.error(`FAIL: Banned dependency detected: ${dep}`);
    failed = true;
  }
}

// 2. Bundle size check
if (!fs.existsSync(DIST)) {
  console.error('FAIL: dist/ folder not found. Run vite build first.');
  process.exit(1);
}

const indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
const initialScriptMatches = [
  ...indexHtml.matchAll(/<script[^>]+src="\/([^"]+\.js)"/g),
  ...indexHtml.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="\/([^"]+\.js)"/g)
];
const initialJsFiles = [...new Set(initialScriptMatches.map((m) => m[1]))];
let initialJsGz = 0;
console.log('\nInitial JS files:');
for (const rel of initialJsFiles) {
  const full = path.join(DIST, rel);
  if (fs.existsSync(full)) {
    const gz = gzipSize(full);
    initialJsGz += gz;
    console.log(`  ${rel}: ${formatKb(gz)} gz`);
  }
}
console.log(`Initial JS total: ${formatKb(initialJsGz)} / ${formatKb(BUDGETS.maxInitialJsGz)}`);
if (initialJsGz > BUDGETS.maxInitialJsGz) {
  console.error('FAIL: Initial JS exceeds 150 KB gzipped budget');
  failed = true;
}

// Route chunks check (all non-initial JS in dist/assets)
const assetJs = walkFiles(path.join(DIST, 'assets'), ['.js']);
const initialSet = new Set(initialJsFiles.map((f) => path.basename(f)));
console.log('\nLazy route/shared chunks:');
for (const full of assetJs) {
  const base = path.basename(full);
  if (initialSet.has(base)) continue;
  const gz = gzipSize(full);
  console.log(`  assets/${base}: ${formatKb(gz)} gz`);
  if (gz > BUDGETS.maxRouteChunkGz) {
    console.error(`FAIL: Chunk ${base} (${formatKb(gz)}) exceeds 40 KB gzipped budget`);
    failed = true;
  }
}

// CSS total check
const cssFiles = walkFiles(path.join(DIST, 'assets'), ['.css']);
let totalCssGz = 0;
console.log('\nCSS assets:');
for (const full of cssFiles) {
  const gz = gzipSize(full);
  totalCssGz += gz;
  console.log(`  assets/${path.basename(full)}: ${formatKb(gz)} gz`);
}
console.log(`Total CSS: ${formatKb(totalCssGz)} / ${formatKb(BUDGETS.maxTotalCssGz)}`);
if (totalCssGz > BUDGETS.maxTotalCssGz) {
  console.error('FAIL: Total CSS exceeds 20 KB gzipped budget');
  failed = true;
}

// 3. Hygiene & icon count check
const srcFiles = walkFiles(SRC, ['.ts', '.tsx']);
const forbiddenPatterns = [
  { name: 'console.log', re: /\bconsole\.log\s*\(/ },
  { name: 'TODO/FIXME', re: /\b(?:TODO|FIXME)\b/ },
  { name: 'lorem ipsum', re: /lorem\s+ipsum/i }
];

for (const file of srcFiles) {
  const text = fs.readFileSync(file, 'utf8');
  for (const pat of forbiddenPatterns) {
    if (pat.re.test(text)) {
      console.error(`FAIL: Found ${pat.name} in ${path.relative(ROOT, file)}`);
      failed = true;
    }
  }
}

const iconsPath = path.join(SRC, 'components', 'Icons.tsx');
if (fs.existsSync(iconsPath)) {
  const iconsText = fs.readFileSync(iconsPath, 'utf8');
  const iconKeys = [...iconsText.matchAll(/^\s*([a-zA-Z0-9_]+):\s*\(/gm)];
  console.log(`\nInline SVG icons: ${iconKeys.length}/${BUDGETS.maxIcons}`);
  if (iconKeys.length > BUDGETS.maxIcons) {
    console.error(`FAIL: Icon count ${iconKeys.length} exceeds ${BUDGETS.maxIcons}`);
    failed = true;
  }
}

// 4. Dead/orphan file scan across src/
const allCodeFiles = [
  ...srcFiles,
  ...walkFiles(path.join(ROOT, 'api'), ['.ts']),
  ...walkFiles(path.join(ROOT, 'tests'), ['.ts', '.tsx']),
  path.join(ROOT, 'vite.config.ts'),
  path.join(ROOT, 'index.html')
].filter((p) => fs.existsSync(p));

const entryAllowList = new Set([
  path.join(SRC, 'main.tsx'),
  path.join(SRC, 'sw.ts'),
  path.join(SRC, 'server', 'metadataHandler.ts')
]);

const importTargets = new Set();
for (const file of allCodeFiles) {
  const content = fs.readFileSync(file, 'utf8');
  for (const m of content.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
    const spec = m[1];
    if (!spec.startsWith('.')) continue;
    const base = path.resolve(path.dirname(file), spec.replace(/\.js$/, ''));
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
      if (fs.existsSync(candidate)) {
        importTargets.add(path.normalize(candidate));
      }
    }
  }
}

const unreferenced = [];
for (const srcFile of srcFiles) {
  const norm = path.normalize(srcFile);
  if (entryAllowList.has(norm)) continue;
  if (!importTargets.has(norm)) {
    unreferenced.push(path.relative(ROOT, srcFile));
  }
}
console.log(`Unreferenced src files: ${unreferenced.length}`);
if (unreferenced.length > 0) {
  console.error(`FAIL: Unused src files detected: ${unreferenced.join(', ')}`);
  failed = true;
}

if (failed) {
  process.exit(1);
}
console.log('\nALL BUDGET AND HYGIENE CHECKS PASSED.');
