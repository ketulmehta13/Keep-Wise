// Test-only configuration; values are dummies, not real secrets.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_URI ?? 'mongodb://placeholder-overridden-by-memory-server';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-test-access-secret-0001';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-test-refresh-secret-0002';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.STORAGE_DRIVER = 'local';
// eslint-disable-next-line @typescript-eslint/no-require-imports
process.env.UPLOAD_DIR = require('node:path').join(require('node:os').tmpdir(), `keepwise-test-uploads-${process.pid}`);
