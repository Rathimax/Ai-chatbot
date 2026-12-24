import React, { useState, useRef, useEffect, Fragment } from 'react';

interface ChatSessionItem {
  id: string;
  title: string;
  pinned?: boolean;
}

interface HistoryPanelProps {
  sessions: ChatSessionItem[];
  activeSessionId: string | null;
  isOpen: boolean;
  onNewChat: () => void;
  onSwitchChat: (sessionId: string) => void;
  onDeleteChat: (sessionId: string) => void;
  onTogglePinChat: (sessionId: string) => void;
  onRenameChat: (sessionId: string, newTitle: string) => void;
  onToggle: () => void;
  onOpenSettings: () => void;
}

const LONG_PRESS_MS = 450;
const MOVE_CANCEL_PX = 8;

const PlusIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const SidebarCloseIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15 18l-6-6 6-6" />
  </svg>
);

const PinIcon: React.FC<{ filled?: boolean; size?: number }> = ({ filled, size = 15 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 17v5" />
    <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
  </svg>
);

const RenameIcon: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
  </svg>
);

const TrashIcon: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 6h18" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
    <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </svg>
);

const SettingsIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

const HistoryPanel: React.FC<HistoryPanelProps> = ({
  sessions,
  activeSessionId,
  isOpen,
  onNewChat,
  onSwitchChat,
  onDeleteChat,
  onTogglePinChat,
  onRenameChat,
  onToggle,
  onOpenSettings,
}) => {
  const [menuSessionId, setMenuSessionId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const pressTimerRef = useRef<number | null>(null);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const pinnedSessions = sessions.filter((s) => s.pinned);
  const recentSessions = sessions.filter((s) => !s.pinned);

  const clearPressTimer = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    pressOriginRef.current = null;
  };

  useEffect(() => {
    return () => clearPressTimer();
  }, []);

  useEffect(() => {
    if (renamingId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renamingId]);

  useEffect(() => {
    if (!menuSessionId) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuSessionId(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuSessionId(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuSessionId]);

  const startLongPress = (sessionId: string, clientX: number, clientY: number) => {
    if (renamingId === sessionId) return;
    clearPressTimer();
    longPressTriggeredRef.current = false;
    pressOriginRef.current = { x: clientX, y: clientY };
    pressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setMenuSessionId(sessionId);
      pressTimerRef.current = null;
      if (navigator.vibrate) {
        try {
          navigator.vibrate(18);
        } catch {
          // Ignore vibrate errors on unsupported devices
        }
      }
    }, LONG_PRESS_MS);
  };

  const handleMoveCancel = (clientX: number, clientY: number) => {
    const origin = pressOriginRef.current;
    if (!origin) return;
    if (
      Math.abs(clientX - origin.x) > MOVE_CANCEL_PX ||
      Math.abs(clientY - origin.y) > MOVE_CANCEL_PX
    ) {
      clearPressTimer();
    }
  };

  const commitRename = (sessionId: string) => {
    if (renameValue.trim()) {
      onRenameChat(sessionId, renameValue.trim());
    }
    setRenamingId(null);
    setRenameValue('');
  };

  const startRename = (session: ChatSessionItem) => {
    setMenuSessionId(null);
    setRenamingId(session.id);
    setRenameValue(session.title || 'New Chat');
  };

  const renderSessionRow = (session: ChatSessionItem) => {
    const isActive = session.id === activeSessionId;
    const isMenuOpen = menuSessionId === session.id;
    const isRenaming = renamingId === session.id;

    return (
      <div
        key={session.id}
        className={`history-item-wrapper ${isActive ? 'active' : ''} ${isMenuOpen ? 'menu-open' : ''}`}
        onContextMenu={(e) => {
          e.preventDefault();
          clearPressTimer();
          setMenuSessionId(session.id);
        }}
        onTouchStart={(e) => {
          const touch = e.touches[0];
          if (touch) startLongPress(session.id, touch.clientX, touch.clientY);
        }}
        onTouchMove={(e) => {
          const touch = e.touches[0];
          if (touch) handleMoveCancel(touch.clientX, touch.clientY);
        }}
        onTouchEnd={clearPressTimer}
        onTouchCancel={clearPressTimer}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          startLongPress(session.id, e.clientX, e.clientY);
        }}
        onMouseMove={(e) => handleMoveCancel(e.clientX, e.clientY)}
        onMouseUp={clearPressTimer}
        onMouseLeave={clearPressTimer}
      >
        {isRenaming ? (
          <input
            ref={renameInputRef}
            type="text"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onBlur={() => commitRename(session.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitRename(session.id);
              } else if (e.key === 'Escape') {
                setRenamingId(null);
                setRenameValue('');
              }
            }}
            className="history-rename-input"
            aria-label="Rename chat"
          />
        ) : (
          <button
            type="button"
            className="history-item-button"
            onClick={() => {
              if (longPressTriggeredRef.current) {
                longPressTriggeredRef.current = false;
                return;
              }
              if (menuSessionId) {
                setMenuSessionId(null);
                return;
              }
              onSwitchChat(session.id);
            }}
          >
            {session.pinned && (
              <span className="history-pin-indicator" aria-label="Pinned">
                <PinIcon filled size={12} />
              </span>
            )}
            <span className="history-item-title">{session.title || 'New Chat'}</span>
          </button>
        )}

        {isMenuOpen && (
          <div
            ref={menuRef}
            className="history-action-menu"
            role="menu"
            aria-label="Chat actions"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              role="menuitem"
              className="history-action-item"
              onClick={() => {
                onTogglePinChat(session.id);
                setMenuSessionId(null);
              }}
            >
              <PinIcon filled={session.pinned} />
              <span>{session.pinned ? 'Unpin' : 'Pin'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="history-action-item"
              onClick={() => startRename(session)}
            >
              <RenameIcon />
              <span>Rename</span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="history-action-item danger"
              onClick={() => {
                setMenuSessionId(null);
                onDeleteChat(session.id);
              }}
            >
              <TrashIcon />
              <span>Delete</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <Fragment>
      <aside className={`history-panel ${!isOpen ? 'closed' : ''}`}>
        <div className="history-header">
          <button type="button" className="new-chat-button" onClick={onNewChat}>
            <PlusIcon />
            <span>New Chat</span>
          </button>

          <button
            type="button"
            className="close-history-button"
            onClick={onToggle}
            aria-label="Close sidebar"
          >
            <SidebarCloseIcon />
          </button>
        </div>

        <nav className="history-list" aria-label="Chat history">
          {pinnedSessions.length > 0 && (
            <>
              <div className="history-group-label">Pinned</div>
              {pinnedSessions.map(renderSessionRow)}
              {recentSessions.length > 0 && <div className="history-group-label">Recent</div>}
            </>
          )}
          {recentSessions.map(renderSessionRow)}
        </nav>

        <div className="history-footer">
          <button
            type="button"
            className="history-settings-button"
            onClick={() => {
              onToggle();
              onOpenSettings();
            }}
          >
            <SettingsIcon />
            <span>Settings</span>
          </button>
        </div>
      </aside>

      {isOpen && <div onClick={onToggle} className="history-overlay" />}
    </Fragment>
  );
};

export default HistoryPanel;
