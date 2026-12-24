export interface ServerEnv {
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  ALLOWED_ORIGINS?: string;
  RATE_LIMIT_PER_MIN?: string;
  RATE_LIMIT_PER_HOUR?: string;
  RATE_LIMIT_GLOBAL_DAILY?: string;
}

interface IncomingAttachment {
  name?: string;
  type?: string;
  data?: string;
}

interface IncomingMessage {
  sender?: string;
  text?: string;
  error?: boolean;
  stopped?: boolean;
  attachments?: IncomingAttachment[];
}

interface IncomingSettings {
  provider?: string;
  temperature?: number;
  systemPrompt?: string;
  tone?: string;
}

interface IncomingPayload {
  messages?: IncomingMessage[];
  settings?: IncomingSettings;
}

interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  reason?: string;
}

const MAX_BODY_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_MESSAGES = 10;
const MAX_MESSAGE_CHARS = 4000;
const MAX_SYSTEM_PROMPT_CHARS = 1000;
const MAX_ATTACHMENTS_PER_MSG = 3;
const MAX_ATTACHMENT_DATA_CHARS = 2 * 1024 * 1024; // ~1.5 MB binary
const ALLOWED_ATTACHMENT_TYPES = /^(image\/(png|jpeg|jpg|webp|gif)|text\/plain|application\/pdf)$/i;

const GROQ_PREFERRED_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];

let cachedGroqModels: { models: string[]; fetchedAt: number } | null = null;
const GROQ_MODEL_CACHE_MS = 60 * 60 * 1000; // 1 hour

const friendlyErrorForStatus = (status: number): string => {
  if (status === 429) {
    return 'ThinkAI is a bit busy right now. Please wait a few seconds and try again.';
  }
  if (status === 400 || status === 413) {
    return "I couldn't process that message. Please try shortening it and send again.";
  }
  return "I'm having trouble responding right now. Please try again in a moment.";
};

// In-memory rate-limit buckets (used for local dev or when Upstash isn't configured)
const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

const parsePositiveInt = (raw: string | undefined, fallback: number): number => {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

const getClientIp = (req: Request): string => {
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return 'local';
};

const isOriginAllowed = (req: Request, env: ServerEnv): boolean => {
  const origin = req.headers.get('origin');
  if (!origin) return true; // Same-origin non-CORS or server-to-server

  try {
    const originUrl = new URL(origin);
    const reqUrl = new URL(req.url);
    if (originUrl.host === reqUrl.host) return true;
    if (originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1') {
      return true;
    }

    if (env.ALLOWED_ORIGINS) {
      const allowed = env.ALLOWED_ORIGINS.split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean);
      if (allowed.includes(origin.replace(/\/+$/, ''))) {
        return true;
      }
    }
  } catch {
    return false;
  }

  return false;
};

const buildCorsHeaders = (req: Request): Record<string, string> => {
  const origin = req.headers.get('origin');
  return {
    ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
};

const jsonResponse = (
  body: Record<string, unknown>,
  status: number,
  extraHeaders: Record<string, string> = {}
): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });

const checkMemoryLimit = (key: string, limit: number, windowSeconds: number): RateLimitResult => {
  const now = Date.now();
  const existing = memoryBuckets.get(key);

  if (!existing || existing.resetAt <= now) {
    // Periodic cleanup so map stays small
    if (memoryBuckets.size > 2000) {
      for (const [k, v] of memoryBuckets.entries()) {
        if (v.resetAt <= now) memoryBuckets.delete(k);
      }
    }
    const resetAt = now + windowSeconds * 1000;
    memoryBuckets.set(key, { count: 1, resetAt });
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: windowSeconds,
    };
  }

  existing.count += 1;
  const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  return {
    allowed: existing.count <= limit,
    limit,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds,
  };
};

const checkUpstashLimit = async (
  env: ServerEnv,
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult | null> => {
  const url = env.UPSTASH_REDIS_REST_URL?.replace(/\/+$/, '');
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  try {
    const res = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', key],
        ['EXPIRE', key, String(windowSeconds), 'NX'],
        ['TTL', key],
      ]),
    });

    if (!res.ok) return null;
    const data = await res.json();
    const count = Number(data?.[0]?.result ?? 1);
    const ttlRaw = Number(data?.[2]?.result ?? windowSeconds);
    const retryAfterSeconds = ttlRaw > 0 ? ttlRaw : windowSeconds;

    return {
      allowed: count <= limit,
      limit,
      remaining: Math.max(0, limit - count),
      retryAfterSeconds,
    };
  } catch {
    return null;
  }
};

const enforceRateLimits = async (ip: string, env: ServerEnv): Promise<RateLimitResult> => {
  const perMin = parsePositiveInt(env.RATE_LIMIT_PER_MIN, 8);
  const perHour = parsePositiveInt(env.RATE_LIMIT_PER_HOUR, 40);
  const globalDaily = parsePositiveInt(env.RATE_LIMIT_GLOBAL_DAILY, 500);

  const checks: Array<{ key: string; limit: number; windowSec: number; reason: string }> = [
    { key: `rl:min:${ip}`, limit: perMin, windowSec: 60, reason: 'Too many requests per minute. Please slow down.' },
    { key: `rl:hr:${ip}`, limit: perHour, windowSec: 3600, reason: 'Hourly message limit reached. Please try again later.' },
    { key: 'rl:global:day', limit: globalDaily, windowSec: 86400, reason: 'Daily service limit reached. Please try again tomorrow.' },
  ];

  let tightest: RateLimitResult = {
    allowed: true,
    limit: perMin,
    remaining: perMin,
    retryAfterSeconds: 60,
  };

  for (const check of checks) {
    const result =
      (await checkUpstashLimit(env, check.key, check.limit, check.windowSec)) ??
      checkMemoryLimit(check.key, check.limit, check.windowSec);

    if (!result.allowed) {
      return { ...result, reason: check.reason };
    }
    if (check.key.startsWith('rl:min:')) {
      tightest = result;
    }
  }

  return tightest;
};

const buildSystemPrompt = (settings: IncomingSettings): string => {
  let prompt = (settings.systemPrompt || '').slice(0, MAX_SYSTEM_PROMPT_CHARS);
  const tone = typeof settings.tone === 'string' ? settings.tone.slice(0, 40) : '';
  if (tone) {
    prompt += `\nResponse Tone: ${tone}`;
  }
  return prompt.trim();
};

const GEMINI_DEFAULT_MODEL = 'gemini-flash-latest';
const GEMINI_FALLBACK_MODEL = 'gemini-2.5-flash';
const GROQ_FALLBACK_MODEL = 'openai/gpt-oss-120b';

const resolveGroqModelCandidates = async (apiKey: string, signal?: AbortSignal): Promise<string[]> => {
  if (cachedGroqModels && Date.now() - cachedGroqModels.fetchedAt < GROQ_MODEL_CACHE_MS) {
    return cachedGroqModels.models;
  }

  const nonChatPattern = /(whisper|orpheus|guard|safeguard|embed|tts|rerank|playai|distil)/i;

  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal,
    });
    if (res.ok) {
      const json = await res.json();
      const discovered: string[] = (json.data || [])
        .filter((m: any) => m && m.id && m.active !== false && !nonChatPattern.test(m.id))
        .sort((a: any, b: any) => (b.created || 0) - (a.created || 0))
        .map((m: any) => m.id);

      // Prefer higher-quota flagship models first, then newest remaining chat models
      const ordered = [
        ...GROQ_PREFERRED_MODELS.filter((id) => discovered.includes(id)),
        ...discovered.filter((id) => !GROQ_PREFERRED_MODELS.includes(id)),
      ].slice(0, 4);

      if (ordered.length > 0) {
        cachedGroqModels = { models: ordered, fetchedAt: Date.now() };
        return ordered;
      }
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
  }

  const fallbackList = [GROQ_FALLBACK_MODEL, 'openai/gpt-oss-20b'];
  cachedGroqModels = { models: fallbackList, fetchedAt: Date.now() };
  return fallbackList;
};

const encodeSseChunk = (encoder: TextEncoder, text: string): Uint8Array =>
  encoder.encode(`data: ${JSON.stringify({ text })}\n\n`);

const encodeSseError = (encoder: TextEncoder, message: string): Uint8Array =>
  encoder.encode(`data: ${JSON.stringify({ error: message })}\n\n`);

const encodeSseDone = (encoder: TextEncoder): Uint8Array =>
  encoder.encode('data: [DONE]\n\n');

const streamFromGroq = async (
  messages: IncomingMessage[],
  settings: IncomingSettings,
  temperature: number,
  apiKey: string,
  signal: AbortSignal,
  rateHeaders: Record<string, string>
): Promise<Response | null> => {
  const candidates = await resolveGroqModelCandidates(apiKey, signal);
  const systemPrompt = buildSystemPrompt(settings);

  const apiMessages: Array<{ role: string; content: string }> = [];
  if (systemPrompt) {
    apiMessages.push({ role: 'system', content: systemPrompt });
  }
  for (const msg of messages) {
    apiMessages.push({
      role: msg.sender === 'user' ? 'user' : 'assistant',
      content: (msg.text || '').slice(0, MAX_MESSAGE_CHARS),
    });
  }

  let upstream: Response | null = null;
  let lastStatus = 502;

  for (const model of candidates) {
    if (signal.aborted) break;
    const attempt = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: apiMessages,
        temperature,
        stream: true,
      }),
      signal,
    });

    if (attempt.ok && attempt.body) {
      upstream = attempt;
      break;
    }

    lastStatus = attempt.status || 502;
    const errText = await attempt.text().catch(() => '');
    console.error(`[ThinkAI][Groq] model=${model} status=${lastStatus}:`, errText.slice(0, 300));

    if (lastStatus === 404 || lastStatus === 400) {
      cachedGroqModels = null;
    }
    // Retry next Groq model on rate-limit, deprecated model, or temporary server issues
    if (![400, 404, 429, 500, 502, 503, 504].includes(lastStatus)) {
      break;
    }
  }

  if (!upstream || !upstream.body) {
    // Signal caller that Groq failed so it can seamlessly fail over to Gemini
    return null;
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();

  const stream = new ReadableStream({
    async start(controller) {
      let buffer = '';
      try {
        while (true) {
          if (signal.aborted) break;
          const { done, value } = await reader.read();
          if (done || signal.aborted) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data: ')) continue;
            const data = trimmed.slice(6);
            if (data === '[DONE]') {
              controller.enqueue(encodeSseDone(encoder));
              controller.close();
              return;
            }
            try {
              const json = JSON.parse(data);
              const content = json.choices?.[0]?.delta?.content;
              if (content) {
                controller.enqueue(encodeSseChunk(encoder, content));
              }
            } catch {
              // Skip partial SSE JSON
            }
          }
        }
        controller.enqueue(encodeSseDone(encoder));
      } catch (err: any) {
        if (!signal.aborted && err?.name !== 'AbortError') {
          console.error('[ThinkAI][Groq stream]', err);
          controller.enqueue(encodeSseError(encoder, 'I lost connection mid-reply. Please try again.'));
        }
      } finally {
        reader.cancel().catch(() => {});
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      }
    },
    cancel() {
      reader.cancel().catch(() => {});
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      ...rateHeaders,
    },
  });
};

const callGeminiUpstream = async (
  messages: IncomingMessage[],
  settings: IncomingSettings,
  temperature: number,
  apiKey: string,
  model: string,
  signal: AbortSignal
): Promise<Response> => {
  const contents = messages.map((msg) => {
    const parts: any[] = [{ text: (msg.text || '').slice(0, MAX_MESSAGE_CHARS) }];
    if (Array.isArray(msg.attachments)) {
      for (const att of msg.attachments.slice(0, MAX_ATTACHMENTS_PER_MSG)) {
        if (
          typeof att?.data === 'string' &&
          typeof att?.type === 'string' &&
          ALLOWED_ATTACHMENT_TYPES.test(att.type) &&
          att.data.length <= MAX_ATTACHMENT_DATA_CHARS
        ) {
          const base64Data = att.data.split(',')[1];
          if (base64Data) {
            parts.push({ inlineData: { mimeType: att.type, data: base64Data } });
          }
        }
      }
    }
    return {
      role: msg.sender === 'user' ? 'user' : 'model',
      parts,
    };
  });

  const body: any = {
    contents,
    generationConfig: { temperature, topP: 0.95, topK: 40 },
  };
  const systemPrompt = buildSystemPrompt(settings);
  if (systemPrompt) {
    body.systemInstruction = { parts: [{ text: systemPrompt }] };
  }

  return fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    }
  );
};

const streamFromGemini = async (
  messages: IncomingMessage[],
  settings: IncomingSettings,
  temperature: number,
  apiKey: string,
  signal: AbortSignal,
  rateHeaders: Record<string, string>
): Promise<Response | null> => {
  const modelsToTry = [GEMINI_DEFAULT_MODEL, GEMINI_FALLBACK_MODEL];
  let upstream: Response | null = null;

  for (const model of modelsToTry) {
    if (signal.aborted) break;
    const attempt = await callGeminiUpstream(
      messages,
      settings,
      temperature,
      apiKey,
      model,
      signal
    );

    if (attempt.ok && attempt.body) {
      upstream = attempt;
      break;
    }

    const errText = await attempt.text().catch(() => '');
    console.error(`[ThinkAI][Gemini] model=${model} status=${attempt.status}:`, errText.slice(0, 300));

    if (![400, 404, 429, 500, 502, 503, 504].includes(attempt.status)) {
      break;
    }
  }

  if (!upstream || !upstream.body) {
    return null;
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();

  const stream = new ReadableStream({
    async start(controller) {
      let buffer = '';
      try {
        while (true) {
          if (signal.aborted) break;
          const { done, value } = await reader.read();
          if (done || signal.aborted) break;

          buffer += decoder.decode(value, { stream: true });

          while (buffer.length > 0) {
            buffer = buffer.trim();
            if (buffer.startsWith('[')) buffer = buffer.slice(1).trim();
            if (buffer.startsWith(',')) buffer = buffer.slice(1).trim();
            if (buffer.startsWith(']')) {
              controller.enqueue(encodeSseDone(encoder));
              controller.close();
              return;
            }

            let braceCount = 0;
            let inString = false;
            let escapeNext = false;
            let objStart = -1;
            let objEnd = -1;

            for (let i = 0; i < buffer.length; i++) {
              const ch = buffer[i];
              if (escapeNext) {
                escapeNext = false;
                continue;
              }
              if (ch === '\\') {
                escapeNext = true;
                continue;
              }
              if (ch === '"') {
                inString = !inString;
                continue;
              }
              if (!inString) {
                if (ch === '{') {
                  if (braceCount === 0) objStart = i;
                  braceCount++;
                } else if (ch === '}') {
                  braceCount--;
                  if (braceCount === 0) {
                    objEnd = i + 1;
                    break;
                  }
                }
              }
            }

            if (objStart >= 0 && objEnd > objStart) {
              const jsonStr = buffer.slice(objStart, objEnd);
              buffer = buffer.slice(objEnd);
              try {
                const json = JSON.parse(jsonStr);
                const parts = json.candidates?.[0]?.content?.parts;
                if (Array.isArray(parts)) {
                  for (const part of parts) {
                    if (part.text) {
                      controller.enqueue(encodeSseChunk(encoder, part.text));
                    }
                  }
                }
              } catch {
                buffer = jsonStr + buffer;
                break;
              }
            } else {
              break;
            }
          }
        }
        controller.enqueue(encodeSseDone(encoder));
      } catch (err: any) {
        if (!signal.aborted && err?.name !== 'AbortError') {
          console.error('[ThinkAI][Groq stream]', err);
          controller.enqueue(encodeSseError(encoder, 'I lost connection mid-reply. Please try again.'));
        }
      } finally {
        reader.cancel().catch(() => {});
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      }
    },
    cancel() {
      reader.cancel().catch(() => {});
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      ...rateHeaders,
    },
  });
};

export const handleChatRequest = async (req: Request, env: ServerEnv): Promise<Response> => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    if (!isOriginAllowed(req, env)) {
      return jsonResponse({ error: 'Origin not allowed' }, 403);
    }
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, {
      ...corsHeaders,
      Allow: 'POST, OPTIONS',
    });
  }

  if (!isOriginAllowed(req, env)) {
    return jsonResponse({ error: 'Forbidden origin' }, 403);
  }

  // Enforce IP & global rate limits
  const ip = getClientIp(req);
  const rate = await enforceRateLimits(ip, env);
  const rateHeaders: Record<string, string> = {
    ...corsHeaders,
    'X-RateLimit-Limit': String(rate.limit),
    'X-RateLimit-Remaining': String(rate.remaining),
  };

  if (!rate.allowed) {
    return jsonResponse(
      { error: rate.reason || 'Rate limit exceeded. Please try again shortly.' },
      429,
      {
        ...rateHeaders,
        'Retry-After': String(rate.retryAfterSeconds),
      }
    );
  }

  // Validate payload size and JSON
  const rawBody = await req.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'Request payload is too large.' }, 413, rateHeaders);
  }

  let payload: IncomingPayload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, rateHeaders);
  }

  const rawMessages = Array.isArray(payload.messages) ? payload.messages : [];
  const cleanMessages = rawMessages
    .filter(
      (m) =>
        m &&
        (m.sender === 'user' || m.sender === 'bot') &&
        !m.error &&
        typeof m.text === 'string' &&
        m.text.trim().length > 0
    )
    .slice(-MAX_MESSAGES);

  if (cleanMessages.length === 0 || cleanMessages[cleanMessages.length - 1].sender !== 'user') {
    return jsonResponse({ error: 'Please provide a valid user message.' }, 400, rateHeaders);
  }

  const settings = payload.settings || {};
  const rawTemp = Number(settings.temperature);
  const temperature = Number.isFinite(rawTemp) ? Math.min(1.2, Math.max(0, rawTemp)) : 0.7;

  const requestedProvider = settings.provider === 'Groq' ? 'Groq' : 'Gemini';

  try {
    // Try preferred provider first, then seamlessly fail over to the other provider
    const providerOrder: Array<'Groq' | 'Gemini'> =
      requestedProvider === 'Groq' ? ['Groq', 'Gemini'] : ['Gemini', 'Groq'];

    for (const provider of providerOrder) {
      if (provider === 'Groq' && env.GROQ_API_KEY) {
        const res = await streamFromGroq(
          cleanMessages,
          settings,
          temperature,
          env.GROQ_API_KEY,
          req.signal,
          rateHeaders
        );
        if (res) return res;
      }

      if (provider === 'Gemini' && env.GEMINI_API_KEY) {
        const res = await streamFromGemini(
          cleanMessages,
          settings,
          temperature,
          env.GEMINI_API_KEY,
          req.signal,
          rateHeaders
        );
        if (res) return res;
      }
    }

    return jsonResponse(
      { error: friendlyErrorForStatus(429) },
      503,
      rateHeaders
    );
  } catch (err: any) {
    if (req.signal.aborted || err?.name === 'AbortError') {
      return new Response(null, { status: 499, headers: corsHeaders });
    }
    console.error('[ThinkAI][Server]', err);
    return jsonResponse(
      { error: friendlyErrorForStatus(500) },
      500,
      rateHeaders
    );
  }
};
