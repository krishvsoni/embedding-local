const { Client } = require('pg');
require('dotenv').config({ path: './.env' });

async function testHybridSearch() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL_DIRECT
  });
  
  try {
    await client.connect();
    console.log('Testing hybrid search...');
    
    // First get a test embedding for the query
    const embeddingQuery = `
      SELECT embedding 
      FROM documents_text 
      WHERE embedding IS NOT NULL 
      LIMIT 1
    `;
    const embeddingResult = await client.query(embeddingQuery);
    const testEmbedding = embeddingResult.rows[0].embedding;
    
    // Test semantic part
    console.log('Testing semantic part...');
    const semanticQuery = `
      SELECT 
        id, file_path, title, LEFT(clean_text, 100) as preview, word_count, category,
        1 - (embedding <=> $1::vector) as semantic_score,
        COALESCE(path_boost, 1) as path_boost
      FROM semantic_search_view
      WHERE embedding IS NOT NULL
      ORDER BY semantic_score DESC
      LIMIT 3
    `;
    
    const semanticResult = await client.query(semanticQuery, [testEmbedding]);
    console.log(`Semantic results: ${semanticResult.rows.length}`);
    
    // Test text part 
    console.log('Testing text part...');
    const textQuery = `
      SELECT 
        id, file_path, title, LEFT(clean_text, 100) as preview, word_count, category, 
        COALESCE(path_boost, 1) as path_boost,
        CASE 
          WHEN title ILIKE $1 THEN 0.8
          WHEN clean_text ILIKE $1 THEN 0.4
          ELSE 0.2
        END as text_score
      FROM semantic_search_view
      WHERE (title ILIKE $1 OR clean_text ILIKE $1)
      ORDER BY text_score DESC
      LIMIT 3
    `;
    
    const searchTerm = '%database connection%';
    const textResult = await client.query(textQuery, [searchTerm]);
    console.log(`Text results: ${textResult.rows.length}`);
    
    console.log('Hybrid search components working!');
    
  } catch (error) {
    console.error('Test failed:', error.message);
  } finally {
    await client.end();
  }
}

testHybridSearch();
