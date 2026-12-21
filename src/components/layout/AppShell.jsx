import React from 'react';
import Navigation from './Navigation';
import './AppShell.css';

export default function AppShell({
  activeTab,
  onSelectTab,
  dueCount = 0,
  streakDays = 0,
  lang = 'th',
  theme = 'dark',
  onToggleLang,
  onToggleTheme,
  onOpenSettings,
  children,
}) {
  return (
    <div className="shell-root">
      <Navigation
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        dueCount={dueCount}
        streakDays={streakDays}
        lang={lang}
        theme={theme}
        onToggleLang={onToggleLang}
        onToggleTheme={onToggleTheme}
        onOpenSettings={onOpenSettings}
      />
      <main className="shell-main" id="main-content">
        <div className="shell-content" key={activeTab}>
          {children}
        </div>
      </main>
    </div>
  );
}
