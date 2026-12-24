import React, { useState, useEffect, useRef } from 'react';
import { ChatProvider } from '../types';
import { INK_REVEAL_BACKGROUNDS } from '../constants';

interface HeaderProps {
  onToggleSettings: () => void;
  onToggleHistory: () => void;
  isSettingsOpen: boolean;
  isHistoryOpen: boolean;
  provider: ChatProvider;
  onProviderChange: (provider: ChatProvider) => void;
  theme: string;
  onSetTheme: (theme: 'light' | 'dark') => void;
  inkBackground: string;
  onCycleBackground: () => void;
  showPromptSuggestions: boolean;
  onTogglePromptSuggestions: () => void;
  onNewChat: () => void;
  isLoading: boolean;
  hasError: boolean;
}

const MenuIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...props} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
    <rect x="3" y="4" width="18" height="16" rx="2" strokeLinecap="round" strokeLinejoin="round" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 4v16" />
  </svg>
);

const BackIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...props} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
  </svg>
);

const Header: React.FC<HeaderProps> = ({
  onToggleSettings,
  onToggleHistory,
  isSettingsOpen,
  isHistoryOpen,
  provider,
  onProviderChange,
  theme,
  onSetTheme,
  inkBackground,
  onCycleBackground,
  showPromptSuggestions,
  onTogglePromptSuggestions,
  onNewChat,
  isLoading,
  hasError,
}) => {
  const [isOrbOpen, setIsOrbOpen] = useState(false);
  const orbWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOrbOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (orbWrapRef.current && !orbWrapRef.current.contains(e.target as Node)) {
        setIsOrbOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOrbOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOrbOpen]);

  const handleMenuClick = () => {
    if (isSettingsOpen) {
      onToggleSettings();
    } else {
      onToggleHistory();
    }
  };

  const activeBgPreset = INK_REVEAL_BACKGROUNDS.find((bg) => bg.url === inkBackground);
  const activeBgLabel =
    inkBackground === 'none'
      ? 'None'
      : activeBgPreset
        ? activeBgPreset.name
        : 'Custom';

  const statusLabel = isLoading
    ? 'Replying…'
    : hasError
      ? 'Issue detected'
      : 'Ready';

  const orbTitle = `ThinkAI · ${provider} (${statusLabel})`;

  return (
    <header className="app-header flex items-center justify-between px-6 py-4 flex-shrink-0">
      <div className="flex items-center gap-4">
        <div className="relative">
          <button onClick={handleMenuClick} className="main-menu-button" aria-label="Toggle sidebar">
            {isSettingsOpen || isHistoryOpen ? (
              <BackIcon className="w-6 h-6" />
            ) : (
              <MenuIcon className="w-6 h-6" />
            )}
          </button>
        </div>

        <img
          src="/Logo.png"
          alt="ThinkAI Logo"
          className="logo-image"
        />
      </div>

      {/* Interactive Status Orb + Quick Controls Popover */}
      <div className="orb-menu-wrapper" ref={orbWrapRef}>
        <button
          type="button"
          className={`avatar-header ${isLoading ? 'is-loading' : ''} ${hasError ? 'is-error' : ''} ${isOrbOpen ? 'is-open' : ''}`}
          onClick={() => setIsOrbOpen((prev) => !prev)}
          aria-haspopup="menu"
          aria-expanded={isOrbOpen}
          aria-label={orbTitle}
          title={orbTitle}
        />

        {isOrbOpen && (
          <div className="orb-popover" role="menu" aria-label="Quick controls">
            <div className="orb-popover-header">
              <div className="orb-status-row">
                <span className={`orb-status-dot ${isLoading ? 'is-loading' : ''} ${hasError ? 'is-error' : ''}`} />
                <span className="orb-status-title">{statusLabel}</span>
              </div>
              <span className="orb-provider-badge">{provider}</span>
            </div>

            <div className="orb-popover-section">
              <span className="orb-section-label">Provider</span>
              <div className="settings-segmented">
                {Object.values(ChatProvider).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`settings-segment-btn ${provider === p ? 'active' : ''}`}
                    onClick={() => onProviderChange(p)}
                    aria-pressed={provider === p}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="orb-popover-section">
              <span className="orb-section-label">Theme</span>
              <div className="settings-segmented">
                <button
                  type="button"
                  className={`settings-segment-btn ${theme === 'light' ? 'active' : ''}`}
                  onClick={() => onSetTheme('light')}
                  aria-pressed={theme === 'light'}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                  </svg>
                  Light
                </button>
                <button
                  type="button"
                  className={`settings-segment-btn ${theme === 'dark' ? 'active' : ''}`}
                  onClick={() => onSetTheme('dark')}
                  aria-pressed={theme === 'dark'}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                  Dark
                </button>
              </div>
            </div>

            <div className="orb-popover-divider" />

            <button
              type="button"
              role="menuitem"
              className="orb-menu-item"
              onClick={onCycleBackground}
            >
              <span className="orb-menu-item-left">
                <span
                  className={`orb-bg-preview ${inkBackground === 'none' ? 'is-off' : ''}`}
                  style={
                    inkBackground === 'none'
                      ? undefined
                      : { backgroundImage: `url(${inkBackground})` }
                  }
                />
                <span>Reveal Background</span>
              </span>
              <span className="orb-menu-value">{activeBgLabel}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="orb-menu-item"
              onClick={onTogglePromptSuggestions}
            >
              <span className="orb-menu-item-left">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3l1.9 5.8h6.1l-4.9 3.6 1.9 5.8-5-3.6-5 3.6 1.9-5.8-4.9-3.6h6.1z" />
                </svg>
                <span>Prompt Suggestions</span>
              </span>
              <span className="orb-menu-value">{showPromptSuggestions ? 'On' : 'Off'}</span>
            </button>

            <div className="orb-popover-divider" />

            <button
              type="button"
              role="menuitem"
              className="orb-menu-item"
              onClick={() => {
                onNewChat();
                setIsOrbOpen(false);
              }}
            >
              <span className="orb-menu-item-left">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                <span>New Chat</span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="orb-menu-item"
              onClick={() => {
                setIsOrbOpen(false);
                if (!isSettingsOpen) onToggleSettings();
              }}
            >
              <span className="orb-menu-item-left">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
                <span>Open Settings</span>
              </span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
};

export default Header;
