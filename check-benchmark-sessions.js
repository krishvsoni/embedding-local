const { Pool } = require('pg');
require('dotenv').config();

async function checkBenchmarkSessions() {
    console.log('🔍 Analyzing benchmark sessions...');
    
    const oldPool = new Pool({
        connectionString: process.env.OLD_DATABASE_URL || process.env.DATABASE_URL_DIRECT
    });
    
    const newPool = new Pool({
        connectionString: process.env.DATABASE_URL
    });

    try {
        // Check old database (if accessible)
        console.log('\n📊 Old Database Benchmark Sessions:');
        try {
            // First try with the backup env var
            const oldBackup = new Pool({
                connectionString: "postgresql://postgres.qgleiroammmcjxjtgfnf:994kvs13@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"
            });
            
            const oldSessions = await oldBackup.query('SELECT id, session_name, description, started_at, status FROM benchmark_sessions ORDER BY id');
            console.log(`Found ${oldSessions.rows.length} sessions in old database:`);
            oldSessions.rows.forEach(session => {
                console.log(`  ID ${session.id}: ${session.session_name || 'Unnamed'} - ${session.status} (${session.started_at?.toISOString().split('T')[0]})`);
            });
            await oldBackup.end();
        } catch (err) {
            console.log('⚠️ Could not access old database:', err.message);
        }

        // Check new database
        console.log('\n📊 New Database Benchmark Sessions:');
        const newSessions = await newPool.query('SELECT id, session_name, description, started_at, status FROM benchmark_sessions ORDER BY id');
        console.log(`Found ${newSessions.rows.length} sessions in new database:`);
        newSessions.rows.forEach(session => {
            console.log(`  ID ${session.id}: ${session.session_name || 'Unnamed'} - ${session.status} (${session.started_at?.toISOString().split('T')[0]})`);
        });

        // Check for duplicates in new database
        console.log('\n🔍 Checking for duplicates in new database:');
        const duplicateCheck = await newPool.query(`
            SELECT session_name, started_at, COUNT(*) as count
            FROM benchmark_sessions 
            GROUP BY session_name, started_at
            HAVING COUNT(*) > 1
        `);

        if (duplicateCheck.rows.length > 0) {
            console.log(`⚠️ Found ${duplicateCheck.rows.length} potential duplicate groups:`);
            duplicateCheck.rows.forEach(dup => {
                console.log(`  "${dup.session_name}" at ${dup.started_at?.toISOString().split('T')[0]}: ${dup.count} copies`);
            });

            // Ask if user wants to clean duplicates
            console.log('\n🧹 Would you like to clean up duplicates? The script can remove duplicates keeping the first occurrence.');
        } else {
            console.log('✅ No duplicates found');
        }

        // Check related llm_evaluations
        console.log('\n📋 Related LLM Evaluations:');
        const evaluationsCheck = await newPool.query(`
            SELECT bs.session_name, COUNT(le.id) as evaluation_count
            FROM benchmark_sessions bs
            LEFT JOIN llm_evaluations le ON bs.id = le.session_id
            GROUP BY bs.id, bs.session_name
            ORDER BY bs.id
        `);

        evaluationsCheck.rows.forEach(row => {
            console.log(`  "${row.session_name || 'Unnamed'}": ${row.evaluation_count} evaluations`);
        });

    } catch (error) {
        console.error('❌ Benchmark sessions check failed:', error);
    } finally {
        await newPool.end();
    }
}

checkBenchmarkSessions();
