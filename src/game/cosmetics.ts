export type CosmeticCategory = 'profile_frame' | 'nameplate' | 'victory_effect';

export type NameplateStyle =
  | 'rainy_pond'
  | 'moonlit_night'
  | 'cosmic_nebula'
  | 'twilight_stardust'
  | 'solar_ember'
  | 'holly_ribbon'
  | 'moonlit_petals'
  | 'velvet_frost'
  | 'cyber_wolf'
  | 'white_wolf_eye'
  | 'solar_wind'
  | 'loading_spinner';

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
  | 'nitro_prism'
  | 'holly_garland'
  | 'silver_briar'
  | 'starlight_lace'
  | 'mythical_exclusive'
  | 'duck_exclusive'
  | 'moonlight_wolf'
  | 'burning_eclipse';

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
  /** Exclusive achievement-reward cosmetic (not purchasable with coins; excluded from the 30 shop count) */
  exclusive?: boolean;
  /** Short unlock hint displayed when locked */
  unlockHint?: string;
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
  /** Purely visual style id for nameplate decorations */
  nameplateStyle?: NameplateStyle;
}

export const EXCLUSIVE_MYTHICAL_FRAME_ID = 'frame_mythical_exclusive';
export const EXCLUSIVE_DUCK_EFFECT_ID = 'frame_duck_exclusive';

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
  // ---- New Festive & Floral Luxury Profile Frames (980 - 1200 xu) ----
  {
    id: 'frame_starlight_lace',
    name: 'Khung Ren Ánh Sao (Bạch Ngân)',
    category: 'profile_frame',
    price: 980,
    description: 'Họa tiết ren bạc ánh tím uốn lượn 4 góc kèm sao pha lê lấp lánh dịu mắt. Thuần trang trí, 0% PvP.',
    primaryColor: '#E0E7FF',
    secondaryColor: '#C4B5FD',
    frameClass: 'ring-2 ring-purple-200/80 shadow-[0_0_30px_rgba(216,180,254,0.5),0_0_16px_rgba(248,250,252,0.28)] border-indigo-200/75',
    frameBadge: 'REN ÁNH SAO',
    discordEffect: 'starlight_lace',
  },
  {
    id: 'frame_holly_garland',
    name: 'Khung Vòng Thông Nơ Đỏ',
    category: 'profile_frame',
    price: 1150,
    description: 'Vòng thông Giáng Sinh xanh thẫm viền trên dưới, nơ đỏ lụa nổi bật ở đỉnh, chuông vàng hai góc và quả mọng lấp lánh. 0% PvP.',
    primaryColor: '#F87171',
    secondaryColor: '#166534',
    frameClass: 'ring-2 ring-emerald-700/90 shadow-[0_0_32px_rgba(220,38,38,0.45),0_0_18px_rgba(34,197,94,0.28)] border-red-500/75',
    frameBadge: 'GIÁNG SINH',
    discordEffect: 'holly_garland',
  },
  {
    id: 'frame_silver_briar',
    name: 'Khung Hoa Hồng Trắng (Bạc Cổ Điển)',
    category: 'profile_frame',
    price: 1200,
    description: 'Cổng dây leo bạc ánh oải hương chạm khắc tinh xảo với đóa hoa hồng trắng ngà tỏa sáng hai đầu hồ sơ. 0% PvP.',
    primaryColor: '#F8FAFC',
    secondaryColor: '#A5B4FC',
    frameClass: 'ring-2 ring-indigo-200/85 shadow-[0_0_34px_rgba(199,210,254,0.52),0_0_18px_rgba(255,255,255,0.28)] border-slate-200/80',
    frameBadge: 'BẠCH HỒNG',
    discordEffect: 'silver_briar',
  },
  // ---- New Atmospheric Profile Frames (1150 - 1200 xu) ----
  {
    id: 'frame_burning_eclipse',
    name: 'Khung Nhật Thực Bốc Cháy',
    category: 'profile_frame',
    price: 1150,
    description: 'Đám mây lửa cam đỏ cuộn trào hai đầu hồ sơ với vòng Nhật Thực vàng rực lơ lửng phía trên. 0% PvP.',
    primaryColor: '#F59E0B',
    secondaryColor: '#7C2D12',
    frameClass: 'ring-2 ring-amber-500/85 shadow-[0_0_34px_rgba(245,158,11,0.52),0_0_18px_rgba(194,65,12,0.4)] border-orange-500/80',
    frameBadge: 'NHẬT THỰC',
    discordEffect: 'burning_eclipse',
  },
  {
    id: 'frame_moonlight_wolf',
    name: 'Khung Sói Trăng Tròn',
    category: 'profile_frame',
    price: 1200,
    description: 'Bạch Lang ngước hú dưới vầng trăng tròn huyền ảo giữa bầu trời đêm đầy sao và làn mây mờ. 0% PvP.',
    primaryColor: '#E9D5FF',
    secondaryColor: '#312E59',
    frameClass: 'ring-2 ring-purple-200/85 shadow-[0_0_36px_rgba(216,180,254,0.55),0_0_18px_rgba(248,250,252,0.3)] border-indigo-200/80',
    frameBadge: 'BẠCH LANG',
    discordEffect: 'moonlight_wolf',
  },

  // ===================== VICTORY / FINISHER EFFECTS =====================
  {
    id: 'victory_gold_fireworks',
    name: 'Kết Liễu: Pháo Hoa Hoàng Kim',
    category: 'victory_effect',
    price: 320,
    description: 'Khi hạ gục đối thủ, pháo hoa bắn lên 3 phía rồi nổ bung để lại vụn pháo hoa hoàng kim rơi từ từ. Thuần hiệu ứng.',
    primaryColor: '#FACC15',
    secondaryColor: '#F97316',
    victoryKind: 'gold_fireworks',
  },
  {
    id: 'victory_sakura_petals',
    name: 'Kết Liễu: Cánh Hoa Anh Đào',
    category: 'victory_effect',
    price: 280,
    description: 'Một cơn gió lớn thổi cuộn hàng chục cánh hoa anh đào bay lướt qua nơi đối thủ gục ngã. Thuần hiệu ứng.',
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
    name: 'Kết Liễu: Vết Nứt Hư Không',
    category: 'victory_effect',
    price: 480,
    description: 'Mở ra vết nứt hư không tím đen và hút thẳng đối thủ thua cuộc vào bên trong. Thuần hiệu ứng.',
    primaryColor: '#C084FC',
    secondaryColor: '#7C3AED',
    victoryKind: 'void_rift',
  },
  {
    id: 'victory_angelic_light',
    name: 'Kết Liễu: Ánh Sáng Thiên Đường',
    category: 'victory_effect',
    price: 400,
    description: 'Tạo nên nấc thang Jacob rực rỡ chiếu xuống và kéo đối thủ thua cuộc bay lên trời cao. Thuần hiệu ứng.',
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

  // ===================== NAMEPLATE DECORATIONS (5) =====================
  {
    id: 'nameplate_rainy_pond',
    name: 'Bảng Tên: Hồ Sen Mưa',
    category: 'nameplate',
    price: 380,
    description: 'Trang trí bảng tên phong cảnh hồ sen xanh thẫm với lá sen, đá cuội và giọt mưa gợn sóng. 0% PvP.',
    primaryColor: '#4ADE80',
    secondaryColor: '#38BDF8',
    nameplateStyle: 'rainy_pond',
  },
  {
    id: 'nameplate_moonlit_night',
    name: 'Bảng Tên: Trăng Khuyết Đêm Mây',
    category: 'nameplate',
    price: 420,
    description: 'Trang trí bảng tên bầu trời đêm xanh thẳm với trăng khuyết phát sáng, sao băng và tầng mây bồng bềnh. 0% PvP.',
    primaryColor: '#60A5FA',
    secondaryColor: '#E0F2FE',
    nameplateStyle: 'moonlit_night',
  },
  {
    id: 'nameplate_cosmic_nebula',
    name: 'Bảng Tên: Tinh Vân Tím',
    category: 'nameplate',
    price: 450,
    description: 'Trang trí bảng tên tinh vân tím hồng huyền ảo trên nền vũ trụ sâu thẳm. 0% PvP.',
    primaryColor: '#E879F9',
    secondaryColor: '#6366F1',
    nameplateStyle: 'cosmic_nebula',
  },
  {
    id: 'nameplate_twilight_stardust',
    name: 'Bảng Tên: Dải Ngân Hà Băng',
    category: 'nameplate',
    price: 460,
    description: 'Trang trí bảng tên dải ánh sáng xanh tím phấn trải chéo kèm sao lấp lánh dịu mắt. 0% PvP.',
    primaryColor: '#C4B5FD',
    secondaryColor: '#93C5FD',
    nameplateStyle: 'twilight_stardust',
  },
  {
    id: 'nameplate_solar_ember',
    name: 'Bảng Tên: Tia Lửa Hoàng Kim',
    category: 'nameplate',
    price: 490,
    description: 'Trang trí bảng tên bừng sáng ánh lửa vàng cam với vệt tia tốc độ rực cháy. 0% PvP.',
    primaryColor: '#FB923C',
    secondaryColor: '#FDE047',
    nameplateStyle: 'solar_ember',
  },
  // ---- New Festive & Floral Luxury Nameplates (720 - 880 xu) ----
  {
    id: 'nameplate_velvet_frost',
    name: 'Bảng Tên: Đêm Tuyết Chuông Vàng',
    category: 'nameplate',
    price: 720,
    description: 'Nền nhung xanh đêm phủ tuyết rơi nhẹ, cành thông băng sương và ánh đèn bokeh vàng ấm. 0% PvP.',
    primaryColor: '#FDE68A',
    secondaryColor: '#34D399',
    nameplateStyle: 'velvet_frost',
  },
  {
    id: 'nameplate_holly_ribbon',
    name: 'Bảng Tên: Nơ Đỏ Giáng Sinh',
    category: 'nameplate',
    price: 780,
    description: 'Nền xanh thông trầm ấm với nơ ruy băng đỏ lụa uốn lượn, nhánh lá nhựa ruồi, quả mọng đỏ và ánh sao vàng. 0% PvP.',
    primaryColor: '#EF4444',
    secondaryColor: '#22C55E',
    nameplateStyle: 'holly_ribbon',
  },
  {
    id: 'nameplate_moonlit_petals',
    name: 'Bảng Tên: Cánh Hoa Ánh Trăng',
    category: 'nameplate',
    price: 880,
    description: 'Nền đêm oải hương huyền bí với những cánh hoa trắng phát sáng bồng bềnh và tinh tú lấp lánh. 0% PvP.',
    primaryColor: '#F5F3FF',
    secondaryColor: '#C4B5FD',
    nameplateStyle: 'moonlit_petals',
  },
  // ---- New Signature Nameplates (700 - 1100 xu) ----
  {
    id: 'nameplate_loading_spinner',
    name: 'Bảng Tên: Đang Tải...',
    category: 'nameplate',
    price: 700,
    description: 'Nền xanh chàm trầm tối giản với vòng tròn đang tải xoay mượt mà phát sáng tím lam. 0% PvP.',
    primaryColor: '#818CF8',
    secondaryColor: '#1E1B4B',
    nameplateStyle: 'loading_spinner',
  },
  {
    id: 'nameplate_solar_wind',
    name: 'Bảng Tên: Gió Lửa Hoàng Hôn',
    category: 'nameplate',
    price: 850,
    description: 'Dải khí hoàng hôn đỏ cam rực cháy hòa cùng sắc tím mận sâu và bụi sao trắng lấp lánh. 0% PvP.',
    primaryColor: '#FB923C',
    secondaryColor: '#581C4F',
    nameplateStyle: 'solar_wind',
  },
  {
    id: 'nameplate_white_wolf_eye',
    name: 'Bảng Tên: Ánh Mắt Bạch Lang',
    category: 'nameplate',
    price: 1000,
    description: 'Bộ lông trắng ngà bồng bềnh nổi bật cùng ánh mắt sói tím thạch anh sắc lạnh. 0% PvP.',
    primaryColor: '#A855F7',
    secondaryColor: '#F8FAFC',
    nameplateStyle: 'white_wolf_eye',
  },
  {
    id: 'nameplate_cyber_wolf',
    name: 'Bảng Tên: Sói Tím Tia Chớp',
    category: 'nameplate',
    price: 1100,
    description: 'Chiến lang tím giáp thép với hàm nanh vàng sắc bén và đường chém năng lượng hồng trắng rực sáng qua mắt. 0% PvP.',
    primaryColor: '#C084FC',
    secondaryColor: '#F472B6',
    nameplateStyle: 'cyber_wolf',
  },

  // ===================== EXCLUSIVE ACHIEVEMENT COSMETICS (NOT COUNTED IN THE 30 SHOP ITEMS) =====================
  {
    id: EXCLUSIVE_MYTHICAL_FRAME_ID,
    name: 'Khung Hoa Dây Rừng Xanh',
    category: 'profile_frame',
    price: 0,
    exclusive: true,
    unlockHint: 'Mở khóa tất cả Skin Mythical',
    description:
      'Khung hồ sơ độc quyền: dây leo xanh uốn lượn trên dưới, lá ngọc bích, hoa trắng nhụy vàng phát sáng dịu và ánh sao lấp lánh. 0% PvP.',
    primaryColor: '#86EFAC',
    secondaryColor: '#FEF9C3',
    frameClass:
      'ring-2 ring-emerald-300/75 shadow-[0_0_32px_rgba(134,239,172,0.45),0_0_18px_rgba(254,249,195,0.35)] border-emerald-300/70',
    frameBadge: 'HOA DÂY ĐỘC QUYỀN',
    discordEffect: 'mythical_exclusive',
  },
  {
    id: EXCLUSIVE_DUCK_EFFECT_ID,
    name: 'Hiệu Ứng Vịt Lặn Hồ Sen',
    category: 'profile_frame',
    price: 0,
    exclusive: true,
    unlockHint: 'Mở khóa toàn bộ trang trí trong Shop',
    description:
      'Hiệu ứng hồ sơ độc quyền: mặt nước trong xanh lấp lánh với lá sen, tia nắng xuyên xuống đáy hồ và chú vịt trắng đang lặn chúi đầu cực dễ thương. 0% PvP.',
    primaryColor: '#7DD3FC',
    secondaryColor: '#0C4A6E',
    frameClass:
      'ring-2 ring-sky-300/80 shadow-[0_0_34px_rgba(56,189,248,0.5),0_0_18px_rgba(125,211,252,0.35)] border-sky-200/80',
    frameBadge: 'VỊT LẶN ĐỘC QUYỀN',
    discordEffect: 'duck_exclusive',
  },
];

/** Purchasable shop cosmetics (excludes achievement-exclusive rewards). */
export const SHOP_COSMETICS: CosmeticDef[] = COSMETICS_CATALOG.filter((c) => !c.exclusive);

export function isExclusiveCosmetic(id: string | null | undefined): boolean {
  if (!id) return false;
  return Boolean(COSMETIC_BY_ID.get(id)?.exclusive);
}

export function getOwnedShopCosmeticsCount(ownedCosmetics: string[] | undefined): number {
  if (!Array.isArray(ownedCosmetics)) return 0;
  const set = new Set(ownedCosmetics);
  return SHOP_COSMETICS.reduce((acc, c) => acc + (set.has(c.id) ? 1 : 0), 0);
}

export function hasAllShopCosmetics(ownedCosmetics: string[] | undefined): boolean {
  return SHOP_COSMETICS.length > 0 && getOwnedShopCosmeticsCount(ownedCosmetics) >= SHOP_COSMETICS.length;
}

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
