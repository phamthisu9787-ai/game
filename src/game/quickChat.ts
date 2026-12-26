export interface OnlineEmoteEvent {
  id: string;
  senderId: string;
  senderName: string;
  senderTeam: 0 | 1 | 'spectator';
  kind: 'emoji' | 'text';
  value: string;
  timestamp: number;
}

const EMOTE_USAGE_KEY = 'frx_emote_usage_v1';

export const EMOTE_PALETTE: string[] = [
  '🔥',
  '😎',
  '👏',
  '😂',
  '💀',
  '😱',
  '😤',
  '👍',
  '🏆',
  '⚡',
  '🤝',
  '❤️',
  '😭',
  '🤯',
  '🙏',
  '👀',
];

const DEFAULT_SUGGESTED_EMOTES: string[] = ['🔥', '😂', '👏', '😎', '💀'];

export const QUICK_CHAT_PHRASES: string[] = [
  'GG!',
  'Hay quá!',
  'Chờ chút!',
  'Đánh tiếp nhé!',
  'Bình tĩnh nào!',
  'Pha đó đỉnh!',
];

export const EMOTE_SET = new Set<string>(EMOTE_PALETTE);

function loadEmoteUsage(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(EMOTE_USAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (EMOTE_SET.has(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
        out[k] = Math.min(99999, Math.floor(v));
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function recordEmoteUsage(emoji: string): void {
  if (!EMOTE_SET.has(emoji) || typeof window === 'undefined') return;
  try {
    const usage = loadEmoteUsage();
    usage[emoji] = (usage[emoji] || 0) + 1;
    localStorage.setItem(EMOTE_USAGE_KEY, JSON.stringify(usage));
  } catch {
    // Ignore storage quota errors
  }
}

export function getSuggestedEmotes(limit = 5): string[] {
  const usage = loadEmoteUsage();
  const used = Object.entries(usage)
    .sort((a, b) => b[1] - a[1])
    .map(([emoji]) => emoji);
  const result: string[] = [];
  for (const e of used) {
    if (result.length >= limit) break;
    if (!result.includes(e)) result.push(e);
  }
  for (const e of DEFAULT_SUGGESTED_EMOTES) {
    if (result.length >= limit) break;
    if (!result.includes(e)) result.push(e);
  }
  return result;
}
