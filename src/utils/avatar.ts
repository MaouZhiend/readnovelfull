import { createAvatar, type Style } from '@dicebear/core';
import {
  adventurer,
  avataaars,
  botttsNeutral,
  funEmoji,
  lorelei,
  micah,
  notionists,
  openPeeps,
  pixelArt,
  thumbs,
} from '@dicebear/collection';
import type { DiceBearStyleId, UserRole } from '../types';

export const DICEBEAR_STYLES: { id: DiceBearStyleId; label: string }[] = [
  { id: 'adventurer', label: 'Adventurer' },
  { id: 'avataaars', label: 'Avataaars' },
  { id: 'lorelei', label: 'Lorelei' },
  { id: 'micah', label: 'Micah' },
  { id: 'notionists', label: 'Notionists' },
  { id: 'open-peeps', label: 'Open Peeps' },
  { id: 'pixel-art', label: 'Pixel Art' },
  { id: 'fun-emoji', label: 'Fun Emoji' },
  { id: 'bottts-neutral', label: 'Bottts' },
  { id: 'thumbs', label: 'Thumbs' },
];

export const ALLOWED_DICEBEAR_STYLES = new Set<string>(
  DICEBEAR_STYLES.map((s) => s.id)
);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const STYLE_MAP: Record<DiceBearStyleId, Style<any>> = {
  adventurer: adventurer as Style<Record<string, unknown>>,
  avataaars: avataaars as Style<Record<string, unknown>>,
  'bottts-neutral': botttsNeutral as Style<Record<string, unknown>>,
  'fun-emoji': funEmoji as Style<Record<string, unknown>>,
  lorelei: lorelei as Style<Record<string, unknown>>,
  micah: micah as Style<Record<string, unknown>>,
  notionists: notionists as Style<Record<string, unknown>>,
  'open-peeps': openPeeps as Style<Record<string, unknown>>,
  'pixel-art': pixelArt as Style<Record<string, unknown>>,
  thumbs: thumbs as Style<Record<string, unknown>>,
};

const AVATAR_BACKGROUND_PALETTE = [
  'b6e3f4',
  'c0aede',
  'd1d4f9',
  'ffd5dc',
  'ffdfbf',
];

const avatarCache = new Map<string, string>();
const MAX_AVATAR_CACHE = 500;

export function getDefaultDiceBearStyle(role?: UserRole): DiceBearStyleId {
  if (role === 'admin') return 'bottts-neutral';
  if (role === 'author') return 'lorelei';
  return 'adventurer';
}

export function normalizeDiceBearStyle(
  style?: string | null,
  role?: UserRole
): DiceBearStyleId {
  if (style && ALLOWED_DICEBEAR_STYLES.has(style)) {
    return style as DiceBearStyleId;
  }
  return getDefaultDiceBearStyle(role);
}

export function getDiceBearAvatarUri(params: {
  seed?: string;
  style?: string | null;
  role?: UserRole;
}): string {
  const resolvedStyle = normalizeDiceBearStyle(params.style, params.role);
  const resolvedSeed = (params.seed || 'katharealm-reader').trim() || 'katharealm-reader';
  const cacheKey = `${resolvedStyle}::${resolvedSeed}`;

  const cached = avatarCache.get(cacheKey);
  if (cached) return cached;

  const styleImpl = STYLE_MAP[resolvedStyle] || STYLE_MAP.adventurer;
  const dataUri = createAvatar(styleImpl, {
    seed: resolvedSeed,
    backgroundColor: AVATAR_BACKGROUND_PALETTE,
    radius: 16,
  }).toDataUri();

  if (avatarCache.size >= MAX_AVATAR_CACHE) {
    const firstKey = avatarCache.keys().next().value;
    if (firstKey) avatarCache.delete(firstKey);
  }
  avatarCache.set(cacheKey, dataUri);
  return dataUri;
}
