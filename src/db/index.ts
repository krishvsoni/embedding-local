import fs from 'fs';
import path from 'path';
import * as cheerio from 'cheerio';
import { Client } from 'pg';
import { embedText } from './generate-embeddings-local';

// Database connection setup
const DATABASE_URL = process.env.DATABASE_URL;
const pgClient = new Client({ connectionString: DATABASE_URL });

// Directory containing scraped HTML data
const DATA_DIR = path.resolve(__dirname, '../../data/scraped_data');

// Initialize the database
async function initDB() {
  await pgClient.connect();
  await pgClient.query(`CREATE EXTENSION IF NOT EXISTS vector`);
  await pgClient.query(`
    CREATE TABLE IF NOT EXISTS documents_text (
      id SERIAL PRIMARY KEY,
      file_path TEXT UNIQUE,
      title TEXT,
      content TEXT,
      clean_text TEXT,
      word_count INTEGER,
      char_count INTEGER,
      embedding vector(1536),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
}

// Extract text from HTML
function extractTextFromHTML(html: string) {
  const $ = cheerio.load(html);
  const title = $('title').text().trim();
  let content = '';
  $('main, article, section').each((_i, el) => {
    content += $(el).text() + '\n';
  });
  if (!content) content = $('body').text();
  return {
    title,
    content: content.replace(/\s+/g, ' ').trim()
  };
}

async function processFiles() {
  const files = fs.readdirSync(DATA_DIR);

  for (const file of files) {
    if (!file.endsWith('.html')) continue;

    const filePath = path.join(DATA_DIR, file);
    const html = fs.readFileSync(filePath, 'utf-8');
    const { title, content } = extractTextFromHTML(html);

    if (!content || content.length < 50) continue;

    const embedding = await embedText(content, title, file);

    // Convert data to JSON
    const jsonData = {
      file_path: file.replace(/_/g, '/').replace('.html', ''),
      title,
      content,
      clean_text: content, // Using content as clean_text for now
      word_count: content.split(/\s+/).length,
      char_count: content.length,
      embedding
    };

    // Save JSON data to database
    await pgClient.query(
      `INSERT INTO documents_text (file_path, title, content, clean_text, word_count, char_count, embedding)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (file_path) DO UPDATE SET
       title = $2, content = $3, clean_text = $4, word_count = $5, char_count = $6, embedding = $7`,
      [jsonData.file_path, jsonData.title, jsonData.content, jsonData.clean_text, 
       jsonData.word_count, jsonData.char_count, jsonData.embedding]
    );

    console.log(`✅ Saved embedding for: ${file}`);
  }
}

// Run the script
async function run() {
  await initDB();
  await processFiles();
  await pgClient.end();
  console.log('🎉 Done embedding and saving!');
}

run().catch(err => {
  console.error('🔥 Error:', err);
});
