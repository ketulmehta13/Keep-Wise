import mongoose from 'mongoose';
import { env } from './env';
import { logger } from './logger';

mongoose.set('strictQuery', true);

export async function connectDb(uri: string = env.MONGODB_URI): Promise<typeof mongoose> {
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));

  const conn = await mongoose.connect(uri, {
    autoIndex: !env.isProd, // dev/test build indexes as models load; production calls ensureIndexes()
    serverSelectionTimeoutMS: 10_000,
  });
  logger.info({ db: conn.connection.name }, 'MongoDB connected');
  return conn;
}

/**
 * Builds any index a model declares that the database doesn't have yet (production runs
 * with autoIndex off). Never drops or changes existing indexes, so it's safe on every start.
 * Without this a fresh database has no text index and keyword search fails.
 */
export async function ensureIndexes(): Promise<void> {
  for (const name of mongoose.modelNames()) {
    try {
      await mongoose.model(name).createIndexes();
    } catch (err) {
      logger.error({ err: (err as Error).message, model: name }, 'Could not build indexes');
    }
  }
  logger.info({ models: mongoose.modelNames().length }, 'Indexes checked');
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}
