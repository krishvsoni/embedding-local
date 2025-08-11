#!/usr/bin/env node

import { run, generateEmbeddings } from './generate-embeddings-local.js';

const args = process.argv.slice(2);
let batchSize = 100;
let maxDocuments: number | undefined = undefined;

for (let i = 0; i < args.length; i++) {
  switch (args[i]) {
    case '--batch-size':
    case '-b':
      batchSize = parseInt(args[i + 1]);
      i++; // skip next argument
      break;
    case '--max-docs':
    case '-m':
      maxDocuments = parseInt(args[i + 1]);
      i++; // skip next argument
      break;
    case '--all':
    case '-a':
      maxDocuments = undefined;
      break;
    case '--help':
    case '-h':
      console.log(`
 Embedding Processing Script

Usage: node process-all-embeddings.js [options]

Options:
  -b, --batch-size <number>    Number of documents to process per batch (default: 100)
  -m, --max-docs <number>      Maximum number of documents to process (default: all)
  -a, --all                    Process all remaining documents
  -h, --help                   Show this help message

Examples:
  node process-all-embeddings.js                    # Process all documents in batches of 100
  node process-all-embeddings.js -b 200             # Process all documents in batches of 200
  node process-all-embeddings.js -m 1000            # Process only 1000 documents
  node process-all-embeddings.js -b 50 -m 500       # Process 500 documents in batches of 50
      `);
      process.exit(0);
    default:
      console.error(`Unknown argument: ${args[i]}`);
      process.exit(1);
  }
}

console.log(`   Configuration:`);
console.log(`   Batch size: ${batchSize}`);
console.log(`   Max documents: ${maxDocuments || 'ALL'}`);

run(batchSize, maxDocuments).catch(console.error);
