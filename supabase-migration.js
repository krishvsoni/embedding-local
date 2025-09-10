const { Client } = require('pg');
require('dotenv').config();

// Database connections
const oldDbConfig = {
  connectionString: process.env.DATABASE_URL_DIRECT
};

const newDbConfig = {
  connectionString: process.env.NEW_DATABASE_URL
};

const oldClient = new Client(oldDbConfig);
const newClient = new Client(newDbConfig);

async function getTableSchema(client, tableName) {
  const query = `
    SELECT 
      column_name,
      data_type,
      character_maximum_length,
      is_nullable,
      column_default,
      udt_name
    FROM information_schema.columns 
    WHERE table_name = $1 AND table_schema = 'public'
    ORDER BY ordinal_position;
  `;
  
  const result = await client.query(query, [tableName]);
  return result.rows;
}

async function getAllTables(client) {
  const query = `
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_type = 'BASE TABLE'
    ORDER BY table_name;
  `;
  
  const result = await client.query(query);
  return result.rows.map(row => row.table_name);
}

async function getTableConstraints(client, tableName) {
  const query = `
    SELECT 
      tc.constraint_name,
      tc.constraint_type,
      kcu.column_name,
      ccu.table_name AS foreign_table_name,
      ccu.column_name AS foreign_column_name
    FROM information_schema.table_constraints tc
    LEFT JOIN information_schema.key_column_usage kcu 
      ON tc.constraint_name = kcu.constraint_name
    LEFT JOIN information_schema.constraint_column_usage ccu 
      ON ccu.constraint_name = tc.constraint_name
    WHERE tc.table_name = $1 AND tc.table_schema = 'public';
  `;
  
  const result = await client.query(query, [tableName]);
  return result.rows;
}

async function getTableIndexes(client, tableName) {
  const query = `
    SELECT 
      indexname,
      indexdef
    FROM pg_indexes 
    WHERE tablename = $1 AND schemaname = 'public';
  `;
  
  const result = await client.query(query, [tableName]);
  return result.rows;
}

function generateCreateTableSQL(tableName, columns, constraints) {
  let sql = `CREATE TABLE IF NOT EXISTS public.${tableName} (\n`;
  
  const columnDefs = columns.map(col => {
    let def = `  ${col.column_name}`;
    
    // Handle SERIAL columns (auto-increment)
    if (col.column_default && col.column_default.includes('nextval')) {
      if (col.data_type === 'integer') {
        def += ` SERIAL`;
      } else if (col.data_type === 'bigint') {
        def += ` BIGSERIAL`;
      }
    } else if (col.udt_name === 'vector') {
      def += ` vector(${col.character_maximum_length || 1536})`;
    } else if (col.data_type === 'character varying') {
      def += ` VARCHAR${col.character_maximum_length ? `(${col.character_maximum_length})` : ''}`;
    } else if (col.data_type === 'timestamp with time zone') {
      def += ` TIMESTAMPTZ`;
    } else if (col.data_type === 'numeric') {
      def += ` DECIMAL`;
    } else if (col.data_type === 'jsonb') {
      def += ` JSONB`;
    } else if (col.data_type === 'boolean') {
      def += ` BOOLEAN`;
    } else if (col.data_type === 'text') {
      def += ` TEXT`;
    } else {
      def += ` ${col.data_type.toUpperCase()}`;
    }
    
    // Only add NOT NULL if it's not a SERIAL column (SERIAL is automatically NOT NULL)
    if (col.is_nullable === 'NO' && !(col.column_default && col.column_default.includes('nextval'))) {
      def += ' NOT NULL';
    }
    
    // Add DEFAULT only for non-SERIAL columns
    if (col.column_default && !col.column_default.includes('nextval')) {
      def += ` DEFAULT ${col.column_default}`;
    }
    
    return def;
  });
  
  sql += columnDefs.join(',\n');
  
  // Add primary key constraint for non-SERIAL primary keys
  const pkConstraint = constraints.find(c => c.constraint_type === 'PRIMARY KEY');
  const pkColumn = columns.find(c => c.column_name === pkConstraint?.column_name);
  if (pkConstraint && !(pkColumn?.column_default && pkColumn.column_default.includes('nextval'))) {
    sql += `,\n  PRIMARY KEY (${pkConstraint.column_name})`;
  }
  
  sql += '\n);';
  
  return sql;
}

async function getAllTableData(client, tableName) {
  const result = await client.query(`SELECT * FROM ${tableName}`);
  return result.rows;
}

async function insertData(client, tableName, data) {
  if (data.length === 0) return;
  
  const columns = Object.keys(data[0]);
  
  // Get table schema to identify SERIAL columns
  const schemaInfo = await client.query(`
    SELECT column_name, column_default 
    FROM information_schema.columns 
    WHERE table_name = $1 AND table_schema = 'public'
  `, [tableName]);
  
  const serialColumns = schemaInfo.rows
    .filter(col => col.column_default && col.column_default.includes('nextval'))
    .map(col => col.column_name);
  
  // Filter out SERIAL columns from insertion unless they have explicit values
  const insertColumns = columns.filter(col => {
    if (serialColumns.includes(col)) {
      // Include SERIAL column only if it has non-null values in the data
      return data.some(row => row[col] !== null && row[col] !== undefined);
    }
    return true;
  });
  
  if (insertColumns.length === 0) return;
  
  const placeholders = insertColumns.map((_, i) => `$${i + 1}`).join(', ');
  const columnNames = insertColumns.join(', ');
  
  const insertSQL = `
    INSERT INTO ${tableName} (${columnNames}) 
    VALUES (${placeholders}) 
    ON CONFLICT DO NOTHING
  `;
  
  let successCount = 0;
  let errorCount = 0;
  
  for (const row of data) {
    try {
      const values = insertColumns.map(col => row[col]);
      await client.query(insertSQL, values);
      successCount++;
    } catch (error) {
      console.error(`Error inserting into ${tableName}:`, error.message);
      errorCount++;
    }
  }
  
  console.log(`${tableName}: ${successCount} inserted, ${errorCount} errors`);
}

async function createExtensions(client) {
  try {
    await client.query('CREATE EXTENSION IF NOT EXISTS vector');
    console.log('Vector extension enabled on new database');
  } catch (error) {
    console.error('Error creating vector extension:', error.message);
  }
}

async function createForeignKeyConstraints(client, tableName, constraints) {
  const foreignKeys = constraints.filter(c => c.constraint_type === 'FOREIGN KEY');
  
  for (const fk of foreignKeys) {
    try {
      const sql = `
        ALTER TABLE ${tableName} 
        ADD CONSTRAINT ${fk.constraint_name} 
        FOREIGN KEY (${fk.column_name}) 
        REFERENCES ${fk.foreign_table_name}(${fk.foreign_column_name})
        ON DELETE CASCADE
      `;
      await client.query(sql);
      console.log(`Created foreign key: ${fk.constraint_name}`);
    } catch (error) {
      console.log(`Foreign key ${fk.constraint_name} may already exist or dependencies missing`);
    }
  }
}

async function createIndexes(client, indexes) {
  for (const index of indexes) {
    try {
      // Skip primary key indexes as they're automatically created
      if (index.indexname.includes('_pkey')) continue;
      
      await client.query(index.indexdef);
      console.log(`Created index: ${index.indexname}`);
    } catch (error) {
      console.log(`Index ${index.indexname} may already exist: ${error.message}`);
    }
  }
}

async function migrateDatabase() {
  console.log('🚀 Starting Supabase Database Migration...\n');
  
  try {
    // Connect to both databases
    await oldClient.connect();
    await newClient.connect();
    console.log('✅ Connected to both databases\n');
    
    // Create extensions first
    await createExtensions(newClient);
    
    // Get all tables from old database
    const tables = await getAllTables(oldClient);
    console.log(`📋 Found ${tables.length} tables to migrate:`);
    tables.forEach(table => console.log(`   - ${table}`));
    console.log('');
    
    // Store table info for dependency resolution
    const tableInfo = {};
    
    // First pass: Get all table schemas
    for (const tableName of tables) {
      const columns = await getTableSchema(oldClient, tableName);
      const constraints = await getTableConstraints(oldClient, tableName);
      const indexes = await getTableIndexes(oldClient, tableName);
      
      tableInfo[tableName] = { columns, constraints, indexes };
    }
    
    // Second pass: Create tables (without foreign keys first)
    console.log('🏗️  Creating table structures...\n');
    for (const tableName of tables) {
      const { columns, constraints } = tableInfo[tableName];
      const createSQL = generateCreateTableSQL(tableName, columns, constraints);
      
      try {
        await newClient.query(createSQL);
        console.log(`✅ Created table: ${tableName}`);
      } catch (error) {
        console.error(`❌ Error creating table ${tableName}:`, error.message);
      }
    }
    
    // Third pass: Migrate data
    console.log('\n📦 Migrating data...\n');
    for (const tableName of tables) {
      try {
        const data = await getAllTableData(oldClient, tableName);
        console.log(`Migrating ${data.length} records from ${tableName}...`);
        await insertData(newClient, tableName, data);
      } catch (error) {
        console.error(`❌ Error migrating data for ${tableName}:`, error.message);
      }
    }
    
    // Fourth pass: Create foreign key constraints
    console.log('\n🔗 Creating foreign key constraints...\n');
    for (const tableName of tables) {
      const { constraints } = tableInfo[tableName];
      await createForeignKeyConstraints(newClient, tableName, constraints);
    }
    
    // Fifth pass: Create indexes
    console.log('\n📊 Creating indexes...\n');
    for (const tableName of tables) {
      const { indexes } = tableInfo[tableName];
      await createIndexes(newClient, indexes);
    }
    
    // Migration summary
    console.log('\n📈 Migration Summary:');
    for (const tableName of tables) {
      const oldCount = await oldClient.query(`SELECT COUNT(*) FROM ${tableName}`);
      const newCount = await newClient.query(`SELECT COUNT(*) FROM ${tableName}`);
      console.log(`${tableName}: ${oldCount.rows[0].count} → ${newCount.rows[0].count}`);
    }
    
    console.log('\n🎉 Migration completed successfully!');
    
  } catch (error) {
    console.error('💥 Migration failed:', error);
  } finally {
    await oldClient.end();
    await newClient.end();
    console.log('\n🔌 Database connections closed');
  }
}

// Execute migration
migrateDatabase().catch(console.error);
