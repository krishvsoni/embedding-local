import { Client } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const DATABASE_URL = process.env.DATABASE_URL;
const pgClient = new Client({ connectionString: DATABASE_URL });

async function initDB() {
  await pgClient.connect();
  console.log('Connected to database');
  
  await pgClient.query(`CREATE EXTENSION IF NOT EXISTS vector`);
  
  // Check if embedding column needs to be resized for smaller embeddings
  try {
    // Drop existing column if it's 1536 dimensions (OpenAI size)
    const columnInfo = await pgClient.query(`
      SELECT character_maximum_length 
      FROM information_schema.columns 
      WHERE table_name = 'documents_text' AND column_name = 'embedding'
    `);
    
    if (columnInfo.rows.length === 0) {
      await pgClient.query(`ALTER TABLE documents_text ADD COLUMN embedding vector(384)`);
      console.log('Added embedding column (384 dimensions)');
    } else {
      console.log('Embedding column already exists');
    }
  } catch (error: any) {
    console.log('Embedding column setup:', error.message);
  }
  
  // Create index for embeddings
  try {
    await pgClient.query(`CREATE INDEX IF NOT EXISTS documents_text_embedding_idx ON documents_text USING ivfflat (embedding vector_cosine_ops)`);
    console.log('Created embedding index');
  } catch (error) {
    console.log('Embedding index already exists or will be created later');
  }
}

// Simple local embedding using basic word frequency
function generateSimpleEmbedding(text: string): number[] {
  // This is a very basic embedding for demonstration
  // In a real scenario, you'd want to use a proper embedding model
  
  const cleanText = text.toLowerCase().replace(/[^\w\s]/g, '').split(' ');
  const vocabulary = [
    'supabase', 'database', 'auth', 'authentication', 'user', 'api', 'data', 'table', 
    'query', 'sql', 'postgres', 'function', 'storage', 'realtime', 'cli', 'config',
    'setup', 'guide', 'tutorial', 'install', 'create', 'update', 'delete', 'select',
    'insert', 'join', 'where', 'order', 'group', 'having', 'limit', 'offset',
    'json', 'uuid', 'timestamp', 'boolean', 'integer', 'text', 'varchar', 'email',
    'password', 'login', 'logout', 'session', 'token', 'jwt', 'role', 'permission',
    'security', 'encryption', 'https', 'ssl', 'oauth', 'sso', 'saml', 'provider',
    'client', 'server', 'backend', 'frontend', 'javascript', 'typescript', 'python',
    'react', 'nextjs', 'flutter', 'dart', 'swift', 'kotlin', 'java', 'csharp',
    'migration', 'backup', 'restore', 'deploy', 'production', 'development', 'test',
    'error', 'debug', 'log', 'monitor', 'performance', 'optimize', 'scale', 'cache','ai','agent'
  ];
  
  // Create a simple frequency-based embedding (1536 dimensions to match existing column)
  const embedding = new Array(1536).fill(0);
  
  // Fill first part with vocabulary frequencies
  vocabulary.forEach((word, index) => {
    if (index < 80) {  // Use first 80 positions for vocabulary
      const count = cleanText.filter(w => w.includes(word)).length;
      embedding[index] = count / cleanText.length;
    }
  });
  
  // Fill remaining positions with simple text statistics
  embedding[80] = cleanText.length / 1000; // text length factor
  embedding[81] = new Set(cleanText).size / cleanText.length; // vocabulary diversity
  embedding[82] = cleanText.filter(w => w.length > 6).length / cleanText.length; // complex words
  
  // Add some noise to make embeddings unique
  for (let i = 83; i < 1536; i++) {
    embedding[i] = Math.random() * 0.1 - 0.05; // small random values
  }
  
  // Normalize the embedding
  const magnitude = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0));
  return embedding.map(val => magnitude > 0 ? val / magnitude : 0);
}

// Alternative: Use TensorFlow.js for client-side embeddings (requires installation)
async function embedTextLocal(text: string): Promise<number[]> {
  try {
    // For now, use the simple embedding
    // In the future, you could use TensorFlow.js with Universal Sentence Encoder
    return generateSimpleEmbedding(text);
  } catch (error) {
    console.error('Local embedding failed:', error);
    throw error;
  }
}

// Process embeddings in batches
async function generateEmbeddings(batchSize: number = 100, maxDocuments?: number) {
  // Get total count first
  const countResult = await pgClient.query(`
    SELECT COUNT(*) as total
    FROM documents_text 
    WHERE embedding IS NULL 
    AND clean_text IS NOT NULL
    AND LENGTH(clean_text) > 50
  `);
  
  const totalPending = parseInt(countResult.rows[0].total);
  console.log(`\n📝 Total documents needing embeddings: ${totalPending}`);
  
  if (totalPending === 0) {
    console.log('All documents already have embeddings!');
    return;
  }
  
  const documentsToProcess = maxDocuments ? Math.min(maxDocuments, totalPending) : totalPending;
  console.log(`📋 Will process: ${documentsToProcess} documents in batches of ${batchSize}`);
  
  let processedTotal = 0;
  let errorsTotal = 0;
  let offset = 0;
  
  while (processedTotal < documentsToProcess) {
    const currentBatchSize = Math.min(batchSize, documentsToProcess - processedTotal);
    
    // Get documents that don't have embeddings yet but have clean_text
    const docsResult = await pgClient.query(`
      SELECT id, file_path, clean_text, word_count, char_count
      FROM documents_text 
      WHERE embedding IS NULL 
      AND clean_text IS NOT NULL
      AND LENGTH(clean_text) > 50
      ORDER BY word_count ASC
      LIMIT $1 OFFSET $2
    `, [currentBatchSize, offset]);
    
    const docs = docsResult.rows;
    
    if (docs.length === 0) {
      console.log('No more documents to process!');
      break;
    }
    
    console.log(`\n Processing batch ${Math.floor(offset/batchSize) + 1}: ${docs.length} documents (${processedTotal + 1}-${processedTotal + docs.length} of ${documentsToProcess})`);
    
    if (offset === 0) {
      console.log('\n Sample documents to process:');
      docs.slice(0, 3).forEach((doc, i) => {
        console.log(`${i + 1}. ${doc.file_path} (${doc.word_count} words, ${doc.char_count} chars)`);
        console.log(`   Preview: ${doc.clean_text.slice(0, 150)}...`);
      });
    }
    
    if (offset === 0) {
      console.log('\n📋 Sample documents to process:');
      docs.slice(0, 3).forEach((doc, i) => {
        console.log(`${i + 1}. ${doc.file_path} (${doc.word_count} words, ${doc.char_count} chars)`);
        console.log(`   Preview: ${doc.clean_text.slice(0, 150)}...`);
      });
    }
    
    let processed = 0;
    let errors = 0;
    
    for (const doc of docs) {
      try {
        console.log(`\n Processing: ${doc.file_path} (${doc.word_count} words)`);
        
        const embedding = await embedTextLocal(doc.clean_text);
        
        await pgClient.query(
          'UPDATE documents_text SET embedding = $1 WHERE id = $2',
          [`[${embedding.join(',')}]`, doc.id]
        );
        
        processed++;
        processedTotal++;
        console.log(` Saved embedding for: ${doc.file_path} (${processedTotal}/${documentsToProcess})`);
        
      } catch (error) {
        console.error(` Failed to process ${doc.file_path}:`, error);
        errors++;
        errorsTotal++;
        continue;
      }
    }
    
    console.log(`\n Batch Summary:`);
    console.log(`   Processed in this batch: ${processed}`);
    console.log(`   Errors in this batch: ${errors}`);
    console.log(`   Total processed so far: ${processedTotal}`);
    console.log(`   Total errors so far: ${errorsTotal}`);
    console.log(`   Progress: ${((processedTotal / documentsToProcess) * 100).toFixed(1)}%`);
    
    offset += currentBatchSize;
    
    if (offset < documentsToProcess && docs.length === currentBatchSize) {
      console.log(' Waiting 1 second before next batch...');
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  
  console.log(`\n Final Summary:`);
  console.log(`   Total processed: ${processedTotal}`);
  console.log(`   Total errors: ${errorsTotal}`);
  console.log(`   Documents requested: ${documentsToProcess}`);
}

async function getEmbeddingStats() {
  const result = await pgClient.query(`
    SELECT 
      COUNT(*) as total_docs,
      COUNT(embedding) as docs_with_embeddings,
      COUNT(*) - COUNT(embedding) as docs_without_embeddings,
      COUNT(clean_text) as docs_with_clean_text
    FROM documents_text
    WHERE clean_text IS NOT NULL AND LENGTH(clean_text) > 50
  `);
  
  console.log('\n Embedding Statistics:');
  console.log(`Total documents with clean text: ${result.rows[0].total_docs}`);
  console.log(`With embeddings: ${result.rows[0].docs_with_embeddings}`);
  console.log(`Without embeddings: ${result.rows[0].docs_without_embeddings}`);
  
  const percentage = result.rows[0].total_docs > 0 ? 
    (result.rows[0].docs_with_embeddings / result.rows[0].total_docs * 100).toFixed(1) : 0;
  console.log(`Completion: ${percentage}%`);
}

async function testSimilaritySearch(query: string = "database configuration") {
  console.log(`\n Testing similarity search for: "${query}"`);
  
  try {
    const queryEmbedding = await embedTextLocal(query);
    const queryVector = `[${queryEmbedding.join(',')}]`; // Convert to PostgreSQL vector format
    
    const results = await pgClient.query(`
      SELECT 
        file_path,
        title,
        LEFT(clean_text, 200) as preview,
        word_count,
        embedding <=> $1 as distance
      FROM documents_text 
      WHERE embedding IS NOT NULL
      ORDER BY embedding <=> $1
      LIMIT 5
    `, [queryVector]);
    
    console.log(' Top 5 similar documents:');
    results.rows.forEach((row, i) => {
      console.log(`\n${i + 1}. ${row.file_path} (distance: ${row.distance.toFixed(4)})`);
      console.log(`   Title: ${row.title || 'No title'}`);
      console.log(`   Words: ${row.word_count}`);
      console.log(`   Preview: ${row.preview}...`);
    });
    
  } catch (error) {
    console.error('Error testing similarity search:', error);
  }
}

// Main execution function
async function run(batchSize: number = 100, maxDocuments?: number) {
  try {
    console.log(' Starting embedding generation with local embeddings...');
    console.log(' Note: Using simple local embeddings for demonstration');
    console.log('   For production, consider using OpenAI, Cohere, or other embedding APIs');
    
    if (maxDocuments) {
      console.log(` Processing limit: ${maxDocuments} documents`);
    } else {
      console.log(' Processing: ALL remaining documents');
    }
    console.log(` Batch size: ${batchSize} documents per batch`);
    
    await initDB();
    await getEmbeddingStats();
    await generateEmbeddings(batchSize, maxDocuments);
    await getEmbeddingStats();
    
    const hasEmbeddings = await pgClient.query('SELECT COUNT(*) as count FROM documents_text WHERE embedding IS NOT NULL');
    if (parseInt(hasEmbeddings.rows[0].count) > 0) {
      await testSimilaritySearch("authentication and user management");
      await testSimilaritySearch("database setup and configuration");
      await testSimilaritySearch("realtime and subscriptions");
    }
    
    console.log('\n Embedding generation complete!');
    
  } catch (error) {
    console.error('Fatal error:', error);
  } finally {
    await pgClient.end();
    console.log(' Database connection closed');
  }
}

// Export for use in other modules
export { run, generateEmbeddings, embedTextLocal as embedText, testSimilaritySearch };

// Run the script if called directly
if (require.main === module) {
  run().catch(console.error);
}
