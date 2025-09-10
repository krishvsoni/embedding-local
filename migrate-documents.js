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

async function migrateDocumentsTextInBatches() {
  console.log('🚀 Starting documents_text table migration...\n');
  
  try {
    // Connect to both databases
    await oldClient.connect();
    await newClient.connect();
    console.log('✅ Connected to both databases\n');
    
    // Get total count
    const countResult = await oldClient.query('SELECT COUNT(*) as total FROM documents_text');
    const totalRecords = parseInt(countResult.rows[0].total);
    console.log(`📊 Total records to migrate: ${totalRecords}\n`);
    
    const batchSize = 100;
    let processed = 0;
    let successful = 0;
    let errors = 0;
    
    // Process in batches
    for (let offset = 0; offset < totalRecords; offset += batchSize) {
      console.log(`Processing batch ${Math.floor(offset/batchSize) + 1} (${offset + 1}-${Math.min(offset + batchSize, totalRecords)})...`);
      
      try {
        // Get batch from old database
        const batchResult = await oldClient.query(
          'SELECT * FROM documents_text ORDER BY id LIMIT $1 OFFSET $2',
          [batchSize, offset]
        );
        
        // Insert batch into new database
        for (const row of batchResult.rows) {
          try {
            // Handle embedding column specially - it might be stored as text or array
            let embedding = row.embedding;
            if (embedding && typeof embedding === 'string') {
              // If it's stored as a string, parse it
              try {
                embedding = JSON.parse(embedding);
              } catch (e) {
                // If it can't be parsed, keep as is
              }
            }
            
            await newClient.query(`
              INSERT INTO documents_text (
                id, file_path, url, title, clean_text, 
                word_count, char_count, last_processed, embedding
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
              ON CONFLICT (id) DO NOTHING
            `, [
              row.id,
              row.file_path,
              row.url,
              row.title,
              row.clean_text,
              row.word_count,
              row.char_count,
              row.last_processed,
              embedding
            ]);
            
            successful++;
          } catch (error) {
            console.error(`Error inserting record ${row.id}:`, error.message);
            errors++;
          }
        }
        
        processed += batchResult.rows.length;
        console.log(`  ✅ Batch completed. Progress: ${processed}/${totalRecords} (${Math.round(processed/totalRecords*100)}%)`);
        
        // Small delay to prevent overwhelming the database
        await new Promise(resolve => setTimeout(resolve, 100));
        
      } catch (error) {
        console.error(`Error processing batch at offset ${offset}:`, error.message);
        errors += batchSize;
      }
    }
    
    // Final verification
    const newCountResult = await newClient.query('SELECT COUNT(*) as total FROM documents_text');
    const newTotal = parseInt(newCountResult.rows[0].total);
    
    console.log('\n📈 Migration Summary:');
    console.log(`Total records processed: ${processed}`);
    console.log(`Successful insertions: ${successful}`);
    console.log(`Errors: ${errors}`);
    console.log(`Old database total: ${totalRecords}`);
    console.log(`New database total: ${newTotal}`);
    console.log(`Success rate: ${Math.round(successful/totalRecords*100)}%`);
    
    if (newTotal === totalRecords) {
      console.log('\n🎉 Migration completed successfully! All records transferred.');
    } else {
      console.log('\n⚠️  Migration completed with some missing records. Please check the errors above.');
    }
    
  } catch (error) {
    console.error('💥 Migration failed:', error);
  } finally {
    await oldClient.end();
    await newClient.end();
    console.log('\n🔌 Database connections closed');
  }
}

// Execute migration
migrateDocumentsTextInBatches().catch(console.error);
