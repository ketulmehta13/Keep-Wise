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

const DEMO_EMAIL = 'demo@keepwise.app';
const DEMO_PASSWORD = 'demo12345';

const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000);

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

  type Seed = {
    type: 'link' | 'note' | 'youtube';
    title: string;
    url?: string;
    content?: string;
    summary?: string;
    tags: string[];
    category?: string;
    collection?: mongoose.Types.ObjectId;
    age: number;
    read?: boolean;
    fav?: boolean;
    youtubeId?: string;
    minutes?: number;
  };

  const seeds: Seed[] = [
    {
      type: 'link',
      title: 'Optimizing React re-renders without the guesswork',
      url: 'https://example.com/react-rerenders',
      summary: 'Walks through profiling React apps, finding wasted renders and fixing them with memoisation, stable callbacks and state colocation.',
      tags: ['react', 'performance', 'frontend'],
      category: 'Technology',
      collection: dev!._id,
      age: 6,
      minutes: 9,
    },
    {
      type: 'link',
      title: 'A practical guide to MongoDB indexes',
      url: 'https://example.com/mongodb-indexes',
      summary: 'Explains compound index ordering (equality, sort, range), covered queries and how to read explain() output.',
      tags: ['mongodb', 'databases', 'backend'],
      category: 'Technology',
      collection: dev!._id,
      age: 12,
      read: true,
      minutes: 14,
    },
    {
      type: 'youtube',
      title: 'Designing calm interfaces',
      url: 'https://www.youtube.com/watch?v=aircAruvnKk',
      youtubeId: 'aircAruvnKk',
      summary: 'A talk on reducing visual noise: hierarchy, restraint with colour and giving content room to breathe.',
      tags: ['design', 'ux'],
      category: 'Design',
      collection: reading!._id,
      age: 3,
      fav: true,
    },
    {
      type: 'link',
      title: 'The case for slow reading',
      url: 'https://example.com/slow-reading',
      summary: 'Argues that deliberate, unhurried reading builds deeper understanding and memory than skimming.',
      tags: ['reading', 'learning'],
      category: 'Culture',
      collection: reading!._id,
      age: 40,
      minutes: 7,
    },
    {
      type: 'link',
      title: 'Spaced repetition, explained',
      url: 'https://example.com/spaced-repetition',
      summary: 'How reviewing information at increasing intervals fights the forgetting curve, with practical schedules.',
      tags: ['learning', 'memory'],
      category: 'Education',
      collection: reading!._id,
      age: 28,
      minutes: 11,
    },
    {
      type: 'note',
      title: 'Weeknight dal',
      content: 'Weeknight dal\n\n- 1 cup red lentils, rinsed\n- 1 onion, 3 garlic cloves, thumb of ginger\n- 1 tsp each cumin, turmeric, garam masala\n- 1 tin tomatoes, 3 cups water\n\nSimmer 25 min. Finish with lemon and coriander.',
      tags: ['dinner', 'vegetarian'],
      category: 'Food',
      collection: recipes!._id,
      age: 9,
      fav: true,
    },
    {
      type: 'link',
      title: 'No-knead focaccia',
      url: 'https://example.com/focaccia',
      summary: 'An overnight, high-hydration focaccia that needs no kneading — just time, olive oil and a hot oven.',
      tags: ['baking', 'bread'],
      category: 'Food',
      collection: recipes!._id,
      age: 18,
      read: true,
      minutes: 5,
    },
    {
      type: 'link',
      title: 'Index funds vs. picking stocks',
      url: 'https://example.com/index-funds',
      summary: 'Compares long-run returns, fees and risk of passive index investing against active stock picking.',
      tags: ['investing', 'personal-finance'],
      category: 'Finance',
      collection: money!._id,
      age: 21,
      minutes: 10,
    },
    {
      type: 'note',
      title: 'Budget rules of thumb',
      content: 'Budget rules of thumb\n\n50/30/20 — needs / wants / savings.\nEmergency fund: 3–6 months of expenses.\nAutomate savings on payday.',
      tags: ['personal-finance', 'budgeting'],
      category: 'Finance',
      collection: money!._id,
      age: 2,
    },
    {
      type: 'link',
      title: 'Writing good commit messages',
      url: 'https://example.com/commit-messages',
      summary: 'A short style guide: imperative subject under 50 characters, blank line, then explain what and why.',
      tags: ['git', 'writing'],
      category: 'Technology',
      collection: dev!._id,
      age: 1,
      minutes: 4,
    },
    {
      type: 'note',
      title: 'Ideas for the side project',
      content: 'Ideas for the side project\n\n- Weekly digest email of saved links\n- Browser extension with highlight capture\n- "Ask my library" chat with citations',
      tags: ['ideas'],
      age: 0,
    },
    {
      type: 'link',
      title: 'How to take smart notes',
      url: 'https://example.com/smart-notes',
      summary: 'Introduces the Zettelkasten method: atomic notes, linking ideas and writing in your own words.',
      tags: ['notes', 'learning', 'productivity'],
      category: 'Productivity',
      age: 33,
      minutes: 12,
    },
    {
      type: 'youtube',
      title: 'TypeScript generics in 10 minutes',
      url: 'https://www.youtube.com/watch?v=EcCTIExsqmI',
      youtubeId: 'EcCTIExsqmI',
      summary: 'A quick tour of generic functions, constraints and inference with practical examples.',
      tags: ['typescript', 'frontend'],
      category: 'Technology',
      collection: dev!._id,
      age: 15,
    },
    {
      type: 'link',
      title: 'Designing a weekly review habit',
      url: 'https://example.com/weekly-review',
      summary: 'A 30-minute weekly ritual to clear inboxes, review goals and plan the week ahead.',
      tags: ['productivity', 'habits'],
      category: 'Productivity',
      age: 50,
      read: true,
      minutes: 6,
    },
  ];

  await ItemModel.insertMany(
    seeds.map((s) => ({
      userId: user._id,
      collectionId: s.collection ?? null,
      type: s.type,
      url: s.url,
      normalizedUrl: s.url ? normalizeUrl(s.url) : undefined,
      title: s.title,
      content: s.content ?? s.summary ?? '',
      summary: s.summary,
      tags: s.tags,
      category: s.category,
      status: 'ready',
      isRead: Boolean(s.read),
      readAt: s.read ? daysAgo(Math.max(0, s.age - 1)) : undefined,
      isFavourite: Boolean(s.fav),
      source: 'seed',
      meta: {
        siteName: s.youtubeId ? 'YouTube' : s.url ? 'example.com' : undefined,
        readingTimeMin: s.minutes,
        ...(s.youtubeId
          ? { coverImage: `https://i.ytimg.com/vi/${s.youtubeId}/hqdefault.jpg`, youtube: { videoId: s.youtubeId } }
          : {}),
      },
      createdAt: daysAgo(s.age),
      updatedAt: daysAgo(s.age),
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
