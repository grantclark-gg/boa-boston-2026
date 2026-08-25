#!/usr/bin/env node
// Exports all CMS collections from a Webflow site into data/cms/*.json via the Webflow Data API v2.
// Requires WEBFLOW_API_TOKEN in the environment (scopes: sites:read, cms:read).

import fs from 'node:fs/promises';
import path from 'node:path';

const TOKEN = process.env.WEBFLOW_API_TOKEN;
if (!TOKEN) {
  console.error('Missing WEBFLOW_API_TOKEN environment variable.');
  process.exit(1);
}

const API_BASE = 'https://api.webflow.com/v2';
const OUT_DIR = path.join(process.cwd(), 'data', 'cms');
const PAGE_SIZE = 100;

async function api(pathname) {
  const res = await fetch(`${API_BASE}${pathname}`, {
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'accept-version': '2.0.0',
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GET ${pathname} -> ${res.status} ${res.statusText}: ${body}`);
  }
  return res.json();
}

function slugify(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

async function fetchAllItems(collectionId) {
  const items = [];
  let offset = 0;
  while (true) {
    const page = await api(
      `/collections/${collectionId}/items?limit=${PAGE_SIZE}&offset=${offset}`
    );
    items.push(...(page.items ?? []));
    const total = page.pagination?.total ?? items.length;
    offset += PAGE_SIZE;
    if (offset >= total) break;
  }
  return items;
}

async function main() {
  console.log('Fetching sites...');
  const { sites } = await api('/sites');
  if (!sites?.length) {
    throw new Error('No sites returned for this token.');
  }
  sites.forEach((s, i) => console.log(`  [${i}] ${s.displayName} (${s.id})`));

  const site = sites.length === 1 ? sites[0] : sites[Number(process.env.WEBFLOW_SITE_INDEX ?? 0)];
  console.log(`Using site: ${site.displayName} (${site.id})`);

  const { collections } = await api(`/sites/${site.id}/collections`);
  console.log(`Found ${collections.length} collection(s).`);

  await fs.mkdir(OUT_DIR, { recursive: true });

  const manifest = [];
  for (const col of collections) {
    console.log(`Fetching items for collection "${col.displayName}" (${col.id})...`);
    const items = await fetchAllItems(col.id);
    const fileSlug = slugify(col.slug || col.displayName);
    const outFile = path.join(OUT_DIR, `${fileSlug}.json`);
    await fs.writeFile(
      outFile,
      JSON.stringify(
        {
          collectionId: col.id,
          displayName: col.displayName,
          slug: col.slug,
          fields: col.fields,
          items,
        },
        null,
        2
      )
    );
    console.log(`  -> ${items.length} item(s) written to ${path.relative(process.cwd(), outFile)}`);
    manifest.push({ id: col.id, displayName: col.displayName, slug: col.slug, file: `${fileSlug}.json`, itemCount: items.length });
  }

  await fs.writeFile(
    path.join(OUT_DIR, '_manifest.json'),
    JSON.stringify({ siteId: site.id, siteName: site.displayName, exportedAt: new Date().toISOString(), collections: manifest }, null, 2)
  );

  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
