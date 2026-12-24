import React, { useRef, useEffect, useState } from 'react';
import type { ChatSettings, Attachment } from '../types';

interface ChatInputProps {
  value: string;
  onChange: (newText: string) => void;
  onSend: (text: string, attachments?: Attachment[]) => void;
  isLoading: boolean;
  settings: ChatSettings;
  onUpdateSettings?: (settings: Partial<ChatSettings>) => void;
  onStop?: () => void;
  isEmptyState?: boolean;
}

const TONE_OPTIONS = ['Formal', 'Friendly', 'Professional'] as const;

const ChatInput: React.FC<ChatInputProps> = ({
  value,
  onChange,
  onSend,
  isLoading,
  settings,
  onUpdateSettings,
  onStop,
  isEmptyState,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const toneMenuRef = useRef<HTMLDivElement>(null);

  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [showToneMenu, setShowToneMenu] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const canSend = (value.trim().length > 0 || attachments.length > 0) && !isLoading;
  const activeTone = settings.tone || 'Formal';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    onSend(value, attachments);
    setAttachments([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e as unknown as React.FormEvent);
    }
  };

  // Auto-grow textarea up to a comfortable max height
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    const nextHeight = Math.min(textarea.scrollHeight, 180);
    textarea.style.height = `${nextHeight}px`;
    textarea.style.overflowY = textarea.scrollHeight > 180 ? 'auto' : 'hidden';
  }, [value]);

  // Close tone menu on outside click or Escape
  useEffect(() => {
    if (!showToneMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (toneMenuRef.current && !toneMenuRef.current.contains(e.target as Node)) {
        setShowToneMenu(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowToneMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showToneMenu]);

  const handleToneSelect = (selected: string) => {
    onUpdateSettings?.({ tone: selected });
    setShowToneMenu(false);
  };

  const appendFiles = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result !== 'string') return;
        setAttachments((prev) => [
          ...prev,
          { name: file.name, type: file.type, data: reader.result as string },
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    appendFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    appendFiles(e.dataTransfer.files);
  };

  return (
    <div className="chat-input-area">
      <div className="chat-input-inner">
        <form onSubmit={handleSubmit}>
          <div
            className={`composer-card ${isEmptyState ? 'is-empty' : ''} ${isDragging ? 'is-dragging' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            {attachments.length > 0 && (
              <div className="composer-attachments">
                {attachments.map((att, i) => {
                  const isImage = att.type.startsWith('image/');
                  return (
                    <div key={`${att.name}-${i}`} className="composer-attachment-chip">
                      {isImage ? (
                        <img src={att.data} alt={att.name} className="composer-attachment-thumb" />
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <polyline points="14 2 14 8 20 8" />
                        </svg>
                      )}
                      <span className="composer-attachment-name">{att.name}</span>
                      <button
                        type="button"
                        className="composer-attachment-remove"
                        aria-label={`Remove ${att.name}`}
                        onClick={() => setAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                          <path d="M18 6L6 18M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="How can ThinkAI help you today?"
              className="composer-textarea"
              rows={1}
              disabled={isLoading}
            />

            <div className="composer-toolbar">
              {/* Left: Tone Selector */}
              <div className="relative" ref={toneMenuRef}>
                <button
                  type="button"
                  className={`composer-tone-btn ${showToneMenu ? 'is-open' : ''}`}
                  onClick={() => setShowToneMenu((prev) => !prev)}
                  aria-haspopup="listbox"
                  aria-expanded={showToneMenu}
                  title="Response tone"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
                    <path d="M4 6h16M4 12h10M4 18h14" />
                  </svg>
                  <span>{activeTone}</span>
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`composer-chevron ${showToneMenu ? 'is-rotated' : ''}`}
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>

                {showToneMenu && (
                  <div className="tone-dropdown-menu" role="listbox" aria-label="Select response tone">
                    {TONE_OPTIONS.map((option) => {
                      const isActive = activeTone === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onClick={() => handleToneSelect(option)}
                          className={`tone-option ${isActive ? 'active' : ''}`}
                        >
                          <span>{option}</span>
                          {isActive && (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M20 6L9 17l-5-5" />
                            </svg>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right: Attachments + Send / Stop */}
              <div className="composer-actions">
                <input
                  type="file"
                  accept="image/*"
                  ref={imageInputRef}
                  style={{ display: 'none' }}
                  onChange={handleFileChange}
                />
                <input
                  type="file"
                  multiple
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  onChange={handleFileChange}
                />

                <button
                  type="button"
                  className="composer-icon-btn"
                  aria-label="Add image"
                  title="Add image"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={isLoading}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                    <circle cx="12" cy="13" r="3" />
                  </svg>
                </button>

                <button
                  type="button"
                  className="composer-icon-btn"
                  aria-label="Attach file"
                  title="Attach file"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                  </svg>
                </button>

                <span className="composer-divider" aria-hidden="true" />

                {isLoading && onStop ? (
                  <button
                    type="button"
                    onClick={onStop}
                    className="composer-stop-btn"
                    title="Stop generating"
                    aria-label="Stop generating"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="4" y="4" width="16" height="16" rx="3" />
                    </svg>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!canSend}
                    className={`composer-send-btn ${canSend ? 'is-ready' : ''}`}
                    aria-label="Send message"
                    title="Send message"
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 19V5M5 12l7-7 7 7" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          </div>
        </form>

        <p className="chat-input-disclaimer">
          {isEmptyState
            ? 'Please double-check responses.'
            : `${settings.provider} · Press Enter to send, Shift+Enter for new line`}
        </p>
      </div>
    </div>
  );
};

export default ChatInput;
