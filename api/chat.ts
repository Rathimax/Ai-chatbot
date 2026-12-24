import { handleChatRequest, type ServerEnv } from '../server/chatHandler';

export const config = {
  runtime: 'edge',
};

export default async function handler(req: Request): Promise<Response> {
  const env: ServerEnv = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
    RATE_LIMIT_PER_MIN: process.env.RATE_LIMIT_PER_MIN,
    RATE_LIMIT_PER_HOUR: process.env.RATE_LIMIT_PER_HOUR,
    RATE_LIMIT_GLOBAL_DAILY: process.env.RATE_LIMIT_GLOBAL_DAILY,
  };

  return handleChatRequest(req, env);
}
