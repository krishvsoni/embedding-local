const { Client } = require('pg');
require('dotenv').config({ path: './.env' });

async function testKeywordSearch() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL_DIRECT
  });
  
  try {
    await client.connect();
    console.log('Testing simplified keyword search...');
    
    const query = `
      SELECT 
        id,
        file_path,
        title,
        LEFT(clean_text, 300) as preview,
        word_count,
        category,
        CASE 
          WHEN title ILIKE $1 THEN 1.0
          WHEN title ILIKE $2 THEN 0.8
          WHEN clean_text ILIKE $1 THEN 0.6
          WHEN clean_text ILIKE $2 THEN 0.4
          ELSE 0.2
        END as similarity_score,
        'keyword' as search_type,
        CASE 
          WHEN title ILIKE $1 THEN 1.0
          WHEN title ILIKE $2 THEN 0.8
          WHEN clean_text ILIKE $1 THEN 0.6
          WHEN clean_text ILIKE $2 THEN 0.4
          ELSE 0.2
        END * COALESCE(path_boost, 1) as relevance_score
      FROM semantic_search_view
      WHERE (title ILIKE $1 OR title ILIKE $2 OR clean_text ILIKE $1 OR clean_text ILIKE $2)
      ORDER BY relevance_score DESC
      LIMIT $3
    `;
    
    const searchTerm = 'database connection';
    const params = [searchTerm, `%${searchTerm}%`, 3];
    
    const result = await client.query(query, params);
    
    console.log(`Found ${result.rows.length} keyword results`);
    result.rows.forEach((r, i) => {
      console.log(`${i+1}. ${r.file_path} (score: ${parseFloat(r.relevance_score).toFixed(4)})`);
    });
    
  } catch (error) {
    console.error('Test failed:', error.message);
  } finally {
    await client.end();
  }
}

testKeywordSearch();
