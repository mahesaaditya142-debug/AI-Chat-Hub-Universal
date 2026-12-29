import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Columns2,
  Database,
  Gauge,
  History,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  Swords,
  Trophy,
  User,
  X,
  Zap,
} from 'lucide-react';
import type { AuthUser, ModelNotification } from '../../shared/types';
import { MODEL_NOTIFICATIONS } from '../../shared/modelsCatalog';

export type AppRoute =
  | 'home'
  | 'chat'
  | 'battle'
  | 'compare'
  | 'benchmark'
  | 'leaderboard'
  | 'models'
  | 'history'
  | 'settings'
  | 'auth';

interface SidebarProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  user: AuthUser | null;
  onLogout: () => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

const NAV_ITEMS: Array<{ id: AppRoute; label: string; icon: typeof MessageSquare }> = [
  { id: 'chat', label: 'Direct Chat', icon: MessageSquare },
  { id: 'battle', label: 'Battle Arena', icon: Swords },
  { id: 'compare', label: 'Compare Models', icon: Columns2 },
  { id: 'benchmark', label: 'Benchmark', icon: Gauge },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'models', label: 'Model Library', icon: Database },
  { id: 'history', label: 'History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  route,
  onNavigate,
  user,
  onLogout,
  mobileOpen,
  setMobileOpen,
}: SidebarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications] = useState<ModelNotification[]>(MODEL_NOTIFICATIONS);
  const [lastSeenCount, setLastSeenCount] = useState(0);
  const popoverRef = useRef<HTMLDivElement>(null);

  const unread = Math.max(0, notifications.length - lastSeenCount);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    if (notifOpen) {
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleKey);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [notifOpen]);

  const handleToggleNotif = () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next) setLastSeenCount(notifications.length);
  };

  const navClick = (target: AppRoute) => {
    onNavigate(target);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full w-[240px] flex-col border-r border-slate-200 bg-white">
      <div className="relative flex h-16 items-center justify-between border-b border-slate-100 px-5" ref={popoverRef}>
        <button
          type="button"
          onClick={() => navClick('home')}
          className="flex items-center gap-2 text-left text-[17px] font-bold tracking-tight text-violet-700 hover:text-violet-800 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 rounded-md"
        >
          <Zap className="h-5 w-5 text-violet-600" strokeWidth={2.2} />
          <span>AI Chat Hub</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleToggleNotif}
            aria-label="Notifikasi model"
            aria-expanded={notifOpen}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
          >
            <Bell className="h-[18px] w-[18px]" />
            {unread > 0 && (
              <span className="absolute -top-0.5 -right-0.5 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-violet-600 px-1 text-[10px] font-semibold text-white tabular-nums">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Tutup menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 md:hidden cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {notifOpen && (
          <div
            role="dialog"
            aria-label="Pembaruan dan penghentian model"
            className="fixed left-4 top-16 z-50 w-[340px] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl md:absolute md:left-full md:top-2 md:ml-3 md:w-[360px]"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Pembaruan Model</h2>
                <p className="text-xs text-slate-500 tabular-nums">{notifications.length} catatan versi terbaru</p>
              </div>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                aria-label="Tutup notifikasi"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
              {notifications.map((item) => (
                <div key={item.id} className="px-4 py-3 hover:bg-slate-50 transition-colors">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 line-clamp-1">{item.title}</span>
                    <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                      {item.created_at.slice(5, 10)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <nav aria-label="Navigasi utama" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navClick(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                active
                  ? 'bg-violet-50 text-violet-700'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-violet-600' : 'text-slate-500'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-100 p-3">
        {user ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => navClick('auth')}
              className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-600 text-xs font-semibold text-white">
                {user.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-900">{user.name}</p>
                <p className="truncate text-[11px] text-slate-500">{user.email}</p>
              </div>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Log Out</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => navClick('auth')}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 shadow-xs hover:bg-slate-50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
            >
              <LogIn className="h-4 w-4 text-slate-500" />
              <span>Log In</span>
            </button>
            <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
              <User className="h-3 w-3" />
              <span>Mode Perangkat (Tamu)</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden md:block md:h-screen md:sticky md:top-0 md:z-30 shrink-0">{sidebarContent}</aside>

      {/* Mobile top bar */}
      <div className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 md:hidden sticky top-0 z-30">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Buka menu navigasi"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => navClick('home')}
          className="flex items-center gap-1.5 text-base font-bold text-violet-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Zap className="h-4 w-4 text-violet-600" />
          <span>AI Chat Hub</span>
        </button>
        <button
          type="button"
          onClick={handleToggleNotif}
          aria-label="Notifikasi model"
          className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute right-1.5 top-1.5 inline-flex min-w-[16px] h-4 items-center justify-center rounded-full bg-violet-600 px-1 text-[10px] font-semibold text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <button
            type="button"
            aria-label="Tutup latar menu"
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
