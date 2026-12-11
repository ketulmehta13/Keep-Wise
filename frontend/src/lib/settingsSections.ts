// Settings sections, shown as a list on the left and one at a time on the right.
// Pure, so Node's test runner can import it.

export const SETTINGS_SECTIONS = [
  { id: 'profile', group: 'account', label: 'Profile', description: 'How you appear to people you share collections with.' },
  { id: 'appearance', group: 'preferences', label: 'Appearance', description: 'Paper by day, ink by night.' },
  { id: 'ai', group: 'preferences', label: 'AI', description: 'What happens to your saves after they’re processed.' },
  { id: 'digest', group: 'preferences', label: 'Weekly digest', description: 'A short email on your chosen day: new saves, forgotten gems and broken links.' },
  { id: 'app', group: 'saving', label: 'Install app', description: 'Install KeepWise for one-tap saving from your phone’s Share menu.' },
  { id: 'browser', group: 'saving', label: 'Save from your browser', description: 'Save any page in one click, without copying links.' },
  { id: 'offline', group: 'library', label: 'Offline reading', description: 'Your newest unread articles, ready on a flight or underground.' },
  { id: 'import', group: 'saving', label: 'Import & export', description: 'Bring in bookmarks and saves from other apps, or download everything.' },
  { id: 'sharing', group: 'library', label: 'Sharing', description: 'Collections you’ve shared with people or published as a public page.' },
  { id: 'privacy', group: 'account', label: 'Privacy', description: 'Who has touched your account, and how to leave with everything.' },
  { id: 'security', group: 'account', label: 'Security', description: 'Change your password or sign out everywhere.' },
] as const;

/** Headings that group the list on the left, in order. */
export const SETTINGS_GROUPS = [
  { id: 'account', label: 'Account' },
  { id: 'preferences', label: 'Preferences' },
  { id: 'saving', label: 'Saving' },
  { id: 'library', label: 'Library' },
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id'];

/** Old links that now land inside another section. */
const ALIASES: Record<string, SettingsSectionId> = { export: 'import' };

export type SettingsGroupId = (typeof SETTINGS_GROUPS)[number]['id'];

/**
 * What a URL hash opens: a tab (#account, #saving…) or a section inside one (#privacy opens
 * Account and scrolls to Privacy). Anything else opens the first tab.
 */
export function tabFor(hash: string, available: readonly SettingsSectionId[]): { tab: SettingsGroupId; section: SettingsSectionId | null } {
  const groups = groupedSections(available);
  const raw = decodeURIComponent(hash.replace(/^#/, '')).toLowerCase();
  const group = groups.find((g) => g.id === raw);
  if (group) return { tab: group.id, section: null };
  const id = (ALIASES[raw] ?? raw) as SettingsSectionId;
  const owner = groups.find((g) => g.ids.includes(id));
  if (owner) return { tab: owner.id, section: id };
  return { tab: groups[0]!.id, section: null };
}

/** Sections to list: AI only when AI is turned on for this server. */
export const availableSections = (aiEnabled: boolean): SettingsSectionId[] =>
  SETTINGS_SECTIONS.map((s) => s.id).filter((id) => id !== 'ai' || aiEnabled);

/** The available sections under their headings, in the order shown (empty groups dropped). */
export function groupedSections(available: readonly SettingsSectionId[]) {
  return SETTINGS_GROUPS.map((g) => ({
    ...g,
    ids: SETTINGS_SECTIONS.filter((s) => s.group === g.id && available.includes(s.id)).map((s) => s.id),
  })).filter((g) => g.ids.length > 0);
}
