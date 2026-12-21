import React from 'react';
import {
  Home,
  BookOpen,
  Puzzle,
  Microscope,
  FileSearch2,
  Bot,
  Flame,
  Sun,
  Moon,
  Settings,
  Globe,
} from 'lucide-react';
import { t } from '../../data/i18n';

function tr(key, lang, fallbackTh, fallbackEn) {
  try {
    const val = t(key, lang);
    if (val && val !== key) return val;
  } catch {
    // Fallback below if i18n key is missing
  }
  return lang === 'th' ? fallbackTh : fallbackEn;
}

export function BrandLogo({ compact = false }) {
  return (
    <span className={`nav-brand-mark${compact ? ' nav-brand-mark--sm' : ''}`} aria-hidden="true">
      <svg
        width={compact ? 18 : 22}
        height={compact ? 18 : 22}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M9 26h14v-2.2l-2-.4c.4-3.1 1.6-6.2 1.6-9.2 0-4.2-3-6.6-6.8-6.6L14.5 6l-1.3 2c-2.2.8-3.6 2.9-3.8 5.2l-.4 1.8c-.2 1.1.7 2 1.8 2h1.6c.8-.1 1.4-.4 1.8-.9.2 1.9-1.8 4-3.4 7.3l-1.8.4V26z"
          fill="#40A87A"
          stroke="#F2EFE9"
          strokeOpacity="0.45"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <rect x="8.5" y="26.5" width="15" height="2" rx="1" fill="#D4A843" />
        <circle cx="13.5" cy="12" r="1.15" fill="#14171B" />
      </svg>
    </span>
  );
}

const DESKTOP_NAV_ITEMS = [
  { id: 'home', icon: Home, key: 'nav.home', th: 'หน้าแรก', en: 'Home' },
  { id: 'repertoire', icon: BookOpen, key: 'nav.repertoire', th: 'Opening', en: 'Repertoire' },
  { id: 'puzzles', icon: Puzzle, key: 'nav.puzzles', th: 'โจทย์กลยุทธ์', en: 'Puzzles' },
  { id: 'analysis', icon: Microscope, key: 'nav.analysis', th: 'วิเคราะห์กระดาน', en: 'Analysis' },
  { id: 'review', icon: FileSearch2, key: 'nav.review', th: 'รีวิวเกม', en: 'Game Review' },
  { id: 'play', icon: Bot, key: 'nav.play', th: 'เล่นกับบอท', en: 'Play vs Bot' },
];

// Mobile bottom tab bar stays clean and roomy with 5 primary tabs;
// Play vs Bot is accessible via the compact header button & Home quick cards.
const MOBILE_TAB_ITEMS = [
  { id: 'home', icon: Home, th: 'หน้าแรก', en: 'Home' },
  { id: 'repertoire', icon: BookOpen, th: 'Opening', en: 'Opening' },
  { id: 'puzzles', icon: Puzzle, th: 'โจทย์', en: 'Puzzles' },
  { id: 'analysis', icon: Microscope, th: 'วิเคราะห์', en: 'Analyze' },
  { id: 'review', icon: FileSearch2, th: 'รีวิวเกม', en: 'Review' },
];

export default function Navigation({
  activeTab,
  onSelectTab,
  dueCount = 0,
  streakDays = 0,
  lang = 'th',
  theme = 'dark',
  onToggleLang,
  onToggleTheme,
  onOpenSettings,
}) {
  return (
    <>
      {/* ── Desktop Fixed Left Sidebar (>= 960px) ───────────────────────── */}
      <aside className="nav-sidebar" aria-label={lang === 'th' ? 'เมนูหลัก' : 'Main Navigation'}>
        <div className="nav-sidebar-top">
          <div className="nav-brand-wrap">
            <button
              type="button"
              className="nav-brand"
              onClick={() => onSelectTab('home')}
              aria-label="ChessMaster Study"
            >
              <BrandLogo />
              <span className="nav-brand-text">
                <span className="nav-brand-title">
                  ChessMaster <span>Study</span>
                </span>
                <span className="nav-brand-subtitle">
                  {lang === 'th' ? 'ห้องฝึกหมากรุก' : "Master's Study"}
                </span>
              </span>
            </button>
          </div>

          <nav className="nav-list">
            <div className="nav-section-label">
              {lang === 'th' ? 'การฝึกซ้อม' : 'Training'}
            </div>
            {DESKTOP_NAV_ITEMS.map(({ id, icon: Icon, key, th, en }) => {
              const isActive = activeTab === id;
              const label = tr(key, lang, th, en);
              const showDue = id === 'repertoire' && dueCount > 0;

              return (
                <button
                  key={id}
                  type="button"
                  className={`nav-item${isActive ? ' nav-item--active' : ''}`}
                  onClick={() => onSelectTab(id)}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <span className="nav-item-left">
                    <Icon size={18} strokeWidth={isActive ? 2.3 : 1.9} />
                    <span className="nav-item-label">{label}</span>
                  </span>
                  {showDue && (
                    <span
                      className="nav-due-pill"
                      title={lang === 'th' ? `${dueCount} ไลน์ถึงเวลาทบทวน` : `${dueCount} due for review`}
                    >
                      {dueCount > 99 ? '99+' : dueCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="nav-sidebar-footer">
          <div className="nav-streak-card">
            <div className="nav-streak-card-left">
              <Flame size={19} color="var(--gold)" fill="rgba(212,168,67,0.28)" />
              <div>
                <div className="nav-streak-card-val">
                  {streakDays} {lang === 'th' ? 'วัน' : 'days'}
                </div>
                <div className="nav-streak-card-label">
                  {lang === 'th' ? 'ฝึกต่อเนื่อง' : 'Study streak'}
                </div>
              </div>
            </div>
          </div>

          <div className="nav-quick-controls">
            <button
              type="button"
              className="nav-footer-btn"
              onClick={onToggleLang}
              aria-label={lang === 'th' ? 'Switch to English' : 'เปลี่ยนเป็นภาษาไทย'}
              title={lang === 'th' ? 'Switch to English' : 'เปลี่ยนเป็นภาษาไทย'}
            >
              <Globe size={15} />
              <span>{lang === 'th' ? 'TH' : 'EN'}</span>
            </button>
            <button
              type="button"
              className="nav-footer-btn"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              <span>{theme === 'dark' ? (lang === 'th' ? 'สว่าง' : 'Light') : (lang === 'th' ? 'มืด' : 'Dark')}</span>
            </button>
          </div>

          <button
            type="button"
            className="nav-footer-btn nav-footer-btn--wide"
            onClick={onOpenSettings}
          >
            <Settings size={16} />
            <span>{tr('nav.settings', lang, 'ตั้งค่า', 'Settings')}</span>
          </button>
        </div>
      </aside>

      {/* ── Mobile Compact Top Header (< 960px) ─────────────────────────── */}
      <header className="nav-mobile-header">
        <button
          type="button"
          className="nav-brand"
          onClick={() => onSelectTab('home')}
          aria-label="ChessMaster Study"
        >
          <BrandLogo compact />
          <span className="nav-brand-title" style={{ fontSize: '0.94rem' }}>
            ChessMaster <span>Study</span>
          </span>
        </button>

        <div className="nav-mobile-actions">
          <span
            className="nav-streak-pill"
            title={lang === 'th' ? `ฝึกต่อเนื่อง ${streakDays} วัน` : `${streakDays}-day streak`}
          >
            <Flame size={14} fill="rgba(212,168,67,0.3)" />
            <span>{streakDays}</span>
          </span>

          <button
            type="button"
            className={`nav-icon-btn${activeTab === 'play' ? ' nav-icon-btn--active' : ''}`}
            onClick={() => onSelectTab('play')}
            aria-label={lang === 'th' ? 'เล่นกับบอท' : 'Play vs Bot'}
            title={lang === 'th' ? 'เล่นกับบอท' : 'Play vs Bot'}
          >
            <Bot size={16} />
          </button>

          <button
            type="button"
            className="nav-icon-btn"
            onClick={onToggleLang}
            aria-label={lang === 'th' ? 'Switch to English' : 'เปลี่ยนเป็นภาษาไทย'}
          >
            {lang === 'th' ? 'TH' : 'EN'}
          </button>

          <button
            type="button"
            className="nav-icon-btn"
            onClick={onOpenSettings}
            aria-label={lang === 'th' ? 'ตั้งค่า' : 'Settings'}
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      {/* ── Mobile Fixed Bottom Tab Bar (< 960px) ───────────────────────── */}
      <nav className="nav-bottom-bar" aria-label={lang === 'th' ? 'แถบนำทางด้านล่าง' : 'Bottom Navigation'}>
        {MOBILE_TAB_ITEMS.map(({ id, icon: Icon, th, en }) => {
          const isActive = activeTab === id;
          const showDue = id === 'repertoire' && dueCount > 0;
          return (
            <button
              key={id}
              type="button"
              className={`nav-bottom-tab${isActive ? ' nav-bottom-tab--active' : ''}`}
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="nav-bottom-icon-wrap">
                <Icon size={20} strokeWidth={isActive ? 2.3 : 1.9} />
                {showDue && (
                  <span className="nav-bottom-badge">
                    {dueCount > 99 ? '99+' : dueCount}
                  </span>
                )}
              </span>
              <span className="nav-bottom-label">{lang === 'th' ? th : en}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
