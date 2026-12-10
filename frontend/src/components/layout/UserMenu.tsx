import { Link } from 'react-router';
import { LogOut } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { Menu, menuItemClass } from '@/components/ui/Menu';
import { useLogout, useMe } from '@/features/auth/hooks';
import { moreMenu } from '@/lib/nav';
import { MORE_ICONS as ICONS } from './navIcons';

/** Account and "More" menu: everything outside the main sections lives here. */
export function UserMenu() {
  const { data: user } = useMe();
  const logout = useLogout();

  if (!user) return null;

  return (
    <Menu
      label={`Account and more for ${user.name}`}
      menuLabel="Account and more"
      buttonClassName="rounded-full p-1 transition-colors hover:bg-sunken pointer-coarse:p-1.5"
      button={<Avatar name={user.name} src={user.avatarUrl} />}
    >
      {(close) => (
        <>
          <div className="px-3 py-2">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-ink-muted">{user.email}</p>
          </div>
          <div className="my-1 h-px bg-line" />
          {moreMenu(user.role).map(({ key, label, to }) => {
            const Icon = ICONS[key];
            return (
              <Link key={key} to={to} role="menuitem" className={menuItemClass} onClick={close}>
                <Icon className="size-4 text-ink-muted" aria-hidden="true" /> {label}
              </Link>
            );
          })}
          <div className="my-1 h-px bg-line" />
          <button type="button" role="menuitem" className={menuItemClass} onClick={() => logout.mutate()}>
            <LogOut className="size-4 text-ink-muted" aria-hidden="true" /> Sign out
          </button>
        </>
      )}
    </Menu>
  );
}
