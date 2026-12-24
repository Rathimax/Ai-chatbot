import type { Message, ChatSettings } from '../types';

/**
 * Streams AI responses from our secure server proxy (/api/chat).
 * No API keys are ever loaded or bundled in client-side code.
 */
export const streamChatResponse = async (
  history: Message[],
  settings: ChatSettings,
  onChunk: (chunk: string) => void,
  onComplete: () => void,
  onError: (error: Error) => void,
  signal?: AbortSignal
): Promise<void> => {
  if (signal?.aborted) return;

  try {
    const cleanHistory = history
      .filter(
        (msg) =>
          msg.sender !== 'system' &&
          !msg.error &&
          typeof msg.text === 'string' &&
          msg.text.trim().length > 0
      )
      .slice(-10)
      .map((msg) => ({
        sender: msg.sender,
        text: msg.text,
        attachments: msg.attachments,
      }));

    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: cleanHistory,
        settings: {
          provider: settings.provider,
          temperature: settings.temperature,
          systemPrompt: settings.systemPrompt,
          tone: settings.tone,
        },
      }),
      signal,
    });

    if (!response.ok) {
      let message = `Request failed (HTTP ${response.status})`;
      try {
        const errJson = await response.json();
        if (errJson?.error) message = errJson.error;
      } catch {
        // Fallback to HTTP status message
      }

      if (response.status === 429) {
        const retryAfter = response.headers.get('Retry-After');
        if (retryAfter) {
          message += ` (Try again in ${retryAfter}s)`;
        }
      }

      throw new Error(message);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('No response stream received from server.');
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      if (signal?.aborted) return;
      const { done, value } = await reader.read();
      if (done || signal?.aborted) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data: ')) continue;

        const data = trimmed.slice(6);
        if (data === '[DONE]') {
          onComplete();
          return;
        }

        try {
          const parsed = JSON.parse(data);
          if (parsed.error) {
            throw new Error(parsed.error);
          }
          if (parsed.text) {
            onChunk(parsed.text);
          }
        } catch (parseErr: any) {
          if (parseErr?.message && !String(parseErr.message).includes('JSON')) {
            throw parseErr;
          }
        }
      }
    }

    if (!signal?.aborted) {
      onComplete();
    }
  } catch (err: any) {
    if (signal?.aborted || err?.name === 'AbortError') return;
    onError(err as Error);
  }
};
