export type CosmeticCategory = 'profile_frame' | 'victory_effect' | 'model_swap';

export type DiscordFrameEffect =
  | 'sakura'
  | 'galaxy'
  | 'cat_ears'
  | 'angel'
  | 'devil'
  | 'cyberpunk'
  | 'lightning'
  | 'aurora'
  | 'hellfire'
  | 'dragon'
  | 'butterfly'
  | 'nitro_prism';

export interface CosmeticDef {
  id: string;
  name: string;
  category: CosmeticCategory;
  price: number;
  description: string;
  primaryColor: string;
  secondaryColor: string;
  /** CSS border/ring/shadow classes for profile frames */
  frameClass?: string;
  /** Badge accent for profile frames */
  frameBadge?: string;
  /** Optional animated overlay effect inspired by Discord profile effects & avatar decorations */
  discordEffect?: DiscordFrameEffect;
  /** Purely visual effect style id for victory celebration */
  victoryKind?:
    | 'gold_fireworks'
    | 'sakura_petals'
    | 'blue_lightning'
    | 'void_rift'
    | 'angelic_light'
    // Hiệu ứng kết liễu: chạy tại vị trí đối thủ ngay khi bạn hạ gục họ ở cuối hiệp
    | 'lightning_strike'
    | 'confetti_burst'
    | 'butterflies'
    | 'magician_vanish';
  /** Purely visual model swap style id rendered on fighter canvas (zero stat change!) */
  modelStyle?: 'retro_neon' | 'shadow_silhouette' | 'golden_statue' | 'hologram_cyber' | 'spirit_jade';
}

/**
 * Pure cosmetics buyable with coins.
 * STRICT GUARANTEE: Zero PvP stat impact (no HP/DMG/DEF/SPD/CDR/Crit changes).
 */
export const COSMETICS_CATALOG: CosmeticDef[] = [
  // ===================== PROFILE FRAMES (4 Classic + 12 Discord-Inspired Effects) =====================
  {
    id: 'frame_royal_gold',
    name: 'Khung Hoàng Kim',
    category: 'profile_frame',
    price: 250,
    description: 'Viền hồ sơ ánh vàng sang trọng. Thuần trang trí, không ảnh hưởng chỉ số PvP.',
    primaryColor: '#FACC15',
    secondaryColor: '#B45309',
    frameClass: 'ring-2 ring-amber-400 shadow-[0_0_24px_rgba(250,204,21,0.45)] border-amber-400/80',
    frameBadge: 'HOÀNG KIM',
  },
  {
    id: 'frame_frost_crystal',
    name: 'Khung Băng Tinh',
    category: 'profile_frame',
    price: 300,
    description: 'Viền pha lê băng tuyết phát sáng lam nhạt. Thuần trang trí, không ảnh hưởng PvP.',
    primaryColor: '#38BDF8',
    secondaryColor: '#E0F2FE',
    frameClass: 'ring-2 ring-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.45)] border-sky-300/80',
    frameBadge: 'BĂNG TINH',
  },
  {
    id: 'frame_blood_moon',
    name: 'Khung Huyết Nguyệt',
    category: 'profile_frame',
    price: 380,
    description: 'Hào quang trăng máu rực rỡ quanh hồ sơ người chơi. Không tăng chỉ số PvP.',
    primaryColor: '#F43F5E',
    secondaryColor: '#881337',
    frameClass: 'ring-2 ring-rose-500 shadow-[0_0_28px_rgba(244,63,94,0.5)] border-rose-400/80',
    frameBadge: 'HUYẾT NGUYỆT',
  },
  {
    id: 'frame_void_emperor',
    name: 'Khung Hắc Đế Hư Không',
    category: 'profile_frame',
    price: 550,
    description: 'Viền tím đen đầy uy áp của Hư Không. Chỉ thay đổi ngoại hình hồ sơ.',
    primaryColor: '#A855F7',
    secondaryColor: '#1E1B4B',
    frameClass: 'ring-2 ring-purple-400 shadow-[0_0_30px_rgba(168,85,247,0.55)] border-purple-400/85',
    frameBadge: 'HƯ KHÔNG',
  },
  // ---- 12 Discord-Inspired Animated Profile Frames & Effects ----
  {
    id: 'frame_discord_sakura',
    name: 'Anh Đào Rơi (Sakura)',
    category: 'profile_frame',
    price: 360,
    description: 'Lấy cảm hứng từ hiệu ứng Sakura trên Discord: cánh hoa anh đào hồng rơi lơ lửng quanh hồ sơ. 0% PvP.',
    primaryColor: '#F472B6',
    secondaryColor: '#FBCFE8',
    frameClass: 'ring-2 ring-pink-400 shadow-[0_0_28px_rgba(244,114,182,0.55)] border-pink-300/90',
    frameBadge: 'SAKURA',
    discordEffect: 'sakura',
  },
  {
    id: 'frame_discord_galaxy',
    name: 'Dải Ngân Hà (Cosmic)',
    category: 'profile_frame',
    price: 420,
    description: 'Phong cách Galaxy/Cosmic trên Discord: bầu trời sao lấp lánh và hào quang tinh vân chàm xanh. 0% PvP.',
    primaryColor: '#818CF8',
    secondaryColor: '#38BDF8',
    frameClass: 'ring-2 ring-indigo-400 shadow-[0_0_32px_rgba(129,140,248,0.6)] border-sky-300/80',
    frameBadge: 'COSMIC',
    discordEffect: 'galaxy',
  },
  {
    id: 'frame_discord_cat_ears',
    name: 'Tai Mèo Neon (Kawaii)',
    category: 'profile_frame',
    price: 390,
    description: 'Phong cách Cat Ears Neon Discord: đôi tai mèo hồng tím phát sáng đáng yêu trên đỉnh khung. 0% PvP.',
    primaryColor: '#EC4899',
    secondaryColor: '#A855F7',
    frameClass: 'ring-2 ring-fuchsia-400 shadow-[0_0_28px_rgba(236,72,153,0.55)] border-pink-400/90',
    frameBadge: 'NEKO NEON',
    discordEffect: 'cat_ears',
  },
  {
    id: 'frame_discord_angel',
    name: 'Thiên Thần (Angel Halo)',
    category: 'profile_frame',
    price: 440,
    description: 'Phong cách Angel Discord: vòng hào quang vàng trắng rực rỡ tỏa sáng phía trên hồ sơ. 0% PvP.',
    primaryColor: '#FEF08A',
    secondaryColor: '#FFFFFF',
    frameClass: 'ring-2 ring-amber-200 shadow-[0_0_32px_rgba(254,240,138,0.55)] border-yellow-100/90',
    frameBadge: 'ANGEL HALO',
    discordEffect: 'angel',
  },
  {
    id: 'frame_discord_devil',
    name: 'Ác Quỷ (Devil Horns)',
    category: 'profile_frame',
    price: 440,
    description: 'Phong cách Devil Discord: cặp sừng ác quỷ đỏ rực cùng tàn lửa hắc ám bốc lên. 0% PvP.',
    primaryColor: '#EF4444',
    secondaryColor: '#7F1D1D',
    frameClass: 'ring-2 ring-red-500 shadow-[0_0_32px_rgba(239,68,68,0.6)] border-rose-500/90',
    frameBadge: 'DEVIL HORNS',
    discordEffect: 'devil',
  },
  {
    id: 'frame_discord_cyberpunk',
    name: 'Cyberpunk (Glitch)',
    category: 'profile_frame',
    price: 480,
    description: 'Phong cách Sci-Fi Glitch Discord: dải quét hologram cyan-đỏ hồng sắc nét. 0% PvP.',
    primaryColor: '#22D3EE',
    secondaryColor: '#F43F5E',
    frameClass: 'ring-2 ring-cyan-400 shadow-[0_0_30px_rgba(34,211,238,0.55)] border-rose-400/80',
    frameBadge: 'CYBER GLITCH',
    discordEffect: 'cyberpunk',
  },
  {
    id: 'frame_discord_lightning',
    name: 'Lôi Thần (Lightning)',
    category: 'profile_frame',
    price: 500,
    description: 'Phong cách Lightning Strike Discord: tia sét vàng xanh giật sáng quanh khung hồ sơ. 0% PvP.',
    primaryColor: '#38BDF8',
    secondaryColor: '#FACC15',
    frameClass: 'ring-2 ring-sky-400 shadow-[0_0_34px_rgba(56,189,248,0.65)] border-yellow-300/85',
    frameBadge: 'LIGHTNING',
    discordEffect: 'lightning',
  },
  {
    id: 'frame_discord_aurora',
    name: 'Cực Quang (Aurora)',
    category: 'profile_frame',
    price: 460,
    description: 'Phong cách Aurora Borealis Discord: dải cực quang ngọc lục bảo – xanh dương uốn lượn dịu mắt. 0% PvP.',
    primaryColor: '#34D399',
    secondaryColor: '#60A5FA',
    frameClass: 'ring-2 ring-emerald-400 shadow-[0_0_32px_rgba(52,211,153,0.55)] border-cyan-300/85',
    frameBadge: 'AURORA',
    discordEffect: 'aurora',
  },
  {
    id: 'frame_discord_hellfire',
    name: 'Hỏa Ngục (Fire Aura)',
    category: 'profile_frame',
    price: 490,
    description: 'Phong cách Flame/Ember Discord: làn lửa cam đỏ bùng cháy cùng tàn lửa bay lên liên tục. 0% PvP.',
    primaryColor: '#F97316',
    secondaryColor: '#EF4444',
    frameClass: 'ring-2 ring-orange-500 shadow-[0_0_34px_rgba(249,115,22,0.62)] border-amber-400/85',
    frameBadge: 'FIRE AURA',
    discordEffect: 'hellfire',
  },
  {
    id: 'frame_discord_dragon',
    name: 'Long Thần (Dragon)',
    category: 'profile_frame',
    price: 580,
    description: 'Phong cách Lunar Dragon Discord: viền vàng ngọc rực rỡ và hào quang long khí cuộn xoáy. 0% PvP.',
    primaryColor: '#FACC15',
    secondaryColor: '#10B981',
    frameClass: 'ring-2 ring-amber-400 shadow-[0_0_36px_rgba(16,185,129,0.55)] border-emerald-400/85',
    frameBadge: 'DRAGON',
    discordEffect: 'dragon',
  },
  {
    id: 'frame_discord_butterfly',
    name: 'Bướm Pha Lê (Butterflies)',
    category: 'profile_frame',
    price: 470,
    description: 'Phong cách Iridescent Butterflies Discord: cánh bướm ánh tím xanh lung linh bay lượn. 0% PvP.',
    primaryColor: '#C084FC',
    secondaryColor: '#67E8F9',
    frameClass: 'ring-2 ring-purple-300 shadow-[0_0_30px_rgba(192,132,252,0.58)] border-cyan-200/90',
    frameBadge: 'BUTTERFLY',
    discordEffect: 'butterfly',
  },
  {
    id: 'frame_discord_nitro',
    name: 'Nitro Cực Phẩm (Prism)',
    category: 'profile_frame',
    price: 680,
    description: 'Phong cách Nitro Prism Discord: dải sắc cầu vồng chuyển động mượt mà rực sáng toàn bộ hồ sơ. 0% PvP.',
    primaryColor: '#E879F9',
    secondaryColor: '#38BDF8',
    frameClass: 'ring-2 ring-fuchsia-400 shadow-[0_0_38px_rgba(232,121,249,0.65)] border-white/80',
    frameBadge: 'NITRO PRISM',
    discordEffect: 'nitro_prism',
  },

  // ===================== VICTORY EFFECTS =====================
  {
    id: 'victory_gold_fireworks',
    name: 'Pháo Hoa Hoàng Kim',
    category: 'victory_effect',
    price: 320,
    description: 'Màn mưa pháo hoa vàng rực rỡ khi chiến thắng. Không ảnh hưởng PvP.',
    primaryColor: '#FACC15',
    secondaryColor: '#F97316',
    victoryKind: 'gold_fireworks',
  },
  {
    id: 'victory_sakura_petals',
    name: 'Cánh Hoa Anh Đào',
    category: 'victory_effect',
    price: 280,
    description: 'Cơn mưa cánh hoa anh đào tung bay trên bảng kết quả thắng. Không ảnh hưởng PvP.',
    primaryColor: '#F472B6',
    secondaryColor: '#FBCFE8',
    victoryKind: 'sakura_petals',
  },
  {
    id: 'victory_blue_lightning',
    name: 'Bão Sét Xanh',
    category: 'victory_effect',
    price: 420,
    description: 'Tia sét xanh năng lượng bùng nổ xung quanh banner chiến thắng. Thuần hiệu ứng.',
    primaryColor: '#38BDF8',
    secondaryColor: '#60A5FA',
    victoryKind: 'blue_lightning',
  },
  {
    id: 'victory_void_rift',
    name: 'Vết Nứt Hư Không',
    category: 'victory_effect',
    price: 480,
    description: 'Hào quang tím Hư Không xoáy quanh màn hình khi hạ gục đối thủ. Thuần hiệu ứng.',
    primaryColor: '#C084FC',
    secondaryColor: '#7C3AED',
    victoryKind: 'void_rift',
  },
  {
    id: 'victory_angelic_light',
    name: 'Ánh Sáng Thiên Đường',
    category: 'victory_effect',
    price: 400,
    description: 'Cột sáng thánh thiện chiếu rọi chiến thắng. Thuần trang trí.',
    primaryColor: '#FEF08A',
    secondaryColor: '#FFFFFF',
    victoryKind: 'angelic_light',
  },

  {
    id: 'finisher_lightning_strike',
    name: 'Kết Liễu: Sét Đánh Xuống',
    category: 'victory_effect',
    price: 450,
    description: 'Khi hạ gục đối thủ, ba tia sét giáng thẳng xuống chỗ họ ngã, kèm sóng xung kích và vết cháy xém. Thuần hiệu ứng, không ảnh hưởng PvP.',
    primaryColor: '#60A5FA',
    secondaryColor: '#A5F3FC',
    victoryKind: 'lightning_strike',
  },
  {
    id: 'finisher_confetti_burst',
    name: 'Kết Liễu: Nổ Confeti',
    category: 'victory_effect',
    price: 380,
    description: 'Đối thủ gục xuống trong tiếng nổ confeti nhiều màu bắn tung lên không trung. Thuần hiệu ứng, không ảnh hưởng PvP.',
    primaryColor: '#F472B6',
    secondaryColor: '#FACC15',
    victoryKind: 'confetti_burst',
  },
  {
    id: 'finisher_butterflies',
    name: 'Kết Liễu: Bươm Bướm Bay',
    category: 'victory_effect',
    price: 420,
    description: 'Một đàn bươm bướm rực rỡ bay lên từ nơi đối thủ gục ngã. Thuần hiệu ứng, không ảnh hưởng PvP.',
    primaryColor: '#C084FC',
    secondaryColor: '#F9A8D4',
    victoryKind: 'butterflies',
  },
  {
    id: 'finisher_magician_vanish',
    name: 'Kết Liễu: Ảo Thuật Gia Biến Mất',
    category: 'victory_effect',
    price: 520,
    description: 'Đối thủ biến mất trong làn khói ma thuật, để lại lá bài bay tứ tung và chiếc mũ ảo thuật gia rơi xuống. Thuần hiệu ứng, không ảnh hưởng PvP.',
    primaryColor: '#A78BFA',
    secondaryColor: '#FDE68A',
    victoryKind: 'magician_vanish',
  },

  // ===================== CHARACTER MODEL SWAPS =====================
  {
    id: 'model_golden_statue',
    name: 'Model Tượng Hoàng Kim',
    category: 'model_swap',
    price: 450,
    description: 'Biến ngoại hình nhân vật thành tượng vàng óng ánh. Không thay đổi hitbox hay chỉ số.',
    primaryColor: '#FACC15',
    secondaryColor: '#92400E',
    modelStyle: 'golden_statue',
  },
  {
    id: 'model_hologram_cyber',
    name: 'Model Hologram Tương Lai',
    category: 'model_swap',
    price: 520,
    description: 'Hiệu ứng bóng ảnh kỹ thuật số xanh cyan trong suốt. Không ảnh hưởng PvP.',
    primaryColor: '#22D3EE',
    secondaryColor: '#0284C7',
    modelStyle: 'hologram_cyber',
  },
  {
    id: 'model_shadow_silhouette',
    name: 'Model Bóng Ma Hắc Ám',
    category: 'model_swap',
    price: 480,
    description: 'Ngoại hình hắc ảnh với viền phát sáng đỏ thẫm cực ngầu. Thuần trang trí.',
    primaryColor: '#F43F5E',
    secondaryColor: '#0F172A',
    modelStyle: 'shadow_silhouette',
  },
  {
    id: 'model_spirit_jade',
    name: 'Model Ngọc Bích Thanh Tịnh',
    category: 'model_swap',
    price: 400,
    description: 'Ngoại hình phủ sắc ngọc bích phát sáng dịu mắt. Không ảnh hưởng chỉ số.',
    primaryColor: '#34D399',
    secondaryColor: '#065F46',
    modelStyle: 'spirit_jade',
  },
  {
    id: 'model_retro_neon',
    name: 'Model Retro Neon',
    category: 'model_swap',
    price: 360,
    description: 'Đường viền neon phong cách arcade cổ điển. Không thay đổi sát thương hay tốc độ.',
    primaryColor: '#E879F9',
    secondaryColor: '#38BDF8',
    modelStyle: 'retro_neon',
  },
];

export const COSMETIC_BY_ID = new Map<string, CosmeticDef>(
  COSMETICS_CATALOG.map((c) => [c.id, c])
);

export function getCosmeticById(id: string | null | undefined): CosmeticDef | undefined {
  if (!id) return undefined;
  return COSMETIC_BY_ID.get(id);
}

export function sanitizeOwnedCosmetics(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id === 'string' && COSMETIC_BY_ID.has(id) && !out.includes(id)) {
      out.push(id);
    }
  }
  return out;
}

export function sanitizeEquippedCosmetic(
  raw: unknown,
  ownedCosmetics: string[],
  expectedCategory: CosmeticCategory
): string | null {
  if (typeof raw !== 'string' || !raw) return null;
  const def = COSMETIC_BY_ID.get(raw);
  if (!def || def.category !== expectedCategory) return null;
  if (!ownedCosmetics.includes(raw)) return null;
  return raw;
}

export function getCosmeticsByCategory(category: CosmeticCategory): CosmeticDef[] {
  return COSMETICS_CATALOG.filter((c) => c.category === category);
}
