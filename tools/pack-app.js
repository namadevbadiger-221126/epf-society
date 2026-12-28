/*
 * Packs an app folder for Apps Script, which refuses a project of about 10 MB.
 *
 *   node tools/pack-app.js <app folder>              packs the folder in place
 *   node tools/pack-app.js <app folder> --to=<dir>   writes the packed files to <dir>
 *   node tools/pack-app.js <app folder> --size       only prints the size before and after
 *
 * The update scripts run it on the fresh download on the owner's PC, just before
 * clasp push. The code in GitHub stays as it is written. NEVER run it in place on
 * the folder of the repository.
 *
 * Nothing the app does is taken out:
 *  - .js files: comments and spaces go, names used only inside a function become
 *    short. Names of functions and of everything outside a function stay, and each
 *    of them stands on its own line.
 *  - .html files: comments and indentation go inside <script> and <style>. Lines,
 *    names and text stay; every script is read again and must have the same words.
 *    Scripts with <? … ?> and everything outside script and style stay untouched.
 * Any problem: nothing is written and the exit code is 1 (the update scripts then
 * send the full code).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const acorn = require('./vendor/acorn.js');
const terser = (() => {
  // The file asks for a source map library, which is only needed for source maps.
  const out = {};
  const code = fs.readFileSync(path.join(__dirname, 'vendor', 'terser.min.js'), 'utf8');
  new Function('exports', 'module', 'require', code)(out, { exports: out }, () => ({}));
  return out;
})();

const bytes = text => Buffer.byteLength(text, 'utf8');

/* ---------- .js files of the server ---------- */
function packServer(source) {
  const program = acorn.parse(source, { ecmaVersion: 'latest' });
  return program.body.map(part => {
    // One statement at a time: a name of another file or statement is never touched.
    const piece = source.slice(part.start, part.end);
    return terser.minify_sync(piece, {
      compress: false,
      mangle: { toplevel: false, keep_fnames: true, keep_classnames: true },
      format: { comments: false }
    }).code;
  }).join('\n') + '\n';
}

/* ---------- <script> inside .html ---------- */
const WORD = /[\p{ID_Continue}$\\]/u;

function tokensOf(source) {
  const list = [];
  acorn.parse(source, { ecmaVersion: 'latest', onToken: list });
  return list.filter(t => t.type.label !== 'eof');
}

function needsSpace(before, after) {
  return (WORD.test(before) && WORD.test(after)) || (before === after && /[+\-/]/.test(before)) ||
    before === '/' || (before === '<' && after === '!') || (/\d/.test(before) && after === '.') ||
    (before === '-' && after === '>') || after === '#';
}

function packScript(source) {
  const tokens = tokensOf(source);
  const out = [];
  let last = 0, before = '\n';
  tokens.forEach(t => {
    const text = source.slice(t.start, t.end);
    if (t.start > last) {
      const lines = source.slice(last, t.start).split('\n').length - 1;
      if (lines) out.push('\n'.repeat(lines));
      else if (needsSpace(before, text[0])) out.push(' ');
    }
    out.push(text);
    if (text) before = text[text.length - 1];
    last = t.end;
  });
  const packed = out.join('') + '\n';
  const again = tokensOf(packed);
  const same = again.length === tokens.length && again.every((t, i) => t.type === tokens[i].type &&
    packed.slice(t.start, t.end) === source.slice(tokens[i].start, tokens[i].end));
  if (!same) throw new Error('a script is not the same after packing');
  return packed;
}

/* ---------- <style> inside .html ---------- */
function packStyle(source) {
  // Texts in quotes and url(…) are stepped over, so a picture is never touched.
  return source
    .replace(/"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'|url\([^)"']*\)|\/\*[\s\S]*?\*\/|\n[ \t]+/g,
      m => m.startsWith('/*') ? ' ' : m[0] === '\n' ? '\n' : m)
    .replace(/\n\s*\n/g, '\n');
}

function packPage(source) {
  return source.replace(/<!--[\s\S]*?-->|(<(script|style)\b([^>]*)>)([\s\S]*?)(<\/\2\s*>)/gi,
    (all, open, tag, attributes, body, close) => {
      if (!tag || !body.trim() || body.includes('<?')) return all;
      if (tag.toLowerCase() === 'style') return open + packStyle(body) + close;
      const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attributes);
      if (type && !/^(text|application)\/javascript$/i.test(type[1])) return all;
      return open + packScript(body) + close;
    });
}

/* ---------- the folder ---------- */
function packFolder(folder) {
  return fs.readdirSync(folder)
    .filter(name => /\.(js|html|json)$/.test(name) && name !== '.clasp.json')
    .map(name => {
      const source = fs.readFileSync(path.join(folder, name), 'utf8');
      let packed = source;
      try {
        if (name.endsWith('.js')) packed = packServer(source);
        else if (name.endsWith('.html')) packed = packPage(source);
      } catch (error) {
        throw new Error(name + ': ' + error.message);
      }
      return { name, before: bytes(source), after: bytes(packed), packed };
    });
}

function main(args) {
  const folder = args.find(a => !a.startsWith('--'));
  if (!folder) throw new Error('Which app folder?');
  const to = args.find(a => a.startsWith('--to='));
  const files = packFolder(folder);   // everything is ready before the first file is written
  const total = key => (files.reduce((sum, f) => sum + f[key], 0) / 1048576).toFixed(2);
  if (!args.includes('--size')) {
    const target = to ? to.slice(5) : folder;
    fs.mkdirSync(target, { recursive: true });
    files.forEach(f => fs.writeFileSync(path.join(target, f.name), f.packed));
  }
  console.log('  Packed: ' + total('before') + ' MB -> ' + total('after') + ' MB (nothing removed).');
}

try { main(process.argv.slice(2)); } catch (error) { console.error('  Not packed: ' + error.message); process.exit(1); }
