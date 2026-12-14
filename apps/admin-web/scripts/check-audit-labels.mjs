#!/usr/bin/env node
/**
 * Every audit action and entity the API can write must have the product owner's
 * word in src/lib/labels.ts. Without this, a new code ships and the log shows
 * "booking.something" in English on the page.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const apiSrc = join(here, '..', '..', 'api', 'src');
const labelsPath = join(here, '..', 'src', 'lib', 'labels.ts');

const walk = (dir) => {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
};

const labels = readFileSync(labelsPath, 'utf8');
// Keys appear quoted in AUDIT_ACTION_AR and bare in ENTITY_AR.
const known = (word) => labels.includes(`'${word}':`) || labels.includes(`\n  ${word}: `);

const actions = new Set();
const entities = new Set();
for (const file of walk(apiSrc)) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/action:\s*'([a-z_]+\.[a-z_.]+)'/g)) actions.add(m[1]);
  for (const m of text.matchAll(/entityType:\s*'([a-z_]+)'/g)) entities.add(m[1]);
}

// Refusals the panel can put in front of a person. They live in the same file so
// this check is the one place that notices when a word goes missing.
const REQUIRED_ERRORS = ['PLATFORM_CANNOT_CREATE_BUSINESS', 'SELF_REVIEW_NOT_ALLOWED'];
const missingErrors = REQUIRED_ERRORS.filter((code) => !labels.includes(`${code}: '`));

// Sign-in records (auth.*) are written for the security trail and kept out of the
// operations page until the product owner gives them words.
const missingActions = [...actions].filter((a) => !a.startsWith('auth.') && !known(a)).sort();
const missingEntities = [...entities].filter((e) => !known(e)).sort();

if (missingErrors.length) {
  console.error('Refusal wording missing from src/lib/labels.ts: ' + missingErrors.join(', '));
  console.error('Ask the product owner for the Arabic words; do not invent them.');
  process.exit(1);
}

if (missingActions.length || missingEntities.length) {
  console.error('Audit labels missing from src/lib/labels.ts:');
  if (missingActions.length) console.error('  actions:  ' + missingActions.join(', '));
  if (missingEntities.length) console.error('  entities: ' + missingEntities.join(', '));
  console.error('Ask the product owner for the Arabic words; do not invent them.');
  process.exit(1);
}
console.log(`audit labels ok: ${actions.size} actions, ${entities.size} entities`);
