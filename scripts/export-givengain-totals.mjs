#!/usr/bin/env node
// Exports live donation totals for every runner/donation project from GivenGain's
// public partner-facing API (no auth required, but CORS-blocked for third-party
// origins, so this must run at build/export time rather than client-side).

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const API_BASE = 'https://partnerapi.givengain.com';
const DATA_DIR = path.join(process.cwd(), 'data', 'cms');
const OUT_FILE = path.join(DATA_DIR, 'givengain-totals.json');

async function api(pathname) {
  const url = `${API_BASE}${pathname}`;
  const { stdout } = await execFileAsync('curl', ['-sS', '-w', '\n%{http_code}', url]);
  const idx = stdout.lastIndexOf('\n');
  const body = stdout.slice(0, idx);
  const status = Number(stdout.slice(idx + 1).trim());
  if (status < 200 || status >= 300) {
    throw new Error(`GET ${pathname} -> ${status}: ${body}`);
  }
  // The API occasionally returns invalid JSON: an over-escaped apostrophe
  // (\') inside string values, which is not a legal JSON escape sequence.
  return JSON.parse(body.replace(/\\'/g, "'"));
}

async function loadJson(file) {
  return JSON.parse(await fs.readFile(path.join(DATA_DIR, file), 'utf8'));
}

function collectProjectIds(...collections) {
  const ids = new Set();
  for (const collection of collections) {
    for (const item of collection.items) {
      const id = item.fieldData['project-id'];
      if (id) ids.add(String(id));
    }
  }
  return [...ids];
}

async function main() {
  const [runners, donations] = await Promise.all([
    loadJson('runner.json'),
    loadJson('donations.json'),
  ]);

  const projectIds = collectProjectIds(runners, donations);
  console.log(`Fetching live totals for ${projectIds.length} project(s)...`);

  const totals = {};
  for (const id of projectIds) {
    try {
      const project = await api(`/project/${id}`);
      totals[id] = {
        amountRaised: project.amountRaised,
        target: project.target,
        currency: project.currency,
        canDonate: project.canDonate,
        status: project.status,
        lastModified: project.lastModified,
      };
      console.log(`  ${id}: ${project.currency} ${project.amountRaised} / ${project.target}`);
    } catch (err) {
      console.warn(`  ${id}: failed (${err.message})`);
    }
  }

  await fs.writeFile(
    OUT_FILE,
    JSON.stringify({ exportedAt: new Date().toISOString(), totals }, null, 2)
  );
  console.log(`Done. Wrote ${Object.keys(totals).length} project total(s) to ${path.relative(process.cwd(), OUT_FILE)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
