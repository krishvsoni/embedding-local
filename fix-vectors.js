const { Pool } = require('pg');
require('dotenv').config();

async function fixVectorDimensions() {
    console.log('🔧 Fixing vector dimensions...');
    
    const oldPool = new Pool({
        connectionString: process.env.DATABASE_URL_DIRECT
    });
    
    const newPool = new Pool({
        connectionString: process.env.NEW_DATABASE_URL
    });

    try {
        // Check the actual vector dimensions in old database
        console.log('🔍 Checking vector dimensions in old database...');
        const dimensionCheck = await oldPool.query(`
            SELECT vector_dims(embedding) as dimension
            FROM documents_text 
            WHERE embedding IS NOT NULL 
            LIMIT 1
        `);
        
        if (dimensionCheck.rows.length > 0) {
            const actualDimension = dimensionCheck.rows[0].dimension;
            console.log(`📏 Actual vector dimension: ${actualDimension}`);
            
            // Drop and recreate documents_text table with correct dimensions
            console.log('🔄 Recreating documents_text table with correct dimensions...');
            
            await newPool.query('DROP TABLE IF EXISTS documents_text CASCADE;');
            
            await newPool.query(`
                CREATE TABLE documents_text (
                    id SERIAL PRIMARY KEY,
                    file_path TEXT UNIQUE,
                    title TEXT,
                    content TEXT,
                    clean_text TEXT,
                    word_count INTEGER,
                    char_count INTEGER,
                    created_at TIMESTAMP DEFAULT NOW(),
                    embedding VECTOR(${actualDimension})
                );
            `);
            
            console.log('✅ Table recreated with correct dimensions');
            
            // Now migrate all documents
            console.log('📥 Re-migrating all documents...');
            const allDocs = await oldPool.query('SELECT * FROM documents_text ORDER BY id');
            console.log(`Found ${allDocs.rows.length} documents to migrate`);
            
            let migrated = 0;
            const batchSize = 100;
            
            for (let i = 0; i < allDocs.rows.length; i += batchSize) {
                const batch = allDocs.rows.slice(i, i + batchSize);
                
                for (const doc of batch) {
                    try {
                        await newPool.query(`
                            INSERT INTO documents_text (file_path, title, content, clean_text, word_count, char_count, created_at, embedding)
                            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                        `, [doc.file_path, doc.title, doc.content, doc.clean_text, doc.word_count, doc.char_count, doc.created_at, doc.embedding]);
                        migrated++;
                    } catch (err) {
                        console.log(`⚠️ Error migrating document ${doc.file_path}: ${err.message}`);
                    }
                }
                
                console.log(`📈 Progress: ${migrated}/${allDocs.rows.length} documents migrated (${Math.round(migrated/allDocs.rows.length*100)}%)`);
            }
            
            // Create vector index
            console.log('🔍 Creating vector index...');
            await newPool.query(`
                CREATE INDEX documents_text_embedding_idx 
                ON documents_text USING ivfflat (embedding vector_cosine_ops)
                WITH (lists = 100)
            `);
            
            // Test vector search
            console.log('🧪 Testing vector search...');
            const testVector = Array(actualDimension).fill(0).join(',');
            const vectorTest = await newPool.query(`
                SELECT file_path, title, 
                       embedding <-> '[${testVector}]'::vector as similarity
                FROM documents_text 
                WHERE embedding IS NOT NULL 
                ORDER BY similarity 
                LIMIT 3
            `);
            
            console.log('✅ Vector search working - sample results:');
            vectorTest.rows.forEach((row, i) => {
                console.log(`  ${i+1}. ${row.title || row.file_path} (similarity: ${row.similarity})`);
            });
            
            console.log(`\n🎉 Successfully migrated ${migrated} documents with ${actualDimension}-dimension vectors!`);
            
        } else {
            console.log('⚠️ No vectors found in old database');
        }

    } catch (error) {
        console.error('❌ Vector dimension fix failed:', error);
    } finally {
        await oldPool.end();
        await newPool.end();
    }
}

fixVectorDimensions();
