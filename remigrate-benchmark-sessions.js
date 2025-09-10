const { Pool } = require('pg');
require('dotenv').config();

async function remigrateBenchmarkSessions() {
    console.log('🔄 Re-migrating benchmark sessions properly...');
    
    const oldPool = new Pool({
        connectionString: "postgresql://postgres.qgleiroammmcjxjtgfnf:994kvs13@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"
    });
    
    const newPool = new Pool({
        connectionString: process.env.DATABASE_URL
    });

    try {
        // Clear existing benchmark sessions
        console.log('🗑️ Clearing existing benchmark sessions...');
        await newPool.query('DELETE FROM benchmark_sessions');
        
        // Reset the sequence
        await newPool.query('ALTER SEQUENCE benchmark_sessions_id_seq RESTART WITH 1');

        // Get all sessions from old database
        console.log('📥 Fetching benchmark sessions from old database...');
        const oldSessions = await oldPool.query(`
            SELECT session_name, description, question_count, provider_count, 
                   started_at, completed_at, status
            FROM benchmark_sessions 
            ORDER BY id
        `);

        console.log(`Found ${oldSessions.rows.length} sessions to migrate`);

        // Insert each session (without the old ID to avoid conflicts)
        let migrated = 0;
        for (const session of oldSessions.rows) {
            try {
                await newPool.query(`
                    INSERT INTO benchmark_sessions (session_name, description, question_count, provider_count, started_at, completed_at, status)
                    VALUES ($1, $2, $3, $4, $5, $6, $7)
                `, [session.session_name, session.description, session.question_count, session.provider_count, session.started_at, session.completed_at, session.status]);
                migrated++;
            } catch (err) {
                console.log(`⚠️ Error migrating session: ${err.message}`);
            }
        }

        console.log(`✅ Successfully migrated ${migrated} benchmark sessions`);

        // Verify final count
        const finalCount = await newPool.query('SELECT COUNT(*) as count FROM benchmark_sessions');
        console.log(`📊 Final count: ${finalCount.rows[0].count} sessions`);

        // Show final list
        const finalSessions = await newPool.query(`
            SELECT id, session_name, status, started_at 
            FROM benchmark_sessions 
            ORDER BY id
        `);

        console.log('\n📋 Migrated benchmark sessions:');
        finalSessions.rows.forEach(session => {
            console.log(`  ID ${session.id}: ${session.session_name?.substring(0, 60) || 'Unnamed'}... - ${session.status}`);
        });

        console.log('\n🎉 Benchmark sessions re-migration completed!');

    } catch (error) {
        console.error('❌ Re-migration failed:', error);
    } finally {
        await oldPool.end();
        await newPool.end();
    }
}

remigrateBenchmarkSessions();
