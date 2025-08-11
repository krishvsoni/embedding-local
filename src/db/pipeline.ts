#!/usr/bin/env node

/* 
Pipeline for processing HTML files and generating embeddings
combining text extraction and embedding generation

*/

import { run as extractText } from './extract-text';
import { run as generateEmbeddings } from './generate-embeddings-local';

async function main() {
  console.log('HTML to Database Processing Pipeline');
  console.log('=====================================\n');
  
  const args = process.argv.slice(2);
  const command = args[0] || 'all';
  
  try {
    switch (command) {
      case 'extract':
        console.log('Step 1: Extracting text from HTML files...');
        await extractText();
        break;
        
      case 'embed':
        console.log(' Step 2: Generating embeddings...');
        await generateEmbeddings();
        break;
        
      case 'all':
      default:
        console.log('Step 1: Extracting text from HTML files...');
        await extractText();
        
        console.log('\n Step 2: Generating embeddings...');
        await generateEmbeddings();
        break;
    }
    
    console.log('\n All done! Your HTML data has been converted to text and stored in the database.');
    console.log('\n You can now use the vector search functionality to query your documents.');
    
  } catch (error) {
    console.error('\n Pipeline failed:', error);
    process.exit(1);
  }
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`
 HTML to Database Processing Pipeline

Usage:
  npm run process-html           # Run complete pipeline (extract + embed)
  npm run process-html extract   # Only extract text from HTML
  npm run process-html embed     # Only generate embeddings
  
Environment Variables:
  DATABASE_URL                   # PostgreSQL connection string
  OPENROUTER_API_KEY            # OpenRouter API key for embeddings

Examples:
  # Process all HTML files and generate embeddings
  npm run process-html
  
  # Only extract text (faster, no API calls)
  npm run process-html extract
  
  # Only generate embeddings (if text already extracted)
  npm run process-html embed
`);
  process.exit(0);
}

// Run the main function
main().catch(console.error);
