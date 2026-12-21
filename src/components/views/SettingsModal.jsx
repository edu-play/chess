import React, { useEffect, useState } from 'react';
import {
  X,
  Settings,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  Hash,
  Target,
  Cpu,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import './CoreViews.css';

const BOARD_THEMES = [
  { id: 'green', labelTh: 'เขียวคลาสสิก', labelEn: 'Green', light: '#EEEED2', dark: '#769656' },
  { id: 'wood', labelTh: 'ไม้วอลนัท', labelEn: 'Wood', light: '#EEDBB8', dark: '#A67648' },
  { id: 'slate', labelTh: 'สเลทโมเดิร์น', labelEn: 'Slate', light: '#D7DFE6', dark: '#5F768C' },
  { id: 'obsidian', labelTh: 'ออบซิเดียน', labelEn: 'Obsidian', light: '#8E969E', dark: '#3B424B' },
];

export default function SettingsModal({
  open,
  onClose,
  settings,
  onUpdateSettings,
  onResetProgress,
}) {
  const [confirmReset, setConfirmReset] = useState(false);

  const safeSettings = settings || {
    lang: 'th',
    theme: 'dark',
    boardTheme: 'green',
    soundEnabled: true,
    showCoordinates: true,
    dailyGoal: 5,
    engineDepth: 2,
  };
  const lang = safeSettings.lang || 'th';

  useEffect(() => {
    if (!open) {
      setConfirmReset(false);
      return;
    }
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const patch = (partial) => onUpdateSettings?.(partial);

  const depthLabels = {
    1: lang === 'th' ? 'เร็วมาก (Depth 1)' : 'Fast (Depth 1)',
    2: lang === 'th' ? 'สมดุล (Depth 2)' : 'Balanced (Depth 2)',
    3: lang === 'th' ? 'แม่นยำสูง (Depth 3)' : 'Deep (Depth 3)',
  };

  return (
    <div
      className="cv-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="cv-modal">
        <div className="cv-modal-header">
          <h2 className="cv-modal-title" id="settings-modal-title">
            <Settings size={19} color="var(--accent)" />
            {lang === 'th' ? 'ตั้งค่าการใช้งาน' : 'Settings'}
          </h2>
          <button
            type="button"
            className="cv-modal-close"
            onClick={onClose}
            aria-label={lang === 'th' ? 'ปิด' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="cv-modal-body">
          {/* Language */}
          <div className="cv-settings-group">
            <span className="cv-field-label">
              {lang === 'th' ? 'ภาษา (Language)' : 'Language'}
            </span>
            <div className="cv-segmented cv-segmented--two">
              <button
                type="button"
                className={`cv-seg-btn${lang === 'th' ? ' cv-seg-btn--active' : ''}`}
                onClick={() => patch({ lang: 'th' })}
              >
                ภาษาไทย (TH)
              </button>
              <button
                type="button"
                className={`cv-seg-btn${lang === 'en' ? ' cv-seg-btn--active' : ''}`}
                onClick={() => patch({ lang: 'en' })}
              >
                English (EN)
              </button>
            </div>
          </div>

          {/* App Theme */}
          <div className="cv-settings-group">
            <span className="cv-field-label">
              {lang === 'th' ? 'ธีมหน้าจอ' : 'App Theme'}
            </span>
            <div className="cv-segmented cv-segmented--two">
              <button
                type="button"
                className={`cv-seg-btn${safeSettings.theme !== 'light' ? ' cv-seg-btn--active' : ''}`}
                onClick={() => patch({ theme: 'dark' })}
              >
                <Moon size={15} />
                <span>{lang === 'th' ? 'โหมดมืด' : 'Dark'}</span>
              </button>
              <button
                type="button"
                className={`cv-seg-btn${safeSettings.theme === 'light' ? ' cv-seg-btn--active' : ''}`}
                onClick={() => patch({ theme: 'light' })}
              >
                <Sun size={15} />
                <span>{lang === 'th' ? 'โหมดสว่าง' : 'Light'}</span>
              </button>
            </div>
          </div>

          {/* Board Theme Swatches */}
          <div className="cv-settings-group">
            <span className="cv-field-label">
              {lang === 'th' ? 'ธีมกระดานหมากรุก' : 'Board Theme'}
            </span>
            <div className="cv-board-swatches">
              {BOARD_THEMES.map((bt) => {
                const active = (safeSettings.boardTheme || 'green') === bt.id;
                return (
                  <button
                    key={bt.id}
                    type="button"
                    className={`cv-swatch-card${active ? ' cv-swatch-card--active' : ''}`}
                    onClick={() => patch({ boardTheme: bt.id })}
                    aria-pressed={active}
                  >
                    <span className="cv-swatch-grid" aria-hidden="true">
                      <span style={{ background: bt.light }} />
                      <span style={{ background: bt.dark }} />
                      <span style={{ background: bt.dark }} />
                      <span style={{ background: bt.light }} />
                    </span>
                    <span>{lang === 'th' ? bt.labelTh : bt.labelEn}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggles */}
          <div>
            <div className="cv-toggle-row">
              <div className="cv-toggle-info">
                <span className="cv-toggle-title" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  {safeSettings.soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                  {lang === 'th' ? 'เสียงเดินหมาก' : 'Sound Effects'}
                </span>
                <span className="cv-toggle-desc">
                  {lang === 'th' ? 'เสียงเดิน กิน รุก และเสียงแจ้งเตือนถูก/ผิด' : 'Move, capture, check, and feedback chimes'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={!!safeSettings.soundEnabled}
                className={`cv-switch${safeSettings.soundEnabled ? ' cv-switch--on' : ''}`}
                onClick={() => patch({ soundEnabled: !safeSettings.soundEnabled })}
              >
                <span className="cv-switch-knob" />
              </button>
            </div>

            <div className="cv-toggle-row">
              <div className="cv-toggle-info">
                <span className="cv-toggle-title" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Hash size={15} />
                  {lang === 'th' ? 'แสดงพิกัดกระดาน (a–h, 1–8)' : 'Show Coordinates'}
                </span>
                <span className="cv-toggle-desc">
                  {lang === 'th' ? 'ช่วยฝึกอ่านตำแหน่งและสัญลักษณ์หมากรุก' : 'Display rank and file labels on board'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={!!safeSettings.showCoordinates}
                className={`cv-switch${safeSettings.showCoordinates ? ' cv-switch--on' : ''}`}
                onClick={() => patch({ showCoordinates: !safeSettings.showCoordinates })}
              >
                <span className="cv-switch-knob" />
              </button>
            </div>
          </div>

          {/* Daily Goal Slider */}
          <div className="cv-settings-group">
            <span className="cv-field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Target size={14} />
              {lang === 'th' ? 'เป้าหมายการฝึกต่อวัน (กิจกรรม)' : 'Daily Goal (activities)'}
            </span>
            <div className="cv-slider-row">
              <input
                type="range"
                min={3}
                max={20}
                step={1}
                className="cv-range"
                value={Number(safeSettings.dailyGoal) || 5}
                onChange={(e) => patch({ dailyGoal: Number(e.target.value) })}
              />
              <span className="cv-range-val">{Number(safeSettings.dailyGoal) || 5}</span>
            </div>
          </div>

          {/* Chess Engine Choice */}
          <div className="cv-settings-group">
            <span className="cv-field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Cpu size={14} />
              {lang === 'th' ? 'เอนจินหมากรุก (Chess Engine)' : 'Chess Engine'}
            </span>
            <div className="cv-segmented cv-segmented--two">
              <button
                type="button"
                className={`cv-seg-btn${(safeSettings.engineType || 'stockfish') === 'stockfish' ? ' cv-seg-btn--active' : ''}`}
                onClick={() => patch({ engineType: 'stockfish' })}
              >
                Stockfish 19 (WASM)
              </button>
              <button
                type="button"
                className={`cv-seg-btn${safeSettings.engineType === 'js' ? ' cv-seg-btn--active' : ''}`}
                onClick={() => patch({ engineType: 'js' })}
              >
                {lang === 'th' ? 'Fast JS (เบาสุด)' : 'Fast JS (Light)'}
              </button>
            </div>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              {(safeSettings.engineType || 'stockfish') === 'stockfish'
                ? lang === 'th'
                  ? 'Stockfish 19 Lite (~1.8 MB, NNUE) แม่นยำสูงระดับ 3000+ Elo รองรับออฟไลน์หลังโหลดครั้งแรก'
                  : 'Stockfish 19 Lite (~1.8 MB, NNUE) — ~3000+ Elo, cached offline after first load.'
                : lang === 'th'
                  ? 'เอนจิน JS ในตัว โหลดทันทีไม่ต้องใช้ WASM เหมาะกับเครื่องสเปกต่ำ'
                  : 'Built-in lightweight JS engine — instant startup on low-end devices.'}
            </span>
          </div>

          {/* Engine Analysis Depth */}
          <div className="cv-settings-group">
            <span className="cv-field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Cpu size={14} />
              {lang === 'th' ? 'ความลึกการวิเคราะห์เอนจิน' : 'Engine Analysis Depth'}
            </span>
            <div className="cv-segmented">
              {[1, 2, 3].map((d) => {
                const active = (Number(safeSettings.engineDepth) || 2) === d;
                return (
                  <button
                    key={d}
                    type="button"
                    className={`cv-seg-btn${active ? ' cv-seg-btn--active' : ''}`}
                    onClick={() => patch({ engineDepth: d })}
                  >
                    {d === 1
                      ? lang === 'th' ? 'เร็ว (1)' : 'Fast (1)'
                      : d === 2
                        ? lang === 'th' ? 'สมดุล (2)' : 'Normal (2)'
                        : lang === 'th' ? 'ลึก (3)' : 'Deep (3)'}
                  </button>
                );
              })}
            </div>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              {depthLabels[Number(safeSettings.engineDepth) || 2]} —{' '}
              {lang === 'th'
                ? 'Depth สูงขึ้นจะวิเคราะห์แม่นยำขึ้นแต่อาจใช้เวลานานกว่าบนมือถือ'
                : 'Higher depth gives stronger evaluation but takes slightly longer on mobile.'}
            </span>
          </div>

          {/* Danger Zone: Reset Progress */}
          <div className="cv-danger-zone">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.86rem', color: 'var(--cls-blunder)' }}>
              <AlertTriangle size={16} />
              {lang === 'th' ? 'รีเซ็ตข้อมูลความคืบหน้า' : 'Reset Training Progress'}
            </div>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              {confirmReset
                ? lang === 'th'
                  ? 'แน่ใจหรือไม่? ประวัติ SRS คะแนนโจทย์ สตรีค และเกมที่รีวิวจะถูกล้างทั้งหมด'
                  : 'Are you sure? All SRS cards, puzzle ratings, streaks, and reviewed games will be erased.'
                : lang === 'th'
                  ? 'ล้างข้อมูลการฝึกทั้งหมดเพื่อเริ่มต้นใหม่ (ไม่สามารถย้อนกลับได้)'
                  : 'Clear all saved progress and return to defaults (cannot be undone).'}
            </span>
            <div className="cv-danger-actions">
              {!confirmReset ? (
                <button
                  type="button"
                  className="cv-btn cv-btn--sm cv-btn--danger"
                  onClick={() => setConfirmReset(true)}
                >
                  <RotateCcw size={14} />
                  <span>{lang === 'th' ? 'รีเซ็ตความคืบหน้า' : 'Reset Progress'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="cv-btn cv-btn--sm cv-btn--danger-solid"
                    onClick={() => {
                      onResetProgress?.();
                      setConfirmReset(false);
                      onClose?.();
                    }}
                  >
                    {lang === 'th' ? 'ยืนยันล้างข้อมูลทั้งหมด' : 'Confirm Reset All'}
                  </button>
                  <button
                    type="button"
                    className="cv-btn cv-btn--sm"
                    onClick={() => setConfirmReset(false)}
                  >
                    {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="cv-modal-footer">
          <button type="button" className="cv-btn cv-btn--primary" onClick={onClose}>
            {lang === 'th' ? 'เสร็จสิ้น' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
}
