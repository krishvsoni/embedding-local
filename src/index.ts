/*
Crawl the Supabase documentation site and save the HTML content of each page.
Script is designed to be run in a Node.js environment.
The scrapped data is stored in the `data/scraped_data` directory.

Author: Krish Soni
August 2025
*/

import axios from 'axios';
import * as cheerio from 'cheerio';
import fs from 'fs';
import path from 'path';
import url from 'url';

const BASE = 'https://supabase.com';
const START_PAGES = [
  `${BASE}/docs`,
  `${BASE}/docs/guides/database/`,
  `${BASE}/docs/guides/auth`,
  `${BASE}/docs/guides/storage`,
  `${BASE}/docs/guides/realtime`,
  `${BASE}/docs/guides/functions`,
  `${BASE}/docs/guides/ai`,
  `${BASE}/docs/guides/cron`,
  `${BASE}/docs/guides/queues`,
  `${BASE}/docs/reference`
];

const OUTPUT_DIR = path.resolve(__dirname, '../data/scraped_data'); 
const visited = new Set<string>();

async function crawl(pageUrl: string): Promise<void> {
  if (visited.has(pageUrl)) return;
  visited.add(pageUrl);

  try {
    const { data: html } = await axios.get(pageUrl);
    const $ = cheerio.load(html);

    const relativePath = pageUrl
      .replace(BASE, '')
      .replace(/^\//, '')
      .replace(/\/$/, '')
      .replace(/\//g, '_') || 'docs_home';

    const filename = path.join(OUTPUT_DIR, `${relativePath}.html`);
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(filename, html, 'utf-8');
    console.log(`Saved: ${filename}`);

    // Find and crawl internal links
    $('a[href]').each((_i, el) => {
      const href = $(el).attr('href');
      if (!href) return;

      const absolute = url.resolve(pageUrl, href);

      // Only follow internal docs pages
      if (absolute.startsWith(`${BASE}/docs`) && !visited.has(absolute)) {
        crawl(absolute); // No await = concurrent crawling
      }
    });
  } catch (err: any) {
    console.error(`Error crawling ${pageUrl}:`, err.message);
  }
}

async function start() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  for (const page of START_PAGES) {
    await crawl(page);
  }
}

start().then(() => {
  console.log(' Crawl complete!');
});
