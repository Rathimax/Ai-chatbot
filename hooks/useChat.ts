import React, { useState, useEffect } from 'react';
import { streamChatResponse } from '../services/chatService';
import type { Message, ChatSettings, ChatSession, Attachment } from '../types';
import { Sender, ChatProvider } from '../types';
import { DEFAULT_SETTINGS } from '../constants';

// Build clean alternating conversation history for the API,
// excluding errored, empty, or unanswered stopped turns so the AI
// never tries to answer a previously stopped message alongside the new one.
const buildApiHistory = (existingMessages: Message[], newUserMessage: Message): Message[] => {
  const cleaned: Message[] = [];

  for (let i = 0; i < existingMessages.length; i++) {
    const msg = existingMessages[i];
    if (msg.sender === Sender.System || msg.error) continue;

    if (msg.sender === Sender.User) {
      // Look ahead for its paired bot reply
      const next = existingMessages[i + 1];
      if (!next || next.sender !== Sender.Bot) {
        // Unanswered user message (e.g. stopped/orphaned) — skip it
        continue;
      }
      if (next.error || (!next.text.trim() && next.stopped) || !next.text.trim()) {
        // Paired reply failed or was stopped before any text arrived — skip both
        i++;
        continue;
      }
      cleaned.push(msg);
      cleaned.push(next);
      i++;
    }
  }

  cleaned.push(newUserMessage);
  return cleaned;
};

const useChat = () => {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = React.useRef<AbortController | null>(null);
  const activeRequestIdRef = React.useRef<number>(0);
  const activeBotMessageIdRef = React.useRef<{ sessionId: string; messageId: string } | null>(null);

  const activeSession = React.useMemo(() => {
    return sessions.find(s => s.id === activeSessionId) || null;
  }, [sessions, activeSessionId]);

  const messages = activeSession?.messages || [];
  const settings = activeSession?.settings || { ...DEFAULT_SETTINGS };

  useEffect(() => {
    try {
      const storedSessions = localStorage.getItem('chatSessions');
      if (storedSessions) {
        const parsedSessions = JSON.parse(storedSessions);
        if (Array.isArray(parsedSessions) && parsedSessions.length > 0) {
          const validProviders = Object.values(ChatProvider);
          const sanitizedSessions: ChatSession[] = parsedSessions.map((s: ChatSession) => ({
            ...s,
            messages: (s.messages || []).map((m: Message) =>
              m.sender === Sender.Bot && !m.text?.trim() && !m.error
                ? { ...m, stopped: true }
                : m
            ),
            settings: {
              ...DEFAULT_SETTINGS,
              ...s.settings,
              provider: validProviders.includes(s.settings?.provider)
                ? s.settings.provider
                : ChatProvider.Gemini,
              model: 'auto',
            },
          }));
          setSessions(sanitizedSessions);
          const storedActiveId = localStorage.getItem('activeChatSessionId');
          const activeIdIsValid = sanitizedSessions.some((s: ChatSession) => s.id === storedActiveId);
          setActiveSessionId(storedActiveId && activeIdIsValid ? storedActiveId : sanitizedSessions[0].id);
        } else {
          startNewChat();
        }
      } else {
        startNewChat();
      }
    } catch (e) {
      console.error("Failed to load sessions:", e);
      startNewChat();
    }
  }, []);

  useEffect(() => {
    if (sessions.length > 0) {
      try {
        localStorage.setItem('chatSessions', JSON.stringify(sessions));
        if (activeSessionId) localStorage.setItem('activeChatSessionId', activeSessionId);
      } catch (e) {
        console.error("Failed to save sessions:", e);
      }
    }
  }, [sessions, activeSessionId]);

  const markBotMessageStopped = (target: { sessionId: string; messageId: string } | null) => {
    if (!target) return;
    setSessions(prev =>
      prev.map(s => {
        if (s.id !== target.sessionId) return s;
        return {
          ...s,
          messages: s.messages.map(m =>
            m.id === target.messageId && !m.error
              ? { ...m, stopped: true }
              : m
          ),
        };
      })
    );
  };

  const abortActiveRequest = () => {
    activeRequestIdRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    const pendingBot = activeBotMessageIdRef.current;
    activeBotMessageIdRef.current = null;
    markBotMessageStopped(pendingBot);
    setIsLoading(false);
  };

  const sendMessage = async (text: string, attachments?: Attachment[]) => {
    if (!activeSessionId) return;

    // Cleanly cancel any in-flight request and mark its placeholder stopped
    if (abortControllerRef.current || activeBotMessageIdRef.current) {
      abortActiveRequest();
    }

    const sessionId = activeSessionId;
    const requestId = ++activeRequestIdRef.current;
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    const now = Date.now();
    const newUserMessage: Message = {
      id: now.toString(),
      sender: Sender.User,
      text,
      timestamp: new Date().toLocaleTimeString(),
      attachments,
    };
    const botMessageId = (now + 1).toString();
    const botMessagePlaceholder: Message = {
      id: botMessageId,
      sender: Sender.Bot,
      text: '',
      timestamp: new Date().toLocaleTimeString(),
    };
    activeBotMessageIdRef.current = { sessionId, messageId: botMessageId };

    const currentSession = sessions.find(s => s.id === sessionId);
    const history = buildApiHistory(currentSession ? currentSession.messages : [], newUserMessage);

    setSessions(prev =>
      prev.map(s =>
        s.id === sessionId
          ? { ...s, messages: [...s.messages, newUserMessage, botMessagePlaceholder] }
          : s
      )
    );
    setIsLoading(true);
    setError(null);

    const isStale = () => requestId !== activeRequestIdRef.current || abortController.signal.aborted;

    await streamChatResponse(
      history,
      settings,
      (chunk) => {
        if (isStale()) return;
        setSessions(prev =>
          prev.map(s => {
            if (s.id !== sessionId) return s;
            return {
              ...s,
              messages: s.messages.map(m =>
                m.id === botMessageId ? { ...m, text: m.text + chunk } : m
              ),
            };
          })
        );
      },
      async () => {
        if (isStale()) return;
        setIsLoading(false);
        abortControllerRef.current = null;
        activeBotMessageIdRef.current = null;

        // Auto-title trigger on the first completed reply
        const shouldTitle = currentSession && currentSession.title === 'New Chat' && history.length >= 1;
        if (shouldTitle) {
          try {
            const { generateTitle } = await import('../services/titleService');
            const newTitle = await generateTitle(history, settings);
            if (newTitle) {
              setSessions(prev =>
                prev.map(s => (s.id === sessionId && s.title === 'New Chat' ? { ...s, title: newTitle } : s))
              );
            }
          } catch (e) {
            console.error("Auto-title failed", e);
          }
        }
      },
      (err) => {
        // Ignore stale or intentionally aborted requests (including Safari's "Load failed")
        if (isStale() || err.name === 'AbortError') return;

        const friendlyMsg =
          err.message || "I'm having trouble responding right now. Please try again in a moment.";
        setError(friendlyMsg);
        setIsLoading(false);
        abortControllerRef.current = null;
        activeBotMessageIdRef.current = null;
        setSessions(prev =>
          prev.map(s =>
            s.id === sessionId
              ? {
                  ...s,
                  messages: s.messages.map(m =>
                    m.id === botMessageId ? { ...m, text: friendlyMsg, error: true } : m
                  ),
                }
              : s
          )
        );
      },
      abortController.signal
    );
  };

  const stopGeneration = () => {
    abortActiveRequest();
  };

  const startNewChat = () => {
    abortActiveRequest();
    setError(null);
    const currentSession = sessions.find(s => s.id === activeSessionId);
    const newSession: ChatSession = {
      id: `session_${Date.now().toString()}`,
      title: 'New Chat',
      messages: [],
      settings: { ...DEFAULT_SETTINGS },
    };

    setSessions(prev => {
      const cleanedSessions = prev.filter(s => {
        if (s.id === currentSession?.id && s.messages.length === 0) {
          return false;
        }
        return true;
      });
      return [newSession, ...cleanedSessions];
    });

    setActiveSessionId(newSession.id);
  };

  const switchChat = (sessionId: string) => {
    if (sessionId !== activeSessionId) {
      abortActiveRequest();
      setError(null);
    }
    const departingSession = sessions.find(s => s.id === activeSessionId);
    if (departingSession && departingSession.messages.length === 0) {
      setSessions(prev => prev.filter(s => s.id !== departingSession.id));
    }
    setActiveSessionId(sessionId);
  };

  const deleteChat = (sessionId: string) => {
    if (activeSessionId === sessionId) {
      abortActiveRequest();
      setError(null);
    }
    const remainingSessions = sessions.filter(s => s.id !== sessionId);
    setSessions(remainingSessions);
    if (activeSessionId === sessionId) {
      if (remainingSessions.length > 0) {
        setActiveSessionId(remainingSessions[0].id);
      } else {
        startNewChat();
      }
    }
  };

  const togglePinChat = (sessionId: string) => {
    setSessions(prev =>
      prev.map(s => (s.id === sessionId ? { ...s, pinned: !s.pinned } : s))
    );
  };

  const renameChat = (sessionId: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    setSessions(prev =>
      prev.map(s => (s.id === sessionId ? { ...s, title: trimmed } : s))
    );
  };

  const deleteAllSessions = () => {
    abortActiveRequest();
    setError(null);
    setSessions([]);
    localStorage.removeItem('chatSessions');
    localStorage.removeItem('activeChatSessionId');
    startNewChat();
  };

  const clearChat = () => {
    if (!activeSessionId) return;
    abortActiveRequest();
    setError(null);
    setSessions(prev => prev.map(s => (s.id === activeSessionId ? { ...s, messages: [] } : s)));
  };

  const updateSettings = (newSettings: Partial<ChatSettings>) => {
    if (!activeSessionId) return;
    setSessions(prev =>
      prev.map(s =>
        s.id === activeSessionId ? { ...s, settings: { ...s.settings, ...newSettings } } : s
      )
    );
  };

  const retryLastMessage = () => {
    if (!activeSessionId || messages.length === 0) return;
    const lastUserMessage = [...messages].reverse().find(m => m.sender === Sender.User);
    if (lastUserMessage) {
      const idx = messages.findIndex(m => m.id === lastUserMessage.id);
      const trimmedHistory = idx >= 0 ? messages.slice(0, idx) : [];
      setSessions(prev =>
        prev.map(s => (s.id === activeSessionId ? { ...s, messages: trimmedHistory } : s))
      );
      setTimeout(() => sendMessage(lastUserMessage.text, lastUserMessage.attachments), 50);
    }
  };

  const summarizeChat = () => {
    alert("Summarize feature is not implemented yet.");
  };

  return {
    sessions,
    activeSessionId,
    messages,
    isLoading,
    error,
    settings,
    sendMessage,
    stopGeneration,
    clearChat,
    summarizeChat,
    updateSettings,
    retryLastMessage,
    startNewChat,
    switchChat,
    deleteChat,
    togglePinChat,
    renameChat,
    deleteAllSessions,
  };
};

export default useChat;
