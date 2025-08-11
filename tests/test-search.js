const { performSemanticSearch } = require('../dist/db/generate-embeddings-local.js');
const { Client } = require('pg');
const dotenv = require('dotenv');
const path = require('path');

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '.env') });

const DATABASE_URL = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
const pgClient = new Client({ connectionString: DATABASE_URL });

async function testSearches() {
  try {
    await pgClient.connect();
    console.log('Connected to database for search testing');
    
    const testQueries = [
      'authentication and user management',
      'database setup and configuration'
    ];
    
    for (const query of testQueries) {
      console.log(`\n=== Testing: "${query}" ===`);
      
      // Test semantic search
      console.log('\n--- SEMANTIC SEARCH ---');
      try {
        const semanticResults = await performSemanticSearch(query, { 
          search_type: 'semantic', 
          limit: 3 
        });
        console.log(`Found ${semanticResults.length} results`);
        semanticResults.forEach((result, i) => {
          console.log(`${i + 1}. ${result.file_path} (${result.relevance_score.toFixed(4)})`);
        });
      } catch (error) {
        console.error('Semantic search error:', error.message);
      }
      
      // Test hybrid search
      console.log('\n--- HYBRID SEARCH ---');
      try {
        const hybridResults = await performSemanticSearch(query, { 
          search_type: 'hybrid', 
          limit: 3 
        });
        console.log(`Found ${hybridResults.length} results`);
        hybridResults.forEach((result, i) => {
          console.log(`${i + 1}. ${result.file_path} (${result.relevance_score.toFixed(4)})`);
        });
      } catch (error) {
        console.error('Hybrid search error:', error.message);
      }
      
      // Test keyword search
      console.log('\n--- KEYWORD SEARCH ---');
      try {
        const keywordResults = await performSemanticSearch(query, { 
          search_type: 'keyword', 
          limit: 3 
        });
        console.log(`Found ${keywordResults.length} results`);
        keywordResults.forEach((result, i) => {
          console.log(`${i + 1}. ${result.file_path} (${result.relevance_score.toFixed(4)})`);
        });
      } catch (error) {
        console.error('Keyword search error:', error.message);
      }
    }
    
  } catch (error) {
    console.error('Test error:', error);
  } finally {
    await pgClient.end();
    console.log('\nDatabase connection closed');
  }
}

testSearches().catch(console.error);
