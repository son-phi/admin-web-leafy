import { NavLink, Outlet } from 'react-router-dom';
import { Button, Stack } from '@mui/material';
import { authService } from '../controllers';
import { useSession } from './SessionContext';

/** Đúng 4 mục chức năng theo ADMIN_SPEC mục 8 – F0. */
const NAV = [
  { to: '/iot', label: 'Quản lý thiết bị IoT' },
  { to: '/statistics', label: 'Thống kê' },
  { to: '/accounts', label: 'Quản lý tài khoản' },
  { to: '/species', label: 'Quản lý loài cây' },
  { to: '/diseases', label: 'Quản lý bệnh cây' },
];

export function AdminLayout() {
  const { session } = useSession();
  return (
    <div className="shell">
      <aside>
        <div className="brand">❧ Leafy<span>KHÔNG GIAN QUẢN TRỊ</span></div>
        <nav>
          {NAV.map((item) => <NavLink key={item.to} to={item.to}>{item.label}</NavLink>)}
        </nav>
        <div className="sidebar-note">Chăm chút dữ liệu.<br />Nuôi dưỡng trải nghiệm.</div>
      </aside>
      <div className="workspace">
        <header>
          <span>Leafy / Quản trị</span>
          <Stack direction="row" spacing={2} alignItems="center">
            <span className="account" title={session?.email}>{session?.displayName}</span>
            <Button onClick={() => void authService.logout()}>Đăng xuất</Button>
          </Stack>
        </header>
        <main>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
