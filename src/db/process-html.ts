import fs from 'fs';
import path from 'path';
import * as cheerio from 'cheerio';
import { Client } from 'pg';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
const DATABASE_URL = process.env.DATABASE_URL;
const pgClient = new Client({ connectionString: DATABASE_URL });

const DATA_DIR = path.resolve(__dirname, '../../data/scraped_data');

async function initDB() {
  await pgClient.connect();
  console.log('Connected to database');
  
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
      created_at TIMESTAMP DEFAULT NOW(),
      embedding vector(1536)
    )
  `);
  
  console.log('Database initialized');
}

// Extract clean text from HTML using multiple strategies
function extractTextFromHTML(html: string, fileName: string) {
  try {
    const $ = cheerio.load(html);
    
    // Remove unwanted elements
    $('script, style, nav, footer, header, aside, .navigation, .menu').remove();
    
    // Extract title
    let title = $('title').text().trim();
    if (!title) {
      title = $('h1').first().text().trim();
    }
    if (!title) {
      title = fileName.replace(/\.html$/, '').replace(/_/g, ' ');
    }
    
    // Extract main content using various selectors
    let content = '';
    
    // Try to find main content areas
    const contentSelectors = [
      'main',
      'article', 
      '.content',
      '.main-content',
      '.prose',
      '.document-content',
      '[role="main"]',
      'section',
      '.container'
    ];
    
    for (const selector of contentSelectors) {
      const element = $(selector).first();
      if (element.length && element.text().trim().length > 100) {
        content = element.text();
        break;
      }
    }
    
    // Fallback to body if no main content found
    if (!content || content.length < 100) {
      content = $('body').text();
    }
    
    // Clean up the text
    const cleanText = content
      .replace(/\s+/g, ' ')  // Replace multiple whitespace with single space
      .replace(/\n\s*\n/g, '\n')  // Remove empty lines
      .trim();
    
    return {
      title: title || 'Untitled',
      content: cleanText,
      originalLength: html.length,
      cleanLength: cleanText.length
    };
  } catch (error) {
    console.error(`Error parsing HTML for ${fileName}:`, error);
    return {
      title: fileName,
      content: '',
      originalLength: html.length,
      cleanLength: 0
    };
  }
}

// Generate embeddings for text
async function embedText(text: string): Promise<number[]> {
  const cleanText = text.replace(/\s+/g, ' ').trim();
  
  // Limit text length for API
  const maxLength = 8000;
  const textToEmbed = cleanText.length > maxLength ? 
    cleanText.substring(0, maxLength) : cleanText;
  
  try {
    const response = await fetch('https://openrouter.ai/api/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://eval-llm.local',
        'X-Title': 'Eval LLM Project'
      },
      body: JSON.stringify({
        model: 'openai/text-embedding-3-small',
        input: textToEmbed
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`API error (${response.status}): ${errorText}`);
    }

    const json = await response.json();
    
    if (!json.data?.[0]?.embedding) {
      throw new Error('Unexpected response format - no embedding data found');
    }

    return json.data[0].embedding;
  } catch (error) {
    console.error('Embedding failed for text:', textToEmbed.slice(0, 200));
    throw error;
  }
}

// Process a single HTML file
async function processFile(fileName: string): Promise<void> {
  const filePath = path.join(DATA_DIR, fileName);
  
  try {
    // Check if file already exists in database
    const existingDoc = await pgClient.query(
      'SELECT id FROM documents_text WHERE file_path = $1',
      [fileName]
    );
    
    if (existingDoc.rows.length > 0) {
      console.log(`⏭️  Skipping ${fileName} (already processed)`);
      return;
    }
    
    const html = fs.readFileSync(filePath, 'utf-8');
    const { title, content, originalLength, cleanLength } = extractTextFromHTML(html, fileName);
    
    if (!content || content.length < 50) {
      console.log(`⚠️  Skipping ${fileName} (insufficient content: ${cleanLength} chars)`);
      return;
    }
    
    // Generate embedding
    console.log(`🔄 Processing ${fileName} (${originalLength} -> ${cleanLength} chars)`);
    const embedding = await embedText(content);
    
    // Calculate word and character counts
    const wordCount = content.split(/\s+/).filter(word => word.length > 0).length;
    const charCount = content.length;

    // Save to database
    await pgClient.query(
      `INSERT INTO documents_text (file_path, title, content, clean_text, word_count, char_count, embedding)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [fileName, title, html, content, wordCount, charCount, embedding]
    );    console.log(`✅ Saved ${fileName}`);
    
  } catch (error) {
    console.error(`❌ Failed to process ${fileName}:`, error);
  }
}

// Process all HTML files with batch processing
async function processFiles() {
  const files = fs.readdirSync(DATA_DIR)
    .filter(file => file.endsWith('.html'))
    .sort();
  
  console.log(`Found ${files.length} HTML files to process`);
  
  // Process in batches to avoid overwhelming the API
  const batchSize = 10;
  const delayBetweenRequests = 1000; // 1 second delay
  
  for (let i = 0; i < files.length; i += batchSize) {
    const batch = files.slice(i, i + batchSize);
    console.log(`\n📦 Processing batch ${Math.floor(i/batchSize) + 1}/${Math.ceil(files.length/batchSize)} (files ${i + 1}-${Math.min(i + batchSize, files.length)})`);
    
    // Process files in parallel within the batch
    const promises = batch.map(async (file, index) => {
      // Add staggered delay within batch
      await new Promise(resolve => setTimeout(resolve, index * 200));
      return processFile(file);
    });
    
    await Promise.allSettled(promises);
    
    // Delay between batches
    if (i + batchSize < files.length) {
      console.log(`⏳ Waiting ${delayBetweenRequests}ms before next batch...`);
      await new Promise(resolve => setTimeout(resolve, delayBetweenRequests));
    }
  }
}

// Get processing statistics
async function getStats() {
  const result = await pgClient.query(`
    SELECT 
      COUNT(*) as total_docs,
      AVG(LENGTH(clean_text)) as avg_content_length,
      MIN(LENGTH(clean_text)) as min_content_length,
      MAX(LENGTH(clean_text)) as max_content_length
    FROM documents_text
  `);
  
  console.log('\n📊 Processing Statistics:');
  console.log(`Total documents: ${result.rows[0].total_docs}`);
  console.log(`Average content length: ${Math.round(result.rows[0].avg_content_length)} chars`);
  console.log(`Min content length: ${result.rows[0].min_content_length} chars`);
  console.log(`Max content length: ${result.rows[0].max_content_length} chars`);
}

// Main execution function
async function run() {
  try {
    console.log('🚀 Starting HTML to text processing...');
    
    await initDB();
    await processFiles();
    await getStats();
    
    console.log('\n🎉 Processing complete!');
    
  } catch (error) {
    console.error('🔥 Fatal error:', error);
  } finally {
    await pgClient.end();
    console.log('📝 Database connection closed');
  }
}

// Run the script
if (require.main === module) {
  run().catch(console.error);
}

export { run, processFile, extractTextFromHTML };
