const { Pool } = require('pg');
require('dotenv').config();

async function migrateDatabase() {
    console.log('🚀 Starting optimized database migration...');
    
    const oldPool = new Pool({
        connectionString: process.env.DATABASE_URL_DIRECT,
        statement_timeout: 60000, // 60 seconds
        query_timeout: 60000,
    });
    
    const newPool = new Pool({
        connectionString: process.env.NEW_DATABASE_URL,
        statement_timeout: 60000, // 60 seconds
        query_timeout: 60000,
    });

    try {
        // Enable vector extension in new database
        console.log('📦 Enabling vector extension...');
        await newPool.query('CREATE EXTENSION IF NOT EXISTS vector;');

        // Create tables in dependency order (skip if already exist)
        console.log('🏗️ Creating tables...');

        // 1. Create benchmark_sessions table
        await newPool.query(`
            CREATE TABLE IF NOT EXISTS benchmark_sessions (
                id SERIAL PRIMARY KEY,
                session_name VARCHAR(200),
                description TEXT,
                question_count INTEGER,
                provider_count INTEGER,
                started_at TIMESTAMPTZ DEFAULT NOW(),
                completed_at TIMESTAMPTZ,
                status VARCHAR(20) DEFAULT 'running'
            );
        `);

        // 2. Create chat_logs table
        await newPool.query(`
            CREATE TABLE IF NOT EXISTS chat_logs (
                id SERIAL PRIMARY KEY,
                user_id VARCHAR(100),
                session_id VARCHAR(100),
                question TEXT NOT NULL,
                answer TEXT NOT NULL,
                model_name VARCHAR(100) NOT NULL,
                provider VARCHAR(50) NOT NULL,
                response_time_ms INTEGER NOT NULL,
                token_count INTEGER NOT NULL,
                cost_estimate NUMERIC(10,8) DEFAULT 0,
                quality_score NUMERIC(5,2) DEFAULT 0,
                context_used BOOLEAN DEFAULT false,
                context_docs_count INTEGER DEFAULT 0,
                context_preview TEXT,
                ip_address INET,
                user_agent TEXT,
                timestamp TIMESTAMPTZ DEFAULT NOW(),
                created_at TIMESTAMPTZ DEFAULT NOW()
            );
        `);

        // 3. Create documents_text table
        await newPool.query(`
            CREATE TABLE IF NOT EXISTS documents_text (
                id SERIAL PRIMARY KEY,
                file_path TEXT UNIQUE,
                title TEXT,
                content TEXT,
                clean_text TEXT,
                word_count INTEGER,
                char_count INTEGER,
                created_at TIMESTAMP DEFAULT NOW(),
                embedding VECTOR(1536)
            );
        `);

        // 4. Create llm_evaluations table
        await newPool.query(`
            CREATE TABLE IF NOT EXISTS llm_evaluations (
                id SERIAL PRIMARY KEY,
                question TEXT NOT NULL,
                answer TEXT NOT NULL,
                reference_answer TEXT,
                model_name VARCHAR(100) NOT NULL,
                provider VARCHAR(50) NOT NULL,
                response_time_ms INTEGER NOT NULL,
                token_count INTEGER NOT NULL,
                cost_estimate NUMERIC(10,8) NOT NULL DEFAULT 0,
                quality_score NUMERIC(5,2) NOT NULL DEFAULT 0,
                bleu_score NUMERIC(5,2),
                rouge_score NUMERIC(5,2),
                semantic_similarity NUMERIC(5,2),
                helpfulness_score NUMERIC(5,2),
                coherence_score NUMERIC(5,2),
                factual_accuracy NUMERIC(5,2),
                timestamp TIMESTAMPTZ DEFAULT NOW(),
                created_at TIMESTAMPTZ DEFAULT NOW(),
                session_id INTEGER REFERENCES benchmark_sessions(id)
            );
        `);

        console.log('✅ Tables created successfully');

        // Check what's already migrated
        const checkMigrated = async (tableName) => {
            try {
                const result = await newPool.query(`SELECT COUNT(*) as count FROM ${tableName}`);
                return parseInt(result.rows[0].count);
            } catch {
                return 0;
            }
        };

        // Migrate data in dependency order
        console.log('\n📦 Migrating data...');

        // 1. Migrate benchmark_sessions
        const existingBenchmarks = await checkMigrated('benchmark_sessions');
        if (existingBenchmarks === 0) {
            console.log('📋 Migrating benchmark_sessions...');
            const benchmarkSessionsResult = await oldPool.query('SELECT * FROM benchmark_sessions ORDER BY id');
            if (benchmarkSessionsResult.rows.length > 0) {
                for (const row of benchmarkSessionsResult.rows) {
                    await newPool.query(`
                        INSERT INTO benchmark_sessions (session_name, description, question_count, provider_count, started_at, completed_at, status)
                        VALUES ($1, $2, $3, $4, $5, $6, $7)
                    `, [row.session_name, row.description, row.question_count, row.provider_count, row.started_at, row.completed_at, row.status]);
                }
                console.log(`✅ Migrated ${benchmarkSessionsResult.rows.length} benchmark sessions`);
            }
        } else {
            console.log(`📋 Benchmark sessions already migrated (${existingBenchmarks} rows)`);
        }

        // 2. Migrate chat_logs
        const existingChats = await checkMigrated('chat_logs');
        if (existingChats === 0) {
            console.log('💬 Migrating chat_logs...');
            const chatLogsResult = await oldPool.query('SELECT * FROM chat_logs ORDER BY id');
            if (chatLogsResult.rows.length > 0) {
                for (const row of chatLogsResult.rows) {
                    await newPool.query(`
                        INSERT INTO chat_logs (user_id, session_id, question, answer, model_name, provider, response_time_ms, token_count, cost_estimate, quality_score, context_used, context_docs_count, context_preview, ip_address, user_agent, timestamp, created_at)
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
                    `, [row.user_id, row.session_id, row.question, row.answer, row.model_name, row.provider, row.response_time_ms, row.token_count, row.cost_estimate, row.quality_score, row.context_used, row.context_docs_count, row.context_preview, row.ip_address, row.user_agent, row.timestamp, row.created_at]);
                }
                console.log(`✅ Migrated ${chatLogsResult.rows.length} chat logs`);
            }
        } else {
            console.log(`💬 Chat logs already migrated (${existingChats} rows)`);
        }

        // 3. Migrate documents_text in smaller batches with resume capability
        console.log('📄 Migrating documents_text...');
        const documentsCountResult = await oldPool.query('SELECT COUNT(*) as count FROM documents_text');
        const totalDocs = parseInt(documentsCountResult.rows[0].count);
        const existingDocs = await checkMigrated('documents_text');
        
        console.log(`Found ${totalDocs} documents to migrate, ${existingDocs} already migrated`);

        if (existingDocs < totalDocs) {
            const batchSize = 50; // Smaller batches for better timeout handling
            let migrated = existingDocs;

            // Get list of already migrated file_paths to avoid duplicates
            const migratedPaths = new Set();
            if (existingDocs > 0) {
                const existingResult = await newPool.query('SELECT file_path FROM documents_text');
                existingResult.rows.forEach(row => migratedPaths.add(row.file_path));
            }

            for (let offset = 0; offset < totalDocs; offset += batchSize) {
                try {
                    const batch = await oldPool.query(`
                        SELECT * FROM documents_text 
                        ORDER BY id 
                        LIMIT $1 OFFSET $2
                    `, [batchSize, offset]);

                    for (const row of batch.rows) {
                        if (migratedPaths.has(row.file_path)) {
                            continue; // Skip already migrated
                        }

                        try {
                            await newPool.query(`
                                INSERT INTO documents_text (file_path, title, content, clean_text, word_count, char_count, created_at, embedding)
                                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                                ON CONFLICT (file_path) DO NOTHING
                            `, [row.file_path, row.title, row.content, row.clean_text, row.word_count, row.char_count, row.created_at, row.embedding]);
                            migrated++;
                            migratedPaths.add(row.file_path);
                        } catch (err) {
                            console.log(`⚠️ Error migrating document ${row.id}: ${err.message}`);
                        }
                    }

                    console.log(`📈 Progress: ${migrated}/${totalDocs} documents migrated (${Math.round(migrated/totalDocs*100)}%)`);
                    
                    // Small delay to prevent overwhelming the database
                    await new Promise(resolve => setTimeout(resolve, 100));
                    
                } catch (err) {
                    console.log(`⚠️ Batch error at offset ${offset}: ${err.message}`);
                    continue;
                }
            }
        } else {
            console.log(`📄 Documents already fully migrated (${existingDocs} rows)`);
        }

        // 4. Migrate llm_evaluations
        const existingEvaluations = await checkMigrated('llm_evaluations');
        if (existingEvaluations === 0) {
            console.log('📊 Migrating llm_evaluations...');
            const evaluationsResult = await oldPool.query('SELECT * FROM llm_evaluations ORDER BY id');
            if (evaluationsResult.rows.length > 0) {
                for (const row of evaluationsResult.rows) {
                    await newPool.query(`
                        INSERT INTO llm_evaluations (question, answer, reference_answer, model_name, provider, response_time_ms, token_count, cost_estimate, quality_score, bleu_score, rouge_score, semantic_similarity, helpfulness_score, coherence_score, factual_accuracy, timestamp, created_at, session_id)
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
                    `, [row.question, row.answer, row.reference_answer, row.model_name, row.provider, row.response_time_ms, row.token_count, row.cost_estimate, row.quality_score, row.bleu_score, row.rouge_score, row.semantic_similarity, row.helpfulness_score, row.coherence_score, row.factual_accuracy, row.timestamp, row.created_at, row.session_id]);
                }
                console.log(`✅ Migrated ${evaluationsResult.rows.length} evaluations`);
            }
        } else {
            console.log(`📊 Evaluations already migrated (${existingEvaluations} rows)`);
        }

        // Create indexes (skip if already exist)
        console.log('\n📚 Creating indexes...');
        
        const indexes = [
            'CREATE INDEX IF NOT EXISTS idx_chat_logs_model_name ON chat_logs(model_name);',
            'CREATE INDEX IF NOT EXISTS idx_chat_logs_provider ON chat_logs(provider);',
            'CREATE INDEX IF NOT EXISTS idx_chat_logs_quality_score ON chat_logs(quality_score);',
            'CREATE INDEX IF NOT EXISTS idx_chat_logs_session_id ON chat_logs(session_id);',
            'CREATE INDEX IF NOT EXISTS idx_chat_logs_timestamp ON chat_logs(timestamp);',
            'CREATE INDEX IF NOT EXISTS idx_chat_logs_user_id ON chat_logs(user_id);',
            'CREATE INDEX IF NOT EXISTS idx_llm_evaluations_model ON llm_evaluations(model_name);',
            'CREATE INDEX IF NOT EXISTS idx_llm_evaluations_provider ON llm_evaluations(provider);',
            'CREATE INDEX IF NOT EXISTS idx_llm_evaluations_quality ON llm_evaluations(quality_score);',
            'CREATE INDEX IF NOT EXISTS idx_llm_evaluations_timestamp ON llm_evaluations(timestamp);'
        ];

        for (const indexQuery of indexes) {
            try {
                await newPool.query(indexQuery);
            } catch (err) {
                console.log(`⚠️ Index creation skipped: ${err.message}`);
            }
        }

        // Create vector index separately (it can be slow)
        console.log('🔍 Creating vector index...');
        try {
            await newPool.query('CREATE INDEX IF NOT EXISTS documents_text_embedding_idx ON documents_text USING ivfflat (embedding vector_cosine_ops);');
            console.log('✅ Vector index created');
        } catch (err) {
            console.log(`⚠️ Vector index creation skipped: ${err.message}`);
        }

        // Update sequences to correct values
        console.log('🔄 Updating sequences...');
        const sequences = [
            'benchmark_sessions_id_seq',
            'chat_logs_id_seq', 
            'documents_text_id_seq',
            'llm_evaluations_id_seq'
        ];

        for (const seqName of sequences) {
            const tableName = seqName.replace('_id_seq', '');
            try {
                await newPool.query(`SELECT setval('${seqName}', (SELECT COALESCE(MAX(id), 1) FROM ${tableName}));`);
                console.log(`✅ Updated sequence ${seqName}`);
            } catch (err) {
                console.log(`⚠️ Could not update sequence ${seqName}: ${err.message}`);
            }
        }

        console.log('\n🎉 Migration completed successfully!');
        
        // Show final statistics
        console.log('\n📊 Final Statistics:');
        const tables = ['benchmark_sessions', 'chat_logs', 'documents_text', 'llm_evaluations'];
        for (const table of tables) {
            const result = await newPool.query(`SELECT COUNT(*) as count FROM ${table}`);
            console.log(`  ${table}: ${result.rows[0].count} rows`);
        }

    } catch (error) {
        console.error('❌ Migration failed:', error);
    } finally {
        await oldPool.end();
        await newPool.end();
    }
}

migrateDatabase();
