/**
 * API for the Lighthouse CI run (.github/workflows/ci.yml → frontend/lighthouserc.*.json).
 * Starts a throwaway in-memory MongoDB, seeds one public collection at /c/lighthouse-demo
 * from the built-in sample items (no images, no network), then starts the real API on
 * port 4000 in test mode with every external service off.
 *
 *   node node_modules/tsx/dist/cli.mjs scripts/lhci-server.ts
 */
import { MongoMemoryServer } from 'mongodb-memory-server';

export const LHCI_SLUG = 'lighthouse-demo';

async function main() {
  console.log('[lhci] starting in-memory MongoDB…');
  const mongo = await MongoMemoryServer.create();
  // Set before anything imports src/config/env (dotenv never overrides existing variables,
  // so these blanks also keep any local backend/.env secrets out of the run).
  Object.assign(process.env, {
    NODE_ENV: 'test',
    PORT: process.env.LHCI_API_PORT ?? '4000',
    LOG_LEVEL: 'warn',
    MONGODB_URI: mongo.getUri('keepwise_lhci'),
    JWT_ACCESS_SECRET: 'lhci-access-secret-lhci-access-secret-00001',
    JWT_REFRESH_SECRET: 'lhci-refresh-secret-lhci-refresh-secret-002',
    CLIENT_URL: 'http://localhost:4173',
    SERVER_URL: 'http://localhost:4173',
    CORS_ORIGINS: '',
    COOKIE_SECURE: 'false',
    KEEP_ALIVE: 'false',
    QUEUE_DRIVER: 'inline',
    REDIS_URL: '',
    RUN_WORKER_IN_PROCESS: 'false',
    SCHEDULER_ENABLED: 'false',
    SCRAPER_BROWSER: 'off',
    AI_PROVIDER: 'none',
    ANTHROPIC_API_KEY: '',
    GEMINI_API_KEY: '',
    EMBEDDINGS_PROVIDER: 'none',
    VECTOR_SEARCH: 'memory',
    STORAGE_DRIVER: 'local',
    CLOUDINARY_CLOUD_NAME: '',
    GOOGLE_CLIENT_ID: '',
    SMTP_HOST: '',
    SENTRY_DSN: '',
  });

  const mongoose = (await import('mongoose')).default;
  const { UserModel } = await import('../src/modules/users/user.model.js');
  const { CollectionModel } = await import('../src/modules/collections/collection.model.js');
  const { ItemModel } = await import('../src/modules/items/item.model.js');
  const { SEED_ITEMS, seedItemFields } = await import('../src/modules/onboarding/samples.js');

  console.log('[lhci] seeding the demo collection…');
  await mongoose.connect(process.env.MONGODB_URI!);
  const user = await UserModel.create({ name: 'Ada Reader', email: 'lighthouse@example.com' });
  const collection = await CollectionModel.create({
    name: 'Reading list',
    description: 'Articles and notes worth keeping — a demo collection for Lighthouse.',
    emoji: '📚',
    ownerId: user._id,
    members: [{ userId: user._id, role: 'owner' }],
    isPublic: true,
    slug: LHCI_SLUG,
  });
  const items = SEED_ITEMS.filter((s) => s.type !== 'youtube').slice(0, 8);
  await ItemModel.insertMany(items.map((s) => ({ ...seedItemFields(s), userId: user._id, collectionId: collection._id })));
  await mongoose.disconnect();

  await import('../src/server.js'); // tsx maps .js → .ts
  console.log(`Lighthouse API ready: public collection /c/${LHCI_SLUG} (${items.length} items)`);

  const stop = () => void mongo.stop().finally(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
