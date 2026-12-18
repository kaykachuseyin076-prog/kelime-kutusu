import { NavLink, useLocation } from 'react-router-dom';
import { Icon } from './Icon';

/** Alt gezinme çubuğu yalnızca ana sekmelerde görünür. */
export const NAV_ROUTES = ['/', '/decks', '/stats', '/settings'];

export function BottomNav() {
  const { pathname } = useLocation();
  if (!NAV_ROUTES.includes(pathname) && !pathname.startsWith('/folder/')) return null;
  return (
    <nav className="bottom-nav">
      <NavLink to="/" end><Icon name="home" />Bugün</NavLink>
      <NavLink to="/decks"><Icon name="decks" />Setler</NavLink>
      <NavLink to="/stats"><Icon name="stats" />İstatistik</NavLink>
      <NavLink to="/settings"><Icon name="settings" />Ayarlar</NavLink>
    </nav>
  );
}
