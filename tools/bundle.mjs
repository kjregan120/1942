// Bundles the game into one self-contained HTML file (dist/coral-squadron.html) that opens
// with a double-click, no server needed. No npm packages: plain Node only.
// Each module is wrapped in its own function scope; imports and exports are rewired by name.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const order = [];
const seen = new Set();
function visit(rel) {
  if (seen.has(rel)) return;
  seen.add(rel);
  const src = readFileSync(join(root, rel), 'utf8');
  for (const m of src.matchAll(/^import\s+[^;]*?from\s+'([^']+)';/gm)) visit(posix.join(posix.dirname(rel), m[1]));
  order.push({ rel, src });
}
visit('js/main.js');

const parts = order.map(({ rel, src }) => {
  const exportsList = [];
  let code = src.replace(/^import\s+([^;]*?)\s+from\s+'([^']+)';/gm, (_, what, from) => {
    const key = posix.join(posix.dirname(rel), from);
    what = what.trim();
    if (what.startsWith('{')) return `const ${what.replace(/\bas\b/g, ':')} = __m['${key}'];`;
    return `const ${what} = __m['${key}'].default;`;
  });
  code = code.replace(/^export\s+default\s+/m, () => { exportsList.push('default: __default'); return 'const __default = '; });
  code = code.replace(/^export\s+(const|let|function|class)\s+([A-Za-z_$][\w$]*)/gm, (_, kw, name) => { exportsList.push(name); return `${kw} ${name}`; });
  return `__m['${rel}'] = (() => {\n${code}\nreturn { ${exportsList.join(', ')} };\n})();`;
});

let html = readFileSync(join(root, 'index.html'), 'utf8');
const css = readFileSync(join(root, 'css/style.css'), 'utf8');
html = html.replace('<link rel="stylesheet" href="css/style.css">', () => `<style>\n${css}</style>`);
html = html.replace('<script type="module" src="js/main.js"></script>', () => `<script type="module">\nconst __m = {};\n${parts.join('\n')}\n</script>`);
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/coral-squadron.html'), html);
console.log('wrote dist/coral-squadron.html', html.length, 'bytes from', order.map(o => o.rel).join(', '));
