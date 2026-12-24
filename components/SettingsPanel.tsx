import React, { useState, useEffect } from 'react';
import type { ChatSettings, Message } from '../types';
import { ChatProvider } from '../types';
import { INK_REVEAL_BACKGROUNDS } from '../constants';

interface SettingsPanelProps {
  isOpen: boolean;
  settings: ChatSettings;
  messages: Message[];
  currentTheme: string;
  onUpdateSettings: (newSettings: Partial<ChatSettings>) => void;
  onClose: () => void;
  onToggleTheme: () => void;
  onClearChat: () => void;
  onSummarizeChat: () => void;
  onDeleteAllChats: () => void;
  accentColor: string;
  accentGradient: string;
  onAccentChange: (color: string, gradient: string) => void;
  inkBackground: string;
  onInkBackgroundChange: (url: string) => void;
  showPromptSuggestions: boolean;
  onTogglePromptSuggestions: (show: boolean) => void;
}

const ACCENT_PRESETS = [
  { name: 'Default', value: '#4ade80', gradient: 'linear-gradient(135deg, #a3e635 0%, #4ade80 100%)' },
  { name: 'Moon Purple', value: '#4e54c8', gradient: 'linear-gradient(135deg, #4e54c8 0%, #8f94fb 100%)' },
  { name: 'Red Sunset', value: '#355c7d', gradient: 'linear-gradient(135deg, #355c7d 0%, #6c5b7b 50%, #c06c84 100%)' },
  { name: 'Horizon Dust', value: '#003973', gradient: 'linear-gradient(135deg, #003973 0%, #e5e5be 100%)' },
  { name: 'Velvet Sun', value: '#e1eec3', gradient: 'linear-gradient(135deg, #e1eec3 0%, #f05053 100%)' },
  { name: 'Broken Hearts', value: '#d9a7c7', gradient: 'linear-gradient(135deg, #d9a7c7 0%, #fffcdc 100%)' },
  { name: 'Relay', value: '#3a1c71', gradient: 'linear-gradient(135deg, #3a1c71 0%, #d76d77 50%, #ffaf7b 100%)' },
  { name: 'Compare Now', value: '#ef3b36', gradient: 'linear-gradient(135deg, #ef3b36 0%, #ffffff 100%)' },
  { name: 'Cinnamint', value: '#4ac29a', gradient: 'linear-gradient(135deg, #bdfff3 0%, #4ac29a 100%)' },
  { name: 'Burnt Coffee', value: '#785944', gradient: 'linear-gradient(135deg, #fcd9c2 0%, #785944 50%, #261b00 100%)' },
];

const TEMPERATURE_OPTIONS = [
  { label: 'Balanced', value: 0.5 },
  { label: 'Creative', value: 0.7 },
  { label: 'Precise', value: 1.0 },
];

const SettingsPanel: React.FC<SettingsPanelProps> = ({
  isOpen,
  settings,
  onUpdateSettings,
  onClose,
  currentTheme,
  onToggleTheme,
  onDeleteAllChats,
  accentColor,
  accentGradient,
  onAccentChange,
  inkBackground,
  onInkBackgroundChange,
  showPromptSuggestions,
  onTogglePromptSuggestions,
}) => {
  const [localSettings, setLocalSettings] = useState<ChatSettings>(settings);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setLocalSettings(settings);
      setConfirmDelete(false);
    }
  }, [isOpen, settings]);

  const hasUnsavedChanges =
    localSettings.provider !== settings.provider ||
    localSettings.temperature !== settings.temperature ||
    localSettings.systemPrompt !== settings.systemPrompt;

  const handleProviderChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newProvider = e.target.value as ChatProvider;
    setLocalSettings((prev) => ({
      ...prev,
      provider: newProvider,
      model: 'auto',
    }));
  };

  const handleThemeSelect = (target: 'light' | 'dark') => {
    if (currentTheme !== target) {
      onToggleTheme();
    }
  };

  const handleApply = () => {
    onUpdateSettings(localSettings);
    onClose();
  };

  const handleCustomBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onInkBackgroundChange(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const isCustomBg =
    inkBackground !== 'none' &&
    !INK_REVEAL_BACKGROUNDS.some((preset) => preset.url === inkBackground);

  const isCustomAccent =
    accentColor !== 'none' &&
    !ACCENT_PRESETS.some(
      (preset) => preset.value === accentColor && preset.gradient === accentGradient
    );

  return (
    <>
      <aside className={`settings-panel ${!isOpen ? 'closed' : ''}`} aria-label="Settings">
        <div className="settings-header">
          <div className="settings-header-text">
            <h2>Settings</h2>
            <p className="settings-subtitle">Customize your experience</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="settings-close-button md:hidden"
            aria-label="Close settings"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="settings-content">
          {/* APPEARANCE CARD */}
          <div className="settings-card">
            <div className="settings-card-title">Appearance</div>

            <div className="settings-section">
              <label className="settings-label">Theme</label>
              <div className="settings-segmented">
                <button
                  type="button"
                  onClick={() => handleThemeSelect('light')}
                  className={`settings-segment-btn ${currentTheme === 'light' ? 'active' : ''}`}
                  aria-pressed={currentTheme === 'light'}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                  </svg>
                  Light
                </button>
                <button
                  type="button"
                  onClick={() => handleThemeSelect('dark')}
                  className={`settings-segment-btn ${currentTheme === 'dark' ? 'active' : ''}`}
                  aria-pressed={currentTheme === 'dark'}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                  Dark
                </button>
              </div>
            </div>

            <div className="settings-section">
              <label className="settings-label">Accent Color</label>
              <div className="swatch-grid accent-grid">
                {ACCENT_PRESETS.map((preset) => {
                  const isActive =
                    accentColor === preset.value && accentGradient === preset.gradient;
                  return (
                    <div key={preset.name} className="swatch-item">
                      <button
                        type="button"
                        onClick={() => onAccentChange(preset.value, preset.gradient)}
                        className={`accent-swatch ${isActive ? 'active' : ''}`}
                        style={{ background: preset.gradient }}
                        title={preset.name}
                        aria-label={`Select ${preset.name} accent color`}
                        aria-pressed={isActive}
                      />
                      <span className="swatch-label">{preset.name}</span>
                    </div>
                  );
                })}

                <div className="swatch-item">
                  <button
                    type="button"
                    onClick={() => onAccentChange('none', 'none')}
                    className={`accent-swatch is-off ${accentColor === 'none' ? 'active' : ''}`}
                    title="Disable accent color and gradient"
                    aria-label="Turn off accent color"
                    aria-pressed={accentColor === 'none'}
                  >
                    Off
                  </button>
                  <span className="swatch-label">None</span>
                </div>

                <div className="swatch-item">
                  <div className="swatch-upload-wrap">
                    <input
                      type="color"
                      value={accentColor === 'none' ? '#3b82f6' : accentColor}
                      onChange={(e) =>
                        onAccentChange(
                          e.target.value,
                          `linear-gradient(135deg, ${e.target.value} 0%, ${e.target.value} 100%)`
                        )
                      }
                      aria-label="Pick custom accent color"
                      className="swatch-hidden-input"
                    />
                    <div
                      className={`accent-swatch is-custom ${isCustomAccent ? 'active' : ''}`}
                      style={{
                        background: isCustomAccent
                          ? accentColor
                          : 'linear-gradient(135deg, #94a3b8, #475569)',
                      }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    </div>
                  </div>
                  <span className="swatch-label">Custom</span>
                </div>
              </div>
            </div>

            <div className="settings-section">
              <label className="settings-label">Reveal Background</label>
              <div className="swatch-grid bg-grid">
                {INK_REVEAL_BACKGROUNDS.map((preset) => {
                  const isActive = inkBackground === preset.url;
                  return (
                    <div key={preset.id} className="swatch-item">
                      <button
                        type="button"
                        onClick={() => onInkBackgroundChange(preset.url)}
                        className={`bg-swatch ${isActive ? 'active' : ''}`}
                        style={{ backgroundImage: `url(${preset.url})` }}
                        title={preset.name}
                        aria-label={`Select ${preset.name} reveal background`}
                        aria-pressed={isActive}
                      />
                      <span className="swatch-label">{preset.name}</span>
                    </div>
                  );
                })}

                <div className="swatch-item">
                  <button
                    type="button"
                    onClick={() => onInkBackgroundChange('none')}
                    className={`bg-swatch is-off ${inkBackground === 'none' ? 'active' : ''}`}
                    title="Disable ink reveal background"
                    aria-label="Turn off reveal background"
                    aria-pressed={inkBackground === 'none'}
                  >
                    Off
                  </button>
                  <span className="swatch-label">None</span>
                </div>

                <div className="swatch-item">
                  <div className="swatch-upload-wrap bg-upload-wrap">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleCustomBgUpload}
                      aria-label="Upload custom reveal background image"
                      className="swatch-hidden-input"
                    />
                    <div
                      className={`bg-swatch is-custom ${isCustomBg ? 'active' : ''}`}
                      style={{
                        backgroundImage: isCustomBg
                          ? `url(${inkBackground})`
                          : 'linear-gradient(135deg, #94a3b8, #475569)',
                      }}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    </div>
                  </div>
                  <span className="swatch-label">Custom</span>
                </div>
              </div>
            </div>

            <div className="settings-section">
              <label className="settings-label">Prompt Suggestions</label>
              <div className="settings-segmented">
                <button
                  type="button"
                  onClick={() => onTogglePromptSuggestions(true)}
                  className={`settings-segment-btn ${showPromptSuggestions ? 'active' : ''}`}
                  aria-pressed={showPromptSuggestions}
                >
                  Show
                </button>
                <button
                  type="button"
                  onClick={() => onTogglePromptSuggestions(false)}
                  className={`settings-segment-btn ${!showPromptSuggestions ? 'active' : ''}`}
                  aria-pressed={!showPromptSuggestions}
                >
                  Hide
                </button>
              </div>
            </div>
          </div>

          {/* ASSISTANT CARD */}
          <div className="settings-card">
            <div className="settings-card-title">Assistant</div>

            <div className="settings-section">
              <label htmlFor="provider" className="settings-label">
                AI Provider
              </label>
              <select
                id="provider"
                value={localSettings.provider}
                onChange={handleProviderChange}
                className="settings-select"
              >
                {Object.values(ChatProvider).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <span className="settings-hint">
                Automatically serves the latest model from your selected provider.
              </span>
            </div>

            <div className="settings-section">
              <label className="settings-label">Temperature</label>
              <div className="settings-segmented">
                {TEMPERATURE_OPTIONS.map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() =>
                      setLocalSettings((prev) => ({ ...prev, temperature: opt.value }))
                    }
                    className={`settings-segment-btn ${
                      localSettings.temperature === opt.value ? 'active' : ''
                    }`}
                    aria-pressed={localSettings.temperature === opt.value}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-section">
              <label htmlFor="system-prompt" className="settings-label">
                System Prompt
              </label>
              <textarea
                id="system-prompt"
                rows={4}
                value={localSettings.systemPrompt}
                onChange={(e) =>
                  setLocalSettings((prev) => ({ ...prev, systemPrompt: e.target.value }))
                }
                className="settings-textarea"
                placeholder="e.g., You are a helpful assistant."
              />
            </div>
          </div>

          {/* DANGER ZONE CARD */}
          <div className="settings-card settings-danger-card">
            <div className="settings-card-title danger">Danger Zone</div>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="settings-button danger"
              >
                Delete All Chat History
              </button>
            ) : (
              <div className="settings-confirm-row">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="settings-button secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteAllChats();
                    setConfirmDelete(false);
                  }}
                  className="settings-button danger solid"
                >
                  Confirm Delete
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Sticky footer */}
        <div className="settings-footer">
          <button
            type="button"
            onClick={handleApply}
            className={`settings-button apply ${hasUnsavedChanges ? 'has-changes' : ''}`}
          >
            {hasUnsavedChanges ? 'Apply Changes' : 'Saved'}
          </button>
        </div>
      </aside>
      {isOpen && <div onClick={onClose} className="settings-overlay md:hidden" />}
    </>
  );
};

export default SettingsPanel;