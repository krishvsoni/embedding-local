import fs from 'fs';
import path from 'path';
import * as cheerio from 'cheerio';
import { Client } from 'pg';

const DATABASE_URL = process.env.DATABASE_URL;
const pgClient = new Client({ connectionString: DATABASE_URL });

const DATA_DIR = path.resolve(__dirname, '../../data/scraped_data');

async function initDB() {
  await pgClient.connect();
  console.log('Connected to database');
  
  await pgClient.query(`
    CREATE TABLE IF NOT EXISTS documents_text (
      id SERIAL PRIMARY KEY,
      file_path TEXT UNIQUE,
      title TEXT,
      content TEXT,
      clean_text TEXT,
      word_count INTEGER,
      char_count INTEGER,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  
  console.log('Database initialized');
}

function extractTextFromHTML(html: string, fileName: string) {
  try {
    const $ = cheerio.load(html);
    
    $('script, style, nav, footer, header, aside, .navigation, .menu, .sidebar').remove();
    
    let title = $('title').text().trim();
    if (!title) {
      title = $('h1').first().text().trim();
    }
    if (!title) {
      title = fileName.replace(/\.html$/, '').replace(/_/g, ' ').replace(/#/g, ' - ');
    }
    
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
      .replace(/[^\w\s\.\,\!\?\;\:\-\(\)]/g, ' ')  // Remove special chars but keep punctuation
      .trim();
    
    const wordCount = cleanText.split(/\s+/).filter(word => word.length > 0).length;
    
    return {
      title: title || 'Untitled',
      content: cleanText,
      wordCount,
      charCount: cleanText.length,
      originalLength: html.length
    };
  } catch (error) {
    console.error(`Error parsing HTML for ${fileName}:`, error);
    return {
      title: fileName,
      content: '',
      wordCount: 0,
      charCount: 0,
      originalLength: html.length
    };
  }
}

// Process a single HTML file
async function processFile(fileName: string): Promise<boolean> {
  const filePath = path.join(DATA_DIR, fileName);
  
  try {
    // Check if file already exists in database
    const existingDoc = await pgClient.query(
      'SELECT id FROM documents_text WHERE file_path = $1',
      [fileName]
    );
    
    if (existingDoc.rows.length > 0) {
      return false; // Already processed
    }
    
    const html = fs.readFileSync(filePath, 'utf-8');
    const { title, content, wordCount, charCount, originalLength } = extractTextFromHTML(html, fileName);
    
    if (!content || content.length < 50) {
      console.log(`⚠️  Skipping ${fileName} (insufficient content: ${charCount} chars)`);
      return false;
    }
    
    // Save to database
    await pgClient.query(
      `INSERT INTO documents_text (file_path, title, content, clean_text, word_count, char_count)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [fileName, title, html, content, wordCount, charCount]
    );
    
    console.log(`✅ ${fileName} -> ${wordCount} words, ${charCount} chars`);
    return true;
    
  } catch (error) {
    console.error(`❌ Failed to process ${fileName}:`, error);
    return false;
  }
}

// Process all HTML files
async function processFiles() {
  const files = fs.readdirSync(DATA_DIR)
    .filter(file => file.endsWith('.html'))
    .sort();
  
  console.log(`\n📁 Found ${files.length} HTML files to process`);
  
  let processed = 0;
  let skipped = 0;
  let errors = 0;
  
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const progress = `(${i + 1}/${files.length})`;
    
    try {
      const result = await processFile(file);
      if (result) {
        processed++;
      } else {
        skipped++;
      }
      
      // Log progress every 100 files
      if ((i + 1) % 100 === 0) {
        console.log(`📊 Progress: ${i + 1}/${files.length} files processed`);
      }
      
    } catch (error) {
      console.error(`❌ Error processing ${file}:`, error);
      errors++;
    }
  }
  
  console.log(`\n📈 Summary:`);
  console.log(`   Processed: ${processed}`);
  console.log(`   Skipped: ${skipped}`);
  console.log(`   Errors: ${errors}`);
  console.log(`   Total: ${files.length}`);
}

// Get processing statistics
async function getStats() {
  const result = await pgClient.query(`
    SELECT 
      COUNT(*) as total_docs,
      AVG(word_count) as avg_word_count,
      AVG(char_count) as avg_char_count,
      MIN(word_count) as min_words,
      MAX(word_count) as max_words,
      SUM(word_count) as total_words
    FROM documents_text
  `);
  
  console.log('\n📊 Database Statistics:');
  console.log(`Total documents: ${result.rows[0].total_docs}`);
  console.log(`Total words: ${result.rows[0].total_words}`);
  console.log(`Average words per doc: ${Math.round(result.rows[0].avg_word_count)}`);
  console.log(`Average chars per doc: ${Math.round(result.rows[0].avg_char_count)}`);
  console.log(`Word count range: ${result.rows[0].min_words} - ${result.rows[0].max_words}`);
}

// Sample some documents
async function showSamples() {
  const samples = await pgClient.query(`
    SELECT file_path, title, LEFT(clean_text, 200) as preview, word_count
    FROM documents_text 
    ORDER BY word_count DESC 
    LIMIT 5
  `);
  
  console.log('\n📝 Sample Documents (Top 5 by word count):');
  samples.rows.forEach((row, i) => {
    console.log(`\n${i + 1}. ${row.file_path}`);
    console.log(`   Title: ${row.title}`);
    console.log(`   Words: ${row.word_count}`);
    console.log(`   Preview: ${row.preview}...`);
  });
}

// Main execution function
async function run() {
  try {
    console.log('🚀 Starting HTML to text extraction...');
    
    await initDB();
    await processFiles();
    await getStats();
    await showSamples();
    
    console.log('\n🎉 Text extraction complete!');
    
  } catch (error) {
    console.error('🔥 Fatal error:', error);
  } finally {
    await pgClient.end();
    console.log('📝 Database connection closed');
  }
}

// Export for use in other modules
export { run, processFile, extractTextFromHTML, getStats };

// Run the script if called directly
if (require.main === module) {
  run().catch(console.error);
}
