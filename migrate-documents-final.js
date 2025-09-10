const { Pool } = require('pg');
require('dotenv').config();

async function migrateDocumentsOnly() {
    console.log('📄 Migrating documents table only...');
    
    const oldPool = new Pool({
        connectionString: process.env.DATABASE_URL_DIRECT,
        statement_timeout: 300000, // 5 minutes
        query_timeout: 300000,
    });
    
    const newPool = new Pool({
        connectionString: process.env.NEW_DATABASE_URL,
        statement_timeout: 300000, // 5 minutes  
        query_timeout: 300000,
    });

    try {
        // Get total count
        const countResult = await oldPool.query('SELECT COUNT(*) as count FROM documents_text');
        const totalDocs = parseInt(countResult.rows[0].count);
        console.log(`📊 Total documents to migrate: ${totalDocs}`);

        // Migrate in very small batches to avoid timeouts
        const batchSize = 25; // Very small batches
        let migrated = 0;
        let errors = 0;

        for (let offset = 0; offset < totalDocs; offset += batchSize) {
            try {
                console.log(`📥 Fetching batch ${Math.floor(offset/batchSize) + 1}/${Math.ceil(totalDocs/batchSize)} (offset ${offset})...`);
                
                const batch = await oldPool.query(`
                    SELECT * FROM documents_text 
                    ORDER BY id 
                    LIMIT $1 OFFSET $2
                `, [batchSize, offset]);

                for (const doc of batch.rows) {
                    try {
                        await newPool.query(`
                            INSERT INTO documents_text (file_path, title, content, clean_text, word_count, char_count, created_at, embedding)
                            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                        `, [doc.file_path, doc.title, doc.content, doc.clean_text, doc.word_count, doc.char_count, doc.created_at, doc.embedding]);
                        migrated++;
                    } catch (err) {
                        console.log(`⚠️ Error migrating document ${doc.file_path}: ${err.message}`);
                        errors++;
                    }
                }

                const percentage = Math.round((migrated / totalDocs) * 100);
                console.log(`📈 Progress: ${migrated}/${totalDocs} documents migrated (${percentage}%), ${errors} errors`);
                
                // Small delay between batches
                await new Promise(resolve => setTimeout(resolve, 200));
                
            } catch (err) {
                console.log(`⚠️ Batch error at offset ${offset}: ${err.message}`);
                // Continue to next batch
            }
        }

        console.log(`\n✅ Migration completed! ${migrated} documents migrated with ${errors} errors`);

        // Create the vector index
        console.log('🔍 Creating vector index...');
        try {
            await newPool.query(`
                CREATE INDEX documents_text_embedding_idx 
                ON documents_text USING ivfflat (embedding vector_cosine_ops)
                WITH (lists = 100)
            `);
            console.log('✅ Vector index created');
        } catch (err) {
            console.log(`⚠️ Vector index creation failed: ${err.message}`);
        }

        // Final verification
        const finalCount = await newPool.query('SELECT COUNT(*) as count FROM documents_text');
        console.log(`\n🎯 Final count in new database: ${finalCount.rows[0].count}/${totalDocs}`);

        if (parseInt(finalCount.rows[0].count) === totalDocs) {
            console.log('🎉 ALL DOCUMENTS SUCCESSFULLY MIGRATED!');
            console.log('\n📝 Your migration is complete! You can now:');
            console.log('  1. Update your .env to use NEW_DATABASE_URL as DATABASE_URL');
            console.log('  2. Test your application');
            console.log('  3. Remove the old database once confirmed working');
        }

    } catch (error) {
        console.error('❌ Documents migration failed:', error);
    } finally {
        await oldPool.end();
        await newPool.end();
    }
}

migrateDocumentsOnly();
