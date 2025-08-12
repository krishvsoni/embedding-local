import { Client } from 'pg';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });


const client = new Client({ connectionString: process.env.DATABASE_URL });

async function checkDatabase() {
  try {
    await client.connect();
    
    const columns = await client.query(`
      SELECT column_name, data_type, is_nullable 
      FROM information_schema.columns 
      WHERE table_name = 'documents_text' 
      ORDER BY ordinal_position
    `);
    console.log('Table structure:');
    columns.rows.forEach(col => {
      console.log(`  ${col.column_name}: ${col.data_type} (nullable: ${col.is_nullable})`);
    });
    
    const result = await client.query(`
      SELECT 
        COUNT(*) as total_docs,
        COUNT(content) as docs_with_content,
        COUNT(clean_text) as docs_with_clean_text,
        COUNT(embedding) as docs_with_embeddings,
        AVG(LENGTH(content)) as avg_content_length,
        AVG(LENGTH(clean_text)) as avg_clean_text_length
      FROM documents_text
    `);
    console.log('\n Database statistics:', result.rows[0]);
    
    const sample = await client.query(`
      SELECT 
        id, 
        file_path, 
        title, 
        LEFT(content, 100) as content_preview,
        LEFT(clean_text, 100) as clean_text_preview,
        CASE WHEN embedding IS NOT NULL THEN 'HAS_EMBEDDING' ELSE 'NO_EMBEDDING' END as embedding_status,
        word_count,
        char_count
      FROM documents_text 
      WHERE clean_text IS NOT NULL
      LIMIT 5
    `);
    console.log('\n Sample documents with clean_text:');
    sample.rows.forEach((row, i) => {
      console.log(`${i+1}. ${row.file_path}`);
      console.log(`   Title: ${row.title}`);
      console.log(`   Clean text preview: ${row.clean_text_preview}...`);
      console.log(`   Word count: ${row.word_count}, Char count: ${row.char_count}`);
      console.log(`   Embedding: ${row.embedding_status}`);
      console.log('');
    });
    
    const needsEmbedding = await client.query(`
      SELECT COUNT(*) as count
      FROM documents_text 
      WHERE clean_text IS NOT NULL 
      AND LENGTH(clean_text) > 50
      AND embedding IS NULL
    `);
    console.log(`Documents with clean_text that need embeddings: ${needsEmbedding.rows[0].count}`);
    
  } catch (error) {
    console.error(' Error:', error);
  } finally {
    await client.end();
  }
}

checkDatabase();
