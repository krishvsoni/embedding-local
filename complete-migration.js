const { Pool } = require('pg');
require('dotenv').config();

async function migrateDatabase() {
    console.log('🚀 Starting complete database migration...');
    
    const oldPool = new Pool({
        connectionString: process.env.DATABASE_URL_DIRECT
    });
    
    const newPool = new Pool({
        connectionString: process.env.NEW_DATABASE_URL
    });

    try {
        // Enable vector extension in new database
        console.log('📦 Enabling vector extension...');
        await newPool.query('CREATE EXTENSION IF NOT EXISTS vector;');

        // Create tables in dependency order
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

        // Create indexes
        console.log('📚 Creating indexes...');
        
        const indexes = [
            'CREATE INDEX IF NOT EXISTS idx_chat_logs_model_name ON chat_logs(model_name);',
            'CREATE INDEX IF NOT EXISTS idx_chat_logs_provider ON chat_logs(provider);',
            'CREATE INDEX IF NOT EXISTS idx_chat_logs_quality_score ON chat_logs(quality_score);',
            'CREATE INDEX IF NOT EXISTS idx_chat_logs_session_id ON chat_logs(session_id);',
            'CREATE INDEX IF NOT EXISTS idx_chat_logs_timestamp ON chat_logs(timestamp);',
            'CREATE INDEX IF NOT EXISTS idx_chat_logs_user_id ON chat_logs(user_id);',
            'CREATE INDEX IF NOT EXISTS documents_text_embedding_idx ON documents_text USING ivfflat (embedding vector_cosine_ops);',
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

        // Migrate data in dependency order
        console.log('\n📦 Migrating data...');

        // 1. Migrate benchmark_sessions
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

        // 2. Migrate chat_logs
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

        // 3. Migrate documents_text in batches (due to large size)
        console.log('📄 Migrating documents_text...');
        const documentsCountResult = await oldPool.query('SELECT COUNT(*) as count FROM documents_text');
        const totalDocs = parseInt(documentsCountResult.rows[0].count);
        console.log(`Found ${totalDocs} documents to migrate`);

        const batchSize = 100;
        let migrated = 0;

        for (let offset = 0; offset < totalDocs; offset += batchSize) {
            const batch = await oldPool.query(`
                SELECT * FROM documents_text 
                ORDER BY id 
                LIMIT $1 OFFSET $2
            `, [batchSize, offset]);

            for (const row of batch.rows) {
                try {
                    await newPool.query(`
                        INSERT INTO documents_text (file_path, title, content, clean_text, word_count, char_count, created_at, embedding)
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                        ON CONFLICT (file_path) DO UPDATE SET
                        title = EXCLUDED.title,
                        content = EXCLUDED.content,
                        clean_text = EXCLUDED.clean_text,
                        word_count = EXCLUDED.word_count,
                        char_count = EXCLUDED.char_count,
                        embedding = EXCLUDED.embedding
                    `, [row.file_path, row.title, row.content, row.clean_text, row.word_count, row.char_count, row.created_at, row.embedding]);
                    migrated++;
                } catch (err) {
                    console.log(`⚠️ Error migrating document ${row.id}: ${err.message}`);
                }
            }

            console.log(`📈 Progress: ${migrated}/${totalDocs} documents migrated (${Math.round(migrated/totalDocs*100)}%)`);
        }

        // 4. Migrate llm_evaluations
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
