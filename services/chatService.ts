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
      let message =
        response.status === 429
          ? 'ThinkAI is a bit busy right now. Please wait a few seconds and try again.'
          : "I'm having trouble responding right now. Please try again in a moment.";

      try {
        const errJson = await response.json();
        const candidate = typeof errJson?.error === 'string' ? errJson.error : '';
        // Only trust short, safe, non-technical server messages (never org IDs, URLs, or model names)
        const looksInternal = /(org_|https?:|api[\s_-]?key|tokens?|tier|billing|model|quota|exception|trace|groq|gemini|openai)/i.test(candidate);
        if (candidate && candidate.length < 140 && !looksInternal) {
          message = candidate;
        }
      } catch {
        // Keep safe friendly message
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
    const raw = typeof err?.message === 'string' ? err.message : '';
    const looksInternal = !raw || /(org_|https?:|api[\s_-]?key|tokens?|tier|billing|model|quota|fetch|network|json|groq|gemini|openai)/i.test(raw);
    onError(
      new Error(
        looksInternal
          ? "I'm having trouble responding right now. Please try again in a moment."
          : raw
      )
    );
  }
};
