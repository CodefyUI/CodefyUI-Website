// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import harden from './scripts/harden.mjs';

export default defineConfig({
  site: 'https://www.codefyui.com',
  trailingSlash: 'ignore',
  // Short links. GitHub Pages has no redirect rules, so Astro writes a tiny
  // redirect page for each of these.
  redirects: {
    '/zh': '/zh-TW/',
    '/docs': 'https://docs.codefyui.com/',
    '/github': 'https://github.com/CodefyUI/CodefyUI',
  },
  build: { format: 'directory', inlineStylesheets: 'always' },
  // Small font subsets become files, not data: URIs inlined into every page's CSS:
  // they then download only when a page uses their unicode-range, and font-src stays 'self'.
  vite: { build: { assetsInlineLimit: 0 } },
  integrations: [
    sitemap({
      i18n: { defaultLocale: 'en', locales: { en: 'en', 'zh-TW': 'zh-TW' } },
      filter: (page) => !page.includes('/404'),
    }),
    // CSP <meta> with hashes of the inline scripts, rel on external links (GitHub Pages sets no headers)
    harden(),
  ],
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'zh-TW'],
    routing: { prefixDefaultLocale: false },
  },
});
