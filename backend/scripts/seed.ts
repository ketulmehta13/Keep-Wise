/**
 * Seeds a demo account with collections and items.
 *   npm run seed            (uses MONGODB_URI from .env)
 * Only the demo user's own data is replaced. Refuses to run in production without --force.
 */
import mongoose from 'mongoose';
import { env } from '../src/config/env';
import { connectDb } from '../src/config/db';
import { UserModel } from '../src/modules/users/user.model';
import { CollectionModel } from '../src/modules/collections/collection.model';
import { ItemModel } from '../src/modules/items/item.model';
import { TagModel } from '../src/modules/tags/tag.model';
import { SessionModel } from '../src/modules/auth/session.model';
import { hashPassword } from '../src/modules/auth/auth.service';
import { normalizeUrl } from '../src/utils/url';
import { SEED_ITEMS, seedItemFields } from '../src/modules/onboarding/samples';

const DEMO_EMAIL = 'demo@keepwise.app';
const DEMO_PASSWORD = 'demo12345';

async function main() {
  if (env.isProd && !process.argv.includes('--force')) {
    console.error('Refusing to seed a production database. Pass --force if you really mean it.');
    process.exit(1);
  }
  await connectDb();

  const existing = await UserModel.findOne({ email: DEMO_EMAIL });
  if (existing) {
    const owned = await CollectionModel.find({ ownerId: existing._id }, { _id: 1 });
    await Promise.all([
      ItemModel.deleteMany({ userId: existing._id }),
      CollectionModel.deleteMany({ _id: { $in: owned.map((c) => c._id) } }),
      TagModel.deleteMany({ userId: existing._id }),
      SessionModel.deleteMany({ userId: existing._id }),
      existing.deleteOne(),
    ]);
  }

  const user = await UserModel.create({
    name: 'Demo Reader',
    email: DEMO_EMAIL,
    passwordHash: await hashPassword(DEMO_PASSWORD),
    emailVerified: true,
  });
  const owner = [{ userId: user._id, role: 'owner' as const }];

  const [dev, reading, recipes, money] = await CollectionModel.create([
    { name: 'Dev', emoji: '💻', color: '#2563eb', ownerId: user._id, members: owner, description: 'Code, tools and engineering reads' },
    { name: 'Reading list', emoji: '📚', color: '#c2410c', ownerId: user._id, members: owner },
    { name: 'Recipes', emoji: '🍳', color: '#16a34a', ownerId: user._id, members: owner },
    { name: 'Money', emoji: '💰', color: '#ca8a04', ownerId: user._id, members: owner },
  ]);

  const collections = { dev: dev!._id, reading: reading!._id, recipes: recipes!._id, money: money!._id };
  const seeds = SEED_ITEMS;

  await ItemModel.insertMany(
    seeds.map((s) => ({
      ...seedItemFields(s),
      userId: user._id,
      collectionId: s.collection ? collections[s.collection] : null,
      normalizedUrl: s.url ? normalizeUrl(s.url) : undefined,
    })),
  );

  const tagNames = [...new Set(seeds.flatMap((s) => s.tags))];
  await TagModel.insertMany(tagNames.map((name) => ({ userId: user._id, name })));

  console.log(`Seeded ${seeds.length} items in 4 collections.`);
  console.log(`Sign in with ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  console.log('Tip: run "npm run reembed" so search-by-meaning covers the demo items.');
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
