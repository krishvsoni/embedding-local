import { Client } from 'pg';
import dotenv from 'dotenv';
import path from 'path';

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const DATABASE_URL = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
const pgClient = new Client({ connectionString: DATABASE_URL });

async function quickTest() {
  try {
    await pgClient.connect();
    console.log('Connected for quick test');
    
    // Test simple query first
    const testQuery = `
      SELECT COUNT(*) as count 
      FROM documents_text 
      WHERE embedding IS NOT NULL  
    `;
    
    const result = await pgClient.query(testQuery);
    console.log(`Documents with embeddings: ${result.rows[0].count}`);
    
    // Test hybrid query structure
    const hybridTestQuery = `
      WITH semantic_results AS (
        SELECT 
          id, file_path, title, clean_text, word_count,
          1 - (embedding <=> $1::vector) as semantic_score
        FROM documents_text
        WHERE embedding IS NOT NULL
        LIMIT 5
      ),
      text_results AS (
        SELECT 
          id, file_path, title, clean_text, word_count,
          ts_rank(to_tsvector('english', title || ' ' || clean_text), plainto_tsquery('english', $2::text)) as text_score
        FROM documents_text
        WHERE to_tsvector('english', title || ' ' || clean_text) @@ plainto_tsquery('english', $2::text)
        LIMIT 5
      )
      SELECT 
        COALESCE(s.id, t.id) as id,
        COALESCE(s.file_path, t.file_path) as file_path,
        COALESCE(s.title, t.title) as title,
        COALESCE(s.semantic_score, 0) as semantic_score,
        COALESCE(t.text_score, 0) as text_score
      FROM semantic_results s
      FULL OUTER JOIN text_results t ON s.id = t.id
      WHERE COALESCE(s.semantic_score, 0) + COALESCE(t.text_score, 0) > $3::float
      LIMIT $4::integer
    `;
    
    // Create a simple test vector (all zeros for testing)
    const testVector = `[${new Array(1536).fill(0).join(',')}]`;
    const params = [testVector, 'authentication', 0.01, 3];
    
    console.log('Testing hybrid query...');
    const hybridResult = await pgClient.query(hybridTestQuery, params);
    console.log(`Hybrid query returned ${hybridResult.rows.length} results`);
    
    if (hybridResult.rows.length > 0) {
      console.log('Sample result:', hybridResult.rows[0]);
    }
    
  } catch (error: any) {
    console.error('Test error:', error.message);
  } finally {
    await pgClient.end();
  }
}

quickTest();
