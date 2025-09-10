const { Pool } = require('pg');
require('dotenv').config();

async function cleanupBenchmarkDuplicates() {
    console.log('🧹 Cleaning up benchmark session duplicates...');
    
    const newPool = new Pool({
        connectionString: process.env.DATABASE_URL
    });

    try {
        // First, let's see what we have
        console.log('📊 Current benchmark sessions before cleanup:');
        const beforeCount = await newPool.query('SELECT COUNT(*) as count FROM benchmark_sessions');
        console.log(`Total sessions: ${beforeCount.rows[0].count}`);

        // Find duplicates based on session_name and started_at
        const duplicates = await newPool.query(`
            SELECT session_name, started_at, description, 
                   array_agg(id ORDER BY id) as ids,
                   COUNT(*) as duplicate_count
            FROM benchmark_sessions 
            GROUP BY session_name, started_at, description
            HAVING COUNT(*) > 1
        `);

        console.log(`\nFound ${duplicates.rows.length} groups of duplicates`);

        let deletedCount = 0;

        // For each group of duplicates, keep the first (lowest ID) and delete the rest
        for (const dupGroup of duplicates.rows) {
            const idsToDelete = dupGroup.ids.slice(1); // Keep first, delete rest
            
            console.log(`🗑️ Removing duplicates for "${dupGroup.session_name?.substring(0, 50)}..."`);
            console.log(`   Keeping ID ${dupGroup.ids[0]}, deleting IDs: ${idsToDelete.join(', ')}`);

            for (const idToDelete of idsToDelete) {
                await newPool.query('DELETE FROM benchmark_sessions WHERE id = $1', [idToDelete]);
                deletedCount++;
            }
        }

        // Check final count
        console.log('\n📊 After cleanup:');
        const afterCount = await newPool.query('SELECT COUNT(*) as count FROM benchmark_sessions');
        console.log(`Total sessions: ${afterCount.rows[0].count}`);
        console.log(`Deleted: ${deletedCount} duplicate sessions`);

        // Verify no more duplicates
        const remainingDuplicates = await newPool.query(`
            SELECT session_name, started_at, COUNT(*) as count
            FROM benchmark_sessions 
            GROUP BY session_name, started_at
            HAVING COUNT(*) > 1
        `);

        if (remainingDuplicates.rows.length === 0) {
            console.log('✅ All duplicates successfully removed!');
        } else {
            console.log(`⚠️ Still ${remainingDuplicates.rows.length} duplicate groups remaining`);
        }

        // Show final list
        console.log('\n📋 Final benchmark sessions:');
        const finalSessions = await newPool.query(`
            SELECT id, session_name, status, started_at 
            FROM benchmark_sessions 
            ORDER BY id
        `);

        finalSessions.rows.forEach(session => {
            console.log(`  ID ${session.id}: ${session.session_name?.substring(0, 60) || 'Unnamed'}... - ${session.status}`);
        });

        console.log('\n🎉 Benchmark sessions cleanup completed!');

    } catch (error) {
        console.error('❌ Cleanup failed:', error);
    } finally {
        await newPool.end();
    }
}

cleanupBenchmarkDuplicates();
