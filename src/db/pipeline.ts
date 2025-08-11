#!/usr/bin/env node

/* 
Pipeline for processing HTML files and generating embeddings
combining text extraction and embedding generation

*/

import fs from 'fs';
import path from 'path';
import * as cheerio from 'cheerio';
import { Client } from 'pg';
import { embedText } from './generate-embeddings-local';
import { run as extractText } from './extract-text';
import { run as generateEmbeddings } from './generate-embeddings-local';

const DATABASE_URL = process.env.DATABASE_URL;
const pgClient = new Client({ connectionString: DATABASE_URL });

const DATA_DIR = path.resolve(__dirname, '../../data/scraped_data');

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

    const jsonData = {
      file_path: file.replace(/_/g, '/').replace('.html', ''),
      title,
      content,
      clean_text: content, // Using content as clean_text for now
      word_count: content.split(/\s+/).length,
      char_count: content.length,
      embedding
    };

    await pgClient.query(
      `INSERT INTO documents_text (file_path, title, content, clean_text, word_count, char_count, embedding)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (file_path) DO UPDATE SET
       title = $2, content = $3, clean_text = $4, word_count = $5, char_count = $6, embedding = $7`,
      [jsonData.file_path, jsonData.title, jsonData.content, jsonData.clean_text, 
       jsonData.word_count, jsonData.char_count, jsonData.embedding]
    );

    console.log(`Saved embedding for: ${file}`);
  }
}

async function main() {
  console.log('HTML to Database Processing Pipeline');
  console.log('=====================================\n');
  
  const args = process.argv.slice(2);
  const command = args[0] || 'all';
  
  try {
    switch (command) {
      case 'extract':
        console.log('Step 1: Extracting text from HTML files...');
        await extractText();
        break;
        
      case 'embed':
        console.log('Step 2: Generating embeddings...');
        await generateEmbeddings();
        break;
        
      case 'complete':
        console.log('Running complete pipeline with database integration...');
        await initDB();
        await processFiles();
        await pgClient.end();
        break;
        
      case 'all':
      default:
        console.log('Step 1: Extracting text from HTML files...');
        await extractText();
        
        console.log('\nStep 2: Generating embeddings...');
        await generateEmbeddings();
        break;
    }
    
    console.log('\nAll done! Your HTML data has been converted to text and stored in the database.');
    console.log('You can now use the vector search functionality to query your documents.');
    
  } catch (error) {
    console.error('\nPipeline failed:', error);
    process.exit(1);
  }
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`
HTML to Database Processing Pipeline

Usage:
  npm run process-html                # Run complete pipeline (extract + embed)
  npm run process-html extract        # Only extract text from HTML
  npm run process-html embed          # Only generate embeddings
  npm run process-html complete       # Complete pipeline with database integration (from index.ts)
  
Environment Variables:
  DATABASE_URL                        # PostgreSQL connection string
  OPENROUTER_API_KEY                 # OpenRouter API key for embeddings

Examples:
  # Process all HTML files and generate embeddings
  npm run process-html
  
  # Only extract text (faster, no API calls)
  npm run process-html extract
  
  # Only generate embeddings (if text already extracted)
  npm run process-html embed
  
  # Complete pipeline with integrated processing (from index.ts functionality)
  npm run process-html complete
`);
  process.exit(0);
}

// Run the main function
main().catch(console.error);
