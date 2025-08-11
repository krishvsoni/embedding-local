// import { Client } from 'pg';
// import dotenv from 'dotenv';

// dotenv.config();

// const DATABASE_URL = process.env.DATABASE_URL;
// const pgClient = new Client({ connectionString: DATABASE_URL });

// async function initDB() {
//   await pgClient.connect();
//   await pgClient.query(`CREATE EXTENSION IF NOT EXISTS vector`);
//   try {
//     await pgClient.query(`ALTER TABLE documents_text ADD COLUMN embedding vector(1536)`);
//   } catch (error: any) {
//     if (!error.message?.includes('already exists')) {
//       throw error;
//     }
//   }
//   try {
//     await pgClient.query(`CREATE INDEX IF NOT EXISTS documents_text_embedding_idx ON documents_text USING ivfflat (embedding vector_cosine_ops)`);
//   } catch (error) {}
// }

// async function embedTextOpenAI(text: string): Promise<number[]> {
//   const openaiKey = process.env.OPENAI_API_KEY;
//   if (!openaiKey) {
//     throw new Error('OPENAI_API_KEY environment variable is required');
//   }
//   if (!text || typeof text !== 'string') {
//     throw new Error('Invalid text input for embedding');
//   }
//   const cleanText = text.replace(/\s+/g, ' ').trim();
//   if (cleanText.length < 10) {
//     throw new Error('Text too short for meaningful embedding');
//   }
//   const maxLength = 8000;
//   const textToEmbed = cleanText.length > maxLength ? 
//     cleanText.substring(0, maxLength) : cleanText;
//   try {
//     const response = await fetch('https://api.openai.com/v1/embeddings', {
//       method: 'POST',
//       headers: {
//         'Authorization': `Bearer ${openaiKey}`,
//         'Content-Type': 'application/json'
//       },
//       body: JSON.stringify({
//         model: 'text-embedding-3-small',
//         input: textToEmbed
//       })
//     });
//     if (!response.ok) {
//       const errorText = await response.text();
//       throw new Error(`OpenAI API error (${response.status}): ${errorText}`);
//     }
//     const json = await response.json();
//     if (!json.data?.[0]?.embedding) {
//       throw new Error('Unexpected response format - no embedding data found');
//     }
//     return json.data[0].embedding;
//   } catch (error) {
//     throw error;
//   }
// }

// async function embedTextHuggingFace(text: string): Promise<number[]> {
//   if (!text || typeof text !== 'string') {
//     throw new Error('Invalid text input for embedding');
//   }
//   const cleanText = text.replace(/\s+/g, ' ').trim();
//   if (cleanText.length < 10) {
//     throw new Error('Text too short for meaningful embedding');
//   }
//   const maxLength = 512;
//   const textToEmbed = cleanText.length > maxLength ? 
//     cleanText.substring(0, maxLength) : cleanText;
//   try {
//     const response = await fetch('https://api-inference.huggingface.co/pipeline/feature-extraction/sentence-transformers/all-MiniLM-L6-v2', {
//       method: 'POST',
//       headers: {
//         'Content-Type': 'application/json'
//       },
//       body: JSON.stringify({
//         inputs: textToEmbed
//       })
//     });
//     if (!response.ok) {
//       const errorText = await response.text();
//       throw new Error(`Hugging Face API error (${response.status}): ${errorText}`);
//     }
//     const embedding = await response.json();
//     if (!Array.isArray(embedding) || embedding.length === 0) {
//       throw new Error('Unexpected response format from Hugging Face');
//     }
//     return Array.isArray(embedding[0]) ? embedding[0] : embedding;
//   } catch (error) {
//     throw error;
//   }
// }

// async function embedText(text: string): Promise<number[]> {
//   const providers = [
//     { name: 'OpenAI', func: embedTextOpenAI },
//     { name: 'Hugging Face', func: embedTextHuggingFace }
//   ];
//   for (const provider of providers) {
//     try {
//       const embedding = await provider.func(text);
//       return embedding;
//     } catch (error) {
//       continue;
//     }
//   }
//   throw new Error('All embedding providers failed');
// }

// async function generateEmbeddings() {
//   const docsResult = await pgClient.query(`
//     SELECT id, file_path, clean_text, word_count, char_count
//     FROM documents_text 
//     WHERE embedding IS NULL 
//     AND clean_text IS NOT NULL
//     AND LENGTH(clean_text) > 50
//     ORDER BY word_count ASC
//     LIMIT 20
//   `);
//   const docs = docsResult.rows;
//   if (docs.length === 0) {
//     return;
//   }
//   let processed = 0;
//   let errors = 0;
//   for (const doc of docs) {
//     try {
//       const embedding = await embedText(doc.clean_text);
//       await pgClient.query(
//         'UPDATE documents_text SET embedding = $1 WHERE id = $2',
//         [embedding, doc.id]
//       );
//       processed++;
//       await new Promise(resolve => setTimeout(resolve, 2000));
//     } catch (error) {
//       errors++;
//       continue;
//     }
//   }
// }

// async function getEmbeddingStats() {
//   const result = await pgClient.query(`
//     SELECT 
//       COUNT(*) as total_docs,
//       COUNT(embedding) as docs_with_embeddings,
//       COUNT(*) - COUNT(embedding) as docs_without_embeddings,
//       COUNT(clean_text) as docs_with_clean_text
//     FROM documents_text
//     WHERE clean_text IS NOT NULL AND LENGTH(clean_text) > 50
//   `);
//   const percentage = result.rows[0].total_docs > 0 ? 
//     (result.rows[0].docs_with_embeddings / result.rows[0].total_docs * 100).toFixed(1) : 0;
// }

// async function testSimilaritySearch(query: string = "database configuration") {
//   try {
//     const queryEmbedding = await embedText(query);
//     const results = await pgClient.query(`
//       SELECT 
//         file_path,
//         title,
//         LEFT(clean_text, 200) as preview,
//         word_count,
//         embedding <=> $1 as distance
//       FROM documents_text 
//       WHERE embedding IS NOT NULL
//       ORDER BY embedding <=> $1
//       LIMIT 5
//     `, [queryEmbedding]);
//   } catch (error) {}
// }

// async function run() {
//   try {
//     await initDB();
//     await getEmbeddingStats();
//     await generateEmbeddings();
//     await getEmbeddingStats();
//     const hasEmbeddings = await pgClient.query('SELECT COUNT(*) as count FROM documents_text WHERE embedding IS NOT NULL');
//     if (parseInt(hasEmbeddings.rows[0].count) > 0) {
//       await testSimilaritySearch("authentication and user management");
//     }
//   } catch (error) {
//   } finally {
//     await pgClient.end();
//   }
// }

// export { run, generateEmbeddings, embedText, testSimilaritySearch };

// if (require.main === module) {
//   run().catch(console.error);
// }
