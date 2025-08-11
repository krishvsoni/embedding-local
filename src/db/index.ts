import fs from 'fs';
import path from 'path';
import * as cheerio from 'cheerio';
import { Client } from 'pg';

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
    CREATE TABLE IF NOT EXISTS docs (
      id SERIAL PRIMARY KEY,
      path TEXT,
      title TEXT,
      content TEXT,
      embedding vector(1536)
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

async function embedText(text: string) {
  const cleanText = text.replace(/\s+/g, ' ').trim();
  
  try {
    const response = await fetch('https://openrouter.ai/api/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY }`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://eval-llm.local',
        'X-Title': 'Eval LLM Project'
      },
      body: JSON.stringify({
        model: 'openai/text-embedding-3-small',
        input: cleanText.slice(0, 8000)
      })
    });

    const responseText = await response.text();
    
    // First check if the response is HTML (indicating an error page)
    if (responseText.trim().startsWith('<!DOCTYPE html>') || 
        responseText.includes('<html') || 
        responseText.includes('Model Not Found')) {
      throw new Error(`API returned HTML error page: ${responseText.slice(0, 200)}...`);
    }

    const json = JSON.parse(responseText);
    
    if (!response.ok) {
      throw new Error(`API error (${response.status}): ${json.error?.message || responseText}`);
    }

    if (!json.data?.[0]?.embedding) {
      throw new Error('Unexpected response format - no embedding data found');
    }

    return json.data[0].embedding;
  } catch (error) {
    console.error('Embedding failed for text:', cleanText.slice(0, 200));
    throw error;
  }
}


// Process HTML files and save to database
async function processFiles() {
  const files = fs.readdirSync(DATA_DIR);

  for (const file of files) {
    if (!file.endsWith('.html')) continue;

    const filePath = path.join(DATA_DIR, file);
    const html = fs.readFileSync(filePath, 'utf-8');
    const { title, content } = extractTextFromHTML(html);

    if (!content || content.length < 50) continue;

    const embedding = await embedText(content);

    // Convert data to JSON
    const jsonData = {
      path: file.replace(/_/g, '/').replace('.html', ''),
      title,
      content,
      embedding
    };

    // Save JSON data to database
    await pgClient.query(
      `INSERT INTO docs (path, title, content, embedding)
       VALUES ($1, $2, $3, $4)`,
      [jsonData.path, jsonData.title, jsonData.content, jsonData.embedding]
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
