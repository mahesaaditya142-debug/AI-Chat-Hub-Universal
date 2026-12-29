/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Sidebar, type AppRoute } from './components/Sidebar';
import { HomePage } from './pages/HomePage';
import { DirectChatPage } from './pages/DirectChatPage';
import { BattleArenaPage } from './pages/BattleArenaPage';
import { CompareModelsPage } from './pages/CompareModelsPage';
import { BenchmarkPage } from './pages/BenchmarkPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { ModelLibraryPage } from './pages/ModelLibraryPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuthPage } from './pages/AuthPage';
import { api, setAuthToken } from './utils/api';
import type { AuthUser, ConversationRecord, UserSettings } from '../shared/types';

const DEFAULT_SETTINGS: UserSettings = {
  defaultModelId: 'openrouter/auto',
  defaultResponseMode: 'fast',
  customInstructions: '',
  streamEnabled: true,
};

function parseRouteFromHash(): AppRoute {
  const hash = window.location.hash.replace(/^#\/?/, '').trim();
  const valid: AppRoute[] = [
    'home',
    'chat',
    'battle',
    'compare',
    'benchmark',
    'leaderboard',
    'models',
    'history',
    'settings',
    'auth',
  ];
  return valid.includes(hash as AppRoute) ? (hash as AppRoute) : 'home';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromHash());
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [selectedModelId, setSelectedModelId] = useState<string | undefined>(undefined);
  const [loadedConversation, setLoadedConversation] = useState<ConversationRecord | null>(null);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);

  const navigate = (next: AppRoute) => {
    setRoute(next);
    window.location.hash = next === 'home' ? '' : `/${next}`;
  };

  useEffect(() => {
    const onHash = () => setRoute(parseRouteFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const refreshContext = async () => {
    try {
      const [me, prefs] = await Promise.all([api.getMe(), api.getSettings()]);
      setUser(me.user);
      setSettings(prefs);
    } catch {
      // keep local defaults if server unreachable momentarily
    }
  };

  useEffect(() => {
    refreshContext();
  }, []);

  const handleSaveSettings = async (patch: Partial<UserSettings>) => {
    const merged = { ...settings, ...patch };
    setSettings(merged);
    try {
      const saved = await api.saveSettings(patch);
      setSettings(saved);
    } catch {
      // ignore
    }
  };

  const handleChatWithModel = (modelId: string) => {
    setLoadedConversation(null);
    setSelectedModelId(modelId);
    navigate('chat');
  };

  const handleOpenConversation = (conv: ConversationRecord) => {
    setLoadedConversation(conv);
    setSelectedModelId(conv.modelId);
    navigate('chat');
  };

  const handleAuthenticated = async (authUser: AuthUser, migratedCount: number) => {
    setUser(authUser);
    await refreshContext();
    setHistoryRefresh((n) => n + 1);
    if (migratedCount > 0) {
      setBanner(`${migratedCount} percakapan dari mode perangkat berhasil dipindahkan ke akun Anda.`);
      setTimeout(() => setBanner(null), 5000);
    }
    navigate('chat');
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    await refreshContext();
    setHistoryRefresh((n) => n + 1);
    navigate('home');
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F9F9FB] text-slate-900 md:flex-row">
      <Sidebar
        route={route}
        onNavigate={navigate}
        user={user}
        onLogout={handleLogout}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
      />

      <main className="min-w-0 flex-1">
        {banner && (
          <div className="border-b border-emerald-200 bg-emerald-50 px-6 py-2 text-xs font-medium text-emerald-800">
            {banner}
          </div>
        )}

        {route === 'home' && <HomePage onNavigate={navigate} />}
        {route === 'chat' && (
          <DirectChatPage
            settings={settings}
            initialModelId={selectedModelId}
            loadedConversation={loadedConversation}
            onConversationSaved={() => setHistoryRefresh((n) => n + 1)}
          />
        )}
        {route === 'battle' && (
          <BattleArenaPage
            settings={settings}
            onConversationSaved={() => setHistoryRefresh((n) => n + 1)}
          />
        )}
        {route === 'compare' && (
          <CompareModelsPage
            settings={settings}
            onConversationSaved={() => setHistoryRefresh((n) => n + 1)}
          />
        )}
        {route === 'benchmark' && <BenchmarkPage settings={settings} />}
        {route === 'leaderboard' && <LeaderboardPage onChatWithModel={handleChatWithModel} />}
        {route === 'models' && <ModelLibraryPage onChatWithModel={handleChatWithModel} />}
        {route === 'history' && (
          <HistoryPage refreshSignal={historyRefresh} onOpenConversation={handleOpenConversation} />
        )}
        {route === 'settings' && (
          <SettingsPage
            settings={settings}
            user={user}
            onSave={handleSaveSettings}
            onGoAuth={() => navigate('auth')}
          />
        )}
        {route === 'auth' && (
          <AuthPage
            user={user}
            onAuthenticated={handleAuthenticated}
            onContinueGuest={() => navigate('chat')}
          />
        )}
      </main>
    </div>
  );
}
