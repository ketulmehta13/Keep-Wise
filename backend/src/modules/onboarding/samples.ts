/**
 * Demo content shared by `npm run seed` (the full demo account) and the in-app
 * "Add 3 sample items" onboarding action (SAMPLE_KEYS). Everything here is
 * pre-summarised and pre-tagged, so using it never costs an AI call.
 */
export type SeedCollectionKey = 'dev' | 'reading' | 'recipes' | 'money';

export interface SeedItem {
  key: string;
  type: 'link' | 'note' | 'youtube';
  title: string;
  url?: string;
  content?: string;
  summary?: string;
  tags: string[];
  category?: string;
  collection?: SeedCollectionKey;
  age: number;
  read?: boolean;
  fav?: boolean;
  youtubeId?: string;
  minutes?: number;
}

export const SEED_ITEMS: SeedItem[] = [
  {
    key: 'react-rerenders',
    type: 'link',
    title: 'Optimizing React re-renders without the guesswork',
    url: 'https://example.com/react-rerenders',
    summary: 'Walks through profiling React apps, finding wasted renders and fixing them with memoisation, stable callbacks and state colocation.',
    tags: ['react', 'performance', 'frontend'],
    category: 'Technology',
    collection: 'dev',
    age: 6,
    minutes: 9,
  },
  {
    key: 'mongodb-indexes',
    type: 'link',
    title: 'A practical guide to MongoDB indexes',
    url: 'https://example.com/mongodb-indexes',
    summary: 'Explains compound index ordering (equality, sort, range), covered queries and how to read explain() output.',
    tags: ['mongodb', 'databases', 'backend'],
    category: 'Technology',
    collection: 'dev',
    age: 12,
    read: true,
    minutes: 14,
  },
  {
    key: 'calm-interfaces',
    type: 'youtube',
    title: 'Designing calm interfaces',
    url: 'https://www.youtube.com/watch?v=aircAruvnKk',
    youtubeId: 'aircAruvnKk',
    summary: 'A talk on reducing visual noise: hierarchy, restraint with colour and giving content room to breathe.',
    tags: ['design', 'ux'],
    category: 'Design',
    collection: 'reading',
    age: 3,
    fav: true,
  },
  {
    key: 'slow-reading',
    type: 'link',
    title: 'The case for slow reading',
    url: 'https://example.com/slow-reading',
    summary: 'Argues that deliberate, unhurried reading builds deeper understanding and memory than skimming.',
    tags: ['reading', 'learning'],
    category: 'Culture',
    collection: 'reading',
    age: 40,
    minutes: 7,
  },
  {
    key: 'spaced-repetition',
    type: 'link',
    title: 'Spaced repetition, explained',
    url: 'https://example.com/spaced-repetition',
    summary: 'How reviewing information at increasing intervals fights the forgetting curve, with practical schedules.',
    content:
      'We forget most of what we read within days unless we revisit it. Spaced repetition schedules each review just before you would forget: ' +
      'after one day, then three, then a week, then a month. Each successful recall makes the memory last longer, so the gaps keep growing. ' +
      'Short active recall (asking yourself a question) works far better than re-reading. A simple routine: turn key ideas into questions, ' +
      'review the ones that are due each morning for ten minutes, and push an item further out every time you answer it correctly.',
    tags: ['learning', 'memory'],
    category: 'Education',
    collection: 'reading',
    age: 28,
    minutes: 11,
  },
  {
    key: 'dal',
    type: 'note',
    title: 'Weeknight dal',
    content: 'Weeknight dal\n\n- 1 cup red lentils, rinsed\n- 1 onion, 3 garlic cloves, thumb of ginger\n- 1 tsp each cumin, turmeric, garam masala\n- 1 tin tomatoes, 3 cups water\n\nSimmer 25 min. Finish with lemon and coriander.',
    tags: ['dinner', 'vegetarian'],
    category: 'Food',
    collection: 'recipes',
    age: 9,
    fav: true,
  },
  {
    key: 'focaccia',
    type: 'link',
    title: 'No-knead focaccia',
    url: 'https://example.com/focaccia',
    summary: 'An overnight, high-hydration focaccia that needs no kneading — just time, olive oil and a hot oven.',
    tags: ['baking', 'bread'],
    category: 'Food',
    collection: 'recipes',
    age: 18,
    read: true,
    minutes: 5,
  },
  {
    key: 'index-funds',
    type: 'link',
    title: 'Index funds vs. picking stocks',
    url: 'https://example.com/index-funds',
    summary: 'Compares long-run returns, fees and risk of passive index investing against active stock picking.',
    tags: ['investing', 'personal-finance'],
    category: 'Finance',
    collection: 'money',
    age: 21,
    minutes: 10,
  },
  {
    key: 'budget-rules',
    type: 'note',
    title: 'Budget rules of thumb',
    content:
      'Budget rules of thumb\n\n50/30/20 — needs / wants / savings.\nEmergency fund: 3–6 months of expenses.\nAutomate savings on payday.\n' +
      'Review subscriptions every quarter and cancel what you have not used.',
    summary: 'Quick budgeting rules: split income 50/30/20, keep 3–6 months of expenses as an emergency fund, automate savings and prune subscriptions.',
    tags: ['personal-finance', 'budgeting'],
    category: 'Finance',
    collection: 'money',
    age: 2,
  },
  {
    key: 'commit-messages',
    type: 'link',
    title: 'Writing good commit messages',
    url: 'https://example.com/commit-messages',
    summary: 'A short style guide: imperative subject under 50 characters, blank line, then explain what and why.',
    tags: ['git', 'writing'],
    category: 'Technology',
    collection: 'dev',
    age: 1,
    minutes: 4,
  },
  {
    key: 'side-project',
    type: 'note',
    title: 'Ideas for the side project',
    content: 'Ideas for the side project\n\n- Weekly digest email of saved links\n- Browser extension with highlight capture\n- "Ask my library" chat with citations',
    tags: ['ideas'],
    age: 0,
  },
  {
    key: 'smart-notes',
    type: 'link',
    title: 'How to take smart notes',
    url: 'https://example.com/smart-notes',
    summary: 'Introduces the Zettelkasten method: atomic notes, linking ideas and writing in your own words.',
    content:
      'The Zettelkasten (slip-box) method keeps one idea per note, written in your own words rather than copied. ' +
      'Every new note links to related notes, so ideas build on each other over time instead of sitting in separate folders. ' +
      'Reading becomes active: you write down what you understood, connect it to what you already know, and come back to the links when writing.',
    tags: ['notes', 'learning', 'productivity'],
    category: 'Productivity',
    age: 33,
    minutes: 12,
  },
  {
    key: 'generics',
    type: 'youtube',
    title: 'TypeScript generics in 10 minutes',
    url: 'https://www.youtube.com/watch?v=EcCTIExsqmI',
    youtubeId: 'EcCTIExsqmI',
    summary: 'A quick tour of generic functions, constraints and inference with practical examples.',
    tags: ['typescript', 'frontend'],
    category: 'Technology',
    collection: 'dev',
    age: 15,
  },
  {
    key: 'weekly-review',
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

/** The three items "Add 3 sample items" creates: varied enough to try search by meaning and Ask. */
export const SAMPLE_KEYS = ['spaced-repetition', 'smart-notes', 'budget-rules'] as const;

const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000);

/** Item document fields for a seed (owner, collection and normalised URL are added by the caller). */
export function seedItemFields(s: SeedItem) {
  return {
    type: s.type,
    url: s.url,
    title: s.title,
    content: s.content ?? s.summary ?? '',
    summary: s.summary,
    tags: s.tags,
    category: s.category,
    status: 'ready' as const,
    isRead: Boolean(s.read),
    readAt: s.read ? daysAgo(Math.max(0, s.age - 1)) : undefined,
    isFavourite: Boolean(s.fav),
    source: 'seed' as const,
    meta: {
      siteName: s.youtubeId ? 'YouTube' : s.url ? 'example.com' : undefined,
      readingTimeMin: s.minutes,
      ...(s.youtubeId
        ? { coverImage: `https://i.ytimg.com/vi/${s.youtubeId}/hqdefault.jpg`, youtube: { videoId: s.youtubeId } }
        : {}),
    },
    createdAt: daysAgo(s.age),
    updatedAt: daysAgo(s.age),
  };
}
