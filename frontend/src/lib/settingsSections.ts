// Settings sections, shown as a list on the left and one at a time on the right.
// Pure, so Node's test runner can import it.

export const SETTINGS_SECTIONS = [
  { id: 'profile', label: 'Profile', description: 'How you appear to people you share collections with.' },
  { id: 'appearance', label: 'Appearance', description: 'Paper by day, ink by night.' },
  { id: 'ai', label: 'AI', description: 'What happens to your saves after they’re processed.' },
  { id: 'digest', label: 'Weekly digest', description: 'A short email on your chosen day: new saves, forgotten gems and broken links.' },
  { id: 'app', label: 'Install app', description: 'Install KeepWise for one-tap saving from your phone’s Share menu.' },
  { id: 'browser', label: 'Save from your browser', description: 'Save any page in one click, without copying links.' },
  { id: 'offline', label: 'Offline reading', description: 'Your newest unread articles, ready on a flight or underground.' },
  { id: 'import', label: 'Import & export', description: 'Bring in bookmarks and saves from other apps, or download everything.' },
  { id: 'sharing', label: 'Sharing', description: 'Collections you’ve shared with people or published as a public page.' },
  { id: 'privacy', label: 'Privacy', description: 'Who has touched your account, and how to leave with everything.' },
  { id: 'security', label: 'Security', description: 'Change your password or sign out everywhere.' },
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id'];

/** Old links that now land inside another section. */
const ALIASES: Record<string, SettingsSectionId> = { export: 'import' };

/** The section a URL hash (#import, #privacy…) opens; Profile when it names nothing available. */
export function currentSection(hash: string, available: readonly SettingsSectionId[]): SettingsSectionId {
  const raw = decodeURIComponent(hash.replace(/^#/, '')).toLowerCase();
  const id = (ALIASES[raw] ?? raw) as SettingsSectionId;
  return available.includes(id) ? id : 'profile';
}

/** Sections to list: AI only when AI is turned on for this server. */
export const availableSections = (aiEnabled: boolean): SettingsSectionId[] =>
  SETTINGS_SECTIONS.map((s) => s.id).filter((id) => id !== 'ai' || aiEnabled);
