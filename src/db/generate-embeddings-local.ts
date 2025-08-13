/*  

Author: Krish Soni
Github: github.com/krishvsoni
Date: August 2025
Description: Local embedding generation script

Concept: 
Multi-Layered Semantic Understanding
Semantic Categories (dimensions 0-39): Maps content to predefined Supabase domains
Keyword Frequencies (40-239): Term frequency analysis with domain-specific vocabulary
Document Structure (240-299): Code blocks, headers, links, and technical patterns
Contextual Bigrams (300-499): Word co-occurrence for phrase-level semantics
Intent Recognition (500-539): Query type classification (how-to, troubleshooting, examples)
Contextual Noise (540-1535): Deterministic uniqueness while maintaining consistency

*/

import { Client } from 'pg';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DATABASE_URL = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
console.log('Using database connection:', DATABASE_URL ? 'Connected' : 'No URL found');
const pgClient = new Client({ connectionString: DATABASE_URL });

async function initDB() {
  await pgClient.connect();
  console.log('Connected to database');
  
  // Enable vector extension
  await pgClient.query(`CREATE EXTENSION IF NOT EXISTS vector`);
  console.log('Vector extension enabled');
  
  // Check and setup embedding column with optimal dimensions
  try {
    const columnInfo = await pgClient.query(`
      SELECT character_maximum_length 
      FROM information_schema.columns 
      WHERE table_name = 'documents_text' AND column_name = 'embedding'
    `);
    
    if (columnInfo.rows.length === 0) {
      await pgClient.query(`ALTER TABLE documents_text ADD COLUMN embedding vector(${SEMANTIC_CONFIG.embeddingDimensions})`);
      console.log(`Added embedding column (${SEMANTIC_CONFIG.embeddingDimensions} dimensions)`);
    } else {
      console.log('Embedding column already exists');
    }
  } catch (error: any) {
    console.log('Embedding column setup:', error.message);
  }
  
  // Create optimized indexes for fast semantic search
  try {
    // Primary embedding index for cosine similarity
    await pgClient.query(`
      CREATE INDEX IF NOT EXISTS documents_text_embedding_cosine_idx 
      ON documents_text USING ivfflat (embedding vector_cosine_ops) 
      WITH (lists = 100)
    `);
    
    // Secondary index for L2 distance (Euclidean)
    await pgClient.query(`
      CREATE INDEX IF NOT EXISTS documents_text_embedding_l2_idx 
      ON documents_text USING ivfflat (embedding vector_l2_ops) 
      WITH (lists = 100)
    `);
    
    // Hybrid search indexes
    await pgClient.query(`CREATE INDEX IF NOT EXISTS documents_text_title_gin_idx ON documents_text USING gin(to_tsvector('english', title))`);
    await pgClient.query(`CREATE INDEX IF NOT EXISTS documents_text_content_gin_idx ON documents_text USING gin(to_tsvector('english', clean_text))`);
    await pgClient.query(`CREATE INDEX IF NOT EXISTS documents_text_path_idx ON documents_text(file_path)`);
    await pgClient.query(`CREATE INDEX IF NOT EXISTS documents_text_word_count_idx ON documents_text(word_count) WHERE word_count > 0`);
    
    console.log('Created optimized semantic search indexes');
  } catch (error) {
    console.log('Some indexes may already exist or will be created later');
  }
  
  // Create a view for fast semantic search queries
  try {
    await pgClient.query(`
      CREATE OR REPLACE VIEW semantic_search_view AS
      SELECT 
        id,
        file_path,
        title,
        clean_text,
        word_count,
        char_count,
        embedding,
        -- Pre-compute search ranking factors
        CASE 
          WHEN file_path LIKE '%quickstart%' OR file_path LIKE '%getting-started%' THEN 1.2
          WHEN file_path LIKE '%api%' OR file_path LIKE '%reference%' THEN 1.1
          WHEN file_path LIKE '%guide%' OR file_path LIKE '%tutorial%' THEN 1.15
          ELSE 1.0
        END as path_boost,
        -- Categorize documents for better search
        CASE 
          WHEN file_path LIKE '%auth%' THEN 'authentication'
          WHEN file_path LIKE '%database%' OR file_path LIKE '%sql%' THEN 'database'
          WHEN file_path LIKE '%api%' THEN 'api'
          WHEN file_path LIKE '%realtime%' THEN 'realtime'
          WHEN file_path LIKE '%storage%' THEN 'storage'
          WHEN file_path LIKE '%function%' THEN 'functions'
          WHEN file_path LIKE '%cli%' THEN 'cli'
          ELSE 'general'
        END as category
      FROM documents_text
      WHERE embedding IS NOT NULL AND clean_text IS NOT NULL
    `);
    console.log('Created semantic search view for optimized queries');
  } catch (error: any) {
    console.log('View creation:', error.message);
  }
}

// Semantic Search Architecture for Supabase Documentation AI
interface SemanticSearchConfig {
  embeddingDimensions: number;
  vocabularySize: number;
  contextWindowSize: number;
  semanticWeights: {
    keyword: number;
    context: number;
    structure: number;
    intent: number;
  };
}

const SEMANTIC_CONFIG: SemanticSearchConfig = {
  embeddingDimensions: 1536,  // Match existing database dimension
  vocabularySize: 200,        // Expanded vocabulary
  contextWindowSize: 512,     // Context window for better understanding
  semanticWeights: {
    keyword: 0.3,   // Direct keyword matching
    context: 0.4,   // Contextual understanding
    structure: 0.2, // Document structure awareness
    intent: 0.1     // User intent recognition
  }
};

// Enhanced Supabase-specific vocabulary with semantic categories
const SUPABASE_SEMANTIC_VOCABULARY = {
  // Core Platform
  core: ['supabase', 'platform', 'service', 'cloud', 'backend', 'baas', 'firebase', 'alternative'],
  
  // Database & SQL
  database: ['database', 'postgres', 'postgresql', 'sql', 'table', 'schema', 'migration', 'relation'],
  queries: ['query', 'select', 'insert', 'update', 'delete', 'join', 'where', 'order', 'group', 'having'],
  data_types: ['json', 'jsonb', 'uuid', 'timestamp', 'boolean', 'integer', 'text', 'varchar', 'array'],
  
  // Authentication & Security
  auth: ['auth', 'authentication', 'authorization', 'user', 'login', 'logout', 'signup', 'signin'],
  security: ['security', 'permission', 'role', 'policy', 'rls', 'jwt', 'token', 'session', 'oauth'],
  providers: ['provider', 'google', 'github', 'discord', 'twitter', 'sso', 'saml', 'oidc'],
  
  // APIs & Integration
  api: ['api', 'rest', 'restful', 'endpoint', 'client', 'sdk', 'library', 'wrapper'],
  realtime: ['realtime', 'subscription', 'websocket', 'broadcast', 'presence', 'channel', 'live'],
  
  // Storage & Files
  storage: ['storage', 'bucket', 'file', 'upload', 'download', 'image', 'cdn', 'media'],
  
  // Functions & Edge
  functions: ['function', 'edge', 'serverless', 'runtime', 'deploy', 'invoke', 'trigger'],
  
  // Development & Tools
  development: ['cli', 'local', 'development', 'production', 'environment', 'config', 'setup'],
  frameworks: ['react', 'nextjs', 'vue', 'svelte', 'flutter', 'dart', 'swift', 'kotlin'],
  languages: ['javascript', 'typescript', 'python', 'java', 'csharp', 'go', 'rust', 'php'],
  
  // Operations & Monitoring
  operations: ['deploy', 'deployment', 'migration', 'backup', 'restore', 'scale', 'performance'],
  monitoring: ['log', 'logging', 'monitor', 'analytics', 'debug', 'error', 'trace'],
  
  // AI & Advanced Features
  ai: ['ai', 'artificial', 'intelligence', 'ml', 'machine', 'learning', 'embedding', 'vector'],
  search: ['search', 'similarity', 'semantic', 'vector', 'index', 'rank', 'score'],
  
  // Documentation & Help
  docs: ['guide', 'tutorial', 'example', 'quickstart', 'reference', 'api', 'documentation'],
  help: ['troubleshoot', 'faq', 'support', 'issue', 'problem', 'solution', 'fix']
};

// Flatten vocabulary for embedding generation
const FLAT_VOCABULARY = Object.values(SUPABASE_SEMANTIC_VOCABULARY).flat();
// Enhanced semantic embedding generation for Supabase documentation AI
function generateSemanticEmbedding(text: string, title?: string, filePath?: string): number[] {
  // Preprocess text for better semantic understanding
  const cleanText = text.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(w => w.length > 2);
  const titleWords = title ? title.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(w => w.length > 2) : [];
  const pathWords = filePath ? filePath.toLowerCase().replace(/[^\w\s\/\-\.]/g, ' ').split(/[\s\/\-\.]+/).filter(w => w.length > 2) : [];
  
  // Create semantic embedding with optimized dimensions
  const embedding = new Array(SEMANTIC_CONFIG.embeddingDimensions).fill(0);
  
  // 1. Semantic Category Analysis (positions 0-39)
  let position = 0;
  Object.entries(SUPABASE_SEMANTIC_VOCABULARY).forEach(([category, words]) => {
    if (position < 40) {
      const categoryScore = words.reduce((score, word) => {
        const textMatches = cleanText.filter(w => w.includes(word) || word.includes(w)).length;
        const titleMatches = titleWords.filter(w => w.includes(word) || word.includes(w)).length;
        const pathMatches = pathWords.filter(w => w.includes(word) || word.includes(w)).length;
        
        // Weight title and path matches higher for semantic relevance
        return score + textMatches + (titleMatches * 3) + (pathMatches * 2);
      }, 0);
      
      embedding[position] = categoryScore / (cleanText.length + titleWords.length + pathWords.length + 1);
      position++;
    }
  });
  
  // 2. Keyword Frequency Analysis (positions 40-239)
  FLAT_VOCABULARY.slice(0, 200).forEach((word, index) => {
    if (position < 240) {
      const textCount = cleanText.filter(w => w.includes(word) || word.includes(w)).length;
      const titleCount = titleWords.filter(w => w.includes(word) || word.includes(w)).length * 2;
      const pathCount = pathWords.filter(w => w.includes(word) || word.includes(w)).length * 1.5;
      
      embedding[position] = (textCount + titleCount + pathCount) / (cleanText.length + 1);
      position++;
    }
  });
  
  // 3. Document Structure Features (positions 240-299)
  const structuralFeatures = [
    cleanText.length / 1000,                                    // Document length
    new Set(cleanText).size / cleanText.length,                 // Vocabulary diversity
    cleanText.filter(w => w.length > 6).length / cleanText.length, // Complex words ratio
    titleWords.length / 10,                                     // Title complexity
    (text.match(/```/g) || []).length / 10,                    // Code blocks
    (text.match(/\n#{1,6}\s/g) || []).length / 10,            // Headers
    (text.match(/\[.*?\]\(.*?\)/g) || []).length / 20,        // Links
    (text.match(/`[^`]+`/g) || []).length / 50,               // Inline code
    (text.match(/https?:\/\//g) || []).length / 10,           // URLs
    (text.match(/\b[A-Z][A-Z_]+\b/g) || []).length / 20,      // Constants/APIs
  ];
  
  structuralFeatures.slice(0, 60).forEach((feature, index) => {
    if (position < 300) {
      embedding[position] = Math.min(feature, 1); // Cap at 1 to prevent outliers
      position++;
    }
  });
  
  // 4. Semantic Context Vectors (positions 300-499)
  // Generate context-aware features based on word co-occurrence
  const bigramCounts = new Map<string, number>();
  for (let i = 0; i < cleanText.length - 1; i++) {
    const bigram = `${cleanText[i]}_${cleanText[i + 1]}`;
    bigramCounts.set(bigram, (bigramCounts.get(bigram) || 0) + 1);
  }
  
  // Extract top bigrams for semantic understanding
  const topBigrams = Array.from(bigramCounts.entries())
    .sort(([,a], [,b]) => b - a)
    .slice(0, 200)
    .map(([bigram, count]) => count / cleanText.length);
  
  topBigrams.forEach((score, index) => {
    if (position < 500) {
      embedding[position] = score;
      position++;
    }
  });
  
  // 5. Intent and Query Understanding (positions 500-539)
  const intentPatterns = {
    how_to: /how\s+to|tutorial|guide|step|setup|install|create/gi,
    reference: /api|reference|documentation|spec|parameter/gi,
    troubleshoot: /error|problem|issue|fix|debug|troubleshoot|fail/gi,
    example: /example|sample|demo|template|boilerplate/gi,
    configuration: /config|configure|setting|option|environment/gi,
    authentication: /auth|login|signup|user|session|token/gi,
    database: /database|table|query|sql|postgres|migration/gi,
    realtime: /realtime|subscription|websocket|live|broadcast/gi,
  };
  
  Object.values(intentPatterns).forEach((pattern, index) => {
    if (position < 540) {
      const matches = (text.match(pattern) || []).length;
      embedding[position] = matches / (text.length / 1000 + 1);
      position++;
    }
  });
  
  // 6. Fill remaining dimensions with contextual noise for uniqueness
  for (let i = position; i < SEMANTIC_CONFIG.embeddingDimensions; i++) {
    // Use deterministic "noise" based on text content for consistency
    const seed = cleanText.reduce((sum, word, idx) => sum + word.charCodeAt(0) * (idx + 1), 0);
    embedding[i] = (Math.sin(seed + i) * 0.05); // Small contextual variation
  }
  
  // 7. Normalize the embedding vector
  const magnitude = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0));
  return embedding.map(val => magnitude > 0 ? val / magnitude : 0);
}

// Alternative: Use TensorFlow.js for client-side embeddings (requires installation)
async function embedTextLocal(text: string, title?: string, filePath?: string): Promise<number[]> {
  try {
    // Use the enhanced semantic embedding
    return generateSemanticEmbedding(text, title, filePath);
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
  console.log(`Total documents needing embeddings: ${totalPending}`);
  
  if (totalPending === 0) {
    console.log('All documents already have embeddings!');
    return;
  }
  
  const documentsToProcess = maxDocuments ? Math.min(maxDocuments, totalPending) : totalPending;
  console.log(`Will process: ${documentsToProcess} documents in batches of ${batchSize}`);
  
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
    
    console.log(`Processing batch ${Math.floor(offset/batchSize) + 1}: ${docs.length} documents (${processedTotal + 1}-${processedTotal + docs.length} of ${documentsToProcess})`);
    
    if (offset === 0) {
      console.log('Sample documents to process:');
      docs.slice(0, 3).forEach((doc, i) => {
        console.log(`${i + 1}. ${doc.file_path} (${doc.word_count} words, ${doc.char_count} chars)`);
        console.log(`   Preview: ${doc.clean_text.slice(0, 150)}...`);
      });
    }
    
    if (offset === 0) {
      console.log('Sample documents to process:');
      docs.slice(0, 3).forEach((doc, i) => {
        console.log(`${i + 1}. ${doc.file_path} (${doc.word_count} words, ${doc.char_count} chars)`);
        console.log(`   Preview: ${doc.clean_text.slice(0, 150)}...`);
      });
    }
    
    let processed = 0;
    let errors = 0;
    
    for (const doc of docs) {
      try {
        console.log(`Processing: ${doc.file_path} (${doc.word_count} words)`);
        
        // Generate semantic embedding with title and path context
        const embedding = await embedTextLocal(doc.clean_text, doc.title, doc.file_path);
        
        await pgClient.query(
          'UPDATE documents_text SET embedding = $1 WHERE id = $2',
          [`[${embedding.join(',')}]`, doc.id]
        );
        
        processed++;
        processedTotal++;
        console.log(`Saved semantic embedding for: ${doc.file_path} (${processedTotal}/${documentsToProcess})`);
        
      } catch (error) {
        console.error(`Failed to process ${doc.file_path}:`, error);
        errors++;
        errorsTotal++;
        continue;
      }
    }
    
    console.log('Batch Summary:');
    console.log(`   Processed in this batch: ${processed}`);
    console.log(`   Errors in this batch: ${errors}`);
    console.log(`   Total processed so far: ${processedTotal}`);
    console.log(`   Total errors so far: ${errorsTotal}`);
    console.log(`   Progress: ${((processedTotal / documentsToProcess) * 100).toFixed(1)}%`);
    
    offset += currentBatchSize;
    
    if (offset < documentsToProcess && docs.length === currentBatchSize) {
      console.log('Waiting 1 second before next batch...');
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  
  console.log('Final Summary:');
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
  
  console.log('Embedding Statistics:');
  console.log(`Total documents with clean text: ${result.rows[0].total_docs}`);
  console.log(`With embeddings: ${result.rows[0].docs_with_embeddings}`);
  console.log(`Without embeddings: ${result.rows[0].docs_without_embeddings}`);
  
  const percentage = result.rows[0].total_docs > 0 ? 
    (result.rows[0].docs_with_embeddings / result.rows[0].total_docs * 100).toFixed(1) : 0;
  console.log(`Completion: ${percentage}%`);
}

// Advanced semantic search with multiple strategies
interface SearchResult {
  id: number;
  file_path: string;
  title: string;
  preview: string;
  word_count: number;
  category: string;
  similarity_score: number;
  search_type: 'semantic' | 'hybrid' | 'keyword';
  relevance_score: number;
}

interface SearchOptions {
  limit?: number;
  category_filter?: string;
  search_type?: 'semantic' | 'hybrid' | 'keyword' | 'auto';
  min_similarity?: number;
  boost_recent?: boolean;
  include_code?: boolean;
}

async function performSemanticSearch(
  query: string, 
  options: SearchOptions = {}
): Promise<SearchResult[]> {
  const {
    limit = 10,
    category_filter,
    search_type = 'auto',
    min_similarity = 0.3,
    boost_recent = false,
    include_code = true
  } = options;

  console.log(`Performing ${search_type} search for: "${query}"`);
  
  // Create a separate client for search operations
  const searchClient = new Client({ connectionString: DATABASE_URL });
  
  try {
    await searchClient.connect();
    
    // Generate query embedding
    const queryEmbedding = await embedTextLocal(query);
    const queryVector = `[${queryEmbedding.join(',')}]`;
    
    let searchResults: SearchResult[] = [];
    
    if (search_type === 'semantic' || search_type === 'auto') {
      // Pure semantic vector search
      const semanticQuery = `
        SELECT 
          id,
          file_path,
          title,
          LEFT(clean_text, 300) as preview,
          word_count,
          category,
          1 - (embedding <=> $1) as similarity_score,
          'semantic' as search_type,
          (1 - (embedding <=> $1)) * path_boost as relevance_score
        FROM semantic_search_view
        WHERE embedding IS NOT NULL
        ${category_filter ? 'AND category = $3' : ''}
        ${!include_code ? 'AND file_path NOT LIKE \'%/code/%\' AND file_path NOT LIKE \'%example%\'' : ''}
        ORDER BY relevance_score DESC
        LIMIT $2
      `;
      
      const params = [queryVector, limit];
      if (category_filter) params.push(category_filter);
      
      const semanticResults = await searchClient.query(semanticQuery, params);
      searchResults.push(...semanticResults.rows.map(row => ({
        ...row,
        similarity_score: parseFloat(row.similarity_score),
        relevance_score: parseFloat(row.relevance_score)
      })));
    }
    
    if (search_type === 'hybrid' || search_type === 'auto') {
      // Simplified hybrid search - limit each part to improve performance
      try {
        // Get top semantic results (limited)
        const semanticQuery = `
          SELECT 
            id, file_path, title, clean_text, word_count, category,
            1 - (embedding <=> $1::vector) as semantic_score,
            path_boost
          FROM semantic_search_view
          WHERE embedding IS NOT NULL
          ORDER BY semantic_score DESC
          LIMIT 10
        `;
        
        const semanticResults = await searchClient.query(semanticQuery, [queryVector]);
        
        // Get text search results using simpler ILIKE search for performance
        const textQuery = `
          SELECT 
            id, file_path, title, clean_text, word_count, category, path_boost,
            CASE 
              WHEN title ILIKE $1 THEN 0.8
              WHEN clean_text ILIKE $1 THEN 0.4
              ELSE 0.2
            END as text_score
          FROM semantic_search_view
          WHERE (title ILIKE $1 OR clean_text ILIKE $1)
          ${category_filter ? 'AND category = $2' : ''}
          ORDER BY text_score DESC
          LIMIT 10
        `;
        
        const textParams: any[] = [`%${query}%`];
        if (category_filter) {
          textParams.push(category_filter);
        }
        
        const textResults = await searchClient.query(textQuery, textParams);
        
        // Combine results more efficiently
        const combinedResults = new Map<number, any>();
        
        // Add semantic results
        semanticResults.rows.forEach(row => {
          combinedResults.set(row.id, {
            ...row,
            semantic_score: parseFloat(row.semantic_score) || 0,
            text_score: 0,
            search_type: 'hybrid'
          });
        });
        
        // Add/merge text results
        textResults.rows.forEach(row => {
          const existing = combinedResults.get(row.id);
          if (existing) {
            existing.text_score = parseFloat(row.text_score) || 0;
          } else {
            combinedResults.set(row.id, {
              ...row,
              semantic_score: 0,
              text_score: parseFloat(row.text_score) || 0,
              search_type: 'hybrid'
            });
          }
        });
        
        // Calculate final scores
        const hybridResults = Array.from(combinedResults.values())
          .map(row => ({
            ...row,
            similarity_score: row.semantic_score,
            relevance_score: (row.semantic_score * 0.7 + row.text_score * 0.3) * (row.path_boost || 1),
            preview: row.clean_text ? row.clean_text.substring(0, 300) : ''
          }))
          .filter(row => row.relevance_score > 0.05) // Lower threshold for hybrid
          .sort((a, b) => b.relevance_score - a.relevance_score)
          .slice(0, limit);
        
        // Merge results
        const existingIds = new Set(searchResults.map(r => r.id));
        const newResults = hybridResults.filter(row => !existingIds.has(row.id));
        searchResults.push(...newResults);
        
      } catch (error: any) {
        console.error('Hybrid search error:', error.message);
      }
    }
    
    if (search_type === 'keyword') {
      // Pure keyword/text search - using simpler ILIKE for performance
      try {
        const keywordQuery = `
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
            END * path_boost as relevance_score
          FROM semantic_search_view
          WHERE (title ILIKE $1 OR title ILIKE $2 OR clean_text ILIKE $1 OR clean_text ILIKE $2)
          ${category_filter ? 'AND category = $3' : ''}
          ORDER BY relevance_score DESC
          LIMIT $${category_filter ? '4' : '3'}
        `;
        
        const params: any[] = [query, `%${query}%`];
        if (category_filter) {
          params.push(category_filter);
        }
        params.push(limit);
        
        const keywordResults = await searchClient.query(keywordQuery, params);
        searchResults.push(...keywordResults.rows.map(row => ({
          ...row,
          similarity_score: parseFloat(row.similarity_score),
          relevance_score: parseFloat(row.relevance_score)
        })));
        
      } catch (error: any) {
        console.error('Keyword search error:', error.message);
      }
    }
    
    // Sort by relevance and remove duplicates
    const uniqueResults = new Map<number, SearchResult>();
    searchResults.forEach(result => {
      const existing = uniqueResults.get(result.id);
      if (!existing || result.relevance_score > existing.relevance_score) {
        uniqueResults.set(result.id, result);
      }
    });
    
    const finalResults = Array.from(uniqueResults.values())
      .sort((a, b) => b.relevance_score - a.relevance_score)
      .slice(0, limit);
    
    return finalResults;
    
  } catch (error) {
    console.error('Error performing semantic search:', error);
    return [];
  } finally {
    await searchClient.end();
  }
}

async function testSimilaritySearch(query: string = "database configuration") {
  console.log(`Testing advanced semantic search for: "${query}"`);
  
  try {
    // Test different search strategies
    const searchTypes: Array<'semantic' | 'hybrid' | 'keyword'> = ['semantic', 'hybrid', 'keyword'];
    
    for (const searchType of searchTypes) {
      console.log(`${searchType.toUpperCase()} SEARCH RESULTS:`);
      
      const results = await performSemanticSearch(query, {
        search_type: searchType,
        limit: 5,
        min_similarity: 0.2
      });
      
      if (results.length === 0) {
        console.log('   No results found');
        continue;
      }
      
      results.forEach((result, i) => {
        console.log(`${i + 1}. ${result.file_path}`);
        console.log(`   Title: ${result.title || 'No title'}`);
        console.log(`   Category: ${result.category}`);
        console.log(`   Similarity: ${result.similarity_score.toFixed(4)}`);
        console.log(`   Relevance: ${result.relevance_score.toFixed(4)}`);
        console.log(`   Words: ${result.word_count}`);
        console.log(`   Preview: ${result.preview}...`);
      });
    }
    
    // Test category filtering
    console.log('CATEGORY-FILTERED SEARCH (authentication):');
    const authResults = await performSemanticSearch(query, {
      search_type: 'hybrid',
      category_filter: 'authentication',
      limit: 3
    });
    
    authResults.forEach((result, i) => {
      console.log(`${i + 1}. ${result.file_path} (${result.relevance_score.toFixed(4)})`);
    });
    
  } catch (error) {
    console.error('Error testing similarity search:', error);
  }
}

// Performance monitoring for semantic search
async function benchmarkSearchPerformance(testQueries: string[] = [
  "how to authenticate users in supabase",
  "database migration and schema changes", 
  "realtime subscriptions setup",
  "storage file upload configuration",
  "edge functions deployment guide"
]) {
  console.log('BENCHMARKING SEARCH PERFORMANCE');
  
  for (const query of testQueries) {
    console.log(`Query: "${query}"`);
    
    const startTime = Date.now();
    const results = await performSemanticSearch(query, { 
      search_type: 'hybrid', 
      limit: 10 
    });
    const endTime = Date.now();
    
    const duration = endTime - startTime;
    console.log(`Search time: ${duration}ms`);
    console.log(`Results found: ${results.length}`);
    if (results.length > 0) {
      console.log(`Top result: ${results[0].file_path} (${results[0].relevance_score.toFixed(3)})`);
    }
    console.log('---');
  }
}

// Main execution function with enhanced capabilities
async function run(batchSize: number = 100, maxDocuments?: number) {
  try {
    console.log('Starting Supabase Documentation AI Semantic Search System...');
    console.log('Enhanced with multi-strategy semantic understanding');
    console.log(`Embedding dimensions: ${SEMANTIC_CONFIG.embeddingDimensions}`);
    console.log(`Vocabulary size: ${FLAT_VOCABULARY.length} terms`);
    
    if (maxDocuments) {
      console.log(`Processing limit: ${maxDocuments} documents`);
    } else {
      console.log('Processing: ALL remaining documents');
    }
    console.log(`Batch size: ${batchSize} documents per batch`);
    
    await initDB();
    await getEmbeddingStats();
    
    // Generate embeddings if needed
    const pendingCount = await pgClient.query(`
      SELECT COUNT(*) as count 
      FROM documents_text 
      WHERE embedding IS NULL AND clean_text IS NOT NULL AND LENGTH(clean_text) > 50
    `);
    
    if (parseInt(pendingCount.rows[0].count) > 0) {
      console.log('Generating semantic embeddings...');
      await generateEmbeddings(batchSize, maxDocuments);
      await getEmbeddingStats();
    } else {
      console.log('All documents already have embeddings!');
    }
    
    // Test search capabilities
    const hasEmbeddings = await pgClient.query('SELECT COUNT(*) as count FROM documents_text WHERE embedding IS NOT NULL');
    if (parseInt(hasEmbeddings.rows[0].count) > 0) {
      console.log('TESTING SEMANTIC SEARCH CAPABILITIES');
      
      await testSimilaritySearch("authentication and user management");
      await testSimilaritySearch("database setup and configuration");
      await testSimilaritySearch("realtime and subscriptions");
      await testSimilaritySearch("storage and file uploads");
      
      // Benchmark performance
      await benchmarkSearchPerformance();
      
      // Show search statistics
      console.log('SEARCH SYSTEM STATISTICS');
      const stats = await pgClient.query(`
        SELECT 
          COUNT(*) as total_searchable,
          COUNT(DISTINCT 
            CASE 
              WHEN file_path LIKE '%auth%' THEN 'authentication'
              WHEN file_path LIKE '%database%' OR file_path LIKE '%sql%' THEN 'database'
              WHEN file_path LIKE '%api%' THEN 'api'
              WHEN file_path LIKE '%realtime%' THEN 'realtime'
              WHEN file_path LIKE '%storage%' THEN 'storage'
              WHEN file_path LIKE '%function%' THEN 'functions'
              WHEN file_path LIKE '%cli%' THEN 'cli'
              ELSE 'general'
            END
          ) as categories,
          AVG(word_count) as avg_words_per_doc,
          MIN(word_count) as min_words,
          MAX(word_count) as max_words
        FROM documents_text 
        WHERE embedding IS NOT NULL
      `);
      
      const stat = stats.rows[0];
      console.log(`Total searchable documents: ${stat.total_searchable}`);
      console.log(`Document categories: ${stat.categories}`);
      console.log(`Average words per document: ${parseFloat(stat.avg_words_per_doc).toFixed(0)}`);
      console.log(`Word count range: ${stat.min_words} - ${stat.max_words}`);
    }
    
    console.log('Supabase AI Documentation Search System Ready!');
    console.log('Features enabled:');
    console.log('   • Semantic vector search with 384-dimensional embeddings');
    console.log('   • Hybrid search combining semantic + keyword matching');
    console.log('   • Category-based filtering');
    console.log('   • Path-based relevance boosting');
    console.log('   • Multi-strategy search optimization');
    console.log('   • Real-time performance monitoring');
    
  } catch (error) {
    console.error('Fatal error:', error);
  } finally {
    await pgClient.end();
    console.log('Database connection closed');
  }
}

// Export enhanced functions for use in other modules
export { 
  run, 
  generateEmbeddings, 
  embedTextLocal as embedText, 
  testSimilaritySearch,
  performSemanticSearch,
  benchmarkSearchPerformance,
  SEMANTIC_CONFIG,
  SUPABASE_SEMANTIC_VOCABULARY
};

// Run the script if called directly
if (require.main === module) {
  run().catch(console.error);
}
