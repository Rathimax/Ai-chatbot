export enum Sender {
  User = 'user',
  Bot = 'bot',
  System = 'system',
}

export interface Attachment {
  name: string;
  type: string;
  data: string; // Base64
}

export interface Message {
  id: string;
  text: string;
  sender: Sender;
  timestamp: string;
  error?: boolean;
  stopped?: boolean;
  attachments?: Attachment[];
}

export enum ChatProvider {
  Gemini = 'Gemini',
  Groq = 'Groq',
}

export interface ChatSettings {
  provider: ChatProvider;
  model?: string;
  temperature: number;
  systemPrompt: string;
  tone?: string;
  accentColor?: string;
  accentGradient?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  settings: ChatSettings;
  pinned?: boolean;
}
