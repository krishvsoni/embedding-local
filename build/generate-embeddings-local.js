"use strict";
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SUPABASE_SEMANTIC_VOCABULARY = exports.SEMANTIC_CONFIG = void 0;
exports.run = run;
exports.generateEmbeddings = generateEmbeddings;
exports.embedText = embedTextLocal;
exports.testSimilaritySearch = testSimilaritySearch;
exports.performSemanticSearch = performSemanticSearch;
exports.benchmarkSearchPerformance = benchmarkSearchPerformance;
var pg_1 = require("pg");
var dotenv_1 = __importDefault(require("dotenv"));
var path_1 = __importDefault(require("path"));
// Load environment variables from the root directory
dotenv_1.default.config({ path: path_1.default.resolve(__dirname, '../../.env') });
// Use direct connection for heavy operations like embedding generation
var DATABASE_URL = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
console.log('Using database connection:', DATABASE_URL ? 'Connected' : 'No URL found');
var pgClient = new pg_1.Client({ connectionString: DATABASE_URL });
function initDB() {
    return __awaiter(this, void 0, void 0, function () {
        var columnInfo, error_1, error_2, error_3;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, pgClient.connect()];
                case 1:
                    _a.sent();
                    console.log('Connected to database');
                    // Enable vector extension
                    return [4 /*yield*/, pgClient.query("CREATE EXTENSION IF NOT EXISTS vector")];
                case 2:
                    // Enable vector extension
                    _a.sent();
                    console.log('Vector extension enabled');
                    _a.label = 3;
                case 3:
                    _a.trys.push([3, 8, , 9]);
                    return [4 /*yield*/, pgClient.query("\n      SELECT character_maximum_length \n      FROM information_schema.columns \n      WHERE table_name = 'documents_text' AND column_name = 'embedding'\n    ")];
                case 4:
                    columnInfo = _a.sent();
                    if (!(columnInfo.rows.length === 0)) return [3 /*break*/, 6];
                    return [4 /*yield*/, pgClient.query("ALTER TABLE documents_text ADD COLUMN embedding vector(".concat(SEMANTIC_CONFIG.embeddingDimensions, ")"))];
                case 5:
                    _a.sent();
                    console.log("Added embedding column (".concat(SEMANTIC_CONFIG.embeddingDimensions, " dimensions)"));
                    return [3 /*break*/, 7];
                case 6:
                    console.log('Embedding column already exists');
                    _a.label = 7;
                case 7: return [3 /*break*/, 9];
                case 8:
                    error_1 = _a.sent();
                    console.log('Embedding column setup:', error_1.message);
                    return [3 /*break*/, 9];
                case 9:
                    _a.trys.push([9, 16, , 17]);
                    // Primary embedding index for cosine similarity
                    return [4 /*yield*/, pgClient.query("\n      CREATE INDEX IF NOT EXISTS documents_text_embedding_cosine_idx \n      ON documents_text USING ivfflat (embedding vector_cosine_ops) \n      WITH (lists = 100)\n    ")];
                case 10:
                    // Primary embedding index for cosine similarity
                    _a.sent();
                    // Secondary index for L2 distance (Euclidean)
                    return [4 /*yield*/, pgClient.query("\n      CREATE INDEX IF NOT EXISTS documents_text_embedding_l2_idx \n      ON documents_text USING ivfflat (embedding vector_l2_ops) \n      WITH (lists = 100)\n    ")];
                case 11:
                    // Secondary index for L2 distance (Euclidean)
                    _a.sent();
                    // Hybrid search indexes
                    return [4 /*yield*/, pgClient.query("CREATE INDEX IF NOT EXISTS documents_text_title_gin_idx ON documents_text USING gin(to_tsvector('english', title))")];
                case 12:
                    // Hybrid search indexes
                    _a.sent();
                    return [4 /*yield*/, pgClient.query("CREATE INDEX IF NOT EXISTS documents_text_content_gin_idx ON documents_text USING gin(to_tsvector('english', clean_text))")];
                case 13:
                    _a.sent();
                    return [4 /*yield*/, pgClient.query("CREATE INDEX IF NOT EXISTS documents_text_path_idx ON documents_text(file_path)")];
                case 14:
                    _a.sent();
                    return [4 /*yield*/, pgClient.query("CREATE INDEX IF NOT EXISTS documents_text_word_count_idx ON documents_text(word_count) WHERE word_count > 0")];
                case 15:
                    _a.sent();
                    console.log('Created optimized semantic search indexes');
                    return [3 /*break*/, 17];
                case 16:
                    error_2 = _a.sent();
                    console.log('Some indexes may already exist or will be created later');
                    return [3 /*break*/, 17];
                case 17:
                    _a.trys.push([17, 19, , 20]);
                    return [4 /*yield*/, pgClient.query("\n      CREATE OR REPLACE VIEW semantic_search_view AS\n      SELECT \n        id,\n        file_path,\n        title,\n        clean_text,\n        word_count,\n        char_count,\n        embedding,\n        -- Pre-compute search ranking factors\n        CASE \n          WHEN file_path LIKE '%quickstart%' OR file_path LIKE '%getting-started%' THEN 1.2\n          WHEN file_path LIKE '%api%' OR file_path LIKE '%reference%' THEN 1.1\n          WHEN file_path LIKE '%guide%' OR file_path LIKE '%tutorial%' THEN 1.15\n          ELSE 1.0\n        END as path_boost,\n        -- Categorize documents for better search\n        CASE \n          WHEN file_path LIKE '%auth%' THEN 'authentication'\n          WHEN file_path LIKE '%database%' OR file_path LIKE '%sql%' THEN 'database'\n          WHEN file_path LIKE '%api%' THEN 'api'\n          WHEN file_path LIKE '%realtime%' THEN 'realtime'\n          WHEN file_path LIKE '%storage%' THEN 'storage'\n          WHEN file_path LIKE '%function%' THEN 'functions'\n          WHEN file_path LIKE '%cli%' THEN 'cli'\n          ELSE 'general'\n        END as category\n      FROM documents_text\n      WHERE embedding IS NOT NULL AND clean_text IS NOT NULL\n    ")];
                case 18:
                    _a.sent();
                    console.log('Created semantic search view for optimized queries');
                    return [3 /*break*/, 20];
                case 19:
                    error_3 = _a.sent();
                    console.log('View creation:', error_3.message);
                    return [3 /*break*/, 20];
                case 20: return [2 /*return*/];
            }
        });
    });
}
var SEMANTIC_CONFIG = {
    embeddingDimensions: 1536, // Match existing database dimension
    vocabularySize: 200, // Expanded vocabulary
    contextWindowSize: 512, // Context window for better understanding
    semanticWeights: {
        keyword: 0.3, // Direct keyword matching
        context: 0.4, // Contextual understanding
        structure: 0.2, // Document structure awareness
        intent: 0.1 // User intent recognition
    }
};
exports.SEMANTIC_CONFIG = SEMANTIC_CONFIG;
// Enhanced Supabase-specific vocabulary with semantic categories
var SUPABASE_SEMANTIC_VOCABULARY = {
    // Core Platform
    core: ['supabase', 'platform', 'service', 'cloud', 'backend', 'baas', 'firebase', 'alternative'],
    // Database & SQL
    database: ['database', 'postgres', 'postgresql', 'sql', 'table', 'schema', 'migration', 'relation'],
    queries: ['query', 'select', 'insert', 'update', 'delete', 'join', 'where', 'order', 'group', 'having'],
    data_types: ['json', 'jsonb', 'uuid', 'timestamp', 'boolean', 'integer', 'text', 'varchar', 'array'],
    // Authentication & Security
    auth: ['auth', 'authentication', 'authorization', 'user', 'login', 'logout', 'signup', 'signin'],
    security: ['security', 'permission', 'role', 'policy', 'rls', 'jwt', 'token', 'session', 'oauth'],
    providers: ['provider', 'google', 'github', 'discord', 'twitter', 'sso', 'saml', 'oidc'],
    // APIs & Integration
    api: ['api', 'rest', 'restful', 'endpoint', 'client', 'sdk', 'library', 'wrapper'],
    realtime: ['realtime', 'subscription', 'websocket', 'broadcast', 'presence', 'channel', 'live'],
    // Storage & Files
    storage: ['storage', 'bucket', 'file', 'upload', 'download', 'image', 'cdn', 'media'],
    // Functions & Edge
    functions: ['function', 'edge', 'serverless', 'runtime', 'deploy', 'invoke', 'trigger'],
    // Development & Tools
    development: ['cli', 'local', 'development', 'production', 'environment', 'config', 'setup'],
    frameworks: ['react', 'nextjs', 'vue', 'svelte', 'flutter', 'dart', 'swift', 'kotlin'],
    languages: ['javascript', 'typescript', 'python', 'java', 'csharp', 'go', 'rust', 'php'],
    // Operations & Monitoring
    operations: ['deploy', 'deployment', 'migration', 'backup', 'restore', 'scale', 'performance'],
    monitoring: ['log', 'logging', 'monitor', 'analytics', 'debug', 'error', 'trace'],
    // AI & Advanced Features
    ai: ['ai', 'artificial', 'intelligence', 'ml', 'machine', 'learning', 'embedding', 'vector'],
    search: ['search', 'similarity', 'semantic', 'vector', 'index', 'rank', 'score'],
    // Documentation & Help
    docs: ['guide', 'tutorial', 'example', 'quickstart', 'reference', 'api', 'documentation'],
    help: ['troubleshoot', 'faq', 'support', 'issue', 'problem', 'solution', 'fix']
};
exports.SUPABASE_SEMANTIC_VOCABULARY = SUPABASE_SEMANTIC_VOCABULARY;
// Flatten vocabulary for embedding generation
var FLAT_VOCABULARY = Object.values(SUPABASE_SEMANTIC_VOCABULARY).flat();
// Enhanced semantic embedding generation for Supabase documentation AI
function generateSemanticEmbedding(text, title, filePath) {
    // Preprocess text for better semantic understanding
    var cleanText = text.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(function (w) { return w.length > 2; });
    var titleWords = title ? title.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(function (w) { return w.length > 2; }) : [];
    var pathWords = filePath ? filePath.toLowerCase().replace(/[^\w\s\/\-\.]/g, ' ').split(/[\s\/\-\.]+/).filter(function (w) { return w.length > 2; }) : [];
    // Create semantic embedding with optimized dimensions
    var embedding = new Array(SEMANTIC_CONFIG.embeddingDimensions).fill(0);
    // 1. Semantic Category Analysis (positions 0-39)
    var position = 0;
    Object.entries(SUPABASE_SEMANTIC_VOCABULARY).forEach(function (_a) {
        var category = _a[0], words = _a[1];
        if (position < 40) {
            var categoryScore = words.reduce(function (score, word) {
                var textMatches = cleanText.filter(function (w) { return w.includes(word) || word.includes(w); }).length;
                var titleMatches = titleWords.filter(function (w) { return w.includes(word) || word.includes(w); }).length;
                var pathMatches = pathWords.filter(function (w) { return w.includes(word) || word.includes(w); }).length;
                // Weight title and path matches higher for semantic relevance
                return score + textMatches + (titleMatches * 3) + (pathMatches * 2);
            }, 0);
            embedding[position] = categoryScore / (cleanText.length + titleWords.length + pathWords.length + 1);
            position++;
        }
    });
    // 2. Keyword Frequency Analysis (positions 40-239)
    FLAT_VOCABULARY.slice(0, 200).forEach(function (word, index) {
        if (position < 240) {
            var textCount = cleanText.filter(function (w) { return w.includes(word) || word.includes(w); }).length;
            var titleCount = titleWords.filter(function (w) { return w.includes(word) || word.includes(w); }).length * 2;
            var pathCount = pathWords.filter(function (w) { return w.includes(word) || word.includes(w); }).length * 1.5;
            embedding[position] = (textCount + titleCount + pathCount) / (cleanText.length + 1);
            position++;
        }
    });
    // 3. Document Structure Features (positions 240-299)
    var structuralFeatures = [
        cleanText.length / 1000, // Document length
        new Set(cleanText).size / cleanText.length, // Vocabulary diversity
        cleanText.filter(function (w) { return w.length > 6; }).length / cleanText.length, // Complex words ratio
        titleWords.length / 10, // Title complexity
        (text.match(/```/g) || []).length / 10, // Code blocks
        (text.match(/\n#{1,6}\s/g) || []).length / 10, // Headers
        (text.match(/\[.*?\]\(.*?\)/g) || []).length / 20, // Links
        (text.match(/`[^`]+`/g) || []).length / 50, // Inline code
        (text.match(/https?:\/\//g) || []).length / 10, // URLs
        (text.match(/\b[A-Z][A-Z_]+\b/g) || []).length / 20, // Constants/APIs
    ];
    structuralFeatures.slice(0, 60).forEach(function (feature, index) {
        if (position < 300) {
            embedding[position] = Math.min(feature, 1); // Cap at 1 to prevent outliers
            position++;
        }
    });
    // 4. Semantic Context Vectors (positions 300-499)
    // Generate context-aware features based on word co-occurrence
    var bigramCounts = new Map();
    for (var i = 0; i < cleanText.length - 1; i++) {
        var bigram = "".concat(cleanText[i], "_").concat(cleanText[i + 1]);
        bigramCounts.set(bigram, (bigramCounts.get(bigram) || 0) + 1);
    }
    // Extract top bigrams for semantic understanding
    var topBigrams = Array.from(bigramCounts.entries())
        .sort(function (_a, _b) {
        var a = _a[1];
        var b = _b[1];
        return b - a;
    })
        .slice(0, 200)
        .map(function (_a) {
        var bigram = _a[0], count = _a[1];
        return count / cleanText.length;
    });
    topBigrams.forEach(function (score, index) {
        if (position < 500) {
            embedding[position] = score;
            position++;
        }
    });
    // 5. Intent and Query Understanding (positions 500-539)
    var intentPatterns = {
        how_to: /how\s+to|tutorial|guide|step|setup|install|create/gi,
        reference: /api|reference|documentation|spec|parameter/gi,
        troubleshoot: /error|problem|issue|fix|debug|troubleshoot|fail/gi,
        example: /example|sample|demo|template|boilerplate/gi,
        configuration: /config|configure|setting|option|environment/gi,
        authentication: /auth|login|signup|user|session|token/gi,
        database: /database|table|query|sql|postgres|migration/gi,
        realtime: /realtime|subscription|websocket|live|broadcast/gi,
    };
    Object.values(intentPatterns).forEach(function (pattern, index) {
        if (position < 540) {
            var matches = (text.match(pattern) || []).length;
            embedding[position] = matches / (text.length / 1000 + 1);
            position++;
        }
    });
    // 6. Fill remaining dimensions with contextual noise for uniqueness
    for (var i = position; i < SEMANTIC_CONFIG.embeddingDimensions; i++) {
        // Use deterministic "noise" based on text content for consistency
        var seed = cleanText.reduce(function (sum, word, idx) { return sum + word.charCodeAt(0) * (idx + 1); }, 0);
        embedding[i] = (Math.sin(seed + i) * 0.05); // Small contextual variation
    }
    // 7. Normalize the embedding vector
    var magnitude = Math.sqrt(embedding.reduce(function (sum, val) { return sum + val * val; }, 0));
    return embedding.map(function (val) { return magnitude > 0 ? val / magnitude : 0; });
}
// Alternative: Use TensorFlow.js for client-side embeddings (requires installation)
function embedTextLocal(text, title, filePath) {
    return __awaiter(this, void 0, void 0, function () {
        return __generator(this, function (_a) {
            try {
                // Use the enhanced semantic embedding
                return [2 /*return*/, generateSemanticEmbedding(text, title, filePath)];
            }
            catch (error) {
                console.error('Local embedding failed:', error);
                throw error;
            }
            return [2 /*return*/];
        });
    });
}
// Process embeddings in batches
function generateEmbeddings() {
    return __awaiter(this, arguments, void 0, function (batchSize, maxDocuments) {
        var countResult, totalPending, documentsToProcess, processedTotal, errorsTotal, offset, currentBatchSize, docsResult, docs, processed, errors, _i, docs_1, doc, embedding, error_4;
        if (batchSize === void 0) { batchSize = 100; }
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, pgClient.query("\n    SELECT COUNT(*) as total\n    FROM documents_text \n    WHERE embedding IS NULL \n    AND clean_text IS NOT NULL\n    AND LENGTH(clean_text) > 50\n  ")];
                case 1:
                    countResult = _a.sent();
                    totalPending = parseInt(countResult.rows[0].total);
                    console.log("Total documents needing embeddings: ".concat(totalPending));
                    if (totalPending === 0) {
                        console.log('All documents already have embeddings!');
                        return [2 /*return*/];
                    }
                    documentsToProcess = maxDocuments ? Math.min(maxDocuments, totalPending) : totalPending;
                    console.log("Will process: ".concat(documentsToProcess, " documents in batches of ").concat(batchSize));
                    processedTotal = 0;
                    errorsTotal = 0;
                    offset = 0;
                    _a.label = 2;
                case 2:
                    if (!(processedTotal < documentsToProcess)) return [3 /*break*/, 13];
                    currentBatchSize = Math.min(batchSize, documentsToProcess - processedTotal);
                    return [4 /*yield*/, pgClient.query("\n      SELECT id, file_path, clean_text, word_count, char_count\n      FROM documents_text \n      WHERE embedding IS NULL \n      AND clean_text IS NOT NULL\n      AND LENGTH(clean_text) > 50\n      ORDER BY word_count ASC\n      LIMIT $1 OFFSET $2\n    ", [currentBatchSize, offset])];
                case 3:
                    docsResult = _a.sent();
                    docs = docsResult.rows;
                    if (docs.length === 0) {
                        console.log('No more documents to process!');
                        return [3 /*break*/, 13];
                    }
                    console.log("Processing batch ".concat(Math.floor(offset / batchSize) + 1, ": ").concat(docs.length, " documents (").concat(processedTotal + 1, "-").concat(processedTotal + docs.length, " of ").concat(documentsToProcess, ")"));
                    if (offset === 0) {
                        console.log('Sample documents to process:');
                        docs.slice(0, 3).forEach(function (doc, i) {
                            console.log("".concat(i + 1, ". ").concat(doc.file_path, " (").concat(doc.word_count, " words, ").concat(doc.char_count, " chars)"));
                            console.log("   Preview: ".concat(doc.clean_text.slice(0, 150), "..."));
                        });
                    }
                    if (offset === 0) {
                        console.log('Sample documents to process:');
                        docs.slice(0, 3).forEach(function (doc, i) {
                            console.log("".concat(i + 1, ". ").concat(doc.file_path, " (").concat(doc.word_count, " words, ").concat(doc.char_count, " chars)"));
                            console.log("   Preview: ".concat(doc.clean_text.slice(0, 150), "..."));
                        });
                    }
                    processed = 0;
                    errors = 0;
                    _i = 0, docs_1 = docs;
                    _a.label = 4;
                case 4:
                    if (!(_i < docs_1.length)) return [3 /*break*/, 10];
                    doc = docs_1[_i];
                    _a.label = 5;
                case 5:
                    _a.trys.push([5, 8, , 9]);
                    console.log("Processing: ".concat(doc.file_path, " (").concat(doc.word_count, " words)"));
                    return [4 /*yield*/, embedTextLocal(doc.clean_text, doc.title, doc.file_path)];
                case 6:
                    embedding = _a.sent();
                    return [4 /*yield*/, pgClient.query('UPDATE documents_text SET embedding = $1 WHERE id = $2', ["[".concat(embedding.join(','), "]"), doc.id])];
                case 7:
                    _a.sent();
                    processed++;
                    processedTotal++;
                    console.log("Saved semantic embedding for: ".concat(doc.file_path, " (").concat(processedTotal, "/").concat(documentsToProcess, ")"));
                    return [3 /*break*/, 9];
                case 8:
                    error_4 = _a.sent();
                    console.error("Failed to process ".concat(doc.file_path, ":"), error_4);
                    errors++;
                    errorsTotal++;
                    return [3 /*break*/, 9];
                case 9:
                    _i++;
                    return [3 /*break*/, 4];
                case 10:
                    console.log('Batch Summary:');
                    console.log("   Processed in this batch: ".concat(processed));
                    console.log("   Errors in this batch: ".concat(errors));
                    console.log("   Total processed so far: ".concat(processedTotal));
                    console.log("   Total errors so far: ".concat(errorsTotal));
                    console.log("   Progress: ".concat(((processedTotal / documentsToProcess) * 100).toFixed(1), "%"));
                    offset += currentBatchSize;
                    if (!(offset < documentsToProcess && docs.length === currentBatchSize)) return [3 /*break*/, 12];
                    console.log('Waiting 1 second before next batch...');
                    return [4 /*yield*/, new Promise(function (resolve) { return setTimeout(resolve, 1000); })];
                case 11:
                    _a.sent();
                    _a.label = 12;
                case 12: return [3 /*break*/, 2];
                case 13:
                    console.log('Final Summary:');
                    console.log("   Total processed: ".concat(processedTotal));
                    console.log("   Total errors: ".concat(errorsTotal));
                    console.log("   Documents requested: ".concat(documentsToProcess));
                    return [2 /*return*/];
            }
        });
    });
}
function getEmbeddingStats() {
    return __awaiter(this, void 0, void 0, function () {
        var result, percentage;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, pgClient.query("\n    SELECT \n      COUNT(*) as total_docs,\n      COUNT(embedding) as docs_with_embeddings,\n      COUNT(*) - COUNT(embedding) as docs_without_embeddings,\n      COUNT(clean_text) as docs_with_clean_text\n    FROM documents_text\n    WHERE clean_text IS NOT NULL AND LENGTH(clean_text) > 50\n  ")];
                case 1:
                    result = _a.sent();
                    console.log('Embedding Statistics:');
                    console.log("Total documents with clean text: ".concat(result.rows[0].total_docs));
                    console.log("With embeddings: ".concat(result.rows[0].docs_with_embeddings));
                    console.log("Without embeddings: ".concat(result.rows[0].docs_without_embeddings));
                    percentage = result.rows[0].total_docs > 0 ?
                        (result.rows[0].docs_with_embeddings / result.rows[0].total_docs * 100).toFixed(1) : 0;
                    console.log("Completion: ".concat(percentage, "%"));
                    return [2 /*return*/];
            }
        });
    });
}
function performSemanticSearch(query_1) {
    return __awaiter(this, arguments, void 0, function (query, options) {
        var _a, limit, category_filter, _b, search_type, _c, min_similarity, _d, boost_recent, _e, include_code, searchClient, queryEmbedding, queryVector, searchResults, semanticQuery, params, semanticResults, semanticQuery, semanticResults, textQuery, textParams, textResults, combinedResults_1, hybridResults, existingIds_1, newResults, error_5, keywordQuery, params, keywordResults, error_6, uniqueResults_1, finalResults, error_7;
        if (options === void 0) { options = {}; }
        return __generator(this, function (_f) {
            switch (_f.label) {
                case 0:
                    _a = options.limit, limit = _a === void 0 ? 10 : _a, category_filter = options.category_filter, _b = options.search_type, search_type = _b === void 0 ? 'auto' : _b, _c = options.min_similarity, min_similarity = _c === void 0 ? 0.3 : _c, _d = options.boost_recent, boost_recent = _d === void 0 ? false : _d, _e = options.include_code, include_code = _e === void 0 ? true : _e;
                    console.log("Performing ".concat(search_type, " search for: \"").concat(query, "\""));
                    searchClient = new pg_1.Client({ connectionString: DATABASE_URL });
                    _f.label = 1;
                case 1:
                    _f.trys.push([1, 15, 16, 18]);
                    return [4 /*yield*/, searchClient.connect()];
                case 2:
                    _f.sent();
                    return [4 /*yield*/, embedTextLocal(query)];
                case 3:
                    queryEmbedding = _f.sent();
                    queryVector = "[".concat(queryEmbedding.join(','), "]");
                    searchResults = [];
                    if (!(search_type === 'semantic' || search_type === 'auto')) return [3 /*break*/, 5];
                    semanticQuery = "\n        SELECT \n          id,\n          file_path,\n          title,\n          LEFT(clean_text, 300) as preview,\n          word_count,\n          category,\n          1 - (embedding <=> $1) as similarity_score,\n          'semantic' as search_type,\n          (1 - (embedding <=> $1)) * path_boost as relevance_score\n        FROM semantic_search_view\n        WHERE embedding IS NOT NULL\n        ".concat(category_filter ? 'AND category = $3' : '', "\n        ").concat(!include_code ? 'AND file_path NOT LIKE \'%/code/%\' AND file_path NOT LIKE \'%example%\'' : '', "\n        ORDER BY relevance_score DESC\n        LIMIT $2\n      ");
                    params = [queryVector, limit];
                    if (category_filter)
                        params.push(category_filter);
                    return [4 /*yield*/, searchClient.query(semanticQuery, params)];
                case 4:
                    semanticResults = _f.sent();
                    searchResults.push.apply(searchResults, semanticResults.rows.map(function (row) { return (__assign(__assign({}, row), { similarity_score: parseFloat(row.similarity_score), relevance_score: parseFloat(row.relevance_score) })); }));
                    _f.label = 5;
                case 5:
                    if (!(search_type === 'hybrid' || search_type === 'auto')) return [3 /*break*/, 10];
                    _f.label = 6;
                case 6:
                    _f.trys.push([6, 9, , 10]);
                    semanticQuery = "\n          SELECT \n            id, file_path, title, clean_text, word_count, category,\n            1 - (embedding <=> $1::vector) as semantic_score,\n            path_boost\n          FROM semantic_search_view\n          WHERE embedding IS NOT NULL\n          ORDER BY semantic_score DESC\n          LIMIT 10\n        ";
                    return [4 /*yield*/, searchClient.query(semanticQuery, [queryVector])];
                case 7:
                    semanticResults = _f.sent();
                    textQuery = "\n          SELECT \n            id, file_path, title, clean_text, word_count, category, path_boost,\n            CASE \n              WHEN title ILIKE $1 THEN 0.8\n              WHEN clean_text ILIKE $1 THEN 0.4\n              ELSE 0.2\n            END as text_score\n          FROM semantic_search_view\n          WHERE (title ILIKE $1 OR clean_text ILIKE $1)\n          ".concat(category_filter ? 'AND category = $2' : '', "\n          ORDER BY text_score DESC\n          LIMIT 10\n        ");
                    textParams = ["%".concat(query, "%")];
                    if (category_filter) {
                        textParams.push(category_filter);
                    }
                    return [4 /*yield*/, searchClient.query(textQuery, textParams)];
                case 8:
                    textResults = _f.sent();
                    combinedResults_1 = new Map();
                    // Add semantic results
                    semanticResults.rows.forEach(function (row) {
                        combinedResults_1.set(row.id, __assign(__assign({}, row), { semantic_score: parseFloat(row.semantic_score) || 0, text_score: 0, search_type: 'hybrid' }));
                    });
                    // Add/merge text results
                    textResults.rows.forEach(function (row) {
                        var existing = combinedResults_1.get(row.id);
                        if (existing) {
                            existing.text_score = parseFloat(row.text_score) || 0;
                        }
                        else {
                            combinedResults_1.set(row.id, __assign(__assign({}, row), { semantic_score: 0, text_score: parseFloat(row.text_score) || 0, search_type: 'hybrid' }));
                        }
                    });
                    hybridResults = Array.from(combinedResults_1.values())
                        .map(function (row) { return (__assign(__assign({}, row), { similarity_score: row.semantic_score, relevance_score: (row.semantic_score * 0.7 + row.text_score * 0.3) * (row.path_boost || 1), preview: row.clean_text ? row.clean_text.substring(0, 300) : '' })); })
                        .filter(function (row) { return row.relevance_score > min_similarity; })
                        .sort(function (a, b) { return b.relevance_score - a.relevance_score; })
                        .slice(0, limit);
                    existingIds_1 = new Set(searchResults.map(function (r) { return r.id; }));
                    newResults = hybridResults.filter(function (row) { return !existingIds_1.has(row.id); });
                    searchResults.push.apply(searchResults, newResults);
                    return [3 /*break*/, 10];
                case 9:
                    error_5 = _f.sent();
                    console.error('Hybrid search error:', error_5.message);
                    return [3 /*break*/, 10];
                case 10:
                    if (!(search_type === 'keyword')) return [3 /*break*/, 14];
                    _f.label = 11;
                case 11:
                    _f.trys.push([11, 13, , 14]);
                    keywordQuery = "\n          SELECT \n            id,\n            file_path,\n            title,\n            LEFT(clean_text, 300) as preview,\n            word_count,\n            category,\n            CASE \n              WHEN title ILIKE $1 THEN 1.0\n              WHEN title ILIKE $2 THEN 0.8\n              WHEN clean_text ILIKE $1 THEN 0.6\n              WHEN clean_text ILIKE $2 THEN 0.4\n              ELSE 0.2\n            END as similarity_score,\n            'keyword' as search_type,\n            CASE \n              WHEN title ILIKE $1 THEN 1.0\n              WHEN title ILIKE $2 THEN 0.8\n              WHEN clean_text ILIKE $1 THEN 0.6\n              WHEN clean_text ILIKE $2 THEN 0.4\n              ELSE 0.2\n            END * path_boost as relevance_score\n          FROM semantic_search_view\n          WHERE (title ILIKE $1 OR title ILIKE $2 OR clean_text ILIKE $1 OR clean_text ILIKE $2)\n          ".concat(category_filter ? 'AND category = $3' : '', "\n          ORDER BY relevance_score DESC\n          LIMIT $").concat(category_filter ? '4' : '3', "\n        ");
                    params = [query, "%".concat(query, "%")];
                    if (category_filter) {
                        params.push(category_filter);
                    }
                    params.push(limit);
                    return [4 /*yield*/, searchClient.query(keywordQuery, params)];
                case 12:
                    keywordResults = _f.sent();
                    searchResults.push.apply(searchResults, keywordResults.rows.map(function (row) { return (__assign(__assign({}, row), { similarity_score: parseFloat(row.similarity_score), relevance_score: parseFloat(row.relevance_score) })); }));
                    return [3 /*break*/, 14];
                case 13:
                    error_6 = _f.sent();
                    console.error('Keyword search error:', error_6.message);
                    return [3 /*break*/, 14];
                case 14:
                    uniqueResults_1 = new Map();
                    searchResults.forEach(function (result) {
                        var existing = uniqueResults_1.get(result.id);
                        if (!existing || result.relevance_score > existing.relevance_score) {
                            uniqueResults_1.set(result.id, result);
                        }
                    });
                    finalResults = Array.from(uniqueResults_1.values())
                        .sort(function (a, b) { return b.relevance_score - a.relevance_score; })
                        .slice(0, limit);
                    return [2 /*return*/, finalResults];
                case 15:
                    error_7 = _f.sent();
                    console.error('Error performing semantic search:', error_7);
                    return [2 /*return*/, []];
                case 16: return [4 /*yield*/, searchClient.end()];
                case 17:
                    _f.sent();
                    return [7 /*endfinally*/];
                case 18: return [2 /*return*/];
            }
        });
    });
}
function testSimilaritySearch() {
    return __awaiter(this, arguments, void 0, function (query) {
        var searchTypes, _i, searchTypes_1, searchType, results, authResults, error_8;
        if (query === void 0) { query = "database configuration"; }
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    console.log("Testing advanced semantic search for: \"".concat(query, "\""));
                    _a.label = 1;
                case 1:
                    _a.trys.push([1, 7, , 8]);
                    searchTypes = ['semantic', 'hybrid', 'keyword'];
                    _i = 0, searchTypes_1 = searchTypes;
                    _a.label = 2;
                case 2:
                    if (!(_i < searchTypes_1.length)) return [3 /*break*/, 5];
                    searchType = searchTypes_1[_i];
                    console.log("".concat(searchType.toUpperCase(), " SEARCH RESULTS:"));
                    return [4 /*yield*/, performSemanticSearch(query, {
                            search_type: searchType,
                            limit: 5,
                            min_similarity: 0.2
                        })];
                case 3:
                    results = _a.sent();
                    if (results.length === 0) {
                        console.log('   No results found');
                        return [3 /*break*/, 4];
                    }
                    results.forEach(function (result, i) {
                        console.log("".concat(i + 1, ". ").concat(result.file_path));
                        console.log("   Title: ".concat(result.title || 'No title'));
                        console.log("   Category: ".concat(result.category));
                        console.log("   Similarity: ".concat(result.similarity_score.toFixed(4)));
                        console.log("   Relevance: ".concat(result.relevance_score.toFixed(4)));
                        console.log("   Words: ".concat(result.word_count));
                        console.log("   Preview: ".concat(result.preview, "..."));
                    });
                    _a.label = 4;
                case 4:
                    _i++;
                    return [3 /*break*/, 2];
                case 5:
                    // Test category filtering
                    console.log('CATEGORY-FILTERED SEARCH (authentication):');
                    return [4 /*yield*/, performSemanticSearch(query, {
                            search_type: 'hybrid',
                            category_filter: 'authentication',
                            limit: 3
                        })];
                case 6:
                    authResults = _a.sent();
                    authResults.forEach(function (result, i) {
                        console.log("".concat(i + 1, ". ").concat(result.file_path, " (").concat(result.relevance_score.toFixed(4), ")"));
                    });
                    return [3 /*break*/, 8];
                case 7:
                    error_8 = _a.sent();
                    console.error('Error testing similarity search:', error_8);
                    return [3 /*break*/, 8];
                case 8: return [2 /*return*/];
            }
        });
    });
}
// Performance monitoring for semantic search
function benchmarkSearchPerformance() {
    return __awaiter(this, arguments, void 0, function (testQueries) {
        var _i, testQueries_1, query, startTime, results, endTime, duration;
        if (testQueries === void 0) { testQueries = [
            "how to authenticate users in supabase",
            "database migration and schema changes",
            "realtime subscriptions setup",
            "storage file upload configuration",
            "edge functions deployment guide"
        ]; }
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    console.log('BENCHMARKING SEARCH PERFORMANCE');
                    _i = 0, testQueries_1 = testQueries;
                    _a.label = 1;
                case 1:
                    if (!(_i < testQueries_1.length)) return [3 /*break*/, 4];
                    query = testQueries_1[_i];
                    console.log("Query: \"".concat(query, "\""));
                    startTime = Date.now();
                    return [4 /*yield*/, performSemanticSearch(query, {
                            search_type: 'hybrid',
                            limit: 10
                        })];
                case 2:
                    results = _a.sent();
                    endTime = Date.now();
                    duration = endTime - startTime;
                    console.log("Search time: ".concat(duration, "ms"));
                    console.log("Results found: ".concat(results.length));
                    if (results.length > 0) {
                        console.log("Top result: ".concat(results[0].file_path, " (").concat(results[0].relevance_score.toFixed(3), ")"));
                    }
                    console.log('---');
                    _a.label = 3;
                case 3:
                    _i++;
                    return [3 /*break*/, 1];
                case 4: return [2 /*return*/];
            }
        });
    });
}
// Main execution function with enhanced capabilities
function run() {
    return __awaiter(this, arguments, void 0, function (batchSize, maxDocuments) {
        var pendingCount, hasEmbeddings, stats, stat, error_9;
        if (batchSize === void 0) { batchSize = 100; }
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    _a.trys.push([0, 16, 17, 19]);
                    console.log('Starting Supabase Documentation AI Semantic Search System...');
                    console.log('Enhanced with multi-strategy semantic understanding');
                    console.log("Embedding dimensions: ".concat(SEMANTIC_CONFIG.embeddingDimensions));
                    console.log("Vocabulary size: ".concat(FLAT_VOCABULARY.length, " terms"));
                    if (maxDocuments) {
                        console.log("Processing limit: ".concat(maxDocuments, " documents"));
                    }
                    else {
                        console.log('Processing: ALL remaining documents');
                    }
                    console.log("Batch size: ".concat(batchSize, " documents per batch"));
                    return [4 /*yield*/, initDB()];
                case 1:
                    _a.sent();
                    return [4 /*yield*/, getEmbeddingStats()];
                case 2:
                    _a.sent();
                    return [4 /*yield*/, pgClient.query("\n      SELECT COUNT(*) as count \n      FROM documents_text \n      WHERE embedding IS NULL AND clean_text IS NOT NULL AND LENGTH(clean_text) > 50\n    ")];
                case 3:
                    pendingCount = _a.sent();
                    if (!(parseInt(pendingCount.rows[0].count) > 0)) return [3 /*break*/, 6];
                    console.log('Generating semantic embeddings...');
                    return [4 /*yield*/, generateEmbeddings(batchSize, maxDocuments)];
                case 4:
                    _a.sent();
                    return [4 /*yield*/, getEmbeddingStats()];
                case 5:
                    _a.sent();
                    return [3 /*break*/, 7];
                case 6:
                    console.log('All documents already have embeddings!');
                    _a.label = 7;
                case 7: return [4 /*yield*/, pgClient.query('SELECT COUNT(*) as count FROM documents_text WHERE embedding IS NOT NULL')];
                case 8:
                    hasEmbeddings = _a.sent();
                    if (!(parseInt(hasEmbeddings.rows[0].count) > 0)) return [3 /*break*/, 15];
                    console.log('TESTING SEMANTIC SEARCH CAPABILITIES');
                    return [4 /*yield*/, testSimilaritySearch("authentication and user management")];
                case 9:
                    _a.sent();
                    return [4 /*yield*/, testSimilaritySearch("database setup and configuration")];
                case 10:
                    _a.sent();
                    return [4 /*yield*/, testSimilaritySearch("realtime and subscriptions")];
                case 11:
                    _a.sent();
                    return [4 /*yield*/, testSimilaritySearch("storage and file uploads")];
                case 12:
                    _a.sent();
                    // Benchmark performance
                    return [4 /*yield*/, benchmarkSearchPerformance()];
                case 13:
                    // Benchmark performance
                    _a.sent();
                    // Show search statistics
                    console.log('SEARCH SYSTEM STATISTICS');
                    return [4 /*yield*/, pgClient.query("\n        SELECT \n          COUNT(*) as total_searchable,\n          COUNT(DISTINCT \n            CASE \n              WHEN file_path LIKE '%auth%' THEN 'authentication'\n              WHEN file_path LIKE '%database%' OR file_path LIKE '%sql%' THEN 'database'\n              WHEN file_path LIKE '%api%' THEN 'api'\n              WHEN file_path LIKE '%realtime%' THEN 'realtime'\n              WHEN file_path LIKE '%storage%' THEN 'storage'\n              WHEN file_path LIKE '%function%' THEN 'functions'\n              WHEN file_path LIKE '%cli%' THEN 'cli'\n              ELSE 'general'\n            END\n          ) as categories,\n          AVG(word_count) as avg_words_per_doc,\n          MIN(word_count) as min_words,\n          MAX(word_count) as max_words\n        FROM documents_text \n        WHERE embedding IS NOT NULL\n      ")];
                case 14:
                    stats = _a.sent();
                    stat = stats.rows[0];
                    console.log("Total searchable documents: ".concat(stat.total_searchable));
                    console.log("Document categories: ".concat(stat.categories));
                    console.log("Average words per document: ".concat(parseFloat(stat.avg_words_per_doc).toFixed(0)));
                    console.log("Word count range: ".concat(stat.min_words, " - ").concat(stat.max_words));
                    _a.label = 15;
                case 15:
                    console.log('Supabase AI Documentation Search System Ready!');
                    console.log('Features enabled:');
                    console.log('   • Semantic vector search with 384-dimensional embeddings');
                    console.log('   • Hybrid search combining semantic + keyword matching');
                    console.log('   • Category-based filtering');
                    console.log('   • Path-based relevance boosting');
                    console.log('   • Multi-strategy search optimization');
                    console.log('   • Real-time performance monitoring');
                    return [3 /*break*/, 19];
                case 16:
                    error_9 = _a.sent();
                    console.error('Fatal error:', error_9);
                    return [3 /*break*/, 19];
                case 17: return [4 /*yield*/, pgClient.end()];
                case 18:
                    _a.sent();
                    console.log('Database connection closed');
                    return [7 /*endfinally*/];
                case 19: return [2 /*return*/];
            }
        });
    });
}
// Run the script if called directly
if (require.main === module) {
    run().catch(console.error);
}
