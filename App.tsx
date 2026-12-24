import React, { useState, useEffect } from 'react';
import Header from './components/Header';
import SettingsPanel from './components/SettingsPanel';
import ChatWindow from './components/ChatWindow';
import ChatInput from './components/ChatInput';
import useChat from './hooks/useChat';
import type { ChatSettings, Attachment } from './types';
import HistoryPanel from './components/HistoryPanel';
import InkReveal from '@/components/ui/ink-reveal';
import { INK_REVEAL_BACKGROUNDS } from './constants';

const LIGHT_MASK: [number, number, number] = [252, 250, 248];
const DARK_MASK: [number, number, number] = [9, 9, 11];

const App: React.FC = () => {
  const {
    sessions, activeSessionId, messages, isLoading, error, settings,
    sendMessage, clearChat, summarizeChat, updateSettings, retryLastMessage,
    startNewChat, switchChat, deleteChat, togglePinChat, renameChat, deleteAllSessions, stopGeneration,
  } = useChat();

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isHistoryPanelOpen, setIsHistoryPanelOpen] = useState(window.innerWidth > 768);

  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'light');

  // --- Global accent color (not per-session) ---
  const [accentColor, setAccentColor] = useState(localStorage.getItem('accentColor') || '#3a1c71');
  const [accentGradient, setAccentGradient] = useState(
    localStorage.getItem('accentGradient') || 'linear-gradient(135deg, #3a1c71 0%, #d76d77 50%, #ffaf7b 100%)'
  );

  // --- Prompt suggestions visibility (off by default for centered new-chat UI) ---
  const [showPromptSuggestions, setShowPromptSuggestions] = useState<boolean>(
    () => localStorage.getItem('showPromptSuggestions') === 'true'
  );

  useEffect(() => {
    localStorage.setItem('showPromptSuggestions', String(showPromptSuggestions));
  }, [showPromptSuggestions]);

  // --- Ink Reveal background image ---
  const [inkBackground, setInkBackground] = useState<string>(() => {
    const saved = localStorage.getItem('inkBackground');
    if (!saved) return INK_REVEAL_BACKGROUNDS[0].url;
    if (saved === 'none' || saved.startsWith('data:')) return saved;
    if (INK_REVEAL_BACKGROUNDS.some((preset) => preset.url === saved)) return saved;
    return INK_REVEAL_BACKGROUNDS[0].url;
  });

  useEffect(() => {
    try {
      localStorage.setItem('inkBackground', inkBackground);
    } catch {
      // Ignore quota errors for large custom uploaded images
    }
  }, [inkBackground]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  // --- NEW: Apply Accent Color ---
  useEffect(() => {
    const root = document.documentElement;
    const color = accentColor;

    // Persist to localStorage
    localStorage.setItem('accentColor', color);
    localStorage.setItem('accentGradient', accentGradient);

    if (color === 'none') {
      const isDark = theme === 'dark';
      root.style.setProperty('--accent', isDark ? '#52525b' : '#18181b');
      root.style.setProperty('--accent-hover', isDark ? '#71717a' : '#3f3f46');
      root.style.setProperty(
        '--accent-gradient',
        isDark
          ? 'linear-gradient(135deg, #e4e4e7 0%, #71717a 100%)'
          : 'linear-gradient(135deg, #27272a 0%, #52525b 100%)'
      );
      root.style.setProperty('--accent-light', isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(24, 24, 27, 0.12)');
      root.style.setProperty('--accent-glow', isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(24, 24, 27, 0.18)');
      root.style.setProperty('--border-light', isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(24, 24, 27, 0.15)');
      root.style.setProperty('--accent-bg-gradient', 'none');
      return;
    }

    root.style.setProperty('--accent', color);
    root.style.setProperty('--accent-gradient', accentGradient);

    // Extract all hex colors from the gradient string
    const hexColors = accentGradient.match(/#[a-fA-F0-9]{6}/g) || [color];

    // For hex to rgba conversions
    const hexToRgb = (hex: string) => {
      // Robust check - if not valid hex, return Blue fallback
      if (!hex || typeof hex !== 'string') return { r: 59, g: 130, b: 246 };
      const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
      return result ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16)
      } : { r: 59, g: 130, b: 246 }; // Default Blue
    };

    const rgb = hexToRgb(color);
    root.style.setProperty('--accent-light', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.15)`);
    root.style.setProperty('--accent-glow', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.5)`);
    root.style.setProperty('--border-light', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.2)`);
    root.style.setProperty('--accent-hover', color);

    // Create background gradient using ALL colors from the gradient
    // Position them across the top of the screen as subtle radial glows
    const positions = ['25% 0%', '50% 0%', '75% 0%', '90% 80%'];
    const bgParts = hexColors.slice(0, 4).map((hexColor, i) => {
      const c = hexToRgb(hexColor);
      const opacity = i === 0 ? 0.25 : 0.15; // Increased opacity
      const pos = positions[i] || positions[0];
      return `radial-gradient(circle at ${pos}, rgba(${c.r}, ${c.g}, ${c.b}, ${opacity}) 0%, transparent 60%)`;
    });

    root.style.setProperty('--accent-bg-gradient', bgParts.join(', '));

  }, [accentColor, accentGradient, theme]);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth <= 768) {
        setIsHistoryPanelOpen(false);
        setIsSettingsOpen(false);
      } else if (!isSettingsOpen) {
        setIsHistoryPanelOpen(true);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isSettingsOpen]);

  const [currentInput, setCurrentInput] = useState('');

  const handlePromptClick = (promptText: string) => { setCurrentInput(promptText); };
  const handleSend = (message: string, attachments?: Attachment[]) => { sendMessage(message, attachments); setCurrentInput(''); };
  const handleUpdateSettings = (newSettings: Partial<ChatSettings>) => { updateSettings(newSettings); };

  const handleToggleHistory = () => {
    const newState = !isHistoryPanelOpen;
    setIsHistoryPanelOpen(newState);
    if (newState) setIsSettingsOpen(false);
  };

  const handleToggleSettings = () => {
    const newState = !isSettingsOpen;
    setIsSettingsOpen(newState);
    if (newState) setIsHistoryPanelOpen(false);
  };

  const isCenteredNewChat = messages.length === 0 && !showPromptSuggestions;

  const getMainContentClass = () => {
    const classes: string[] = [];
    if (isHistoryPanelOpen) classes.push('history-open');
    if (isSettingsOpen) classes.push('settings-open');
    if (isCenteredNewChat) classes.push('centered-new-chat');
    return classes.join(' ');
  };

  const handleCycleBackground = () => {
    const cycleList = [...INK_REVEAL_BACKGROUNDS.map((bg) => bg.url), 'none'];
    const currentIndex = cycleList.indexOf(inkBackground);
    const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % cycleList.length;
    setInkBackground(cycleList[nextIndex]);
  };

  return (
    <div className="flex w-full flex-col font-sans text-text-primary overflow-hidden" style={{ height: '100dvh', position: 'relative' }}>
      {/* Ink Reveal interactive background */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          overflow: 'hidden',
          pointerEvents: 'none',
        }}
      >
        {inkBackground !== 'none' && (
          <>
            <img
              src={inkBackground}
              alt=""
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
            <InkReveal
              maskColor={theme === 'dark' ? DARK_MASK : LIGHT_MASK}
              trackWindow
            />
          </>
        )}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 2,
            backgroundImage: 'var(--accent-bg-gradient)',
            pointerEvents: 'none',
          }}
        />
      </div>

      <Header
        onToggleSettings={handleToggleSettings}
        onToggleHistory={handleToggleHistory}
        isSettingsOpen={isSettingsOpen}
        isHistoryOpen={isHistoryPanelOpen}
        provider={settings.provider}
        onProviderChange={(provider) => handleUpdateSettings({ provider, model: 'auto' })}
        theme={theme}
        onSetTheme={(nextTheme) => setTheme(nextTheme)}
        inkBackground={inkBackground}
        onCycleBackground={handleCycleBackground}
        showPromptSuggestions={showPromptSuggestions}
        onTogglePromptSuggestions={() => setShowPromptSuggestions((prev) => !prev)}
        onNewChat={startNewChat}
        isLoading={isLoading}
        hasError={Boolean(error)}
      />

      <div className="flex flex-1 overflow-hidden min-h-0 relative" style={{ paddingTop: '73px' }}>
        <HistoryPanel
          sessions={sessions}
          activeSessionId={activeSessionId}
          onNewChat={startNewChat}
          onSwitchChat={switchChat}
          onDeleteChat={deleteChat}
          onTogglePinChat={togglePinChat}
          onRenameChat={renameChat}
          isOpen={isHistoryPanelOpen}
          onToggle={handleToggleHistory}
          onOpenSettings={handleToggleSettings}
        />

        <SettingsPanel
          isOpen={isSettingsOpen}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onClearChat={clearChat}
          onSummarizeChat={summarizeChat}
          onClose={() => setIsSettingsOpen(false)}
          messages={messages}
          currentTheme={theme}
          onToggleTheme={() => setTheme(prev => prev === 'light' ? 'dark' : 'light')}
          onDeleteAllChats={deleteAllSessions}
          accentColor={accentColor}
          accentGradient={accentGradient}
          onAccentChange={(color, gradient) => {
            setAccentColor(color);
            setAccentGradient(gradient);
            // Update Android status bar color dynamically
            const themeColorMeta = document.querySelector('meta[name="theme-color"]');
            if (themeColorMeta) {
              themeColorMeta.setAttribute(
                'content',
                color === 'none' ? (theme === 'dark' ? '#09090b' : '#ffffff') : color
              );
            }
          }}
          inkBackground={inkBackground}
          onInkBackgroundChange={setInkBackground}
          showPromptSuggestions={showPromptSuggestions}
          onTogglePromptSuggestions={(value) => setShowPromptSuggestions(value)}
        />

        <main
          className={`main-content ${getMainContentClass()}`}
        >
          <ChatWindow
            messages={messages}
            isLoading={isLoading}
            error={error}
            onRetry={retryLastMessage}
            onPromptClick={handlePromptClick}
            showPromptSuggestions={showPromptSuggestions}
          />
          <ChatInput
            value={currentInput}
            onChange={setCurrentInput}
            onSend={handleSend}
            isLoading={isLoading}
            settings={settings}
            onUpdateSettings={handleUpdateSettings} // --- Pass update handler ---
            onStop={stopGeneration}
            isEmptyState={messages.length === 0} // --- NEW: Pass empty state ---
          />
        </main>
      </div>
    </div>
  );
};

export default App;