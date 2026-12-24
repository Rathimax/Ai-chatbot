import { ChatProvider, ChatSettings } from './types';

export const DEFAULT_SETTINGS: ChatSettings = {
  provider: ChatProvider.Gemini,
  model: 'auto',
  temperature: 0.7,
  systemPrompt: 'You are a helpful and friendly AI assistant. Respond in markdown format.',
};

export interface InkBackgroundPreset {
  id: string;
  name: string;
  url: string;
}

export const INK_REVEAL_BACKGROUNDS: InkBackgroundPreset[] = [
  {
    id: 'crimson-fuji',
    name: 'Crimson Fuji',
    url: '/backgrounds/crimson-fuji.jpg',
  },
  {
    id: 'volcanic-glow',
    name: 'Volcanic Glow',
    url: '/backgrounds/volcanic-glow.jpg',
  },
  {
    id: 'one-piece',
    name: 'The One Piece',
    url: '/backgrounds/one-piece.jpg',
  },
  {
    id: 'default',
    name: 'Meadow',
    url: 'https://cdn.21st.dev/assets/mirror/2a/2a011b8788c448524c9189fad6be9808822491a353e02e16bcaa723af0267afe.jpg',
  },
];
