// Post-build hardening for a host that cannot set response headers (GitHub Pages).
//
// For every HTML file Astro wrote:
//   - add a Content-Security-Policy <meta> as the first element of <head>, with
//     a sha256 hash of each inline executable script on that page, so the policy
//     never needs 'unsafe-inline' for scripts;
//   - give every link to another origin rel="noopener noreferrer".
//
// It runs from the astro:build:done hook (astro.config.mjs) and can be run by
// hand on an existing dist/: `node scripts/harden.mjs dist`.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_HOST = 'www.codefyui.com';

// Styles stay 'unsafe-inline': the markup sets custom properties in style
// attributes (category colours) and Astro inlines every stylesheet.
function policy(scriptHashes) {
  return [
    "default-src 'self'",
    `script-src 'self'${scriptHashes.map((h) => ` '${h}'`).join('')}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

// A script with a src, or a data block (JSON-LD), is not an inline script.
const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
function inlineScriptHashes(html) {
  const hashes = new Set();
  for (const [, attrs, body] of html.matchAll(SCRIPT_RE)) {
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1]?.toLowerCase();
    if (type && type !== 'module' && type !== 'text/javascript' && type !== 'application/javascript') continue;
    hashes.add(`sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}`);
  }
  return [...hashes].sort();
}

const A_RE = /<a\b[^>]*>/gi;
function relExternal(html) {
  return html.replace(A_RE, (tag) => {
    const href = /\bhref\s*=\s*"([^"]*)"/i.exec(tag)?.[1];
    if (!href || !/^https?:\/\//i.test(href)) return tag;
    if (new URL(href).host === SITE_HOST) return tag;
    const rel = /\brel\s*=\s*"([^"]*)"/i.exec(tag);
    if (!rel) return tag.replace(/^<a\b/i, '<a rel="noopener noreferrer"');
    const words = new Set(rel[1].split(/\s+/).filter(Boolean));
    words.add('noopener');
    words.add('noreferrer');
    return tag.replace(rel[0], `rel="${[...words].join(' ')}"`);
  });
}

export function hardenHtml(html) {
  let out = relExternal(html);
  const meta = `<meta http-equiv="Content-Security-Policy" content="${policy(inlineScriptHashes(out))}">`;
  out = out.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i, '');
  if (/<head\b[^>]*>/i.test(out)) {
    // after <meta charset>, if present, so the charset stays in the first bytes
    const charset = /<meta charset="[^"]*"\s*\/?>/i.exec(out);
    out = charset ? out.replace(charset[0], `${charset[0]}${meta}`) : out.replace(/<head\b[^>]*>/i, (h) => `${h}${meta}`);
  } else {
    // Astro's redirect pages have no <head>; the parser opens one for the first <title>/<meta>.
    out = out.replace(/^(<!doctype html>)/i, `$1${meta}`);
  }
  return out;
}

async function* htmlFiles(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* htmlFiles(p);
    else if (e.name.endsWith('.html')) yield p;
  }
}

export async function hardenDir(dir) {
  let n = 0;
  for await (const f of htmlFiles(dir)) {
    const html = await readFile(f, 'utf8');
    await writeFile(f, hardenHtml(html));
    n++;
  }
  return n;
}

export default function harden() {
  return {
    name: 'codefyui-harden',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const n = await hardenDir(fileURLToPath(dir));
        logger.info(`CSP meta and external link rel added to ${n} HTML files`);
      },
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(`hardened ${await hardenDir(process.argv[2] ?? 'dist')} files`);
}
