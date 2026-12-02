/** Fixed category set so filters, insights and rules ("if category is Finance…") stay stable. */
export const CATEGORIES = [
  'Technology',
  'Programming',
  'Design',
  'Science',
  'Health',
  'Finance',
  'Business',
  'Career',
  'Productivity',
  'Education',
  'Food',
  'Travel',
  'Entertainment',
  'News',
  'Politics',
  'Sports',
  'Lifestyle',
  'Culture',
  'Personal',
  'Other',
] as const;

export type Category = (typeof CATEGORIES)[number];
