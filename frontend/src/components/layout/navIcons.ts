import { Brain, FolderOpen, Globe, HardDriveDownload, HardDriveUpload, Library, Plus, Settings, Shield, ShieldCheck, Trash2, type LucideIcon } from 'lucide-react';
import type { MainNavKey, MoreMenuKey } from '@/lib/nav';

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
