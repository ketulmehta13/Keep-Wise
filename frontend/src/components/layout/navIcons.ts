import { FolderOpen, Library, MessageCircleQuestion, Plus, Search, type LucideIcon } from 'lucide-react';
import type { MainNavKey } from '@/lib/nav';

/** Icons for the five main sections, shared by the sidebar and the mobile tab bar. */
export const NAV_ICONS: Record<MainNavKey, LucideIcon> = {
  save: Plus,
  library: Library,
  search: Search,
  ask: MessageCircleQuestion,
  collections: FolderOpen,
};
