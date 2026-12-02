import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import type { Express } from 'express';

let mongo: MongoMemoryServer | undefined;

export async function startDb(): Promise<void> {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await mongoose.connection.syncIndexes();
}

export async function stopDb(): Promise<void> {
  await mongoose.disconnect();
  await mongo?.stop();
}

export async function clearDb(): Promise<void> {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

/** A supertest agent keeps cookies between requests, like a browser. */
export function browser(app: Express) {
  return request.agent(app).set('X-Requested-With', 'KeepWise');
}

let userSeq = 0;

/** Registers a fresh user and returns a cookie-carrying agent plus the user's id. */
export async function signUp(app: Express, name = 'Test User') {
  const agent = browser(app);
  userSeq += 1;
  const res = await agent
    .post('/api/auth/register')
    .send({ name, email: `user${userSeq}-${Date.now()}@example.com`, password: 'password123' })
    .expect(201);
  return { agent, userId: res.body.user.id as string };
}

export function getCookie(res: request.Response, name: string): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  return raw?.find((c) => c.startsWith(`${name}=`));
}
