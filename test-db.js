import { Client } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

async function testDatabase() {
  const client = new Client({ connectionString: 'postgresql://postgres.qgleiroammmcjxjtgfnf:994kvs13@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true' });
  
  try {
    await client.connect();
    console.log(' Connected to database');
    
    // Check count
    const countResult = await client.query('SELECT COUNT(*) as count FROM documents_text');
    console.log(`Total documents: ${countResult.rows[0].count}`);
    
    // Check a sample document
    const sampleResult = await client.query(`
      SELECT file_path, title, LEFT(content, 300) as preview 
      FROM documents_text 
      WHERE content IS NOT NULL AND LENGTH(content) > 100
      LIMIT 2
    `);
    
    console.log('\n Sample documents:');
    sampleResult.rows.forEach((row, i) => {
      console.log(`${i+1}. File: ${row.file_path}`);
      console.log(`   Title: ${row.title}`);
      console.log(`   Preview: ${row.preview}...`);
      console.log('');
    });
    
  } catch (error) {
    console.error(' Error:', error.message);
  } finally {
    await client.end();
  }
}

testDatabase();
