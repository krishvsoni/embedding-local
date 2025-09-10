const { Pool } = require('pg');
require('dotenv').config();

async function checkMigrationStatus() {
    console.log('🔍 Checking migration status...');
    
    const oldPool = new Pool({
        connectionString: process.env.DATABASE_URL_DIRECT
    });
    
    const newPool = new Pool({
        connectionString: process.env.NEW_DATABASE_URL
    });

    try {
        console.log('\n📊 Comparison between old and new databases:');
        
        const tables = ['benchmark_sessions', 'chat_logs', 'documents_text', 'llm_evaluations'];
        
        for (const table of tables) {
            try {
                const oldResult = await oldPool.query(`SELECT COUNT(*) as count FROM ${table}`);
                const newResult = await newPool.query(`SELECT COUNT(*) as count FROM ${table}`);
                
                const oldCount = parseInt(oldResult.rows[0].count);
                const newCount = parseInt(newResult.rows[0].count);
                const percentage = oldCount > 0 ? Math.round((newCount / oldCount) * 100) : 100;
                
                console.log(`  ${table}: ${newCount}/${oldCount} (${percentage}%)`);
                
                if (newCount < oldCount) {
                    console.log(`    ⚠️ Missing ${oldCount - newCount} records`);
                }
            } catch (err) {
                console.log(`  ${table}: Error checking - ${err.message}`);
            }
        }

        // Check for any specific issues with documents_text
        console.log('\n🔍 Checking documents_text migration details:');
        try {
            const oldSample = await oldPool.query('SELECT file_path FROM documents_text ORDER BY id LIMIT 5');
            const newSample = await newPool.query('SELECT file_path FROM documents_text ORDER BY id LIMIT 5');
            
            console.log('  Sample file paths in old DB:', oldSample.rows.map(r => r.file_path));
            console.log('  Sample file paths in new DB:', newSample.rows.map(r => r.file_path));
            
            // Find missing documents
            const missingCheck = await oldPool.query(`
                SELECT COUNT(*) as missing_count
                FROM documents_text old
                WHERE NOT EXISTS (
                    SELECT 1 FROM documents_text new_docs 
                    WHERE new_docs.file_path = old.file_path
                )
            `);
            
            console.log(`  Missing documents: ${missingCheck.rows[0].missing_count}`);
            
        } catch (err) {
            console.log('  Error checking documents details:', err.message);
        }

        // Test the new database functionality
        console.log('\n🧪 Testing new database functionality:');
        try {
            // Test basic query
            const testQuery = await newPool.query('SELECT COUNT(*) FROM documents_text WHERE embedding IS NOT NULL');
            console.log(`  Documents with embeddings: ${testQuery.rows[0].count}`);
            
            // Test vector search (if we have embeddings)
            if (parseInt(testQuery.rows[0].count) > 0) {
                const vectorTest = await newPool.query(`
                    SELECT file_path, title 
                    FROM documents_text 
                    WHERE embedding IS NOT NULL 
                    LIMIT 3
                `);
                console.log('  Sample documents with embeddings:');
                vectorTest.rows.forEach(row => {
                    console.log(`    - ${row.title || row.file_path}`);
                });
            }
            
        } catch (err) {
            console.log('  Error testing functionality:', err.message);
        }

    } catch (error) {
        console.error('❌ Status check failed:', error);
    } finally {
        await oldPool.end();
        await newPool.end();
    }
}

checkMigrationStatus();
