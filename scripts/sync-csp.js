#!/usr/bin/env node
// Keeps the CSP `connect-src` directive identical across every HTML page.
// CSP meta tags are static markup — they can't read src/core/constants/constants.ts
// at runtime — so this script is the single place to change the backend origin(s).
// Run `npm run sync-csp` after editing CONNECT_SRC_ORIGINS below (keep it in sync
// with API_ORIGIN in src/core/constants/constants.ts).

const fs = require('fs');
const path = require('path');

const CONNECT_SRC_ORIGINS = [
  "'self'",
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  // The contact form posts here (see src/shared/utils/contact.utils.ts). Without
  // it the fetch is blocked before it leaves the browser and every submission
  // fails with the generic connection-error toast.
  'https://formspree.io',
];

const ROOT = path.resolve(__dirname, '..');
const htmlFiles = fs.readdirSync(ROOT).filter(f => f.endsWith('.html'));

const connectSrcValue = CONNECT_SRC_ORIGINS.join(' ');
const pattern = /connect-src [^;]+;/;
const replacement = `connect-src ${connectSrcValue};`;

let changed = 0;
for (const file of htmlFiles) {
  const filePath = path.join(ROOT, file);
  const original = fs.readFileSync(filePath, 'utf8');

  if (!pattern.test(original)) {
    console.warn(`[sync-csp] ${file}: no connect-src directive found, skipped`);
    continue;
  }

  const updated = original.replace(pattern, replacement);
  if (updated !== original) {
    fs.writeFileSync(filePath, updated);
    changed++;
    console.log(`[sync-csp] updated ${file}`);
  }
}

console.log(`[sync-csp] done — ${changed} file(s) updated, ${htmlFiles.length} checked.`);
