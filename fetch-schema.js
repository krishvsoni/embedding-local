const { Pool } = require('pg');
require('dotenv').config();

async function fetchDatabaseSchema() {
    console.log('🔍 Fetching schema from old database...');
    
    const oldPool = new Pool({
        connectionString: process.env.DATABASE_URL_DIRECT
    });

    try {
        // Get all tables in the public schema
        const tablesResult = await oldPool.query(`
            SELECT table_name 
            FROM information_schema.tables 
            WHERE table_schema = 'public' 
            AND table_type = 'BASE TABLE'
            ORDER BY table_name
        `);

        const tables = tablesResult.rows;
        console.log(`📋 Found ${tables.length} tables:`);
        tables.forEach(table => console.log(`  - ${table.table_name}`));

        // Get detailed schema for each table
        for (const table of tables) {
            console.log(`\n📊 Schema for table: ${table.table_name}`);
            
            // Get columns
            const columnsResult = await oldPool.query(`
                SELECT 
                    column_name, 
                    data_type, 
                    is_nullable, 
                    column_default, 
                    character_maximum_length,
                    numeric_precision,
                    numeric_scale
                FROM information_schema.columns 
                WHERE table_schema = 'public' 
                AND table_name = $1
                ORDER BY ordinal_position
            `, [table.table_name]);

            const columns = columnsResult.rows;
            console.log('  Columns:');
            columns.forEach(col => {
                let typeInfo = col.data_type;
                if (col.character_maximum_length) {
                    typeInfo += `(${col.character_maximum_length})`;
                } else if (col.numeric_precision && col.numeric_scale !== null) {
                    typeInfo += `(${col.numeric_precision},${col.numeric_scale})`;
                } else if (col.numeric_precision) {
                    typeInfo += `(${col.numeric_precision})`;
                }
                console.log(`    ${col.column_name}: ${typeInfo} ${col.is_nullable === 'NO' ? 'NOT NULL' : 'NULL'} ${col.column_default ? `DEFAULT ${col.column_default}` : ''}`);
            });

            // Get row count
            try {
                const countResult = await oldPool.query(`SELECT COUNT(*) as count FROM "${table.table_name}"`);
                console.log(`  Rows: ${countResult.rows[0].count}`);
            } catch (err) {
                console.log(`  Rows: Unable to count (${err.message})`);
            }

            // Get primary key
            const primaryKeysResult = await oldPool.query(`
                SELECT kcu.column_name
                FROM information_schema.table_constraints tc
                JOIN information_schema.key_column_usage kcu
                ON tc.constraint_name = kcu.constraint_name
                WHERE tc.table_schema = 'public'
                AND tc.table_name = $1
                AND tc.constraint_type = 'PRIMARY KEY'
                ORDER BY kcu.ordinal_position
            `, [table.table_name]);

            const primaryKeys = primaryKeysResult.rows;
            if (primaryKeys.length > 0) {
                console.log(`  Primary Key: ${primaryKeys.map(pk => pk.column_name).join(', ')}`);
            }
        }

        // Get foreign key relationships
        console.log('\n🔗 Foreign Key Relationships:');
        const foreignKeysResult = await oldPool.query(`
            SELECT 
                tc.table_name,
                tc.constraint_name,
                kcu.column_name,
                ccu.table_name AS foreign_table_name,
                ccu.column_name AS foreign_column_name
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
            ON tc.constraint_name = kcu.constraint_name
            JOIN information_schema.constraint_column_usage ccu
            ON ccu.constraint_name = tc.constraint_name
            WHERE tc.table_schema = 'public'
            AND tc.constraint_type = 'FOREIGN KEY'
        `);

        const foreignKeys = foreignKeysResult.rows;
        if (foreignKeys.length > 0) {
            foreignKeys.forEach(fk => {
                console.log(`  ${fk.table_name}.${fk.column_name} -> ${fk.foreign_table_name}.${fk.foreign_column_name}`);
            });
        }

        // Get indexes
        console.log('\n📚 Indexes:');
        const indexesResult = await oldPool.query(`
            SELECT 
                schemaname,
                tablename,
                indexname,
                indexdef
            FROM pg_indexes
            WHERE schemaname = 'public'
            AND indexname NOT LIKE '%_pkey'
            ORDER BY tablename, indexname
        `);

        const indexes = indexesResult.rows;
        if (indexes.length > 0) {
            indexes.forEach(idx => {
                console.log(`  ${idx.tablename}.${idx.indexname}: ${idx.indexdef}`);
            });
        }

        await oldPool.end();

    } catch (error) {
        console.error('Error connecting to database:', error);
        await oldPool.end();
    }
}

fetchDatabaseSchema();
