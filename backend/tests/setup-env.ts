// Test-only configuration; values are dummies, not real secrets.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_URI ?? 'mongodb://placeholder-overridden-by-memory-server';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-test-access-secret-0001';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-test-refresh-secret-0002';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.STORAGE_DRIVER = 'local';
// eslint-disable-next-line @typescript-eslint/no-require-imports
process.env.UPLOAD_DIR = require('node:path').join(require('node:os').tmpdir(), `keepwise-test-uploads-${process.pid}`);
// Jobs are queued in memory but not run unless a test starts the worker explicitly,
// so tests never touch the network.
process.env.QUEUE_DRIVER = 'inline';
process.env.RUN_WORKER_IN_PROCESS = 'false';
process.env.SCRAPER_BROWSER = 'off';
// No real AI in tests: Claude off, no embedding model download. ai.test.ts injects fakes.
process.env.AI_PROVIDER = 'none';
process.env.EMBEDDINGS_PROVIDER = 'none';
process.env.VECTOR_SEARCH = 'memory';
