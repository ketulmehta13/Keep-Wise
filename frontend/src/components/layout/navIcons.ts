import { Archive, Brain, FolderOpen, Globe, HardDriveDownload, HardDriveUpload, Library, Plus, Settings, Shield, ShieldCheck, Star, Tags, Trash2, type LucideIcon } from 'lucide-react';
import type { LibraryViewKey, MainNavKey, MoreMenuKey } from '@/lib/nav';

/** Icons for the main sections, shared by the sidebar and the mobile tab bar. */
export const NAV_ICONS: Record<MainNavKey, LucideIcon> = {
  save: Plus,
  library: Library,
  collections: FolderOpen,
};

/** Icons for the account menu and the sidebar's More list and footer. */
export const MORE_ICONS: Record<MoreMenuKey, LucideIcon> = {
  review: Brain,
  offline: HardDriveDownload,
  trash: Trash2,
  import: HardDriveUpload,
  sharing: Globe,
  privacy: ShieldCheck,
  settings: Settings,
  admin: Shield,
};

/** Icons for Favourites, Archive and Tags under Library in the sidebar. */
export const LIBRARY_VIEW_ICONS: Record<LibraryViewKey, LucideIcon> = { favourites: Star, archive: Archive, tags: Tags };
