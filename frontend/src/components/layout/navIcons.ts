import { FolderOpen, Library, Plus, Search, type LucideIcon } from 'lucide-react';
import type { MainNavKey } from '@/lib/nav';

/** Icons for the main sections, shared by the sidebar and the mobile tab bar. */
export const NAV_ICONS: Record<MainNavKey, LucideIcon> = {
  save: Plus,
  library: Library,
  search: Search,
  collections: FolderOpen,
};
