const { Pool } = require('pg');
require('dotenv').config();

async function completeMigration() {
    console.log('🔧 Completing and cleaning up migration...');
    
    const oldPool = new Pool({
        connectionString: process.env.DATABASE_URL_DIRECT
    });
    
    const newPool = new Pool({
        connectionString: process.env.NEW_DATABASE_URL
    });

    try {
        // First, let's understand the actual situation
        console.log('🔍 Analyzing migration state...');
        
        // Check for duplicate entries in new database
        const duplicateCheck = await newPool.query(`
            SELECT file_path, COUNT(*) as count 
            FROM documents_text 
            GROUP BY file_path 
            HAVING COUNT(*) > 1
        `);
        
        if (duplicateCheck.rows.length > 0) {
            console.log(`⚠️ Found ${duplicateCheck.rows.length} duplicate file paths in new database`);
            
            // Remove duplicates, keeping the first occurrence
            for (const dup of duplicateCheck.rows) {
                console.log(`🧹 Cleaning duplicates for: ${dup.file_path}`);
                await newPool.query(`
                    DELETE FROM documents_text 
                    WHERE file_path = $1 
                    AND id NOT IN (
                        SELECT MIN(id) 
                        FROM documents_text 
                        WHERE file_path = $1
                    )
                `, [dup.file_path]);
            }
        }

        // Now check what's actually missing
        console.log('📋 Checking for missing documents...');
        const missingDocs = await oldPool.query(`
            SELECT old_docs.* 
            FROM documents_text old_docs
            LEFT JOIN (
                SELECT DISTINCT file_path FROM documents_text
            ) new_docs ON old_docs.file_path = new_docs.file_path
            WHERE new_docs.file_path IS NULL
            ORDER BY old_docs.id
        `);

        console.log(`Found ${missingDocs.rows.length} truly missing documents`);

        if (missingDocs.rows.length > 0) {
            console.log('📥 Migrating missing documents...');
            let migrated = 0;
            
            for (const doc of missingDocs.rows) {
                try {
                    await newPool.query(`
                        INSERT INTO documents_text (file_path, title, content, clean_text, word_count, char_count, created_at, embedding)
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                        ON CONFLICT (file_path) DO NOTHING
                    `, [doc.file_path, doc.title, doc.content, doc.clean_text, doc.word_count, doc.char_count, doc.created_at, doc.embedding]);
                    migrated++;
                    
                    if (migrated % 100 === 0) {
                        console.log(`📈 Migrated ${migrated}/${missingDocs.rows.length} missing documents`);
                    }
                } catch (err) {
                    console.log(`⚠️ Error migrating document ${doc.file_path}: ${err.message}`);
                }
            }
            console.log(`✅ Migrated ${migrated} missing documents`);
        }

        // Create the vector index if it doesn't exist
        console.log('🔍 Ensuring vector index exists...');
        try {
            await newPool.query(`
                CREATE INDEX IF NOT EXISTS documents_text_embedding_idx 
                ON documents_text USING ivfflat (embedding vector_cosine_ops)
                WITH (lists = 100)
            `);
            console.log('✅ Vector index created/verified');
        } catch (err) {
            console.log(`⚠️ Vector index issue: ${err.message}`);
        }

        // Final verification
        console.log('\n🎯 Final Migration Summary:');
        
        const tables = ['benchmark_sessions', 'chat_logs', 'documents_text', 'llm_evaluations'];
        
        for (const table of tables) {
            const oldResult = await oldPool.query(`SELECT COUNT(*) as count FROM ${table}`);
            const newResult = await newPool.query(`SELECT COUNT(*) as count FROM ${table}`);
            
            const oldCount = parseInt(oldResult.rows[0].count);
            const newCount = parseInt(newResult.rows[0].count);
            const status = newCount >= oldCount ? '✅' : '⚠️';
            
            console.log(`  ${status} ${table}: ${newCount}/${oldCount} records`);
        }

        // Test vector search functionality
        console.log('\n🧪 Testing vector search functionality:');
        try {
            const vectorTest = await newPool.query(`
                SELECT file_path, title, 
                       embedding <-> '[0,0,0,0,0]'::vector as similarity
                FROM documents_text 
                WHERE embedding IS NOT NULL 
                ORDER BY similarity 
                LIMIT 3
            `);
            
            console.log('✅ Vector search working - sample results:');
            vectorTest.rows.forEach((row, i) => {
                console.log(`  ${i+1}. ${row.title || row.file_path}`);
            });
        } catch (err) {
            console.log(`⚠️ Vector search test failed: ${err.message}`);
        }

        console.log('\n🎉 Migration completion check finished!');
        console.log('\n📝 Next steps:');
        console.log('  1. Update your application to use NEW_DATABASE_URL');
        console.log('  2. Test your application thoroughly');
        console.log('  3. Once confirmed working, you can remove the old database');

    } catch (error) {
        console.error('❌ Migration completion failed:', error);
    } finally {
        await oldPool.end();
        await newPool.end();
    }
}

completeMigration();
