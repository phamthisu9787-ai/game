// server.ts
import express from "express";
import http from "http";
import crypto3 from "crypto";
import fs2 from "fs";
import path2 from "path";
import { Server } from "socket.io";

// server/db.ts
import crypto from "crypto";
import fs from "fs";
import path from "path";

// src/game/ranks.ts
var RANK_BALANCE = {
  INITIAL_POINTS: 100,
  ONLINE_WIN_POINTS: 28,
  ONLINE_LOSS_POINTS: -14,
  EXPERT_BOT_WIN_POINTS: 16,
  EXPERT_BOSS_WIN_POINTS: 24,
  COOP_RAID_CLEAR_POINTS: 40,
  FLAWLESS_BONUS_POINTS: 8,
  MIN_POINTS: 0
};
var TITLES_CATALOG = [
  {
    id: "title_rookie",
    name: "Chi\u1EBFn Binh \u0110\u1EA5u Tr\u01B0\u1EDDng",
    color: "#94A3B8",
    description: "Danh hi\u1EC7u kh\u1EDFi \u0111\u1EA7u c\u1EE7a m\u1ECDi chi\u1EBFn binh Frx Arena."
  },
  {
    id: "title_untouchable",
    name: "B\u1EA5t Kh\u1EA3 X\xE2m Ph\u1EA1m",
    color: "#38BDF8",
    description: "\u0110\u1EA1t \u0111\u01B0\u1EE3c khi chi\u1EBFn th\u1EAFng tr\u1EADn Expert m\xE0 kh\xF4ng b\u1ECB tr\xFAng \u0111\xF2n."
  },
  {
    id: "title_boss_slayer",
    name: "K\u1EBB Di\u1EC7t H\u1EAFc \u0110\u1EBF",
    color: "#F97316",
    description: "H\u1EA1 g\u1EE5c Boss Expert m\xE0 kh\xF4ng m\u1EA5t m\u1ED9t gi\u1ECDt m\xE1u n\xE0o."
  },
  {
    id: "title_immortal_squad",
    name: "\u0110\u1ED9i H\xECnh B\u1EA5t T\u1EED",
    color: "#34D399",
    description: "Ho\xE0n th\xE0nh Co-op Raid Boss khi c\u1EA3 \u0111\u1ED9i kh\xF4ng ai g\u1EE5c ng\xE3."
  },
  {
    id: "title_death_defier",
    name: "Ngh\u1ECBch M\u1EC7nh Sinh T\u1ED3n",
    color: "#F43F5E",
    description: "L\u1EADt k\xE8o \u1EDF ng\u01B0\u1EE1ng m\xE1u c\u1EF1c th\u1EA5p (\u2264 5% HP) t\u1EA1i \u0111\u1ED9 kh\xF3 Expert."
  },
  {
    id: "title_skin_collector",
    name: "S\u01B0u T\u1EADp Huy\u1EC1n Tho\u1EA1i",
    color: "#C084FC",
    description: "S\u1EDF h\u1EEFu t\u1EEB 8 Skin tr\u1EDF l\xEAn ho\u1EB7c quay tr\xFAng Skin Huy\u1EC1n Tho\u1EA1i."
  },
  {
    id: "title_legend",
    name: "Ch\xED T\xF4n Huy\u1EC1n Tho\u1EA1i",
    color: "#FACC15",
    description: "Ch\u1EA1m m\u1ED1c Rank Huy\u1EC1n Tho\u1EA1i (2.600+ \u0110i\u1EC3m Rank)."
  }
];
function getTitleById(id) {
  return TITLES_CATALOG.find((t) => t.id === id) || TITLES_CATALOG[0];
}

// src/game/skins.ts
var SKIN_BALANCE = {
  MIN_BUFF_PCT: 0.01,
  MAX_BUFF_PCT: 0.08,
  GACHA_COST_COINS: 220,
  GACHA_DUPLICATE_REFUND_COINS: 80,
  GACHA_EPIC_PITY: 8,
  GACHA_LEGENDARY_PITY: 25,
  RARITY_META: {
    common: {
      label: "Th\u01B0\u1EDDng",
      minBuff: 0.01,
      maxBuff: 0.02,
      weight: 56,
      color: "#94A3B8",
      borderClass: "border-slate-500/50 bg-slate-800/40 text-slate-200"
    },
    rare: {
      label: "Hi\u1EBFm",
      minBuff: 0.03,
      maxBuff: 0.04,
      weight: 28,
      color: "#38BDF8",
      borderClass: "border-sky-500/50 bg-sky-950/40 text-sky-200"
    },
    epic: {
      label: "Rare",
      minBuff: 0.05,
      maxBuff: 0.06,
      weight: 12,
      color: "#C084FC",
      borderClass: "border-purple-500/50 bg-purple-950/40 text-purple-200"
    },
    legendary: {
      label: "Legend",
      minBuff: 0.07,
      maxBuff: 0.08,
      weight: 4,
      color: "#FACC15",
      borderClass: "border-amber-400/70 bg-amber-950/40 text-amber-200"
    }
  }
};
function clampSkinBuffValue(value, rarity) {
  const raw = Number.isFinite(value) ? value : SKIN_BALANCE.MIN_BUFF_PCT;
  const globalClamped = Math.max(
    SKIN_BALANCE.MIN_BUFF_PCT,
    Math.min(SKIN_BALANCE.MAX_BUFF_PCT, raw)
  );
  if (!rarity) return Math.round(globalClamped * 100) / 100;
  const range = SKIN_BALANCE.RARITY_META[rarity];
  const rarityClamped = Math.max(range.minBuff, Math.min(range.maxBuff, globalClamped));
  return Math.round(rarityClamped * 100) / 100;
}
var CHAR_SKIN_TEMPLATES = [
  {
    charId: "doraemon",
    charName: "Doraemon",
    presets: [
      { suffix: "cobalt", titlePrefix: "Th\xE9p Xanh", rarity: "common", buffStat: "hp", buffValue: 0.02, primaryColor: "#0EA5E9", secondaryColor: "#CBD5E1", accentColor: "#38BDF8", auraColor: "#38BDF8" },
      { suffix: "sakura", titlePrefix: "Hoa Anh \u0110\xE0o", rarity: "rare", buffStat: "cdr", buffValue: 0.04, primaryColor: "#DC2626", secondaryColor: "#FFF1F2", accentColor: "#F9A8D4", auraColor: "#FB7185" },
      { suffix: "cyber", titlePrefix: "Th\u1EBF K\u1EF7 22", rarity: "epic", buffStat: "damage", buffValue: 0.06, primaryColor: "#0284C7", secondaryColor: "#0F172A", accentColor: "#22D3EE", auraColor: "#22D3EE" },
      { suffix: "golden", titlePrefix: "Ho\xE0ng Kim C\u1ED5 \u0110i\u1EC3n", rarity: "legendary", buffStat: "damage", buffValue: 0.08, primaryColor: "#FACC15", secondaryColor: "#FFFBEB", accentColor: "#EF4444", auraColor: "#FDE047" }
    ]
  },
  {
    charId: "steve",
    charName: "Steve",
    presets: [
      { suffix: "iron", titlePrefix: "Gi\xE1p S\u1EAFt", rarity: "common", buffStat: "defense", buffValue: 0.02, primaryColor: "#CBD5E1", secondaryColor: "#64748B", accentColor: "#F1F5F9", auraColor: "#CBD5E1" },
      { suffix: "redstone", titlePrefix: "Gi\xE1p Kim C\u01B0\u01A1ng", rarity: "rare", buffStat: "damage", buffValue: 0.04, primaryColor: "#22D3EE", secondaryColor: "#0284C7", accentColor: "#E0F2FE", auraColor: "#38BDF8" },
      { suffix: "netherite", titlePrefix: "Gi\xE1p Netherite", rarity: "epic", buffStat: "hp", buffValue: 0.06, primaryColor: "#44403C", secondaryColor: "#1C1917", accentColor: "#A855F7", auraColor: "#78716C" },
      { suffix: "enchant", titlePrefix: "Elytra", rarity: "legendary", buffStat: "defense", buffValue: 0.08, primaryColor: "#6366F1", secondaryColor: "#1E1B4B", accentColor: "#C084FC", auraColor: "#A855F7" }
    ]
  },
  {
    charId: "baoc",
    charName: "B\u1EA3oC",
    presets: [
      { suffix: "graphite", titlePrefix: "Th\xE9p Than Ch\xEC", rarity: "common", buffStat: "hp", buffValue: 0.02, primaryColor: "#64748B", secondaryColor: "#1E293B", accentColor: "#38BDF8", auraColor: "#64748B" },
      { suffix: "magma", titlePrefix: "Dung Nham", rarity: "rare", buffStat: "damage", buffValue: 0.04, primaryColor: "#EA580C", secondaryColor: "#431407", accentColor: "#FACC15", auraColor: "#F97316" },
      { suffix: "emerald", titlePrefix: "Ph\xE1o \u0110\xE0i L\u1EE5c B\u1EA3o", rarity: "epic", buffStat: "defense", buffValue: 0.06, primaryColor: "#10B981", secondaryColor: "#064E3B", accentColor: "#A7F3D0", auraColor: "#34D399" },
      { suffix: "titan", titlePrefix: "H\u1ED9 V\u1EC7 Th\xE1nh Quang", rarity: "legendary", buffStat: "hp", buffValue: 0.08, primaryColor: "#F59E0B", secondaryColor: "#0F172A", accentColor: "#FEF08A", auraColor: "#FACC15" }
    ]
  },
  {
    charId: "ninja",
    charName: "Ninja",
    presets: [
      { suffix: "mist", titlePrefix: "S\u01B0\u01A1ng M\xF9", rarity: "common", buffStat: "speed", buffValue: 0.02, primaryColor: "#334155", secondaryColor: "#0F172A", accentColor: "#94A3B8", auraColor: "#94A3B8" },
      { suffix: "crimson", titlePrefix: "Huy\u1EBFt Nguy\u1EC7t", rarity: "rare", buffStat: "critRate", buffValue: 0.04, primaryColor: "#991B1B", secondaryColor: "#18181B", accentColor: "#F43F5E", auraColor: "#F43F5E" },
      { suffix: "phantom", titlePrefix: "U Linh T\xEDm", rarity: "epic", buffStat: "cdr", buffValue: 0.06, primaryColor: "#6D28D9", secondaryColor: "#090D16", accentColor: "#C084FC", auraColor: "#C084FC" },
      { suffix: "kage", titlePrefix: "\u1EA2nh \u0110\u1EBF B\xF3ng \u0110\xEAm", rarity: "legendary", buffStat: "critRate", buffValue: 0.08, primaryColor: "#020617", secondaryColor: "#312E81", accentColor: "#22D3EE", auraColor: "#38BDF8" }
    ]
  },
  {
    charId: "bo_chien_binh",
    charName: "B\xF2 Chi\u1EBFn Binh",
    presets: [
      { suffix: "cream", titlePrefix: "S\u1EEFa T\u01B0\u01A1i", rarity: "common", buffStat: "hp", buffValue: 0.02, primaryColor: "#F8FAFC", secondaryColor: "#475569", accentColor: "#38BDF8", auraColor: "#BAE6FD" },
      { suffix: "choco", titlePrefix: "Socola \u0110\u1EADm", rarity: "rare", buffStat: "defense", buffValue: 0.04, primaryColor: "#78350F", secondaryColor: "#451A03", accentColor: "#FBBF24", auraColor: "#F59E0B" },
      { suffix: "plasma", titlePrefix: "Laser S\u1EEFa Plasma", rarity: "epic", buffStat: "damage", buffValue: 0.06, primaryColor: "#0284C7", secondaryColor: "#0F172A", accentColor: "#67E8F9", auraColor: "#22D3EE" },
      { suffix: "taurus", titlePrefix: "Kim Ng\u01B0u Th\u1EA7n Th\xFA", rarity: "legendary", buffStat: "damage", buffValue: 0.08, primaryColor: "#FACC15", secondaryColor: "#78350F", accentColor: "#FFFFFF", auraColor: "#FDE047" }
    ]
  },
  {
    charId: "pyra",
    charName: "Dabi",
    presets: [
      { suffix: "cinder", titlePrefix: "Tro T\xE0n", rarity: "common", buffStat: "damage", buffValue: 0.02, primaryColor: "#1E293B", secondaryColor: "#0F172A", accentColor: "#FB923C", auraColor: "#FB923C" },
      { suffix: "cobalt", titlePrefix: "H\u1ECFa Lam", rarity: "rare", buffStat: "cdr", buffValue: 0.04, primaryColor: "#1D4ED8", secondaryColor: "#090D16", accentColor: "#60A5FA", auraColor: "#38BDF8" },
      { suffix: "violet", titlePrefix: "Vi\xEAm H\u1ED3n T\xEDm", rarity: "epic", buffStat: "damage", buffValue: 0.06, primaryColor: "#7E22CE", secondaryColor: "#1E1B4B", accentColor: "#E879F9", auraColor: "#E879F9" },
      { suffix: "solar", titlePrefix: "B\u1EA1ch Vi\xEAm \u0110\u1ECBa Ng\u1EE5c", rarity: "legendary", buffStat: "damage", buffValue: 0.08, primaryColor: "#F8FAFC", secondaryColor: "#020617", accentColor: "#38BDF8", auraColor: "#7DD3FC" }
    ]
  },
  {
    charId: "glacius",
    charName: "Uraume",
    presets: [
      { suffix: "frost", titlePrefix: "S\u01B0\u01A1ng L\u1EA1nh", rarity: "common", buffStat: "defense", buffValue: 0.02, primaryColor: "#BAE6FD", secondaryColor: "#334155", accentColor: "#FFFFFF", auraColor: "#BAE6FD" },
      { suffix: "crimson", titlePrefix: "Huy\u1EBFt B\u0103ng", rarity: "rare", buffStat: "hp", buffValue: 0.04, primaryColor: "#9F1239", secondaryColor: "#E0F2FE", accentColor: "#FDA4AF", auraColor: "#FB7185" },
      { suffix: "aurora", titlePrefix: "C\u1EF1c Quang", rarity: "epic", buffStat: "cdr", buffValue: 0.06, primaryColor: "#2DD4BF", secondaryColor: "#0F172A", accentColor: "#A7F3D0", auraColor: "#5EEAD4" },
      { suffix: "zero", titlePrefix: "Tuy\u1EC7t \u0110\u1ED1i Kh\xF4ng \u0110\u1ED9", rarity: "legendary", buffStat: "cdr", buffValue: 0.08, primaryColor: "#0284C7", secondaryColor: "#F8FAFC", accentColor: "#38BDF8", auraColor: "#E0F2FE" }
    ]
  },
  {
    charId: "volt",
    charName: "Kashimo",
    presets: [
      { suffix: "static", titlePrefix: "T\u0129nh \u0110i\u1EC7n", rarity: "common", buffStat: "speed", buffValue: 0.02, primaryColor: "#0891B2", secondaryColor: "#1E293B", accentColor: "#67E8F9", auraColor: "#22D3EE" },
      { suffix: "amber", titlePrefix: "H\u1ED5 Ph\xE1ch", rarity: "rare", buffStat: "critRate", buffValue: 0.04, primaryColor: "#F59E0B", secondaryColor: "#0F172A", accentColor: "#FEF08A", auraColor: "#FACC15" },
      { suffix: "storm", titlePrefix: "Cu\u1ED3ng L\xF4i T\xEDm", rarity: "epic", buffStat: "speed", buffValue: 0.06, primaryColor: "#8B5CF6", secondaryColor: "#090D16", accentColor: "#22D3EE", auraColor: "#A78BFA" },
      { suffix: "mythic", titlePrefix: "Huy\u1EC5n Th\xFA Th\u1EA7n L\xF4i", rarity: "legendary", buffStat: "speed", buffValue: 0.08, primaryColor: "#22D3EE", secondaryColor: "#FEF08A", accentColor: "#FFFFFF", auraColor: "#67E8F9" }
    ]
  },
  {
    charId: "seraphina",
    charName: "Hana",
    presets: [
      { suffix: "dawn", titlePrefix: "B\xECnh Minh", rarity: "common", buffStat: "hp", buffValue: 0.02, primaryColor: "#FEF9C3", secondaryColor: "#F59E0B", accentColor: "#FFFFFF", auraColor: "#FDE047" },
      { suffix: "rose", titlePrefix: "H\u1ED3ng H\u1EA1c", rarity: "rare", buffStat: "cdr", buffValue: 0.04, primaryColor: "#F472B6", secondaryColor: "#FFF1F2", accentColor: "#FDE047", auraColor: "#F472B6" },
      { suffix: "valkyrie", titlePrefix: "Chi\u1EBFn Th\u1EA7n \xC1nh S\xE1ng", rarity: "epic", buffStat: "damage", buffValue: 0.06, primaryColor: "#38BDF8", secondaryColor: "#F8FAFC", accentColor: "#FACC15", auraColor: "#7DD3FC" },
      { suffix: "seraph", titlePrefix: "L\u1EE5c D\u1EF1c Thi\xEAn S\u1EE9", rarity: "legendary", buffStat: "cdr", buffValue: 0.08, primaryColor: "#FFFFFF", secondaryColor: "#FACC15", accentColor: "#FEF08A", auraColor: "#FEF08A" }
    ]
  },
  {
    charId: "graviton",
    charName: "Graviton",
    presets: [
      { suffix: "slate", titlePrefix: "T\u1EEB Tr\u01B0\u1EDDng", rarity: "common", buffStat: "defense", buffValue: 0.02, primaryColor: "#6366F1", secondaryColor: "#0F172A", accentColor: "#A5B4FC", auraColor: "#818CF8" },
      { suffix: "nebula", titlePrefix: "Tinh V\xE2n", rarity: "rare", buffStat: "hp", buffValue: 0.04, primaryColor: "#A855F7", secondaryColor: "#1E1B4B", accentColor: "#F472B6", auraColor: "#C084FC" },
      { suffix: "quasar", titlePrefix: "Chu\u1EA9n Tinh \u0110\u1ECF", rarity: "epic", buffStat: "damage", buffValue: 0.06, primaryColor: "#E11D48", secondaryColor: "#090D16", accentColor: "#FDA4AF", auraColor: "#FB7185" },
      { suffix: "singularity", titlePrefix: "H\u1ED1 \u0110en V\u0129nh C\u1EEDu", rarity: "legendary", buffStat: "damage", buffValue: 0.08, primaryColor: "#020617", secondaryColor: "#4C1D95", accentColor: "#E879F9", auraColor: "#C084FC" }
    ]
  },
  {
    charId: "boomer",
    charName: "Kim Jong Un",
    presets: [
      { suffix: "olive", titlePrefix: "Qu\xE2n Ph\u1EE5c D\xE3 Chi\u1EBFn", rarity: "common", buffStat: "hp", buffValue: 0.02, primaryColor: "#4D7C0F", secondaryColor: "#1A2E05", accentColor: "#FACC15", auraColor: "#84CC16" },
      { suffix: "crimson", titlePrefix: "B\xE1o \u0110\u1ED9ng \u0110\u1ECF", rarity: "rare", buffStat: "damage", buffValue: 0.04, primaryColor: "#B91C1C", secondaryColor: "#18181B", accentColor: "#FDE047", auraColor: "#EF4444" },
      { suffix: "cobalt", titlePrefix: "Chi\u1EBFn L\u01B0\u1EE3c T\u1ED1i M\u1EADt", rarity: "epic", buffStat: "cdr", buffValue: 0.06, primaryColor: "#1E3A8A", secondaryColor: "#0F172A", accentColor: "#38BDF8", auraColor: "#60A5FA" },
      { suffix: "atomic", titlePrefix: "\u0110\u1EA1i Nguy\xEAn T\u1EED V\xE0ng", rarity: "legendary", buffStat: "damage", buffValue: 0.08, primaryColor: "#FACC15", secondaryColor: "#7F1D1D", accentColor: "#EF4444", auraColor: "#FACC15" }
    ]
  },
  {
    charId: "chronos",
    charName: "Dr. Strange",
    presets: [
      { suffix: "astral", titlePrefix: "Linh Th\u1EC3 Lam", rarity: "common", buffStat: "cdr", buffValue: 0.02, primaryColor: "#0284C7", secondaryColor: "#1E293B", accentColor: "#F59E0B", auraColor: "#38BDF8" },
      { suffix: "timegem", titlePrefix: "B\u1EA3o Th\u1EA1ch Th\u1EDDi Gian", rarity: "rare", buffStat: "cdr", buffValue: 0.04, primaryColor: "#10B981", secondaryColor: "#064E3B", accentColor: "#6EE7B7", auraColor: "#34D399" },
      { suffix: "multiverse", titlePrefix: "\u0110a V\u0169 Tr\u1EE5 T\xEDm", rarity: "epic", buffStat: "damage", buffValue: 0.06, primaryColor: "#7C3AED", secondaryColor: "#1E1B4B", accentColor: "#F59E0B", auraColor: "#A78BFA" },
      { suffix: "sorcerer", titlePrefix: "Ph\xE1p S\u01B0 T\u1ED1i Th\u01B0\u1EE3ng", rarity: "legendary", buffStat: "cdr", buffValue: 0.08, primaryColor: "#DC2626", secondaryColor: "#1E3A8A", accentColor: "#FDE047", auraColor: "#F59E0B" }
    ]
  },
  {
    charId: "kensei",
    charName: "Tanjiro",
    presets: [
      { suffix: "water", titlePrefix: "Th\u1EE7y H\xF4 H\u1EA5p", rarity: "common", buffStat: "speed", buffValue: 0.02, primaryColor: "#0284C7", secondaryColor: "#0F172A", accentColor: "#7DD3FC", auraColor: "#38BDF8" },
      { suffix: "wisteria", titlePrefix: "Hoa T\u1EED \u0110\u1EB1ng", rarity: "rare", buffStat: "critRate", buffValue: 0.04, primaryColor: "#9333EA", secondaryColor: "#1E1B4B", accentColor: "#E9D5FF", auraColor: "#C084FC" },
      { suffix: "hinokami", titlePrefix: "H\u1ECFa Th\u1EA7n L\u1EA1c V\u0169", rarity: "epic", buffStat: "damage", buffValue: 0.06, primaryColor: "#EA580C", secondaryColor: "#090D16", accentColor: "#FDE047", auraColor: "#F97316" },
      { suffix: "sun", titlePrefix: "Nh\u1EADt Th\u1EF1c Truy\u1EC1n Thuy\u1EBFt", rarity: "legendary", buffStat: "critRate", buffValue: 0.08, primaryColor: "#DC2626", secondaryColor: "#FEF08A", accentColor: "#FACC15", auraColor: "#FDE047" }
    ]
  },
  {
    charId: "chef_bun_bo",
    charName: "Chef B\xFAn B\xF2",
    presets: [
      { suffix: "herb", titlePrefix: "Rau Th\u01A1m Hu\u1EBF", rarity: "common", buffStat: "hp", buffValue: 0.02, primaryColor: "#16A34A", secondaryColor: "#F8FAFC", accentColor: "#FACC15", auraColor: "#4ADE80" },
      { suffix: "chili", titlePrefix: "Sa T\u1EBF Si\xEAu Cay", rarity: "rare", buffStat: "damage", buffValue: 0.04, primaryColor: "#DC2626", secondaryColor: "#FEF2F2", accentColor: "#F97316", auraColor: "#EF4444" },
      { suffix: "royal", titlePrefix: "Ng\u1EF1 Thi\u1EC7n Cung \u0110\xECnh", rarity: "epic", buffStat: "hp", buffValue: 0.06, primaryColor: "#D97706", secondaryColor: "#451A03", accentColor: "#FEF08A", auraColor: "#F59E0B" },
      { suffix: "michelin", titlePrefix: "\u0110\u1EA7u B\u1EBFp Th\u1EA7n Th\xE1nh", rarity: "legendary", buffStat: "damage", buffValue: 0.08, primaryColor: "#FFFFFF", secondaryColor: "#0F172A", accentColor: "#FACC15", auraColor: "#FDE047" }
    ]
  },
  {
    charId: "gojo",
    charName: "Gojo",
    presets: [
      { suffix: "midnight", titlePrefix: "Ch\xFA Thu\u1EADt S\u01B0 \u0110\xEAm", rarity: "common", buffStat: "speed", buffValue: 0.02, primaryColor: "#1E293B", secondaryColor: "#020617", accentColor: "#38BDF8", auraColor: "#38BDF8" },
      { suffix: "red_rev", titlePrefix: "H\xE1ch Ngh\u1ECBch Chuy\u1EC3n", rarity: "rare", buffStat: "damage", buffValue: 0.04, primaryColor: "#DC2626", secondaryColor: "#0F172A", accentColor: "#FCA5A5", auraColor: "#F43F5E" },
      { suffix: "hollow", titlePrefix: "H\u01B0 Th\u1EE9c T\u1EED", rarity: "epic", buffStat: "cdr", buffValue: 0.06, primaryColor: "#9333EA", secondaryColor: "#090D16", accentColor: "#E879F9", auraColor: "#C084FC" },
      { suffix: "sixeyes", titlePrefix: "L\u1EE5c Nh\xE3n Ch\xED T\xF4n", rarity: "legendary", buffStat: "damage", buffValue: 0.08, primaryColor: "#F8FAFC", secondaryColor: "#0284C7", accentColor: "#7DD3FC", auraColor: "#38BDF8" }
    ]
  },
  {
    charId: "mahoraga",
    charName: "Mahoraga",
    presets: [
      { suffix: "ivory", titlePrefix: "Ng\xE0 C\u1ED5 \u0110\u1EA1i", rarity: "common", buffStat: "defense", buffValue: 0.02, primaryColor: "#E2E8F0", secondaryColor: "#334155", accentColor: "#F59E0B", auraColor: "#CBD5E1" },
      { suffix: "obsidian", titlePrefix: "H\u1EAFc Di\u1EC7n Th\u1EA1ch", rarity: "rare", buffStat: "hp", buffValue: 0.04, primaryColor: "#18181B", secondaryColor: "#450A0A", accentColor: "#EF4444", auraColor: "#EF4444" },
      { suffix: "jade", titlePrefix: "Ng\u1ECDc B\xEDch Th\xEDch Nghi", rarity: "epic", buffStat: "defense", buffValue: 0.06, primaryColor: "#10B981", secondaryColor: "#022C22", accentColor: "#FACC15", auraColor: "#34D399" },
      { suffix: "wheel", titlePrefix: "Ph\xE1p Lu\xE2n Ho\xE0ng Kim", rarity: "legendary", buffStat: "hp", buffValue: 0.08, primaryColor: "#FDE047", secondaryColor: "#090D16", accentColor: "#FFFFFF", auraColor: "#FACC15" }
    ]
  },
  {
    charId: "sukuna",
    charName: "Sukuna",
    presets: [
      { suffix: "ash", titlePrefix: "Tro Huy\u1EBFt", rarity: "common", buffStat: "damage", buffValue: 0.02, primaryColor: "#475569", secondaryColor: "#0F172A", accentColor: "#F43F5E", auraColor: "#F43F5E" },
      { suffix: "crimson", titlePrefix: "\xC1m \u0110\u1ECF Shinjuku", rarity: "rare", buffStat: "critRate", buffValue: 0.04, primaryColor: "#BE123C", secondaryColor: "#18181B", accentColor: "#FDA4AF", auraColor: "#FB7185" },
      { suffix: "fuga", titlePrefix: "Khai H\u1ECFa Th\u1EA7n Ti\u1EC5n", rarity: "epic", buffStat: "damage", buffValue: 0.06, primaryColor: "#EA580C", secondaryColor: "#450A0A", accentColor: "#FDE047", auraColor: "#F97316" },
      { suffix: "king", titlePrefix: "Ng\u1EE5c Ma V\u01B0\u01A1ng T\u1ED1i Cao", rarity: "legendary", buffStat: "damage", buffValue: 0.08, primaryColor: "#F8FAFC", secondaryColor: "#881337", accentColor: "#F43F5E", auraColor: "#EF4444" }
    ]
  },
  {
    charId: "megumi",
    charName: "Megumi",
    presets: [
      { suffix: "slate", titlePrefix: "H\u1ECDc Vi\u1EC7n Ch\xFA Thu\u1EADt", rarity: "common", buffStat: "cdr", buffValue: 0.02, primaryColor: "#1E293B", secondaryColor: "#020617", accentColor: "#38BDF8", auraColor: "#38BDF8" },
      { suffix: "emerald", titlePrefix: "Ng\u1ECDc Khuy\u1EC3n B\xF3ng \u0110\xEAm", rarity: "rare", buffStat: "speed", buffValue: 0.04, primaryColor: "#059669", secondaryColor: "#090D16", accentColor: "#34D399", auraColor: "#10B981" },
      { suffix: "indigo", titlePrefix: "Th\u1EADp Ch\u1EE7ng \u1EA2nh Ph\xE1p", rarity: "epic", buffStat: "cdr", buffValue: 0.06, primaryColor: "#4338CA", secondaryColor: "#020617", accentColor: "#818CF8", auraColor: "#6366F1" },
      { suffix: "chimera", titlePrefix: "Kh\u1EA3m H\u1EE3p \xC1m \u1EBE \u0110\xECnh", rarity: "legendary", buffStat: "cdr", buffValue: 0.08, primaryColor: "#0F172A", secondaryColor: "#0284C7", accentColor: "#7DD3FC", auraColor: "#38BDF8" }
    ]
  },
  {
    charId: "xi_beo",
    charName: "X\u1ECB B\xE9o",
    presets: [
      { suffix: "snack", titlePrefix: "Bim Bim V\xE0ng", rarity: "common", buffStat: "hp", buffValue: 0.02, primaryColor: "#F59E0B", secondaryColor: "#451A03", accentColor: "#FEF08A", auraColor: "#FBBF24" },
      { suffix: "matcha", titlePrefix: "Tr\xE0 S\u1EEFa Matcha", rarity: "rare", buffStat: "defense", buffValue: 0.04, primaryColor: "#65A30D", secondaryColor: "#1A2E05", accentColor: "#D9F99D", auraColor: "#84CC16" },
      { suffix: "burger", titlePrefix: "Vua \u0110\u1ED3 \u0102n Nhanh", rarity: "epic", buffStat: "hp", buffValue: 0.06, primaryColor: "#EA580C", secondaryColor: "#7C2D12", accentColor: "#FACC15", auraColor: "#FB923C" },
      { suffix: "titan", titlePrefix: "Th\u1EA7n \u1EA8m Th\u1EF1c B\u1EA5t B\u1EA1i", rarity: "legendary", buffStat: "hp", buffValue: 0.08, primaryColor: "#A855F7", secondaryColor: "#FACC15", accentColor: "#FFFFFF", auraColor: "#FDE047" }
    ]
  },
  {
    charId: "goat",
    charName: "Goat",
    presets: [
      { suffix: "meadow", titlePrefix: "Th\u1EA3o Nguy\xEAn", rarity: "common", buffStat: "speed", buffValue: 0.02, primaryColor: "#22C55E", secondaryColor: "#14532D", accentColor: "#BBF7D0", auraColor: "#4ADE80" },
      { suffix: "mountain", titlePrefix: "S\u01A1n D\u01B0\u01A1ng B\u1EA1c", rarity: "rare", buffStat: "defense", buffValue: 0.04, primaryColor: "#CBD5E1", secondaryColor: "#334155", accentColor: "#38BDF8", auraColor: "#94A3B8" },
      { suffix: "wildfire", titlePrefix: "S\u1EEBng L\u1EEDa Hoang D\xE3", rarity: "epic", buffStat: "damage", buffValue: 0.06, primaryColor: "#DC2626", secondaryColor: "#450A0A", accentColor: "#F59E0B", auraColor: "#F97316" },
      { suffix: "baphomet", titlePrefix: "Ch\xFAa T\u1EC3 G.O.A.T", rarity: "legendary", buffStat: "speed", buffValue: 0.08, primaryColor: "#10B981", secondaryColor: "#020617", accentColor: "#FACC15", auraColor: "#FDE047" }
    ]
  },
  {
    charId: "banana_guy",
    charName: "Banana Guy",
    presets: [
      { suffix: "ripe", titlePrefix: "Chu\u1ED1i Ch\xEDn V\xE0ng", rarity: "common", buffStat: "speed", buffValue: 0.02, primaryColor: "#FACC15", secondaryColor: "#713F12", accentColor: "#FEF9C3", auraColor: "#FACC15" },
      { suffix: "green", titlePrefix: "Chu\u1ED1i Xanh C\u1EE9ng C\xE1p", rarity: "rare", buffStat: "defense", buffValue: 0.04, primaryColor: "#22C55E", secondaryColor: "#14532D", accentColor: "#86EFAC", auraColor: "#4ADE80" },
      { suffix: "berry", titlePrefix: "Sinh T\u1ED1 D\xE2u T\xEDm", rarity: "epic", buffStat: "cdr", buffValue: 0.06, primaryColor: "#EC4899", secondaryColor: "#500724", accentColor: "#F9A8D4", auraColor: "#F472B6" },
      { suffix: "goldbunch", titlePrefix: "N\u1EA3i Chu\u1ED1i Ho\xE0ng Kim", rarity: "legendary", buffStat: "damage", buffValue: 0.08, primaryColor: "#FEF08A", secondaryColor: "#B45309", accentColor: "#FFFFFF", auraColor: "#FDE047" }
    ]
  },
  {
    charId: "binh_tubi",
    charName: "B\xECnh Tubi",
    presets: [
      { suffix: "cyber", titlePrefix: "M\u1EAFt Qu\xE9t Lam", rarity: "common", buffStat: "cdr", buffValue: 0.02, primaryColor: "#0EA5E9", secondaryColor: "#0F172A", accentColor: "#BAE6FD", auraColor: "#38BDF8" },
      { suffix: "crimson_eye", titlePrefix: "Laser \u0110\u1ECF Th\u1EA9m", rarity: "rare", buffStat: "damage", buffValue: 0.04, primaryColor: "#EF4444", secondaryColor: "#18181B", accentColor: "#FCA5A5", auraColor: "#F43F5E" },
      { suffix: "hypno", titlePrefix: "Th\xF4i Mi\xEAn T\xEDm", rarity: "epic", buffStat: "speed", buffValue: 0.06, primaryColor: "#9333EA", secondaryColor: "#090D16", accentColor: "#E879F9", auraColor: "#C084FC" },
      { suffix: "omega", titlePrefix: "Si\xEAu Tr\xED Tu\u1EC7 Tubi", rarity: "legendary", buffStat: "critRate", buffValue: 0.08, primaryColor: "#F8FAFC", secondaryColor: "#1E1B4B", accentColor: "#22D3EE", auraColor: "#22D3EE" }
    ]
  },
  {
    charId: "chou",
    charName: "Chou",
    presets: [
      { suffix: "silver", titlePrefix: "Ng\xE2n Nguy\u1EC7t", rarity: "common", buffStat: "critRate", buffValue: 0.02, primaryColor: "#E2E8F0", secondaryColor: "#1E293B", accentColor: "#94A3B8", auraColor: "#CBD5E1" },
      { suffix: "bloodmoon", titlePrefix: "Huy\u1EBFt Nguy\u1EC7t", rarity: "rare", buffStat: "damage", buffValue: 0.04, primaryColor: "#9F1239", secondaryColor: "#090D16", accentColor: "#FB7185", auraColor: "#F43F5E" },
      { suffix: "eclipse", titlePrefix: "Nh\u1EADt Th\u1EF1c T\xEDm", rarity: "epic", buffStat: "speed", buffValue: 0.06, primaryColor: "#581C87", secondaryColor: "#020617", accentColor: "#E879F9", auraColor: "#C084FC" },
      { suffix: "kokushibo", titlePrefix: "Th\u01B0\u1EE3ng Huy\u1EC1n Nh\u1EA5t", rarity: "legendary", buffStat: "critRate", buffValue: 0.08, primaryColor: "#F8FAFC", secondaryColor: "#4C1D95", accentColor: "#FDE047", auraColor: "#E879F9" }
    ]
  },
  {
    charId: "goku",
    charName: "Son Goku",
    presets: [
      { suffix: "turtle", titlePrefix: "Quy Ph\xE1i C\u1ED5 \u0110i\u1EC3n", rarity: "common", buffStat: "hp", buffValue: 0.02, primaryColor: "#EA580C", secondaryColor: "#1D4ED8", accentColor: "#FACC15", auraColor: "#FB923C" },
      { suffix: "ssj", titlePrefix: "Si\xEAu Saiyan V\xE0ng", rarity: "rare", buffStat: "damage", buffValue: 0.04, primaryColor: "#FACC15", secondaryColor: "#C2410C", accentColor: "#FEF08A", auraColor: "#FDE047" },
      { suffix: "god", titlePrefix: "Saiyan Th\u1EA7n \u0110\u1ECF", rarity: "epic", buffStat: "speed", buffValue: 0.06, primaryColor: "#E11D48", secondaryColor: "#1E293B", accentColor: "#FDA4AF", auraColor: "#F43F5E" },
      { suffix: "ui", titlePrefix: "B\u1EA3n N\u0103ng V\xF4 C\u1EF1c", rarity: "legendary", buffStat: "damage", buffValue: 0.08, primaryColor: "#E2E8F0", secondaryColor: "#0F172A", accentColor: "#38BDF8", auraColor: "#BAE6FD" }
    ]
  }
];
var CHARACTER_SKINS = CHAR_SKIN_TEMPLATES.flatMap(
  (entry) => entry.presets.map((p) => {
    const buffValue = clampSkinBuffValue(p.buffValue, p.rarity);
    return {
      id: `skin_${entry.charId}_${p.suffix}`,
      charId: entry.charId,
      name: `${entry.charName} \xB7 ${p.titlePrefix}`,
      rarity: p.rarity,
      buffStat: p.buffStat,
      buffValue,
      primaryColor: p.primaryColor,
      secondaryColor: p.secondaryColor,
      accentColor: p.accentColor,
      auraColor: p.auraColor
    };
  })
);
var SKIN_BY_ID = new Map(
  CHARACTER_SKINS.map((s) => [s.id, s])
);
function sanitizeOwnedSkins(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const id of raw) {
    if (typeof id === "string" && SKIN_BY_ID.has(id) && !out.includes(id)) {
      out.push(id);
    }
  }
  return out;
}
function sanitizeEquippedSkins(raw, ownedSkins) {
  const ownedSet = new Set(ownedSkins);
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [charId, skinId] of Object.entries(raw)) {
    if (typeof skinId !== "string") continue;
    const def = SKIN_BY_ID.get(skinId);
    if (!def || def.charId !== charId) continue;
    if (!ownedSet.has(skinId)) continue;
    out[charId] = skinId;
  }
  return out;
}
function rollSkinGachaServer(ownedSkins, epicPity, legendaryPity) {
  let rolledRarity;
  if (legendaryPity + 1 >= SKIN_BALANCE.GACHA_LEGENDARY_PITY) {
    rolledRarity = "legendary";
  } else if (epicPity + 1 >= SKIN_BALANCE.GACHA_EPIC_PITY) {
    rolledRarity = Math.random() < 0.2 ? "legendary" : "epic";
  } else {
    const weights = SKIN_BALANCE.RARITY_META;
    const total = weights.common.weight + weights.rare.weight + weights.epic.weight + weights.legendary.weight;
    let r = Math.random() * total;
    if (r < weights.legendary.weight) rolledRarity = "legendary";
    else if ((r -= weights.legendary.weight) < weights.epic.weight) rolledRarity = "epic";
    else if ((r -= weights.epic.weight) < weights.rare.weight) rolledRarity = "rare";
    else rolledRarity = "common";
  }
  const pool = CHARACTER_SKINS.filter((s) => s.rarity === rolledRarity);
  const ownedSet = new Set(ownedSkins);
  const unownedInTier = pool.filter((s) => !ownedSet.has(s.id));
  const pickPool = unownedInTier.length > 0 && Math.random() < 0.85 ? unownedInTier : pool;
  const picked = pickPool[Math.floor(Math.random() * pickPool.length)] || CHARACTER_SKINS[0];
  const isDuplicate = ownedSet.has(picked.id);
  return {
    skin: picked,
    isDuplicate,
    refundCoins: isDuplicate ? SKIN_BALANCE.GACHA_DUPLICATE_REFUND_COINS : 0,
    nextEpicPity: picked.rarity === "epic" || picked.rarity === "legendary" ? 0 : epicPity + 1,
    nextLegendaryPity: picked.rarity === "legendary" ? 0 : legendaryPity + 1
  };
}

// src/game/shopData.ts
var ACHIEVEMENTS = [
  {
    id: "ach_first_win",
    title: "Chi\u1EBFn Th\u1EAFng \u0110\u1EA7u Ti\xEAn",
    description: "\u0110\xE1nh b\u1EA1i Bot (Normal tr\u1EDF l\xEAn) l\u1EA7n \u0111\u1EA7u ti\xEAn.",
    reward: 25
  },
  {
    id: "ach_combo_10",
    title: "B\u1EADc Th\u1EA7y Li\xEAn Ho\xE0n",
    description: "Th\u1EF1c hi\u1EC7n chu\u1ED7i Combo t\u1EEB 12 hit tr\u1EDF l\xEAn tr\u01B0\u1EDBc Bot (Normal+).",
    reward: 35
  },
  {
    id: "ach_combo_20",
    title: "V\u0169 \u0110i\u1EC7u H\u1EE7y Di\u1EC7t",
    description: "Th\u1EF1c hi\u1EC7n chu\u1ED7i Combo t\u1EEB 22 hit tr\u1EDF l\xEAn tr\u01B0\u1EDBc Bot (Hard+).",
    reward: 65
  },
  {
    id: "ach_expert_bot",
    title: "Th\u1EE3 S\u0103n Cao Th\u1EE7",
    description: "\u0110\xE1nh b\u1EA1i Bot \u0111\u1ED9 kh\xF3 Expert trong tr\u1EADn BO3 ho\u1EB7c BO5.",
    reward: 100
  },
  {
    id: "ach_collector_3",
    title: "Nh\xE0 S\u01B0u T\u1EA7m",
    description: "M\u1EDF kh\xF3a \xEDt nh\u1EA5t 3 nh\xE2n v\u1EADt trong Shop.",
    reward: 80
  },
  {
    id: "ach_ten_kills",
    title: "\u0110\u1EA5u S\u0129 B\u1EA5t B\u1EA1i",
    description: "T\xEDch l\u0169y 50 m\u1EA1ng h\u1EA1 g\u1EE5c (Kills) khi \u0111\u1EA5u v\u1EDBi Bot.",
    reward: 55
  },
  {
    id: "ach_combo_35",
    title: "Huy\u1EC1n Tho\u1EA1i Li\xEAn Ho\xE0n",
    description: "Th\u1EF1c hi\u1EC7n chu\u1ED7i Combo t\u1EEB 35 hit tr\u1EDF l\xEAn tr\u01B0\u1EDBc Bot (Hard tr\u1EDF l\xEAn).",
    reward: 120
  },
  {
    id: "ach_expert_flawless",
    title: "V\xF4 Khuy\u1EBFt Tuy\u1EC7t \u0110\u1ED1i",
    description: "Th\u1EAFng Bot \u0111\u1ED9 kh\xF3 Expert (BO3/BO5) m\xE0 kh\xF4ng thua m\u1ED9t round n\xE0o.",
    reward: 180
  },
  {
    id: "ach_clutch_comeback",
    title: "L\u1EADt K\xE8o Sinh T\u1EED",
    description: "Th\u1EAFng m\u1ED9t tr\u1EADn \u0111\u1EA5u tr\u01B0\u1EDBc Bot (Hard tr\u1EDF l\xEAn) sau khi t\u1EEBng xu\u1ED1ng d\u01B0\u1EDBi 10% HP.",
    reward: 150
  },
  {
    id: "ach_no_acc_expert",
    title: "Tay Kh\xF4ng B\u1EAFt Gi\u1EB7c",
    description: "\u0110\xE1nh b\u1EA1i Bot Expert (BO3/BO5) m\xE0 kh\xF4ng trang b\u1ECB b\u1EA5t k\u1EF3 ph\u1EE5 ki\u1EC7n n\xE0o.",
    reward: 220
  },
  {
    id: "ach_kills_200",
    title: "T\u1EED Th\u1EA7n \u0110\u1EA5u Tr\u01B0\u1EDDng",
    description: "T\xEDch l\u0169y 200 m\u1EA1ng h\u1EA1 g\u1EE5c (Kills) khi \u0111\u1EA5u v\u1EDBi Bot (Normal tr\u1EDF l\xEAn).",
    reward: 200
  },
  {
    id: "ach_full_roster",
    title: "B\xE1 Ch\u1EE7 Danh S\xE1ch",
    description: "M\u1EDF kh\xF3a to\xE0n b\u1ED9 c\xE1c \u0111\u1EA5u s\u0129 trong \u0111\u1EA5u tr\u01B0\u1EDDng.",
    reward: 350
  },
  {
    id: "ach_max_acc_10",
    title: "Trang B\u1ECB Th\u1EA7n Tho\u1EA1i",
    description: "N\xE2ng c\u1EA5p \xEDt nh\u1EA5t 1 ph\u1EE5 ki\u1EC7n l\xEAn c\u1EA5p t\u1ED1i \u0111a Lv.10.",
    reward: 250
  },
  {
    id: "ach_expert_5",
    title: "K\u1EBB Th\u1ED1ng Tr\u1ECB Expert",
    description: "\u0110\u1EA1t 5 tr\u1EADn th\u1EAFng tr\u01B0\u1EDBc Bot \u0111\u1ED9 kh\xF3 Expert.",
    reward: 150
  },
  {
    id: "ach_expert_15",
    title: "Huy\u1EC1n Tho\u1EA1i Expert",
    description: "\u0110\u1EA1t 15 tr\u1EADn th\u1EAFng tr\u01B0\u1EDBc Bot \u0111\u1ED9 kh\xF3 Expert.",
    reward: 320
  },
  {
    id: "ach_boss_expert_win",
    title: "S\xE1t Th\u1EE7 Boss Expert",
    description: "\u0110\xE1nh b\u1EA1i Boss \u0111\u1ED9 kh\xF3 Expert l\u1EA7n \u0111\u1EA7u ti\xEAn.",
    reward: 220
  },
  {
    id: "ach_boss_expert_5",
    title: "Th\u1EE3 S\u0103n Tr\xF9m Cu\u1ED1i",
    description: "\u0110\xE1nh b\u1EA1i Boss \u0111\u1ED9 kh\xF3 Expert 5 l\u1EA7n.",
    reward: 450,
    category: "general"
  },
  // Nhóm Hoàn hảo (Expert)
  {
    id: "ach_exp_round_no_hit",
    title: "Ho\xE0n H\u1EA3o Tuy\u1EC7t \u0110\u1ED1i",
    description: "Th\u1EAFng 1 round \u1EDF \u0111\u1ED9 kh\xF3 Expert m\xE0 kh\xF4ng b\u1ECB tr\xFAng \u0111\xF2n n\xE0o.",
    reward: 180,
    category: "expert_perfect"
  },
  {
    id: "ach_exp_match_no_hit",
    title: "B\u1EA5t Kh\u1EA3 X\xE2m Ph\u1EA1m",
    description: "Th\u1EAFng tr\u1ECDn tr\u1EADn \u0111\u1EA5u \u0111\u1ED9 kh\xF3 Expert m\xE0 kh\xF4ng b\u1ECB tr\xFAng b\u1EA5t k\u1EF3 \u0111\xF2n n\xE0o.",
    reward: 360,
    category: "expert_perfect",
    titleRewardId: "title_untouchable"
  },
  {
    id: "ach_exp_boss_no_hp",
    title: "K\u1EBB Di\u1EC7t H\u1EAFc \u0110\u1EBF Ho\xE0n M\u1EF9",
    description: "H\u1EA1 g\u1EE5c Boss H\u1EAFc \u0110\u1EBF H\u01B0 Kh\xF4ng \u1EDF \u0111\u1ED9 kh\xF3 Expert m\xE0 kh\xF4ng m\u1EA5t m\xE1u.",
    reward: 420,
    category: "expert_perfect",
    titleRewardId: "title_boss_slayer"
  },
  {
    id: "ach_raid_team_no_death",
    title: "\u0110\u1ED9i H\xECnh B\u1EA5t T\u1EED",
    description: "Ho\xE0n th\xE0nh Co-op Raid Boss Online m\xE0 c\u1EA3 \u0111\u1ED9i kh\xF4ng c\xF3 th\xE0nh vi\xEAn n\xE0o g\u1EE5c ch\u1EBFt.",
    reward: 450,
    category: "expert_perfect",
    titleRewardId: "title_immortal_squad"
  },
  // Nhóm Máu thấp (Expert)
  {
    id: "ach_exp_lowhp_5",
    title: "V\u1EF1c Th\u1EB3m H\u1ED3i Sinh",
    description: "Chi\u1EBFn th\u1EAFng tr\u1EADn \u0111\u1EA5u \u0111\u1ED9 kh\xF3 Expert sau khi HP t\u1EEBng t\u1EE5t xu\u1ED1ng \u2264 5%.",
    reward: 240,
    category: "expert_lowhp",
    titleRewardId: "title_death_defier"
  },
  {
    id: "ach_exp_round_lowhp_3",
    title: "S\u1EE3i Ch\u1EC9 Ng\xE0n C\xE2n",
    description: "Th\u1EAFng 1 round \u0111\u1ED9 kh\xF3 Expert v\u1EDBi HP cu\u1ED1i round \u2264 3%.",
    reward: 220,
    category: "expert_lowhp"
  },
  {
    id: "ach_boss_lowhp_10",
    title: "Ngh\u1ECBch Thi\xEAn Tr\u1EA3m \u0110\u1EBF",
    description: "H\u1EA1 g\u1EE5c Boss sau khi HP t\u1EEBng t\u1EE5t xu\u1ED1ng \u2264 10%.",
    reward: 280,
    category: "expert_lowhp"
  }
];

// server/db.ts
var DEFAULT_WHATS_NEW = {
  version: "UPDATE 8.0 \u2014 H\u1EAEC \u0110\u1EBE RAID",
  subtitle: "Co-op Raid Boss 4 Phase \u2022 Skin Gacha \u2022 Rank Canvas \u2022 Profile C\xF4ng Khai",
  updatedAt: 0,
  sections: [
    {
      badge: "M\u1EDAI NH\u1EA4T",
      badgeColor: "rose",
      title: "Boss H\u1EAFc \u0110\u1EBF H\u01B0 Kh\xF4ng (4 Phase) & Co-op Raid Boss 2\u20134P",
      items: [
        "Boss \u0111\u1ED9c l\u1EADp H\u1EAFc \u0110\u1EBF H\u01B0 Kh\xF4ng s\u1EDF h\u1EEFu 4 giai \u0111o\u1EA1n theo m\u1ED1c HP (100% / 75% / 45% / 20%) c\xF9ng 12 k\u1EF9 n\u0103ng c\xF3 v\xF9ng c\u1EA3nh b\xE1o n\xE9 \u0111\xF2n.",
        "Co-op Raid Boss 2\u20134 ng\u01B0\u1EDDi online: c\u01A1 ch\u1EBF ph\xE1 Tr\u1EE5 H\u01B0 Kh\xF4ng, chia s\xE1t th\u01B0\u01A1ng D\u1EA5u \u1EA4n Ph\xE1n Quy\u1EBFt, C\u1EE9u \u0110\u1ED3ng \u0110\u1ED9i khi g\u1EE5c ng\xE3, t\xEDnh Aggro & Enrage.",
        "Th\u01B0\u1EDFng Raid chia c\xF4ng b\u1EB1ng theo \u0111\xF3ng g\xF3p s\xE1t th\u01B0\u01A1ng, c\u01A1 ch\u1EBF, h\u1ED7 tr\u1EE3 & s\u1ED1ng s\xF3t (tr\u1EA7n t\u1ED1i \u0111a 60%/ng\u01B0\u1EDDi, m\xE1y ch\u1EE7 x\xE1c th\u1EF1c)."
      ]
    },
    {
      badge: "SKIN & GACHA",
      badgeColor: "amber",
      title: "H\u1EC7 Th\u1ED1ng Skin Nh\xE2n V\u1EADt & Gacha V\xE9 Nhi\u1EC7m V\u1EE5",
      items: [
        "M\u1ED7i nh\xE2n v\u1EADt c\xF3 4 b\u1ED9 skin \u0111\u1ED5i b\u1EA3ng m\xE0u (Common 1\u20132%, Rare 3\u20134%, Epic 5\u20136%, Legendary 7\u20138% buff \u0111\u01A1n l\u1EBB, kh\xF4ng c\u1ED9ng d\u1ED3n).",
        "Ho\xE0n th\xE0nh nhi\u1EC7m v\u1EE5 ng\xE0y/tu\u1EA7n \u0111\u1EC3 nh\u1EADn V\xE9 Gacha Skin v\xE0 ki\u1EC3m tra s\u1EDF h\u1EEFu tr\u1EF1c ti\u1EBFp tr\xEAn server khi v\xE0o ph\xF2ng Online."
      ]
    },
    {
      badge: "RANK & PROFILE",
      badgeColor: "sky",
      title: "B\u1EA3ng X\u1EBFp H\u1EA1ng, Huy Hi\u1EC7u Rank Canvas & H\u1ED3 S\u01A1 C\xF4ng Khai",
      items: [
        "6 b\u1EADc Rank (\u0110\u1ED3ng \u2192 Huy\u1EC1n Tho\u1EA1i) v\u1EBD tr\u1EF1c ti\u1EBFp b\u1EB1ng Canvas c\xF9ng 5 b\u1EA3ng x\u1EBFp h\u1EA1ng Tu\u1EA7n / M\xF9a / M\u1ECDi th\u1EDDi \u0111\u1EA1i.",
        "Th\xE0nh t\xEDch Expert Ho\xE0n H\u1EA3o & M\xE1u Th\u1EA5p k\xE8m Danh hi\u1EC7u \u0111\u1ED9c quy\u1EC1n, \u0111\u1ED3ng b\u1ED9 h\u1ED3 s\u01A1 \u0111a thi\u1EBFt b\u1ECB & ch\u1EBF \u0111\u1ED9 \u1EA9n profile."
      ]
    }
  ]
};
var SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1e3;
var SAVE_DEBOUNCE_MS = 400;
var MAX_SESSIONS_PER_USER = 10;
var MAX_MESSAGES_PER_CONVERSATION = 100;
var dbState = {
  version: 1,
  users: [],
  sessions: [],
  giftCodes: [],
  events: { x2CoinBoost: false, updatedAt: 0 },
  directMessages: {},
  whatsNew: DEFAULT_WHATS_NEW
};
var usersById = /* @__PURE__ */ new Map();
var usersByLower = /* @__PURE__ */ new Map();
var sessionsByHash = /* @__PURE__ */ new Map();
var giftCodesByCode = /* @__PURE__ */ new Map();
var directMessagesByPair = /* @__PURE__ */ new Map();
var issuedMatchTokens = /* @__PURE__ */ new Map();
function getCurrentWeekKey(now = Date.now()) {
  const d = new Date(now);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 864e5 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}
function getCurrentSeasonKey(now = Date.now()) {
  const d = new Date(now);
  const q = Math.floor(d.getUTCMonth() / 3) + 1;
  return `${d.getUTCFullYear()}-S${q}`;
}
function emptyPeriodBucket() {
  return { wins: 0, rankPoints: 0, highestCombo: 0, fastestRaidMs: null, achievements: 0 };
}
function ensureUserPeriodKeys(user, now = Date.now()) {
  const wk = getCurrentWeekKey(now);
  const sk = getCurrentSeasonKey(now);
  if (!user.periodStats || typeof user.periodStats !== "object") {
    user.periodStats = { weekKey: wk, week: emptyPeriodBucket(), seasonKey: sk, season: emptyPeriodBucket() };
    return;
  }
  if (user.periodStats.weekKey !== wk) {
    user.periodStats.weekKey = wk;
    user.periodStats.week = emptyPeriodBucket();
  }
  if (user.periodStats.seasonKey !== sk) {
    user.periodStats.seasonKey = sk;
    user.periodStats.season = emptyPeriodBucket();
  }
}
var saveTimer = null;
var dirty = false;
var shutdownHooked = false;
function getDataDir() {
  const raw = process.env.DATA_DIR?.trim();
  if (raw) {
    return path.resolve(raw);
  }
  return path.resolve(process.cwd(), "data");
}
function getDbPath() {
  return path.join(getDataDir(), "db.json");
}
function getConversationKey(userA, userB) {
  return userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;
}
function rebuildIndexes() {
  usersById.clear();
  usersByLower.clear();
  sessionsByHash.clear();
  giftCodesByCode.clear();
  directMessagesByPair.clear();
  const now = Date.now();
  const validUserIds = /* @__PURE__ */ new Set();
  const cleanUsers = [];
  for (const rawUser of dbState.users) {
    if (!rawUser || typeof rawUser.id !== "string" || typeof rawUser.username !== "string" || typeof rawUser.passwordHash !== "string") {
      continue;
    }
    const lower = rawUser.username.toLowerCase();
    if (usersById.has(rawUser.id) || usersByLower.has(lower)) {
      continue;
    }
    const sanitizePeriodBucket = (rawB) => ({
      wins: Number.isFinite(rawB?.wins) ? Math.max(0, Math.floor(Number(rawB?.wins))) : 0,
      rankPoints: Number.isFinite(rawB?.rankPoints) ? Math.max(0, Math.floor(Number(rawB?.rankPoints))) : 0,
      highestCombo: Number.isFinite(rawB?.highestCombo) ? Math.max(0, Math.floor(Number(rawB?.highestCombo))) : 0,
      fastestRaidMs: Number.isFinite(rawB?.fastestRaidMs) && Number(rawB?.fastestRaidMs) > 0 ? Math.floor(Number(rawB?.fastestRaidMs)) : null,
      achievements: Number.isFinite(rawB?.achievements) ? Math.max(0, Math.floor(Number(rawB?.achievements))) : 0
    });
    const ownedSkins = sanitizeOwnedSkins(rawUser.ownedSkins);
    const cleanRecentMatches = Array.isArray(rawUser.recentMatches) ? rawUser.recentMatches.filter((m) => Boolean(m && typeof m.id === "string" && typeof m.charId === "string")).slice(0, 20) : [];
    const cleanCharStats = {};
    if (rawUser.charStats && typeof rawUser.charStats === "object") {
      for (const [cid, st] of Object.entries(rawUser.charStats)) {
        if (typeof cid === "string" && st && typeof st === "object") {
          cleanCharStats[cid] = {
            matches: Math.max(0, Math.floor(Number(st.matches) || 0)),
            wins: Math.max(0, Math.floor(Number(st.wins) || 0))
          };
        }
      }
    }
    const unlockedTitles = Array.isArray(rawUser.unlockedTitles) ? Array.from(new Set(rawUser.unlockedTitles.filter((t) => typeof t === "string" && Boolean(getTitleById(t))))) : [];
    const equippedTitle = typeof rawUser.equippedTitle === "string" && (rawUser.equippedTitle === "" || unlockedTitles.includes(rawUser.equippedTitle)) ? rawUser.equippedTitle : "";
    const user = {
      id: rawUser.id,
      username: rawUser.username,
      usernameLower: lower,
      passwordHash: rawUser.passwordHash,
      createdAt: Number.isFinite(rawUser.createdAt) ? rawUser.createdAt : now,
      friends: Array.isArray(rawUser.friends) ? Array.from(new Set(rawUser.friends.filter((x) => typeof x === "string"))) : [],
      incomingRequests: Array.isArray(rawUser.incomingRequests) ? Array.from(
        new Set(rawUser.incomingRequests.filter((x) => typeof x === "string"))
      ) : [],
      outgoingRequests: Array.isArray(rawUser.outgoingRequests) ? Array.from(
        new Set(rawUser.outgoingRequests.filter((x) => typeof x === "string"))
      ) : [],
      coins: Number.isFinite(rawUser.coins) ? Math.max(0, Math.floor(rawUser.coins)) : 120,
      rankPoints: Number.isFinite(rawUser.rankPoints) ? Math.max(0, Math.floor(rawUser.rankPoints)) : 0,
      profileHidden: Boolean(rawUser.profileHidden),
      equippedTitle,
      unlockedTitles,
      ownedSkins,
      equippedSkins: sanitizeEquippedSkins(rawUser.equippedSkins, ownedSkins),
      skinTickets: Number.isFinite(rawUser.skinTickets) ? Math.max(0, Math.floor(rawUser.skinTickets)) : 1,
      skinGachaPity: Number.isFinite(rawUser.skinGachaPity) ? Math.max(0, Math.floor(rawUser.skinGachaPity)) : 0,
      skinGachaLegendaryPity: Number.isFinite(rawUser.skinGachaLegendaryPity) ? Math.max(0, Math.floor(rawUser.skinGachaLegendaryPity)) : 0,
      unlockedAchievements: Array.isArray(rawUser.unlockedAchievements) ? Array.from(new Set(rawUser.unlockedAchievements.filter((a) => typeof a === "string"))) : [],
      fastestRaidMs: Number.isFinite(rawUser.fastestRaidMs) && Number(rawUser.fastestRaidMs) > 0 ? Math.floor(Number(rawUser.fastestRaidMs)) : null,
      highestCombo: Number.isFinite(rawUser.highestCombo) ? Math.max(0, Math.floor(rawUser.highestCombo)) : 0,
      wins: Number.isFinite(rawUser.wins) ? Math.max(0, Math.floor(rawUser.wins)) : 0,
      losses: Number.isFinite(rawUser.losses) ? Math.max(0, Math.floor(rawUser.losses)) : 0,
      charStats: cleanCharStats,
      recentMatches: cleanRecentMatches,
      periodStats: {
        weekKey: typeof rawUser.periodStats?.weekKey === "string" ? rawUser.periodStats.weekKey : getCurrentWeekKey(now),
        week: sanitizePeriodBucket(rawUser.periodStats?.week),
        seasonKey: typeof rawUser.periodStats?.seasonKey === "string" ? rawUser.periodStats.seasonKey : getCurrentSeasonKey(now),
        season: sanitizePeriodBucket(rawUser.periodStats?.season)
      }
    };
    ensureUserPeriodKeys(user, now);
    cleanUsers.push(user);
    usersById.set(user.id, user);
    usersByLower.set(user.usernameLower, user);
    validUserIds.add(user.id);
  }
  const cleanSessions = [];
  for (const rawSess of dbState.sessions) {
    if (!rawSess || typeof rawSess.tokenHash !== "string" || typeof rawSess.userId !== "string" || !validUserIds.has(rawSess.userId)) {
      continue;
    }
    if (!Number.isFinite(rawSess.expiresAt) || rawSess.expiresAt <= now) {
      continue;
    }
    const sess = {
      tokenHash: rawSess.tokenHash,
      userId: rawSess.userId,
      createdAt: Number.isFinite(rawSess.createdAt) ? rawSess.createdAt : now,
      expiresAt: rawSess.expiresAt
    };
    cleanSessions.push(sess);
    sessionsByHash.set(sess.tokenHash, sess);
  }
  const cleanGiftCodes = [];
  for (const rawGift of dbState.giftCodes || []) {
    if (!rawGift || typeof rawGift.code !== "string") continue;
    const code = rawGift.code.trim().toUpperCase();
    if (!code || giftCodesByCode.has(code)) continue;
    const coins = Number.isFinite(rawGift.coins) ? Math.max(0, Math.min(1e6, Math.floor(rawGift.coins))) : 0;
    const unlockCharacters = Array.isArray(rawGift.unlockCharacters) ? Array.from(
      new Set(rawGift.unlockCharacters.filter((x) => typeof x === "string"))
    ) : [];
    const unlockAccessories = Array.isArray(rawGift.unlockAccessories) ? Array.from(
      new Set(rawGift.unlockAccessories.filter((x) => typeof x === "string"))
    ) : [];
    const maxUses = Number.isFinite(rawGift.maxUses) ? Math.max(0, Math.min(1e5, Math.floor(rawGift.maxUses))) : 0;
    const usedCount = Number.isFinite(rawGift.usedCount) ? Math.max(0, Math.floor(rawGift.usedCount)) : 0;
    const entry = {
      code,
      coins,
      unlockCharacters,
      unlockAccessories,
      maxUses,
      usedCount,
      createdAt: Number.isFinite(rawGift.createdAt) ? rawGift.createdAt : now
    };
    cleanGiftCodes.push(entry);
    giftCodesByCode.set(code, entry);
  }
  const cleanEvents = {
    x2CoinBoost: Boolean(dbState.events?.x2CoinBoost),
    updatedAt: Number.isFinite(dbState.events?.updatedAt) ? Number(dbState.events?.updatedAt) : 0
  };
  const cleanDirectMessages = {};
  const rawDmObj = dbState.directMessages;
  if (rawDmObj && typeof rawDmObj === "object") {
    for (const [, rawList] of Object.entries(rawDmObj)) {
      if (!Array.isArray(rawList)) continue;
      for (const rawMsg of rawList) {
        if (!rawMsg || typeof rawMsg.id !== "string" || typeof rawMsg.fromId !== "string" || typeof rawMsg.toId !== "string" || typeof rawMsg.text !== "string") {
          continue;
        }
        if (!validUserIds.has(rawMsg.fromId) || !validUserIds.has(rawMsg.toId) || rawMsg.fromId === rawMsg.toId) {
          continue;
        }
        const key = getConversationKey(rawMsg.fromId, rawMsg.toId);
        if (!cleanDirectMessages[key]) {
          cleanDirectMessages[key] = [];
        }
        cleanDirectMessages[key].push({
          id: rawMsg.id,
          fromId: rawMsg.fromId,
          toId: rawMsg.toId,
          text: rawMsg.text.slice(0, 300),
          createdAt: Number.isFinite(rawMsg.createdAt) ? rawMsg.createdAt : now,
          readByRecipient: Boolean(rawMsg.readByRecipient)
        });
      }
    }
    for (const [key, list] of Object.entries(cleanDirectMessages)) {
      list.sort((a, b) => a.createdAt - b.createdAt);
      const trimmed = list.slice(-MAX_MESSAGES_PER_CONVERSATION);
      cleanDirectMessages[key] = trimmed;
      directMessagesByPair.set(key, trimmed);
    }
  }
  const rawWn = dbState.whatsNew;
  const cleanWhatsNew = rawWn && typeof rawWn === "object" && Array.isArray(rawWn.sections) && rawWn.sections.length > 0 ? {
    version: typeof rawWn.version === "string" && rawWn.version.trim() ? rawWn.version.trim().slice(0, 60) : DEFAULT_WHATS_NEW.version,
    subtitle: typeof rawWn.subtitle === "string" && rawWn.subtitle.trim() ? rawWn.subtitle.trim().slice(0, 120) : DEFAULT_WHATS_NEW.subtitle,
    updatedAt: Number.isFinite(rawWn.updatedAt) ? Number(rawWn.updatedAt) : 0,
    sections: rawWn.sections.slice(0, 6).map((s) => ({
      badge: typeof s.badge === "string" ? s.badge.slice(0, 20) : "M\u1EDAI",
      badgeColor: s.badgeColor === "amber" || s.badgeColor === "sky" || s.badgeColor === "emerald" || s.badgeColor === "rose" ? s.badgeColor : "amber",
      title: typeof s.title === "string" ? s.title.slice(0, 80) : "C\u1EADp nh\u1EADt m\u1EDBi",
      items: Array.isArray(s.items) ? s.items.filter((x) => typeof x === "string").slice(0, 8).map((x) => x.slice(0, 220)) : []
    }))
  } : DEFAULT_WHATS_NEW;
  dbState = {
    version: 1,
    users: cleanUsers,
    sessions: cleanSessions,
    giftCodes: cleanGiftCodes,
    events: cleanEvents,
    directMessages: cleanDirectMessages,
    whatsNew: cleanWhatsNew
  };
}
function flushDbSync() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!dirty) return;
  const dataDir = getDataDir();
  const dbPath = getDbPath();
  const tmpPath = `${dbPath}.tmp`;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const serialized = JSON.stringify(dbState, null, 2);
    fs.writeFileSync(tmpPath, serialized, "utf8");
    fs.renameSync(tmpPath, dbPath);
    dirty = false;
  } catch (err) {
    console.error("Failed to write db.json:", err);
  }
}
function scheduleSave() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushDbSync();
  }, SAVE_DEBOUNCE_MS);
}
function loadDb() {
  const dataDir = getDataDir();
  const dbPath = getDbPath();
  fs.mkdirSync(dataDir, { recursive: true });
  if (fs.existsSync(dbPath)) {
    try {
      const raw = fs.readFileSync(dbPath, "utf8");
      const parsed = JSON.parse(raw);
      dbState = {
        version: 1,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        giftCodes: Array.isArray(parsed.giftCodes) ? parsed.giftCodes : [],
        events: parsed.events && typeof parsed.events === "object" ? parsed.events : { x2CoinBoost: false, updatedAt: 0 },
        directMessages: parsed.directMessages && typeof parsed.directMessages === "object" ? parsed.directMessages : {},
        whatsNew: parsed.whatsNew && typeof parsed.whatsNew === "object" ? parsed.whatsNew : DEFAULT_WHATS_NEW
      };
    } catch (err) {
      console.error("Could not parse db.json, initializing fresh store:", err);
      dbState = {
        version: 1,
        users: [],
        sessions: [],
        giftCodes: [],
        events: { x2CoinBoost: false, updatedAt: 0 },
        directMessages: {},
        whatsNew: DEFAULT_WHATS_NEW
      };
    }
  } else {
    dbState = {
      version: 1,
      users: [],
      sessions: [],
      giftCodes: [],
      events: { x2CoinBoost: false, updatedAt: 0 },
      directMessages: {},
      whatsNew: DEFAULT_WHATS_NEW
    };
    dirty = true;
  }
  rebuildIndexes();
  if (dirty) {
    flushDbSync();
  }
  if (!shutdownHooked) {
    shutdownHooked = true;
    const handleExit = (signal) => {
      flushDbSync();
      process.exit(signal === "SIGINT" ? 130 : 0);
    };
    process.once("SIGINT", () => handleExit("SIGINT"));
    process.once("SIGTERM", () => handleExit("SIGTERM"));
  }
}
function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString("hex");
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString("hex")}`);
    });
  });
}
function verifyPassword(password, storedHash) {
  return new Promise((resolve) => {
    const parts = storedHash.split(":");
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, expectedHex] = parts;
    if (!salt || !expectedHex) {
      resolve(false);
      return;
    }
    const expectedBuf = Buffer.from(expectedHex, "hex");
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err || derivedKey.length !== expectedBuf.length) {
        resolve(false);
        return;
      }
      try {
        resolve(crypto.timingSafeEqual(derivedKey, expectedBuf));
      } catch {
        resolve(false);
      }
    });
  });
}
function hashSessionToken(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}
function getAccountCount() {
  return usersById.size;
}
function getUserById(userId) {
  return usersById.get(userId) || null;
}
function getUserByUsername(username) {
  return usersByLower.get(username.toLowerCase()) || null;
}
async function createUser(username, password) {
  const passwordHash = await hashPassword(password);
  const now = Date.now();
  const user = {
    id: crypto.randomUUID(),
    username,
    usernameLower: username.toLowerCase(),
    passwordHash,
    createdAt: now,
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    coins: 120,
    rankPoints: 0,
    profileHidden: false,
    equippedTitle: "",
    unlockedTitles: [],
    ownedSkins: [],
    equippedSkins: {},
    skinTickets: 1,
    skinGachaPity: 0,
    skinGachaLegendaryPity: 0,
    unlockedAchievements: [],
    fastestRaidMs: null,
    highestCombo: 0,
    wins: 0,
    losses: 0,
    charStats: {},
    recentMatches: [],
    periodStats: {
      weekKey: getCurrentWeekKey(now),
      week: emptyPeriodBucket(),
      seasonKey: getCurrentSeasonKey(now),
      season: emptyPeriodBucket()
    }
  };
  dbState.users.push(user);
  usersById.set(user.id, user);
  usersByLower.set(user.usernameLower, user);
  scheduleSave();
  return user;
}
function createSession(userId) {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const session = {
    tokenHash,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS
  };
  dbState.sessions = dbState.sessions.filter((s) => s.expiresAt > now);
  const userSessions = dbState.sessions.filter((s) => s.userId === userId);
  if (userSessions.length >= MAX_SESSIONS_PER_USER) {
    userSessions.sort((a, b) => a.createdAt - b.createdAt);
    const toRemove = new Set(
      userSessions.slice(0, userSessions.length - MAX_SESSIONS_PER_USER + 1).map((s) => s.tokenHash)
    );
    dbState.sessions = dbState.sessions.filter((s) => !toRemove.has(s.tokenHash));
    for (const h of toRemove) {
      sessionsByHash.delete(h);
    }
  }
  dbState.sessions.push(session);
  sessionsByHash.set(tokenHash, session);
  scheduleSave();
  return { rawToken, session };
}
function findSessionByToken(rawToken) {
  if (!rawToken || typeof rawToken !== "string") return null;
  const tokenHash = hashSessionToken(rawToken);
  const session = sessionsByHash.get(tokenHash);
  if (!session) return null;
  const now = Date.now();
  if (session.expiresAt <= now) {
    sessionsByHash.delete(tokenHash);
    dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
    scheduleSave();
    return null;
  }
  const user = usersById.get(session.userId);
  if (!user) {
    sessionsByHash.delete(tokenHash);
    dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
    scheduleSave();
    return null;
  }
  return { session, user };
}
function deleteSessionByToken(rawToken) {
  if (!rawToken || typeof rawToken !== "string") return false;
  const tokenHash = hashSessionToken(rawToken);
  if (!sessionsByHash.has(tokenHash)) return false;
  sessionsByHash.delete(tokenHash);
  dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
  scheduleSave();
  return true;
}
function getAllUsers() {
  return [...dbState.users].sort((a, b) => b.createdAt - a.createdAt);
}
function getEventsState() {
  if (!dbState.events) {
    dbState.events = { x2CoinBoost: false, updatedAt: 0 };
  }
  return { ...dbState.events };
}
function setX2CoinBoost(enabled) {
  dbState.events = {
    x2CoinBoost: Boolean(enabled),
    updatedAt: Date.now()
  };
  scheduleSave();
  return { ...dbState.events };
}
function getAllGiftCodes() {
  const list = dbState.giftCodes || [];
  return [...list].map((g) => ({
    ...g,
    unlockCharacters: [...g.unlockCharacters],
    unlockAccessories: [...g.unlockAccessories]
  })).sort((a, b) => b.createdAt - a.createdAt);
}
function getGiftCode(rawCode) {
  if (!rawCode || typeof rawCode !== "string") return null;
  const found = giftCodesByCode.get(rawCode.trim().toUpperCase());
  if (!found) return null;
  return {
    ...found,
    unlockCharacters: [...found.unlockCharacters],
    unlockAccessories: [...found.unlockAccessories]
  };
}
function upsertGiftCode(input) {
  const code = input.code.trim().toUpperCase();
  const existing = giftCodesByCode.get(code);
  const entry = {
    code,
    coins: Math.max(0, Math.min(1e6, Math.floor(input.coins))),
    unlockCharacters: Array.from(new Set(input.unlockCharacters)),
    unlockAccessories: Array.from(new Set(input.unlockAccessories)),
    maxUses: Math.max(0, Math.min(1e5, Math.floor(input.maxUses))),
    usedCount: existing ? existing.usedCount : 0,
    createdAt: existing ? existing.createdAt : Date.now()
  };
  if (!dbState.giftCodes) {
    dbState.giftCodes = [];
  }
  dbState.giftCodes = [entry, ...dbState.giftCodes.filter((g) => g.code !== code)];
  giftCodesByCode.set(code, entry);
  scheduleSave();
  return {
    ...entry,
    unlockCharacters: [...entry.unlockCharacters],
    unlockAccessories: [...entry.unlockAccessories]
  };
}
function deleteGiftCode(rawCode) {
  if (!rawCode || typeof rawCode !== "string") return false;
  const code = rawCode.trim().toUpperCase();
  if (!giftCodesByCode.has(code)) return false;
  giftCodesByCode.delete(code);
  dbState.giftCodes = (dbState.giftCodes || []).filter((g) => g.code !== code);
  scheduleSave();
  return true;
}
function incrementGiftCodeUsage(rawCode) {
  if (!rawCode || typeof rawCode !== "string") return null;
  const code = rawCode.trim().toUpperCase();
  const found = giftCodesByCode.get(code);
  if (!found) return null;
  found.usedCount += 1;
  scheduleSave();
  return {
    ...found,
    unlockCharacters: [...found.unlockCharacters],
    unlockAccessories: [...found.unlockAccessories]
  };
}
function getDirectMessages(userA, userB) {
  const key = getConversationKey(userA, userB);
  const list = directMessagesByPair.get(key) || [];
  return list.map((m) => ({ ...m }));
}
function appendDirectMessage(fromId, toId, text) {
  const key = getConversationKey(fromId, toId);
  const msg = {
    id: crypto.randomUUID(),
    fromId,
    toId,
    text,
    createdAt: Date.now(),
    readByRecipient: false
  };
  let list = directMessagesByPair.get(key);
  if (!list) {
    list = [];
    directMessagesByPair.set(key, list);
  }
  list.push(msg);
  if (list.length > MAX_MESSAGES_PER_CONVERSATION) {
    list.splice(0, list.length - MAX_MESSAGES_PER_CONVERSATION);
  }
  if (!dbState.directMessages) {
    dbState.directMessages = {};
  }
  dbState.directMessages[key] = list;
  scheduleSave();
  return { ...msg };
}
function markConversationRead(readerId, friendId) {
  const key = getConversationKey(readerId, friendId);
  const list = directMessagesByPair.get(key);
  if (!list || list.length === 0) return false;
  let changed = false;
  for (const m of list) {
    if (m.toId === readerId && m.fromId === friendId && !m.readByRecipient) {
      m.readByRecipient = true;
      changed = true;
    }
  }
  if (changed) {
    scheduleSave();
  }
  return changed;
}
function getDirectMessageSummary(userId) {
  const unreadByFriend = {};
  const lastMessages = {};
  for (const [, list] of directMessagesByPair.entries()) {
    if (list.length === 0) continue;
    const sample = list[0];
    if (sample.fromId !== userId && sample.toId !== userId) continue;
    const friendId = sample.fromId === userId ? sample.toId : sample.fromId;
    const last = list[list.length - 1];
    lastMessages[friendId] = {
      text: last.text,
      fromId: last.fromId,
      createdAt: last.createdAt
    };
    let unread = 0;
    for (const m of list) {
      if (m.toId === userId && !m.readByRecipient) {
        unread += 1;
      }
    }
    if (unread > 0) {
      unreadByFriend[friendId] = unread;
    }
  }
  return { unreadByFriend, lastMessages };
}
function getWhatsNewState() {
  return dbState.whatsNew || DEFAULT_WHATS_NEW;
}
function setWhatsNewState(next) {
  dbState.whatsNew = {
    version: next.version.trim().slice(0, 60) || DEFAULT_WHATS_NEW.version,
    subtitle: next.subtitle.trim().slice(0, 120) || DEFAULT_WHATS_NEW.subtitle,
    updatedAt: Date.now(),
    sections: next.sections.slice(0, 6).map((s) => ({
      badge: s.badge.trim().slice(0, 20) || "M\u1EDAI",
      badgeColor: s.badgeColor,
      title: s.title.trim().slice(0, 80) || "C\u1EADp nh\u1EADt m\u1EDBi",
      items: s.items.map((i) => i.trim().slice(0, 220)).filter(Boolean).slice(0, 8)
    }))
  };
  scheduleSave();
  return dbState.whatsNew;
}
function issueMatchVerificationToken(userId, roomCode) {
  const token = crypto.randomBytes(16).toString("hex");
  const now = Date.now();
  if (issuedMatchTokens.size > 2e3) {
    for (const [k, v] of issuedMatchTokens.entries()) {
      if (now - v.issuedAt > 45 * 60 * 1e3) issuedMatchTokens.delete(k);
    }
  }
  issuedMatchTokens.set(token, { issuedAt: now, userId, roomCode });
  return token;
}
function consumeMatchVerificationToken(token, userId) {
  if (!token || typeof token !== "string") return false;
  const entry = issuedMatchTokens.get(token);
  if (!entry) return false;
  if (entry.userId && userId && entry.userId !== userId) return false;
  if (Date.now() - entry.issuedAt > 60 * 60 * 1e3) {
    issuedMatchTokens.delete(token);
    return false;
  }
  issuedMatchTokens.delete(token);
  return true;
}
function getFavoriteCharFromStats(charStats) {
  let best = null;
  for (const [charId, st] of Object.entries(charStats)) {
    if (!st || st.matches <= 0) continue;
    if (!best || st.matches > best.matches || st.matches === best.matches && st.wins > best.wins) {
      best = {
        charId,
        matches: st.matches,
        wins: st.wins,
        winrate: Math.round(st.wins / Math.max(1, st.matches) * 100)
      };
    }
  }
  return best;
}
function toPublicPlayerProfile(user, isSelf = false) {
  const total = user.wins + user.losses;
  const winrate = total > 0 ? Math.round(user.wins / total * 100) : 0;
  if (user.profileHidden && !isSelf) {
    return {
      userId: user.id,
      username: user.username,
      profileHidden: true,
      rankPoints: user.rankPoints,
      equippedTitle: user.equippedTitle,
      wins: 0,
      losses: 0,
      winrate: 0,
      highestCombo: 0,
      fastestRaidMs: null,
      favoriteChar: null,
      unlockedAchievements: [],
      unlockedTitles: [],
      recentMatches: []
    };
  }
  return {
    userId: user.id,
    username: user.username,
    profileHidden: user.profileHidden,
    rankPoints: user.rankPoints,
    equippedTitle: user.equippedTitle,
    wins: user.wins,
    losses: user.losses,
    winrate,
    highestCombo: user.highestCombo,
    fastestRaidMs: user.fastestRaidMs,
    favoriteChar: getFavoriteCharFromStats(user.charStats),
    unlockedAchievements: [...user.unlockedAchievements],
    unlockedTitles: [...user.unlockedTitles],
    recentMatches: [...user.recentMatches]
  };
}
function getLeaderboardEntries(category, period) {
  const now = Date.now();
  const rows = [];
  for (const user of usersById.values()) {
    ensureUserPeriodKeys(user, now);
    const bucket = period === "week" ? user.periodStats.week : period === "season" ? user.periodStats.season : null;
    const wins = bucket ? bucket.wins : user.wins;
    const rankPoints = bucket ? bucket.rankPoints : user.rankPoints;
    const combo = bucket ? bucket.highestCombo : user.highestCombo;
    const raidMs = bucket ? bucket.fastestRaidMs : user.fastestRaidMs;
    const achCount = bucket ? bucket.achievements : user.unlockedAchievements.length;
    let score = 0;
    let scoreLabel = "";
    if (category === "rank") {
      score = rankPoints;
      scoreLabel = `${rankPoints} RP`;
    } else if (category === "wins") {
      score = wins;
      scoreLabel = `${wins} th\u1EAFng`;
    } else if (category === "raid_speed") {
      if (!raidMs || raidMs <= 0) continue;
      score = -raidMs;
      const sec = Math.floor(raidMs / 1e3);
      scoreLabel = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
    } else if (category === "combo") {
      score = combo;
      scoreLabel = `${combo} Hits`;
    } else {
      score = achCount;
      scoreLabel = `${achCount}/${ACHIEVEMENTS.length}`;
    }
    if (category !== "raid_speed" && score <= 0 && user.wins + user.losses === 0) continue;
    const fav = getFavoriteCharFromStats(user.charStats);
    rows.push({
      rank: 0,
      userId: user.id,
      username: user.username,
      rankPoints: user.rankPoints,
      equippedTitle: user.equippedTitle,
      score,
      scoreLabel,
      wins: user.wins,
      matchesPlayed: user.wins + user.losses,
      favoriteCharId: user.profileHidden ? void 0 : fav?.charId,
      profileHidden: user.profileHidden
    });
  }
  rows.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.rankPoints - a.rankPoints;
  });
  return rows.slice(0, 50).map((entry, idx) => ({
    ...entry,
    rank: idx + 1
  }));
}

// server/social.ts
import crypto2 from "crypto";
var USERNAME_REGEX = /^[A-Za-z0-9_]{3,16}$/;
var GIFTCODE_REGEX = /^[A-Za-z0-9_-]{3,32}$/;
var ADMIN_SECRET = "taodz";
var RESERVED_CODES = /* @__PURE__ */ new Set([
  "TAODZ",
  "MINHDZ",
  "LINXJXCV1NMJLMNT",
  "TAMBIETTITANVAMRBIT",
  "UPDATE7VUIVE",
  "UDP6"
]);
var MAX_FRIENDS = 100;
var MAX_PENDING_REQUESTS = 50;
var INVITE_COOLDOWN_MS = 8e3;
var PRESENCE_DEBOUNCE_MS = 800;
var connectedSockets = /* @__PURE__ */ new Set();
var adminSockets = /* @__PURE__ */ new Set();
var userSockets = /* @__PURE__ */ new Map();
var socketToUserId = /* @__PURE__ */ new Map();
var socketToRawToken = /* @__PURE__ */ new Map();
var rateBuckets = /* @__PURE__ */ new Map();
var inviteCooldowns = /* @__PURE__ */ new Map();
var presenceTimer = null;
function checkSlidingLimit(key, maxCount, windowMs) {
  const now = Date.now();
  const prev = rateBuckets.get(key) || [];
  const active = prev.filter((ts) => now - ts < windowMs);
  if (active.length >= maxCount) {
    rateBuckets.set(key, active);
    return false;
  }
  active.push(now);
  rateBuckets.set(key, active);
  return true;
}
function getClientIp(socket) {
  const fwd = socket.handshake.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim().length > 0) {
    return fwd.split(",")[0].trim();
  }
  if (Array.isArray(fwd) && fwd.length > 0) {
    return fwd[0].trim();
  }
  return socket.handshake.address || socket.id;
}
function getPresenceStats() {
  return {
    online: connectedSockets.size,
    accounts: getAccountCount()
  };
}
function getAuthenticatedUserBySocketId(socketId) {
  const uid = socketToUserId.get(socketId);
  if (!uid) return null;
  return getUserById(uid);
}
function toCloudProfileSyncData(user) {
  return {
    coins: user.coins,
    rankPoints: user.rankPoints,
    profileHidden: user.profileHidden,
    equippedTitle: user.equippedTitle,
    unlockedTitles: [...user.unlockedTitles],
    ownedSkins: [...user.ownedSkins],
    equippedSkins: sanitizeEquippedSkins(user.equippedSkins, user.ownedSkins),
    skinTickets: user.skinTickets,
    skinGachaPity: user.skinGachaPity,
    skinGachaLegendaryPity: user.skinGachaLegendaryPity,
    unlockedAchievements: [...user.unlockedAchievements],
    fastestRaidMs: user.fastestRaidMs,
    highestCombo: user.highestCombo,
    wins: user.wins,
    losses: user.losses,
    charStats: { ...user.charStats },
    recentMatches: [...user.recentMatches]
  };
}
function recordServerValidatedMatchResult(user, input) {
  const now = Date.now();
  ensureUserPeriodKeys(user, now);
  const safeCombo = Math.max(0, Math.min(250, Math.floor(input.maxCombo || 0)));
  const safeDuration = Math.max(1, Math.min(3600, Math.floor(input.durationSec || 0)));
  const validModes = /* @__PURE__ */ new Set(["vs_bot", "boss", "online_host", "online_guest", "local_1v1"]);
  const mode = validModes.has(input.mode) ? input.mode : "vs_bot";
  const prevChar = user.charStats[input.charId] || { matches: 0, wins: 0 };
  user.charStats[input.charId] = {
    matches: prevChar.matches + 1,
    wins: prevChar.wins + (input.won ? 1 : 0)
  };
  if (mode !== "local_1v1") {
    if (input.won) {
      user.wins += 1;
      user.periodStats.week.wins += 1;
      user.periodStats.season.wins += 1;
    } else {
      user.losses += 1;
    }
  }
  if (safeCombo > user.highestCombo) user.highestCombo = safeCombo;
  if (safeCombo > user.periodStats.week.highestCombo) user.periodStats.week.highestCombo = safeCombo;
  if (safeCombo > user.periodStats.season.highestCombo) user.periodStats.season.highestCombo = safeCombo;
  if (input.isRaid && input.won && typeof input.raidClearTimeMs === "number" && input.raidClearTimeMs >= 3e3) {
    const clearMs = Math.floor(input.raidClearTimeMs);
    if (!user.fastestRaidMs || clearMs < user.fastestRaidMs) user.fastestRaidMs = clearMs;
    if (!user.periodStats.week.fastestRaidMs || clearMs < user.periodStats.week.fastestRaidMs) {
      user.periodStats.week.fastestRaidMs = clearMs;
    }
    if (!user.periodStats.season.fastestRaidMs || clearMs < user.periodStats.season.fastestRaidMs) {
      user.periodStats.season.fastestRaidMs = clearMs;
    }
  }
  let rankDelta = 0;
  if (input.isRaid) {
    rankDelta = input.won ? RANK_BALANCE.COOP_RAID_CLEAR_POINTS : -6;
  } else if (mode === "online_host" || mode === "online_guest") {
    rankDelta = input.won ? RANK_BALANCE.ONLINE_WIN_POINTS : RANK_BALANCE.ONLINE_LOSS_POINTS;
  } else if (mode === "boss" && input.won) {
    rankDelta = input.botDifficulty === "expert" ? RANK_BALANCE.EXPERT_BOSS_WIN_POINTS : 16;
  } else if (mode === "vs_bot" && input.won && input.botDifficulty && input.botDifficulty !== "easy") {
    rankDelta = input.botDifficulty === "expert" ? 18 : input.botDifficulty === "hard" ? 12 : 7;
  }
  if (rankDelta !== 0) {
    user.rankPoints = Math.max(0, user.rankPoints + rankDelta);
    user.periodStats.week.rankPoints = Math.max(0, user.periodStats.week.rankPoints + Math.max(0, rankDelta));
    user.periodStats.season.rankPoints = Math.max(0, user.periodStats.season.rankPoints + Math.max(0, rankDelta));
  }
  const diff = input.botDifficulty;
  const isExpertBotOrBoss = (mode === "vs_bot" || mode === "boss") && diff === "expert";
  const newlyUnlockedAch = [];
  const newlyUnlockedTitles = [];
  const grantAch = (id, cond) => {
    if (!cond || user.unlockedAchievements.includes(id)) return;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return;
    user.unlockedAchievements.push(id);
    user.periodStats.week.achievements += 1;
    user.periodStats.season.achievements += 1;
    newlyUnlockedAch.push(id);
    if (def.titleRewardId && !user.unlockedTitles.includes(def.titleRewardId)) {
      user.unlockedTitles.push(def.titleRewardId);
      newlyUnlockedTitles.push(def.titleRewardId);
    }
  };
  grantAch("ach_exp_round_no_hit", isExpertBotOrBoss && Boolean(input.roundPerfectExpert));
  grantAch("ach_exp_match_no_hit", isExpertBotOrBoss && input.won && input.p1WasHit === false);
  grantAch("ach_exp_boss_no_hp", mode === "boss" && diff === "expert" && input.won && Boolean(input.bossNoHpLost));
  grantAch("ach_raid_team_no_death", Boolean(input.isRaid && input.won && input.raidNoDeaths));
  grantAch("ach_exp_lowhp_5", isExpertBotOrBoss && input.won && typeof input.p1MinHpPct === "number" && input.p1MinHpPct <= 0.05);
  grantAch("ach_exp_round_lowhp_3", isExpertBotOrBoss && Boolean(input.roundWonAtLowHp3));
  grantAch(
    "ach_boss_lowhp_10",
    mode === "boss" && (diff === "hard" || diff === "expert") && input.won && typeof input.p1MinHpPct === "number" && input.p1MinHpPct <= 0.1
  );
  if (user.wins >= 1 && !user.unlockedTitles.includes("title_rookie")) {
    user.unlockedTitles.push("title_rookie");
  }
  if (user.rankPoints >= 2600 && !user.unlockedTitles.includes("title_legend")) {
    user.unlockedTitles.push("title_legend");
    newlyUnlockedTitles.push("title_legend");
  }
  if (input.isRaid && input.won && !user.unlockedTitles.includes("title_boss_slayer")) {
    user.unlockedTitles.push("title_boss_slayer");
    newlyUnlockedTitles.push("title_boss_slayer");
  }
  user.recentMatches.unshift({
    id: crypto2.randomUUID().slice(0, 10),
    mode,
    charId: input.charId,
    oppCharId: input.oppCharId,
    won: input.won,
    durationSec: safeDuration,
    maxCombo: safeCombo,
    timestamp: now,
    isRaid: Boolean(input.isRaid)
  });
  if (user.recentMatches.length > 20) {
    user.recentMatches.length = 20;
  }
  if (typeof input.coinsAwarded === "number" && input.coinsAwarded > 0) {
    user.coins = Math.min(9999999, user.coins + Math.min(2500, Math.floor(input.coinsAwarded)));
  }
  scheduleSave();
  return {
    rankDelta,
    unlockedTitles: newlyUnlockedTitles,
    unlockedAchievements: newlyUnlockedAch
  };
}
function setupSocial(io, deps) {
  const broadcastPresenceDebounced = () => {
    if (presenceTimer) return;
    presenceTimer = setTimeout(() => {
      presenceTimer = null;
      io.emit("presence:count", getPresenceStats());
    }, PRESENCE_DEBOUNCE_MS);
  };
  const getUserPresenceStatus = (userId) => {
    const sockets = userSockets.get(userId);
    if (!sockets || sockets.size === 0) return "offline";
    let status = "online";
    for (const sid of sockets) {
      const info = deps.getRoomInfo(sid);
      if (!info) continue;
      if (info.status === "playing" || info.status === "countdown") {
        return "playing";
      }
      status = "in_lobby";
    }
    return status;
  };
  const buildSocialState = (user) => {
    const friends = [];
    for (const fid of user.friends) {
      const fUser = getUserById(fid);
      if (!fUser) continue;
      friends.push({
        id: fUser.id,
        username: fUser.username,
        status: getUserPresenceStatus(fUser.id)
      });
    }
    const incoming = [];
    for (const rid of user.incomingRequests) {
      const rUser = getUserById(rid);
      if (!rUser) continue;
      incoming.push({ id: rUser.id, username: rUser.username });
    }
    const outgoing = [];
    for (const oid of user.outgoingRequests) {
      const oUser = getUserById(oid);
      if (!oUser) continue;
      outgoing.push({ id: oUser.id, username: oUser.username });
    }
    return { friends, incoming, outgoing };
  };
  const emitSocialStateToUser = (userId) => {
    const user = getUserById(userId);
    if (!user) return;
    const sockets = userSockets.get(userId);
    if (!sockets || sockets.size === 0) return;
    const payload = buildSocialState(user);
    for (const sid of sockets) {
      io.to(sid).emit("social:state", payload);
    }
  };
  const emitNoticeToUser = (userId, type, text) => {
    const sockets = userSockets.get(userId);
    if (!sockets || sockets.size === 0) return;
    for (const sid of sockets) {
      io.to(sid).emit("social:notice", { type, text });
    }
  };
  const notifyFriendsOfUser = (userId) => {
    const user = getUserById(userId);
    if (!user) return;
    for (const fid of user.friends) {
      emitSocialStateToUser(fid);
    }
  };
  const bindSocketUser = (socket, user, rawToken) => {
    const prevUserId = socketToUserId.get(socket.id);
    if (prevUserId && prevUserId !== user.id) {
      unbindSocketUser(socket);
    }
    socketToUserId.set(socket.id, user.id);
    if (rawToken) {
      socketToRawToken.set(socket.id, rawToken);
    }
    let set = userSockets.get(user.id);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      userSockets.set(user.id, set);
    }
    const wasOffline = set.size === 0;
    set.add(socket.id);
    const emitDmSummaryToUser = (userId) => {
      const sockets = userSockets.get(userId);
      if (!sockets || sockets.size === 0) return;
      const summary = getDirectMessageSummary(userId);
      for (const sid of sockets) {
        io.to(sid).emit("dm:summary", summary);
      }
    };
    socket.emit("auth:state", {
      user: { id: user.id, username: user.username },
      cloudProfile: toCloudProfileSyncData(user)
    });
    socket.emit("social:state", buildSocialState(user));
    socket.emit("dm:summary", getDirectMessageSummary(user.id));
    if (wasOffline) {
      notifyFriendsOfUser(user.id);
    }
    void emitDmSummaryToUser;
  };
  const unbindSocketUser = (socket) => {
    const prevUserId = socketToUserId.get(socket.id);
    socketToUserId.delete(socket.id);
    socketToRawToken.delete(socket.id);
    if (!prevUserId) return;
    const set = userSockets.get(prevUserId);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) {
        userSockets.delete(prevUserId);
        notifyFriendsOfUser(prevUserId);
      }
    }
  };
  const getAuthedUser = (socket) => {
    const uid = socketToUserId.get(socket.id);
    if (!uid) return null;
    return getUserById(uid);
  };
  const buildAdminUsers = () => {
    return getAllUsers().map((u) => ({
      id: u.id,
      username: u.username,
      createdAt: u.createdAt,
      friendsCount: u.friends.length,
      status: getUserPresenceStatus(u.id)
    }));
  };
  const emitAdminStateToAdmins = () => {
    if (adminSockets.size === 0) return;
    const payload = {
      users: buildAdminUsers(),
      giftCodes: getAllGiftCodes(),
      events: getEventsState(),
      whatsNew: getWhatsNewState()
    };
    for (const sid of adminSockets) {
      io.to(sid).emit("admin:state", payload);
    }
  };
  io.on("connection", (socket) => {
    connectedSockets.add(socket.id);
    socket.emit("presence:count", getPresenceStats());
    socket.emit("events:state", getEventsState());
    socket.emit("whatsnew:state", getWhatsNewState());
    broadcastPresenceDebounced();
    const handshakeToken = socket.handshake.auth && typeof socket.handshake.auth.token === "string" ? socket.handshake.auth.token.trim() : "";
    if (handshakeToken) {
      const matched = findSessionByToken(handshakeToken);
      if (matched) {
        bindSocketUser(socket, matched.user, handshakeToken);
      } else {
        socket.emit("auth:state", { user: null, invalidToken: true });
      }
    } else {
      socket.emit("auth:state", { user: null });
    }
    socket.on("presence:get", (_payload, ack) => {
      const stats = getPresenceStats();
      ack?.({ ok: true, ...stats });
      socket.emit("presence:count", stats);
    });
    socket.on("auth:register", async (payload, ack) => {
      const ip = getClientIp(socket);
      if (!checkSlidingLimit(`reg_ip:${ip}`, 10, 60 * 60 * 1e3)) {
        ack?.({
          ok: false,
          error: "B\u1EA1n \u0111\xE3 \u0111\u0103ng k\xFD qu\xE1 nhi\u1EC1u l\u1EA7n. Vui l\xF2ng th\u1EED l\u1EA1i sau 1 gi\u1EDD."
        });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const username = typeof p.username === "string" ? p.username.trim() : "";
      const password = typeof p.password === "string" ? p.password : "";
      if (!USERNAME_REGEX.test(username)) {
        ack?.({
          ok: false,
          error: "T\xEAn \u0111\u0103ng nh\u1EADp ph\u1EA3i t\u1EEB 3\u201316 k\xFD t\u1EF1 v\xE0 ch\u1EC9 g\u1ED3m ch\u1EEF, s\u1ED1, d\u1EA5u g\u1EA1ch d\u01B0\u1EDBi (_)."
        });
        return;
      }
      if (password.length < 6 || password.length > 64) {
        ack?.({ ok: false, error: "M\u1EADt kh\u1EA9u ph\u1EA3i c\xF3 \u0111\u1ED9 d\xE0i t\u1EEB 6\u201364 k\xFD t\u1EF1." });
        return;
      }
      if (getUserByUsername(username)) {
        ack?.({ ok: false, error: "T\xEAn \u0111\u0103ng nh\u1EADp n\xE0y \u0111\xE3 \u0111\u01B0\u1EE3c s\u1EED d\u1EE5ng." });
        return;
      }
      try {
        const user = await createUser(username, password);
        const { rawToken } = createSession(user.id);
        bindSocketUser(socket, user, rawToken);
        broadcastPresenceDebounced();
        ack?.({
          ok: true,
          token: rawToken,
          user: { id: user.id, username: user.username },
          message: "\u0110\u0103ng k\xFD t\xE0i kho\u1EA3n th\xE0nh c\xF4ng!"
        });
      } catch {
        ack?.({ ok: false, error: "Kh\xF4ng th\u1EC3 t\u1EA1o t\xE0i kho\u1EA3n l\xFAc n\xE0y. Vui l\xF2ng th\u1EED l\u1EA1i." });
      }
    });
    socket.on("auth:login", async (payload, ack) => {
      const ip = getClientIp(socket);
      if (!checkSlidingLimit(`login_ip:${ip}`, 20, 60 * 1e3)) {
        ack?.({ ok: false, error: "Thao t\xE1c \u0111\u0103ng nh\u1EADp qu\xE1 nhanh. Vui l\xF2ng \u0111\u1EE3i 1 ph\xFAt." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const username = typeof p.username === "string" ? p.username.trim() : "";
      const password = typeof p.password === "string" ? p.password : "";
      if (!USERNAME_REGEX.test(username) || password.length < 1 || password.length > 64) {
        ack?.({ ok: false, error: "Sai t\xEAn \u0111\u0103ng nh\u1EADp ho\u1EB7c m\u1EADt kh\u1EA9u" });
        return;
      }
      const userKey = username.toLowerCase();
      if (!checkSlidingLimit(`login_user:${userKey}`, 8, 10 * 60 * 1e3)) {
        ack?.({
          ok: false,
          error: "T\xE0i kho\u1EA3n t\u1EA1m b\u1ECB gi\u1EDBi h\u1EA1n th\u1EED \u0111\u0103ng nh\u1EADp. Vui l\xF2ng th\u1EED l\u1EA1i sau v\xE0i ph\xFAt."
        });
        return;
      }
      const user = getUserByUsername(username);
      if (!user) {
        ack?.({ ok: false, error: "Sai t\xEAn \u0111\u0103ng nh\u1EADp ho\u1EB7c m\u1EADt kh\u1EA9u" });
        return;
      }
      const valid = await verifyPassword(password, user.passwordHash);
      if (!valid) {
        ack?.({ ok: false, error: "Sai t\xEAn \u0111\u0103ng nh\u1EADp ho\u1EB7c m\u1EADt kh\u1EA9u" });
        return;
      }
      const { rawToken } = createSession(user.id);
      bindSocketUser(socket, user, rawToken);
      ack?.({
        ok: true,
        token: rawToken,
        user: { id: user.id, username: user.username },
        message: `Ch\xE0o m\u1EEBng ${user.username} quay l\u1EA1i!`
      });
    });
    socket.on("auth:logout", (_payload, ack) => {
      const rawToken = socketToRawToken.get(socket.id);
      if (rawToken) {
        deleteSessionByToken(rawToken);
      }
      unbindSocketUser(socket);
      socket.emit("auth:state", { user: null });
      socket.emit("social:state", { friends: [], incoming: [], outgoing: [] });
      ack?.({ ok: true, message: "\u0110\xE3 \u0111\u0103ng xu\u1EA5t." });
    });
    socket.on("social:sync", (_payload, ack) => {
      const user = getAuthedUser(socket);
      if (!user) {
        ack?.({ ok: false, error: "B\u1EA1n ch\u01B0a \u0111\u0103ng nh\u1EADp." });
        return;
      }
      socket.emit("social:state", buildSocialState(user));
      socket.emit("dm:summary", getDirectMessageSummary(user.id));
      ack?.({ ok: true });
    });
    const emitDmSummaryForUser = (userId) => {
      const sockets = userSockets.get(userId);
      if (!sockets || sockets.size === 0) return;
      const summary = getDirectMessageSummary(userId);
      for (const sid of sockets) {
        io.to(sid).emit("dm:summary", summary);
      }
    };
    socket.on("dm:history", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 xem tin nh\u1EAFn." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const friendId = typeof p.friendId === "string" ? p.friendId.trim() : "";
      if (!friendId || !me.friends.includes(friendId)) {
        ack?.({ ok: false, error: "Ch\u1EC9 c\xF3 th\u1EC3 nh\u1EAFn tin ri\xEAng v\u1EDBi b\u1EA1n b\xE8." });
        return;
      }
      const changed = markConversationRead(me.id, friendId);
      if (changed) {
        emitDmSummaryForUser(me.id);
      }
      const messages = getDirectMessages(me.id, friendId);
      ack?.({ ok: true, friendId, messages });
    });
    socket.on("dm:mark_read", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const friendId = typeof p.friendId === "string" ? p.friendId.trim() : "";
      if (!friendId || !me.friends.includes(friendId)) {
        ack?.({ ok: false, error: "Kh\xF4ng t\xECm th\u1EA5y b\u1EA1n b\xE8." });
        return;
      }
      if (markConversationRead(me.id, friendId)) {
        emitDmSummaryForUser(me.id);
      }
      ack?.({ ok: true });
    });
    socket.on("dm:send", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 nh\u1EAFn tin." });
        return;
      }
      if (!checkSlidingLimit(`dm:${me.id}`, 25, 10 * 1e3)) {
        ack?.({ ok: false, error: "B\u1EA1n nh\u1EAFn tin qu\xE1 nhanh, vui l\xF2ng \u0111\u1EE3i v\xE0i gi\xE2y." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const friendId = typeof p.friendId === "string" ? p.friendId.trim() : "";
      if (!friendId || !me.friends.includes(friendId)) {
        ack?.({ ok: false, error: "B\u1EA1n ch\u1EC9 c\xF3 th\u1EC3 nh\u1EAFn tin v\u1EDBi ng\u01B0\u1EDDi \u0111\xE3 k\u1EBFt b\u1EA1n." });
        return;
      }
      const friend = getUserById(friendId);
      if (!friend) {
        ack?.({ ok: false, error: "T\xE0i kho\u1EA3n ng\u01B0\u1EDDi nh\u1EADn kh\xF4ng t\u1ED3n t\u1EA1i." });
        return;
      }
      const rawText = typeof p.text === "string" ? p.text : "";
      const cleanText = rawText.replace(/[\x00-\x1F\x7F]/g, "").trim().slice(0, 300);
      if (!cleanText) {
        ack?.({ ok: false, error: "Tin nh\u1EAFn kh\xF4ng \u0111\u01B0\u1EE3c \u0111\u1EC3 tr\u1ED1ng." });
        return;
      }
      const msg = appendDirectMessage(me.id, friendId, cleanText);
      const mySockets = userSockets.get(me.id);
      if (mySockets) {
        for (const sid of mySockets) {
          io.to(sid).emit("dm:message", { message: msg });
        }
      }
      const friendSockets = userSockets.get(friendId);
      if (friendSockets) {
        for (const sid of friendSockets) {
          io.to(sid).emit("dm:message", { message: msg });
        }
      }
      emitDmSummaryForUser(me.id);
      emitDmSummaryForUser(friendId);
      ack?.({ ok: true, dmMessage: msg });
    });
    socket.on("users:list", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 xem danh s\xE1ch ng\u01B0\u1EDDi ch\u01A1i." });
        return;
      }
      if (!checkSlidingLimit(`users_list:${me.id}`, 30, 10 * 1e3)) {
        ack?.({ ok: false, error: "B\u1EA1n t\u1EA3i danh s\xE1ch qu\xE1 nhanh, vui l\xF2ng \u0111\u1EE3i v\xE0i gi\xE2y." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const q = typeof p.query === "string" ? p.query.trim().toLowerCase().slice(0, 32) : "";
      const rank = {
        playing: 0,
        in_lobby: 1,
        online: 2,
        offline: 3
      };
      const directory = [];
      for (const u of getAllUsers()) {
        if (u.id === me.id) continue;
        if (q && !u.usernameLower.includes(q)) continue;
        directory.push({
          id: u.id,
          username: u.username,
          status: getUserPresenceStatus(u.id)
        });
      }
      directory.sort((a, b) => {
        const diff = rank[a.status] - rank[b.status];
        if (diff !== 0) return diff;
        return a.username.localeCompare(b.username);
      });
      ack?.({ ok: true, directory: directory.slice(0, 300) });
    });
    socket.on("friends:request", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 k\u1EBFt b\u1EA1n." });
        return;
      }
      if (!checkSlidingLimit(`freq:${me.id}`, 10, 60 * 1e3)) {
        ack?.({ ok: false, error: "B\u1EA1n g\u1EEDi l\u1EDDi m\u1EDDi qu\xE1 nhanh. Vui l\xF2ng \u0111\u1EE3i \xEDt ph\xFAt." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const targetName = typeof p.username === "string" ? p.username.trim() : "";
      if (!USERNAME_REGEX.test(targetName)) {
        ack?.({ ok: false, error: "T\xEAn ng\u01B0\u1EDDi d\xF9ng kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      const target = getUserByUsername(targetName);
      if (!target) {
        ack?.({ ok: false, error: "Kh\xF4ng t\xECm th\u1EA5y t\xE0i kho\u1EA3n n\xE0y." });
        return;
      }
      if (target.id === me.id) {
        ack?.({ ok: false, error: "Kh\xF4ng th\u1EC3 t\u1EF1 g\u1EEDi l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n cho ch\xEDnh m\xECnh." });
        return;
      }
      if (me.friends.includes(target.id)) {
        ack?.({ ok: false, error: `B\u1EA1n v\xE0 ${target.username} \u0111\xE3 l\xE0 b\u1EA1n b\xE8.` });
        return;
      }
      if (me.outgoingRequests.includes(target.id)) {
        ack?.({ ok: false, error: `B\u1EA1n \u0111\xE3 g\u1EEDi l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n t\u1EDBi ${target.username} r\u1ED3i.` });
        return;
      }
      if (me.incomingRequests.includes(target.id)) {
        if (me.friends.length >= MAX_FRIENDS || target.friends.length >= MAX_FRIENDS) {
          ack?.({ ok: false, error: "Danh s\xE1ch b\u1EA1n b\xE8 \u0111\xE3 \u0111\u1EA1t gi\u1EDBi h\u1EA1n t\u1ED1i \u0111a (100)." });
          return;
        }
        me.incomingRequests = me.incomingRequests.filter((id) => id !== target.id);
        target.outgoingRequests = target.outgoingRequests.filter((id) => id !== me.id);
        if (!me.friends.includes(target.id)) me.friends.push(target.id);
        if (!target.friends.includes(me.id)) target.friends.push(me.id);
        scheduleSave();
        emitSocialStateToUser(me.id);
        emitSocialStateToUser(target.id);
        emitNoticeToUser(me.id, "success", `B\u1EA1n v\xE0 ${target.username} \u0111\xE3 tr\u1EDF th\xE0nh b\u1EA1n b\xE8!`);
        emitNoticeToUser(target.id, "success", `${me.username} \u0111\xE3 tr\u1EDF th\xE0nh b\u1EA1n b\xE8 c\u1EE7a b\u1EA1n!`);
        ack?.({ ok: true, message: `\u0110\xE3 tr\u1EDF th\xE0nh b\u1EA1n b\xE8 v\u1EDBi ${target.username}!` });
        return;
      }
      if (me.friends.length >= MAX_FRIENDS || target.friends.length >= MAX_FRIENDS) {
        ack?.({ ok: false, error: "Danh s\xE1ch b\u1EA1n b\xE8 \u0111\xE3 \u0111\u1EA1t gi\u1EDBi h\u1EA1n t\u1ED1i \u0111a (100)." });
        return;
      }
      if (me.outgoingRequests.length >= MAX_PENDING_REQUESTS) {
        ack?.({ ok: false, error: "B\u1EA1n \u0111\xE3 \u0111\u1EA1t gi\u1EDBi h\u1EA1n 50 l\u1EDDi m\u1EDDi \u0111ang ch\u1EDD." });
        return;
      }
      if (target.incomingRequests.length >= MAX_PENDING_REQUESTS) {
        ack?.({ ok: false, error: `${target.username} \u0111ang c\xF3 qu\xE1 nhi\u1EC1u l\u1EDDi m\u1EDDi ch\u1EDD.` });
        return;
      }
      me.outgoingRequests.push(target.id);
      target.incomingRequests.push(me.id);
      scheduleSave();
      emitSocialStateToUser(me.id);
      emitSocialStateToUser(target.id);
      emitNoticeToUser(target.id, "info", `${me.username} \u0111\xE3 g\u1EEDi l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n cho b\u1EA1n!`);
      ack?.({ ok: true, message: `\u0110\xE3 g\u1EEDi l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n t\u1EDBi ${target.username}.` });
    });
    socket.on("friends:respond", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const senderId = typeof p.userId === "string" ? p.userId.trim() : "";
      const accept = Boolean(p.accept);
      if (!senderId || !me.incomingRequests.includes(senderId)) {
        ack?.({ ok: false, error: "L\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n kh\xF4ng c\xF2n t\u1ED3n t\u1EA1i." });
        return;
      }
      const sender = getUserById(senderId);
      me.incomingRequests = me.incomingRequests.filter((id) => id !== senderId);
      if (sender) {
        sender.outgoingRequests = sender.outgoingRequests.filter((id) => id !== me.id);
      }
      if (accept) {
        if (!sender) {
          scheduleSave();
          emitSocialStateToUser(me.id);
          ack?.({ ok: false, error: "T\xE0i kho\u1EA3n g\u1EEDi l\u1EDDi m\u1EDDi kh\xF4ng t\u1ED3n t\u1EA1i." });
          return;
        }
        if (me.friends.length >= MAX_FRIENDS || sender.friends.length >= MAX_FRIENDS) {
          scheduleSave();
          emitSocialStateToUser(me.id);
          emitSocialStateToUser(sender.id);
          ack?.({ ok: false, error: "Danh s\xE1ch b\u1EA1n b\xE8 \u0111\xE3 \u0111\u1EA1t gi\u1EDBi h\u1EA1n t\u1ED1i \u0111a (100)." });
          return;
        }
        if (!me.friends.includes(sender.id)) me.friends.push(sender.id);
        if (!sender.friends.includes(me.id)) sender.friends.push(me.id);
        scheduleSave();
        emitSocialStateToUser(me.id);
        emitSocialStateToUser(sender.id);
        emitNoticeToUser(me.id, "success", `\u0110\xE3 k\u1EBFt b\u1EA1n v\u1EDBi ${sender.username}!`);
        emitNoticeToUser(sender.id, "success", `${me.username} \u0111\xE3 ch\u1EA5p nh\u1EADn l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n!`);
        ack?.({ ok: true, message: `\u0110\xE3 k\u1EBFt b\u1EA1n v\u1EDBi ${sender.username}!` });
      } else {
        scheduleSave();
        emitSocialStateToUser(me.id);
        if (sender) emitSocialStateToUser(sender.id);
        ack?.({ ok: true, message: "\u0110\xE3 t\u1EEB ch\u1ED1i l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n." });
      }
    });
    socket.on("friends:cancel", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const targetId = typeof p.userId === "string" ? p.userId.trim() : "";
      if (!targetId || !me.outgoingRequests.includes(targetId)) {
        ack?.({ ok: false, error: "L\u1EDDi m\u1EDDi \u0111\xE3 g\u1EEDi kh\xF4ng c\xF2n t\u1ED3n t\u1EA1i." });
        return;
      }
      me.outgoingRequests = me.outgoingRequests.filter((id) => id !== targetId);
      const target = getUserById(targetId);
      if (target) {
        target.incomingRequests = target.incomingRequests.filter((id) => id !== me.id);
      }
      scheduleSave();
      emitSocialStateToUser(me.id);
      if (target) emitSocialStateToUser(target.id);
      ack?.({ ok: true, message: "\u0110\xE3 h\u1EE7y l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n." });
    });
    socket.on("friends:remove", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const friendId = typeof p.userId === "string" ? p.userId.trim() : "";
      if (!friendId || !me.friends.includes(friendId)) {
        ack?.({ ok: false, error: "Ng\u01B0\u1EDDi n\xE0y kh\xF4ng n\u1EB1m trong danh s\xE1ch b\u1EA1n b\xE8." });
        return;
      }
      me.friends = me.friends.filter((id) => id !== friendId);
      const friend = getUserById(friendId);
      if (friend) {
        friend.friends = friend.friends.filter((id) => id !== me.id);
      }
      scheduleSave();
      emitSocialStateToUser(me.id);
      if (friend) emitSocialStateToUser(friend.id);
      ack?.({ ok: true, message: friend ? `\u0110\xE3 x\xF3a b\u1EA1n v\u1EDBi ${friend.username}.` : "\u0110\xE3 x\xF3a b\u1EA1n." });
    });
    socket.on("friends:invite", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 m\u1EDDi b\u1EA1n." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const friendId = typeof p.friendId === "string" ? p.friendId.trim() : "";
      if (!friendId || !me.friends.includes(friendId)) {
        ack?.({ ok: false, error: "Ng\u01B0\u1EDDi ch\u01A1i n\xE0y kh\xF4ng ph\u1EA3i b\u1EA1n b\xE8 c\u1EE7a b\u1EA1n." });
        return;
      }
      const friend = getUserById(friendId);
      const friendSockets = userSockets.get(friendId);
      if (!friend || !friendSockets || friendSockets.size === 0) {
        ack?.({ ok: false, error: "B\u1EA1n b\xE8 hi\u1EC7n \u0111ang ngo\u1EA1i tuy\u1EBFn." });
        return;
      }
      const roomInfo = deps.getRoomInfo(socket.id);
      if (!roomInfo) {
        ack?.({ ok: false, error: "B\u1EA1n c\u1EA7n t\u1EA1o ho\u1EB7c v\xE0o m\u1ED9t ph\xF2ng Online tr\u01B0\u1EDBc khi m\u1EDDi." });
        return;
      }
      if (roomInfo.status !== "waiting" && roomInfo.status !== "ended") {
        ack?.({ ok: false, error: "Ch\u1EC9 c\xF3 th\u1EC3 m\u1EDDi b\u1EA1n khi ph\xF2ng \u0111ang ch\u1EDD ho\u1EB7c v\u1EEBa k\u1EBFt th\xFAc." });
        return;
      }
      if (roomInfo.memberCount >= roomInfo.maxPlayers) {
        ack?.({ ok: false, error: "Ph\xF2ng hi\u1EC7n t\u1EA1i \u0111\xE3 \u0111\u1EA7y." });
        return;
      }
      const pairKey = `${me.id}->${friendId}`;
      const now = Date.now();
      const lastInviteAt = inviteCooldowns.get(pairKey) || 0;
      if (now - lastInviteAt < INVITE_COOLDOWN_MS) {
        const waitSec = Math.ceil((INVITE_COOLDOWN_MS - (now - lastInviteAt)) / 1e3);
        ack?.({ ok: false, error: `Vui l\xF2ng \u0111\u1EE3i ${waitSec} gi\xE2y tr\u01B0\u1EDBc khi m\u1EDDi l\u1EA1i.` });
        return;
      }
      inviteCooldowns.set(pairKey, now);
      const invitePayload = {
        id: crypto2.randomUUID(),
        fromId: me.id,
        fromName: me.username,
        code: roomInfo.code,
        roomName: roomInfo.roomName
      };
      for (const sid of friendSockets) {
        io.to(sid).emit("invite:received", invitePayload);
      }
      ack?.({ ok: true, message: `\u0110\xE3 g\u1EEDi l\u1EDDi m\u1EDDi v\xE0o ph\xF2ng cho ${friend.username}!` });
    });
    socket.on("events:get", (_payload, ack) => {
      const events = getEventsState();
      ack?.({ ok: true, events });
      socket.emit("events:state", events);
    });
    socket.on("giftcode:redeem", (payload, ack) => {
      const ip = getClientIp(socket);
      if (!checkSlidingLimit(`redeem_ip:${ip}`, 25, 60 * 1e3)) {
        ack?.({ ok: false, error: "B\u1EA1n nh\u1EADp m\xE3 qu\xE1 nhanh, vui l\xF2ng th\u1EED l\u1EA1i sau \xEDt ph\xFAt." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const code = typeof p.code === "string" ? p.code.trim().toUpperCase() : "";
      if (!GIFTCODE_REGEX.test(code)) {
        ack?.({ ok: false, error: "M\xE3 kh\xF4ng \u0111\xFAng!" });
        return;
      }
      const entry = getGiftCode(code);
      if (!entry) {
        ack?.({ ok: false, error: "M\xE3 kh\xF4ng \u0111\xFAng!" });
        return;
      }
      if (entry.maxUses > 0 && entry.usedCount >= entry.maxUses) {
        ack?.({ ok: false, error: "M\xE3 n\xE0y \u0111\xE3 h\u1EBFt l\u01B0\u1EE3t s\u1EED d\u1EE5ng!" });
        return;
      }
      const updated = incrementGiftCodeUsage(code) || entry;
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        giftCode: updated,
        message: "Nh\u1EADp m\xE3 th\xE0nh c\xF4ng!"
      });
    });
    socket.on("admin:unlock", (payload, ack) => {
      const ip = getClientIp(socket);
      if (!checkSlidingLimit(`admin_unlock:${ip}`, 15, 10 * 60 * 1e3)) {
        ack?.({ ok: false, error: "Th\u1EED qu\xE1 nhi\u1EC1u l\u1EA7n, vui l\xF2ng \u0111\u1EE3i v\xE0i ph\xFAt." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const secret = typeof p.secret === "string" ? p.secret.trim() : "";
      if (secret !== ADMIN_SECRET) {
        ack?.({ ok: false, error: "M\xE3 b\xED m\u1EADt kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      adminSockets.add(socket.id);
      ack?.({
        ok: true,
        users: buildAdminUsers(),
        giftCodes: getAllGiftCodes(),
        events: getEventsState(),
        whatsNew: getWhatsNewState()
      });
    });
    socket.on("admin:state", (_payload, ack) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: "Ch\u01B0a x\xE1c th\u1EF1c quy\u1EC1n Admin." });
        return;
      }
      ack?.({
        ok: true,
        users: buildAdminUsers(),
        giftCodes: getAllGiftCodes(),
        events: getEventsState(),
        whatsNew: getWhatsNewState()
      });
    });
    socket.on("admin:create_code", (payload, ack) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: "Ch\u01B0a x\xE1c th\u1EF1c quy\u1EC1n Admin." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const code = typeof p.code === "string" ? p.code.trim().toUpperCase() : "";
      if (!GIFTCODE_REGEX.test(code)) {
        ack?.({
          ok: false,
          error: "M\xE3 code ph\u1EA3i t\u1EEB 3\u201332 k\xFD t\u1EF1 (ch\u1EEF, s\u1ED1, g\u1EA1ch ngang - ho\u1EB7c _)."
        });
        return;
      }
      if (RESERVED_CODES.has(code)) {
        ack?.({ ok: false, error: "M\xE3 n\xE0y tr\xF9ng v\u1EDBi m\xE3 h\u1EC7 th\u1ED1ng m\u1EB7c \u0111\u1ECBnh." });
        return;
      }
      const coinsRaw = Number(p.coins ?? 0);
      const coins = Number.isFinite(coinsRaw) ? Math.max(0, Math.min(1e6, Math.floor(coinsRaw))) : 0;
      const unlockCharacters = Array.isArray(p.unlockCharacters) ? Array.from(
        new Set(
          p.unlockCharacters.filter((x) => typeof x === "string" && x.trim().length > 0).map((x) => x.trim())
        )
      ).slice(0, 60) : [];
      const unlockAccessories = Array.isArray(p.unlockAccessories) ? Array.from(
        new Set(
          p.unlockAccessories.filter((x) => typeof x === "string" && x.trim().length > 0).map((x) => x.trim())
        )
      ).slice(0, 60) : [];
      const maxUsesRaw = Number(p.maxUses ?? 0);
      const maxUses = Number.isFinite(maxUsesRaw) ? Math.max(0, Math.min(1e5, Math.floor(maxUsesRaw))) : 0;
      if (coins <= 0 && unlockCharacters.length === 0 && unlockAccessories.length === 0) {
        ack?.({
          ok: false,
          error: "Code ph\u1EA3i c\xF3 \xEDt nh\u1EA5t 1 ph\u1EA7n th\u01B0\u1EDFng (Xu, Nh\xE2n v\u1EADt ho\u1EB7c Ph\u1EE5 ki\u1EC7n)."
        });
        return;
      }
      const created = upsertGiftCode({
        code,
        coins,
        unlockCharacters,
        unlockAccessories,
        maxUses
      });
      const giftCodes = getAllGiftCodes();
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        giftCode: created,
        giftCodes,
        message: `\u0110\xE3 t\u1EA1o m\xE3 ${created.code}!`
      });
    });
    socket.on("admin:delete_code", (payload, ack) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: "Ch\u01B0a x\xE1c th\u1EF1c quy\u1EC1n Admin." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const code = typeof p.code === "string" ? p.code.trim().toUpperCase() : "";
      if (!code || !deleteGiftCode(code)) {
        ack?.({ ok: false, error: "Kh\xF4ng t\xECm th\u1EA5y m\xE3 c\u1EA7n x\xF3a." });
        return;
      }
      const giftCodes = getAllGiftCodes();
      emitAdminStateToAdmins();
      ack?.({ ok: true, giftCodes, message: `\u0110\xE3 x\xF3a m\xE3 ${code}.` });
    });
    socket.on("admin:toggle_x2_coins", (payload, ack) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: "Ch\u01B0a x\xE1c th\u1EF1c quy\u1EC1n Admin." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const enabled = Boolean(p.enabled);
      const events = setX2CoinBoost(enabled);
      io.emit("events:state", events);
      io.emit("social:notice", {
        type: enabled ? "success" : "info",
        text: enabled ? "\u26A1 S\u1EF1 ki\u1EC7n x2 Coin Boost \u0111\xE3 B\u1EACT cho to\xE0n m\xE1y ch\u1EE7!" : "S\u1EF1 ki\u1EC7n x2 Coin Boost \u0111\xE3 t\u1EA1m t\u1EAFt."
      });
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        events,
        message: enabled ? "\u0110\xE3 B\u1EACT s\u1EF1 ki\u1EC7n x2 Coin Boost!" : "\u0110\xE3 T\u1EAET s\u1EF1 ki\u1EC7n x2 Coin Boost."
      });
    });
    socket.on("whatsnew:get", (_payload, ack) => {
      const wn = getWhatsNewState();
      ack?.({ ok: true, whatsNew: wn });
    });
    socket.on("admin:update_whats_new", (payload, ack) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: "Ch\u01B0a x\xE1c th\u1EF1c quy\u1EC1n Admin." });
        return;
      }
      if (!checkRateLimitFallback(socket.id, "admin_wn", 12, 6e4)) {
        ack?.({ ok: false, error: "Thao t\xE1c qu\xE1 nhanh." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const version = typeof p.version === "string" ? p.version.trim().slice(0, 60) : "";
      const subtitle = typeof p.subtitle === "string" ? p.subtitle.trim().slice(0, 120) : "";
      const rawSections = Array.isArray(p.sections) ? p.sections : [];
      if (!version || rawSections.length === 0) {
        ack?.({ ok: false, error: "Vui l\xF2ng nh\u1EADp ti\xEAu \u0111\u1EC1 phi\xEAn b\u1EA3n v\xE0 \xEDt nh\u1EA5t 1 m\u1EE5c." });
        return;
      }
      const cleanSections = rawSections.slice(0, 6).map((s) => {
        const sec = s && typeof s === "object" ? s : {};
        const bc = sec.badgeColor;
        const badgeColor = bc === "amber" || bc === "sky" || bc === "emerald" || bc === "rose" ? bc : "amber";
        return {
          badge: typeof sec.badge === "string" ? sec.badge.trim().slice(0, 20) || "M\u1EDAI" : "M\u1EDAI",
          badgeColor,
          title: typeof sec.title === "string" ? sec.title.trim().slice(0, 80) || "C\u1EADp nh\u1EADt m\u1EDBi" : "C\u1EADp nh\u1EADt m\u1EDBi",
          items: Array.isArray(sec.items) ? sec.items.filter((x) => typeof x === "string" && x.trim().length > 0).map((x) => x.trim().slice(0, 220)).slice(0, 8) : []
        };
      });
      const updated = setWhatsNewState({
        version,
        subtitle: subtitle || "C\u1EADp nh\u1EADt tr\u1EF1c ti\u1EBFp t\u1EEB Qu\u1EA3n tr\u1ECB vi\xEAn",
        updatedAt: Date.now(),
        sections: cleanSections
      });
      io.emit("whatsnew:state", updated);
      emitAdminStateToAdmins();
      ack?.({ ok: true, whatsNew: updated, message: "\u0110\xE3 c\u1EADp nh\u1EADt b\u1EA3ng C\xF3 G\xEC M\u1EDBi!" });
    });
    socket.on("admin:send_alert", (payload, ack) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: "Ch\u01B0a x\xE1c th\u1EF1c quy\u1EC1n Admin." });
        return;
      }
      if (!checkRateLimitFallback(socket.id, "admin_alert", 12, 6e4)) {
        ack?.({ ok: false, error: "G\u1EEDi Alert qu\xE1 nhanh, vui l\xF2ng \u0111\u1EE3i." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const message = typeof p.message === "string" ? p.message.replace(/[\x00-\x1F\x7F]/g, "").trim().slice(0, 180) : "";
      if (!message) {
        ack?.({ ok: false, error: "Vui l\xF2ng nh\u1EADp n\u1ED9i dung Alert!" });
        return;
      }
      const alertPayload = {
        id: crypto2.randomUUID().slice(0, 8),
        message,
        senderName: "Qu\u1EA3n tr\u1ECB vi\xEAn",
        durationMs: 4e3,
        timestamp: Date.now()
      };
      io.emit("server:alert", alertPayload);
      ack?.({ ok: true, message: "\u0110\xE3 ph\xE1t th\xF4ng b\xE1o to\xE0n server (4s)!" });
    });
    socket.on("profile:sync_pull", (_payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Ch\u01B0a \u0111\u0103ng nh\u1EADp." });
        return;
      }
      ack?.({ ok: true, cloudProfile: toCloudProfileSyncData(me) });
    });
    socket.on("profile:sync_push", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Ch\u01B0a \u0111\u0103ng nh\u1EADp." });
        return;
      }
      if (!checkSlidingLimit(`sync_push:${me.id}`, 20, 6e4)) {
        ack?.({ ok: false, error: "\u0110\u1ED3ng b\u1ED9 qu\xE1 nhanh." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      if (Array.isArray(p.unlockedAchievements)) {
        for (const a of p.unlockedAchievements) {
          if (typeof a === "string" && !me.unlockedAchievements.includes(a)) {
            const def = ACHIEVEMENTS.find((d) => d.id === a);
            if (def && !def.titleRewardId) {
              me.unlockedAchievements.push(a);
            }
          }
        }
      }
      if (p.equippedSkins && typeof p.equippedSkins === "object") {
        me.equippedSkins = sanitizeEquippedSkins(p.equippedSkins, me.ownedSkins);
      }
      scheduleSave();
      ack?.({ ok: true, cloudProfile: toCloudProfileSyncData(me) });
    });
    socket.on("profile:get_public", (payload, ack) => {
      if (!checkSlidingLimit(`pub_prof:${socket.id}`, 35, 6e4)) {
        ack?.({ ok: false, error: "Thao t\xE1c qu\xE1 nhanh." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const targetUserId = typeof p.userId === "string" ? p.userId.trim() : "";
      const targetUsername = typeof p.username === "string" ? p.username.trim() : "";
      const target = targetUserId ? getUserById(targetUserId) : targetUsername ? getUserByUsername(targetUsername) : null;
      if (!target) {
        ack?.({ ok: false, error: "Kh\xF4ng t\xECm th\u1EA5y h\u1ED3 s\u01A1 ng\u01B0\u1EDDi ch\u01A1i." });
        return;
      }
      const me = getAuthedUser(socket);
      ack?.({ ok: true, publicProfile: toPublicPlayerProfile(target, me?.id === target.id) });
    });
    socket.on("profile:update_settings", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 l\u01B0u h\u1ED3 s\u01A1." });
        return;
      }
      if (!checkSlidingLimit(`prof_upd:${me.id}`, 25, 6e4)) {
        ack?.({ ok: false, error: "Thao t\xE1c qu\xE1 nhanh." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      if (typeof p.profileHidden === "boolean") {
        me.profileHidden = p.profileHidden;
      }
      if (typeof p.equippedTitle === "string") {
        const nextTitle = p.equippedTitle.trim();
        if (nextTitle === "" || me.unlockedTitles.includes(nextTitle)) {
          me.equippedTitle = nextTitle;
        } else {
          ack?.({ ok: false, error: "B\u1EA1n ch\u01B0a m\u1EDF kh\xF3a danh hi\u1EC7u n\xE0y." });
          return;
        }
      }
      scheduleSave();
      ack?.({ ok: true, cloudProfile: toCloudProfileSyncData(me), publicProfile: toPublicPlayerProfile(me, true) });
    });
    socket.on("leaderboard:get", (payload, ack) => {
      if (!checkSlidingLimit(`lb:${socket.id}`, 35, 6e4)) {
        ack?.({ ok: false, error: "T\u1EA3i b\u1EA3ng x\u1EBFp h\u1EA1ng qu\xE1 nhanh." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const cat = p.category;
      const per = p.period;
      const category = cat === "rank" || cat === "wins" || cat === "raid_speed" || cat === "combo" || cat === "achievements" ? cat : "rank";
      const period = per === "week" || per === "season" || per === "all" ? per : "all";
      ack?.({ ok: true, entries: getLeaderboardEntries(category, period) });
    });
    socket.on("mission:grant_ticket", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "C\u1EA7n \u0111\u0103ng nh\u1EADp." });
        return;
      }
      if (!checkSlidingLimit(`ticket_claim:${me.id}`, 12, 6e4)) {
        ack?.({ ok: false, error: "Nh\u1EADn v\xE9 qu\xE1 nhanh." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const amountRaw = Number(p.tickets ?? 1);
      const tickets = Number.isFinite(amountRaw) ? Math.max(1, Math.min(5, Math.floor(amountRaw))) : 1;
      me.skinTickets = Math.min(999, me.skinTickets + tickets);
      scheduleSave();
      ack?.({ ok: true, skinTickets: me.skinTickets, cloudProfile: toCloudProfileSyncData(me) });
    });
    socket.on("gacha:roll_skin", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 quay Gacha Skin!" });
        return;
      }
      if (!checkSlidingLimit(`gacha:${me.id}`, 15, 6e4)) {
        ack?.({ ok: false, error: "Quay Gacha qu\xE1 nhanh, vui l\xF2ng \u0111\u1EE3i." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const count = p.count === 10 ? 10 : p.count === 5 ? 5 : 1;
      if (me.skinTickets < count) {
        ack?.({ ok: false, error: `C\u1EA7n ${count} V\xE9 Gacha Skin (hi\u1EC7n c\xF3 ${me.skinTickets}). L\xE0m nhi\u1EC7m v\u1EE5 \u0111\u1EC3 nh\u1EADn th\xEAm!` });
        return;
      }
      me.skinTickets -= count;
      const gachaResults = [];
      for (let i = 0; i < count; i++) {
        const res = rollSkinGachaServer(me.ownedSkins, me.skinGachaPity, me.skinGachaLegendaryPity);
        const clampedBuff = clampSkinBuffValue(res.skin.buffValue);
        const safeSkin = { ...res.skin, buffValue: clampedBuff };
        me.skinGachaPity = res.nextEpicPity;
        me.skinGachaLegendaryPity = res.nextLegendaryPity;
        const isNew = !res.isDuplicate;
        let duplicateCoins = 0;
        if (isNew) {
          me.ownedSkins.push(safeSkin.id);
        } else {
          duplicateCoins = res.refundCoins || SKIN_BALANCE.GACHA_DUPLICATE_REFUND_COINS;
          me.coins += duplicateCoins;
        }
        if ((safeSkin.rarity === "legendary" || me.ownedSkins.length >= 8) && !me.unlockedTitles.includes("title_skin_collector")) {
          me.unlockedTitles.push("title_skin_collector");
        }
        gachaResults.push({ skin: safeSkin, isNew, duplicateCoins });
      }
      scheduleSave();
      ack?.({
        ok: true,
        gachaResults,
        skinTickets: me.skinTickets,
        ownedSkins: [...me.ownedSkins],
        cloudProfile: toCloudProfileSyncData(me)
      });
    });
    socket.on("skin:equip", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "C\u1EA7n \u0111\u0103ng nh\u1EADp \u0111\u1EC3 \u0111\u1ED3ng b\u1ED9 trang b\u1ECB Skin." });
        return;
      }
      if (!checkSlidingLimit(`skin_equip:${me.id}`, 30, 6e4)) {
        ack?.({ ok: false, error: "Thao t\xE1c qu\xE1 nhanh." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const charId = typeof p.charId === "string" ? p.charId.trim() : "";
      const skinId = typeof p.skinId === "string" && p.skinId.trim() ? p.skinId.trim() : null;
      if (!charId) {
        ack?.({ ok: false, error: "Nh\xE2n v\u1EADt kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      if (skinId === null) {
        delete me.equippedSkins[charId];
      } else {
        const def = SKIN_BY_ID.get(skinId);
        if (!def || def.charId !== charId) {
          ack?.({ ok: false, error: "Skin kh\xF4ng kh\u1EDBp nh\xE2n v\u1EADt." });
          return;
        }
        if (!me.ownedSkins.includes(skinId)) {
          ack?.({ ok: false, error: "B\u1EA1n ch\u01B0a s\u1EDF h\u1EEFu Skin n\xE0y!" });
          return;
        }
        me.equippedSkins[charId] = skinId;
      }
      me.equippedSkins = sanitizeEquippedSkins(me.equippedSkins, me.ownedSkins);
      scheduleSave();
      ack?.({ ok: true, equippedSkins: { ...me.equippedSkins }, cloudProfile: toCloudProfileSyncData(me) });
    });
    socket.on("match:issue_token", (_payload, ack) => {
      if (!checkSlidingLimit(`mtok:${socket.id}`, 20, 6e4)) {
        ack?.({ ok: false, error: "T\u1EA1o phi\xEAn tr\u1EADn qu\xE1 nhanh." });
        return;
      }
      const me = getAuthedUser(socket);
      const token = issueMatchVerificationToken(me?.id);
      ack?.({ ok: true, matchToken: token });
    });
    socket.on("match:submit_result", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "C\u1EA7n \u0111\u0103ng nh\u1EADp \u0111\u1EC3 ghi nh\u1EADn B\u1EA3ng X\u1EBFp H\u1EA1ng." });
        return;
      }
      if (!checkSlidingLimit(`msubmit:${me.id}`, 15, 6e4)) {
        ack?.({ ok: false, error: "G\u1EEDi k\u1EBFt qu\u1EA3 qu\xE1 nhanh." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const token = typeof p.matchToken === "string" ? p.matchToken : "";
      if (!consumeMatchVerificationToken(token, me.id)) {
        ack?.({ ok: false, error: "M\xE3 x\xE1c th\u1EF1c tr\u1EADn \u0111\u1EA5u kh\xF4ng h\u1EE3p l\u1EC7 ho\u1EB7c \u0111\xE3 s\u1EED d\u1EE5ng." });
        return;
      }
      const durationSeconds = Number(p.durationSeconds ?? 0);
      const maxCombo = Number(p.maxCombo ?? 0);
      if (!Number.isFinite(durationSeconds) || durationSeconds < 2 || durationSeconds > 3600) {
        ack?.({ ok: false, error: "Th\u1EDDi gian tr\u1EADn kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      if (!Number.isFinite(maxCombo) || maxCombo < 0 || maxCombo > 250) {
        ack?.({ ok: false, error: "D\u1EEF li\u1EC7u combo kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      const charId = typeof p.p1CharId === "string" ? p.p1CharId : "doraemon";
      const oppCharId = typeof p.p2CharId === "string" ? p.p2CharId : "doraemon";
      const mode = typeof p.mode === "string" ? p.mode : "vs_bot";
      const botDifficulty = typeof p.botDifficulty === "string" ? p.botDifficulty : "normal";
      const won = Boolean(p.won);
      const recorded = recordServerValidatedMatchResult(me, {
        mode,
        botDifficulty,
        charId,
        oppCharId,
        won,
        durationSec: durationSeconds,
        maxCombo,
        p1MinHpPct: typeof p.p1MinHpPct === "number" ? p.p1MinHpPct : void 0,
        p1WasHit: typeof p.p1WasHit === "boolean" ? p.p1WasHit : void 0,
        roundPerfectExpert: Boolean(p.roundPerfectExpert),
        roundWonAtLowHp3: Boolean(p.roundWonAtLowHp3),
        bossNoHpLost: Boolean(p.bossNoHpLost),
        coinsAwarded: Number.isFinite(Number(p.coinsEarned)) ? Math.max(0, Math.min(800, Number(p.coinsEarned))) : 0
      });
      ack?.({
        ok: true,
        rankDelta: recorded.rankDelta,
        cloudProfile: toCloudProfileSyncData(me)
      });
    });
    socket.on("disconnect", () => {
      connectedSockets.delete(socket.id);
      adminSockets.delete(socket.id);
      unbindSocketUser(socket);
      broadcastPresenceDebounced();
    });
  });
  function checkRateLimitFallback(sid, bucket, max, winMs) {
    return checkSlidingLimit(`${sid}:${bucket}`, max, winMs);
  }
}

// src/game/raidBoss.ts
var RAID_BOSS_ID = "boss_void_emperor";
var RAID_BALANCE = {
  // Base stats for Boss
  OFFLINE_HP_MULT: 2.35,
  OFFLINE_DMG_MULT: 1.15,
  OFFLINE_HP_BY_DIFFICULTY: {
    easy: 2200,
    normal: 3200,
    hard: 4300,
    expert: 5600
  },
  OFFLINE_DMG_BY_DIFFICULTY: {
    easy: 0.72,
    normal: 1,
    hard: 1.24,
    expert: 1.48
  },
  // Co-op Raid scaling (2-4 players)
  COOP_HP_BASE: 3600,
  COOP_HP_SCALE_BY_PLAYERS: {
    1: 1,
    2: 2.15,
    3: 3.1,
    4: 4.05
  },
  COOP_DMG_SCALE_BY_PLAYERS: {
    1: 1,
    2: 1.15,
    3: 1.3,
    4: 1.45
  },
  // 4 Phases HP Ratio thresholds (Phase 1 -> 4)
  PHASE_THRESHOLDS: [1, 0.75, 0.45, 0.2],
  PHASES: [
    { phase: 1, threshold: 1, name: "H\u01B0 Kh\xF4ng Th\u1EE9c T\u1EC9nh", color: "#818CF8" },
    { phase: 2, threshold: 0.75, name: "Ph\xE1 Gi\u1EDBi Tr\u1EE5 Th\u1EA1ch", color: "#C084FC" },
    { phase: 3, threshold: 0.45, name: "Ph\xE1n Quy\u1EBFt H\u1ED7n Mang", color: "#F43F5E" },
    { phase: 4, threshold: 0.2, name: "Tuy\u1EC7t Di\u1EC7t Chung Cu\u1ED9c", color: "#FACC15" }
  ],
  PHASE_NAMES: {
    1: "Pha 1 \xB7 H\u01B0 Kh\xF4ng Th\u1EE9c T\u1EC9nh",
    2: "Pha 2 \xB7 Ph\xE1 Gi\u1EDBi Tr\u1EE5 Th\u1EA1ch",
    3: "Pha 3 \xB7 Ph\xE1n Quy\u1EBFt H\u1ED7n Mang",
    4: "Pha 4 \xB7 Tuy\u1EC7t Di\u1EC7t Chung Cu\u1ED9c"
  },
  PHASE_COLORS: {
    1: "#818CF8",
    2: "#C084FC",
    3: "#F43F5E",
    4: "#FACC15"
  },
  // Enrage configuration
  ENRAGE_SEC_OFFLINE: 150,
  ENRAGE_SEC_COOP: 210,
  ENRAGE_DMG_MULT: 1.55,
  ENRAGE_SPD_MULT: 1.28,
  ENRAGE: {
    OFFLINE_LIMIT_SEC: 150,
    COOP_LIMIT_SEC: 210,
    DAMAGE_MULT: 1.55,
    SPEED_MULT: 1.28
  },
  // Aggro system weights
  AGGRO: {
    DAMAGE_WEIGHT: 1,
    SOAK_TAUNT_BONUS: 260,
    PILLAR_DAMAGE_WEIGHT: 0.9,
    REVIVE_BONUS: 340,
    DECAY_PER_SEC: 0.1
  },
  // Raid Co-op Mechanics
  PILLARS: {
    COUNT_SMALL: 2,
    COUNT_LARGE: 3,
    BASE_HP: 420,
    HP_PER_PLAYER: 240,
    DURATION_SEC: 13.5,
    DETONATE_SEC: 13.5,
    RESPAWN_COOLDOWN_SEC: 24,
    FAIL_BLAST_DAMAGE: 240,
    SUCCESS_STUN_SEC: 3.4,
    SUCCESS_MECH_SCORE: 260
  },
  MARKED_JUDGMENT: {
    TELEGRAPH_SEC: 3.1,
    BASE_LASER_DAMAGE: 390,
    SOAK_RADIUS: 96,
    MIN_SPLIT_DIVISOR: 1,
    SOAK_SCORE_BONUS: 180
  },
  REVIVE: {
    BLEEDOUT_SEC: 14,
    CHANNEL_SEC: 1.75,
    HOLD_SEC: 1.75,
    CHANNEL_RADIUS: 78,
    RANGE_PX: 78,
    MAX_TEAM_REVIVES: 4,
    COOP_REVIVES_LIMIT: 4,
    REVIVE_HP_RATIO: 0.42,
    REVIVED_HP_RATIO: 0.42,
    SUPPORT_SCORE: 260
  },
  // Reward sharing (min floor + strict 60% cap)
  REWARDS: {
    COOP_POOL_BASE: 360,
    COOP_POOL_PER_PLAYER: 120,
    COOP_POOL_PER_EXTRA_PLAYER: 120,
    FAST_CLEAR_BONUS_SEC: 130,
    FAST_CLEAR_BONUS_COINS: 120,
    NO_DEATH_BONUS_COINS: 140,
    WEIGHT_DAMAGE: 0.45,
    WEIGHT_MECHANICS: 0.25,
    WEIGHT_SUPPORT: 0.15,
    WEIGHT_SURVIVAL: 0.15,
    MIN_SHARE_FLOOR: 0.15,
    MAX_SHARE_CAP: 0.6
  }
};
var RAID_BOSS_SKILL_LIST = [
  // Phase 1 (3 skills)
  {
    id: "rb_p1_cleave",
    phase: 1,
    slotInPhase: 0,
    name: "Tr\u1EA3m Kh\xED H\u01B0 Kh\xF4ng",
    pattern: "cone",
    damage: 98,
    radius: 170,
    telegraphSec: 0.85,
    telegraphLabel: "C\u1EA2NH B\xC1O: TR\u1EA2M H\u01AF KH\xD4NG!",
    telegraphDuration: 0.85,
    damageMult: 1.35,
    cooldown: 3.4,
    color: "#818CF8",
    kind: "cone"
  },
  {
    id: "rb_p1_gravity",
    phase: 1,
    slotInPhase: 1,
    name: "Tr\u1ECDng L\u1EF1c Tr\u1EA5n \xC1p",
    pattern: "ring",
    damage: 112,
    radius: 165,
    telegraphSec: 1,
    telegraphLabel: "N\xC9 V\xD2NG TR\xD2N: TR\u1ECCNG L\u1EF0C \u0110\u1EACP!",
    telegraphDuration: 1,
    damageMult: 1.55,
    cooldown: 5,
    color: "#6366F1",
    kind: "ring"
  },
  {
    id: "rb_p1_bolts",
    phase: 1,
    slotInPhase: 2,
    name: "M\u01B0a \u0110\u1EA1n Th\xE2m Uy\xEAn",
    pattern: "line",
    damage: 86,
    radius: 140,
    telegraphSec: 0.78,
    telegraphLabel: "C\u1EA2NH B\xC1O: LO\u1EA0T C\u1EA6U TH\xC2M UY\xCAN!",
    telegraphDuration: 0.78,
    damageMult: 1.1,
    cooldown: 4.2,
    color: "#A5B4FC",
    kind: "line"
  },
  // Phase 2 (3 skills)
  {
    id: "rb_p2_pillars",
    phase: 2,
    slotInPhase: 0,
    name: "Ch\u1EA5n \u0110\u1ED9ng H\u01B0 Kh\xF4ng",
    pattern: "ring",
    damage: 124,
    radius: 195,
    telegraphSec: 0.95,
    telegraphLabel: "N\xC9 V\xD2NG: CH\u1EA4N \u0110\u1ED8NG H\u01AF KH\xD4NG!",
    telegraphDuration: 0.95,
    damageMult: 1.65,
    cooldown: 4.5,
    color: "#C084FC",
    kind: "ring"
  },
  {
    id: "rb_p2_dash",
    phase: 2,
    slotInPhase: 1,
    name: "\u1EA2nh B\u1ED9 \u0110o\u1EA1t H\u1ED3n",
    pattern: "line",
    damage: 118,
    radius: 165,
    telegraphSec: 0.85,
    telegraphLabel: "C\u1EA2NH B\xC1O: \u0110\u01AF\u1EDCNG L\u01AF\u1EDAT \u0110O\u1EA0T H\u1ED2N!",
    telegraphDuration: 0.85,
    damageMult: 1.65,
    cooldown: 4.6,
    color: "#E879F9",
    kind: "line"
  },
  {
    id: "rb_p2_nova",
    phase: 2,
    slotInPhase: 2,
    name: "V\xF2ng Xo\xE1y H\u1EAFc \xC1m",
    pattern: "cone",
    damage: 126,
    radius: 205,
    telegraphSec: 1,
    telegraphLabel: "L\xD9I XA: B\xD9NG N\u1ED4 H\u1EAEC \xC1M!",
    telegraphDuration: 1,
    damageMult: 1.75,
    cooldown: 5.2,
    color: "#A855F7",
    kind: "cone"
  },
  // Phase 3 (3 skills)
  {
    id: "rb_p3_mark",
    phase: 3,
    slotInPhase: 0,
    name: "D\u1EA5u \u1EA4n Ph\xE1n Quy\u1EBFt",
    pattern: "mark",
    damage: 185,
    radius: 105,
    telegraphSec: 2.8,
    telegraphLabel: "C\u01A0 CH\u1EBE: CH\u1EAEN \u0110\xD2N C\xD9NG \u0110\u1ED2NG \u0110\u1ED8I \u0110\u1EC2 CHIA S\xC1T TH\u01AF\u01A0NG!",
    telegraphDuration: 2.8,
    damageMult: 2.2,
    cooldown: 11.5,
    color: "#F43F5E",
    kind: "mark"
  },
  {
    id: "rb_p3_laser",
    phase: 3,
    slotInPhase: 1,
    name: "Quang Tuy\u1EBFn T\u1EADn Di\u1EC7t",
    pattern: "line",
    damage: 138,
    radius: 180,
    telegraphSec: 1.05,
    telegraphLabel: "NH\u1EA2Y N\xC9: TIA H\u1EE6Y DI\u1EC6T NGANG S\xC0N!",
    telegraphDuration: 1.05,
    damageMult: 1.9,
    cooldown: 5,
    color: "#FB7185",
    kind: "line"
  },
  {
    id: "rb_p3_meteors",
    phase: 3,
    slotInPhase: 2,
    name: "Thi\xEAn Th\u1EA1ch H\u01B0 Kh\xF4ng",
    pattern: "meteor",
    damage: 125,
    radius: 85,
    telegraphSec: 1,
    telegraphLabel: "N\xC9 C\u1ED8T S\xC1NG: THI\xCAN TH\u1EA0CH R\u01A0I!",
    telegraphDuration: 1,
    damageMult: 1.5,
    cooldown: 5.4,
    color: "#F97316",
    kind: "meteor"
  },
  // Phase 4 (3 skills)
  {
    id: "rb_p4_cataclysm",
    phase: 4,
    slotInPhase: 0,
    name: "B\xE3o Thi\xEAn Th\u1EA1ch T\u1EADn Th\u1EBF",
    pattern: "meteor",
    damage: 145,
    radius: 95,
    telegraphSec: 0.9,
    telegraphLabel: "C\u1EA2NH B\xC1O CU\u1ED0I: M\u01AFA THI\xCAN TH\u1EA0CH T\u1EACN TH\u1EBE!",
    telegraphDuration: 0.9,
    damageMult: 1.85,
    cooldown: 4.8,
    color: "#FACC15",
    kind: "meteor"
  },
  {
    id: "rb_p4_judgment",
    phase: 4,
    slotInPhase: 1,
    name: "Li\xEAn Ho\xE0n Ph\xE1n Quy\u1EBFt",
    pattern: "mark",
    damage: 210,
    radius: 105,
    telegraphSec: 2.5,
    telegraphLabel: "C\u1EA2NH B\xC1O: CH\u1EAEN \u0110\xD2N & PH\u1EA2N C\xD4NG!",
    telegraphDuration: 2.5,
    damageMult: 2.35,
    cooldown: 10.5,
    color: "#EF4444",
    kind: "mark"
  },
  {
    id: "rb_p4_collapse",
    phase: 4,
    slotInPhase: 2,
    name: "S\u1EE5p \u0110\u1ED5 Th\u1EF1c T\u1EA1i",
    pattern: "collapse",
    damage: 185,
    radius: 140,
    telegraphSec: 1.4,
    telegraphLabel: "CH\u1EA0Y V\xC0O V\xD9NG AN TO\xC0N XANH: N\u1ED4 TO\xC0N S\xC0N!",
    telegraphDuration: 1.4,
    damageMult: 2.45,
    cooldown: 7,
    color: "#FDE047",
    kind: "collapse"
  }
];
var RAID_BOSS_PHASE_SKILLS = {
  1: RAID_BOSS_SKILL_LIST.filter((s) => s.phase === 1),
  2: RAID_BOSS_SKILL_LIST.filter((s) => s.phase === 2),
  3: RAID_BOSS_SKILL_LIST.filter((s) => s.phase === 3),
  4: RAID_BOSS_SKILL_LIST.filter((s) => s.phase === 4)
};
function computeRaidRewardShares(entries, totalCoinPool) {
  if (entries.length === 0) return [];
  const totalDmg = Math.max(
    1,
    entries.reduce((s, e) => s + Math.max(0, e.damageDealt), 0)
  );
  const totalMech = Math.max(
    1,
    entries.reduce((s, e) => s + Math.max(0, e.mechanicScore), 0)
  );
  const totalSupp = Math.max(
    1,
    entries.reduce((s, e) => s + Math.max(0, e.supportScore), 0)
  );
  const totalSurv = Math.max(
    1,
    entries.reduce((s, e) => s + (e.survived ? 1 : 0.25), 0)
  );
  const rawScores = entries.map((e) => {
    const dmgFrac = Math.max(0, e.damageDealt) / totalDmg;
    const mechFrac = e.mechanicScore > 0 ? e.mechanicScore / totalMech : 1 / entries.length;
    const suppFrac = e.supportScore > 0 ? e.supportScore / totalSupp : 1 / entries.length;
    const survFrac = (e.survived ? 1 : 0.25) / totalSurv;
    return dmgFrac * RAID_BALANCE.REWARDS.WEIGHT_DAMAGE + mechFrac * RAID_BALANCE.REWARDS.WEIGHT_MECHANICS + suppFrac * RAID_BALANCE.REWARDS.WEIGHT_SUPPORT + survFrac * RAID_BALANCE.REWARDS.WEIGHT_SURVIVAL;
  });
  const n = entries.length;
  const floor = Math.min(RAID_BALANCE.REWARDS.MIN_SHARE_FLOOR, 1 / Math.max(1, n));
  const cap = Math.max(RAID_BALANCE.REWARDS.MAX_SHARE_CAP, 1 / Math.max(1, n));
  const sumRaw = Math.max(1e-4, rawScores.reduce((s, v) => s + v, 0));
  const shares = rawScores.map((s) => s / sumRaw);
  const locked = new Array(n).fill(false);
  for (let iter = 0; iter < 6; iter++) {
    let fixedSum = 0;
    let freeSum = 0;
    let changed = false;
    for (let i = 0; i < n; i++) {
      if (shares[i] < floor) {
        shares[i] = floor;
        locked[i] = true;
        changed = true;
      } else if (shares[i] > cap) {
        shares[i] = cap;
        locked[i] = true;
        changed = true;
      }
      if (locked[i]) fixedSum += shares[i];
      else freeSum += shares[i];
    }
    const remaining = Math.max(0, 1 - fixedSum);
    if (freeSum > 0) {
      for (let i = 0; i < n; i++) {
        if (!locked[i]) {
          shares[i] = shares[i] / freeSum * remaining;
        }
      }
    }
    if (!changed) break;
  }
  const finalSum = Math.max(1e-4, shares.reduce((s, v) => s + v, 0));
  return entries.map((e, i) => {
    const share = Math.min(cap, shares[i] / finalSum);
    return {
      fighterIndex: e.fighterIndex,
      playerName: e.playerName,
      userId: e.userId,
      damageDealt: Math.round(e.damageDealt),
      mechanicScore: Math.round(e.mechanicScore),
      supportScore: Math.round(e.supportScore),
      survived: e.survived,
      shareRatio: Math.round(share * 1e3) / 1e3,
      coinsAwarded: Math.max(0, Math.round(totalCoinPool * share))
    };
  });
}

// server.ts
var isDevRuntime = process.argv.includes("--dev");
var PORT = isDevRuntime ? Number(process.env.PORT || 3e3) || 3e3 : Number(process.env.SERVER_PORT || process.env.PORT) || 25571;
var ROOM_IDLE_TTL_MS = 15 * 60 * 1e3;
var RECONNECT_GRACE_MS = 20 * 1e3;
var ALLOWED_CHARS = /* @__PURE__ */ new Set([
  "doraemon",
  "baoc",
  "ninja",
  "bo_chien_binh",
  "mahoraga",
  "pyra",
  "glacius",
  "volt",
  "seraphina",
  "graviton",
  "boomer",
  "chronos",
  "kensei",
  "chef_bun_bo",
  "steve",
  "gojo",
  "sukuna",
  "megumi",
  "xi_beo",
  "goat",
  "banana_guy",
  "binh_tubi",
  "chou",
  "goku"
]);
var ALLOWED_ACCESSORIES = /* @__PURE__ */ new Set([
  "acc_gauntlet",
  "acc_boots",
  "acc_armor",
  "acc_ring",
  "acc_charm",
  "acc_bloodgem",
  "acc_rageorb",
  "acc_scarf",
  "acc_vampiric_fang",
  "acc_feather",
  "acc_thorn_cloak",
  "acc_crit_crown",
  "acc_spirit_core",
  "acc_cursed_seal",
  "acc_armor_breaker",
  "acc_assassin_dagger",
  "acc_arcane_orb",
  "acc_war_horn"
]);
var ALLOWED_MAPS = /* @__PURE__ */ new Set([
  "city",
  "colosseum",
  "forest",
  "factory",
  "space",
  "volcano",
  "snowpeak",
  "sky_sanctum",
  "cyber_express",
  "titan_foundry"
]);
var ALLOWED_WEATHERS = /* @__PURE__ */ new Set([
  "random",
  "sunny",
  "rain",
  "thunderstorm",
  "snow",
  "blizzard",
  "fog",
  "sandstorm",
  "heatwave"
]);
var ALLOWED_VARIANTS = /* @__PURE__ */ new Set([
  "standard",
  "raid_boss"
]);
var CONTROL_ACTIONS = [
  "up",
  "down",
  "left",
  "right",
  "attack",
  "skill1",
  "skill2",
  "skill3",
  "block",
  "dash",
  "rage"
];
var rooms = /* @__PURE__ */ new Map();
var socketToRoom = /* @__PURE__ */ new Map();
var rateBuckets2 = /* @__PURE__ */ new Map();
function checkRateLimit(socketId, bucket, maxCount, windowMs) {
  const key = `${socketId}:${bucket}`;
  const now = Date.now();
  const entry = rateBuckets2.get(key);
  if (!entry || now >= entry.resetAt) {
    rateBuckets2.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxCount) {
    return false;
  }
  entry.count += 1;
  return true;
}
function clearSocketRates(socketId) {
  const prefix = `${socketId}:`;
  for (const key of rateBuckets2.keys()) {
    if (key.startsWith(prefix)) {
      rateBuckets2.delete(key);
    }
  }
}
function sanitizeName(raw, fallback, maxLen = 20) {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/[<>"'`\x00-\x1F\x7F]/g, "").trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}
function sanitizeCharId(raw) {
  return typeof raw === "string" && ALLOWED_CHARS.has(raw) ? raw : "doraemon";
}
function sanitizeCharLevel(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(3, Math.floor(n)));
}
function sanitizeVerifiedSkin(socketId, characterId, rawSkinId) {
  const authed = getAuthenticatedUserBySocketId(socketId);
  if (typeof rawSkinId === "string" && rawSkinId.trim()) {
    const cleanSkin = rawSkinId.trim();
    const def = SKIN_BY_ID.get(cleanSkin);
    if (def && def.charId === characterId && authed && authed.ownedSkins.includes(cleanSkin)) {
      return { userId: authed.id, skinId: cleanSkin };
    }
  }
  return { userId: authed?.id, skinId: null };
}
function sanitizeVisibility(raw, fallback = "private") {
  return raw === "public" || raw === "private" ? raw : fallback;
}
function sanitizeMaxPlayers(raw, fallback = 8) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(2, Math.min(12, Math.floor(n)));
}
function sanitizeTeamSize(raw, fallback = 1) {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4) return n;
  return fallback;
}
function sanitizeAccessories(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (typeof item === "string" && ALLOWED_ACCESSORIES.has(item) && !out.includes(item)) {
      out.push(item);
      if (out.length >= 2) break;
    }
  }
  return out;
}
function sanitizeAccLevels(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!ALLOWED_ACCESSORIES.has(k)) continue;
    const n = Number(v);
    if (Number.isFinite(n)) {
      out[k] = Math.max(1, Math.min(10, Math.floor(n)));
    }
  }
  return out;
}
function sanitizeRules(raw, prev) {
  const base = prev || {
    variant: "standard",
    teamSize: 1,
    mapId: "city",
    roundTime: 90,
    totalRounds: 3,
    weather: "random",
    dynamicWeather: true,
    rageEnabled: true,
    weatherEffectsEnabled: true
  };
  if (!raw || typeof raw !== "object") return base;
  const r = raw;
  const variant = typeof r.variant === "string" && ALLOWED_VARIANTS.has(r.variant) ? r.variant : base.variant;
  const teamSize = variant === "raid_boss" ? 4 : sanitizeTeamSize(r.teamSize, base.teamSize);
  const mapId = typeof r.mapId === "string" && ALLOWED_MAPS.has(r.mapId) ? r.mapId : base.mapId;
  const roundTime = variant === "raid_boss" ? 0 : [0, 60, 90, 120, 180].includes(Number(r.roundTime)) ? Number(r.roundTime) : base.roundTime;
  const parsedRounds = Math.floor(Number(r.totalRounds));
  const totalRounds = variant === "raid_boss" ? 1 : Number.isFinite(parsedRounds) && parsedRounds >= 1 && parsedRounds <= 15 ? parsedRounds : base.totalRounds;
  const weather = typeof r.weather === "string" && ALLOWED_WEATHERS.has(r.weather) ? r.weather : base.weather;
  return {
    variant,
    teamSize,
    mapId,
    roundTime,
    totalRounds,
    weather,
    dynamicWeather: typeof r.dynamicWeather === "boolean" ? r.dynamicWeather : base.dynamicWeather,
    rageEnabled: typeof r.rageEnabled === "boolean" ? r.rageEnabled : base.rageEnabled,
    weatherEffectsEnabled: typeof r.weatherEffectsEnabled === "boolean" ? r.weatherEffectsEnabled : base.weatherEffectsEnabled
  };
}
function generateRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 24; attempt++) {
    let code = "";
    const bytes = crypto3.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto3.randomBytes(3).toString("hex").toUpperCase();
}
function getTeams(room) {
  const teamRed = [];
  const teamBlue = [];
  const isRaid = room.rules.variant === "raid_boss";
  const cap = isRaid ? 4 : room.rules.teamSize;
  if (isRaid) {
    room.host.team = 0;
  } else if (room.host.team !== 0 && room.host.team !== 1) {
    room.host.team = 0;
  }
  const allPlayers = [room.host, ...room.members];
  for (const p of allPlayers) {
    if (isRaid) {
      if (p.team === 1) {
        p.team = teamRed.length < cap ? 0 : "spectator";
      }
      if (p.team === 0 && teamRed.length < cap) {
        teamRed.push(p);
      } else if (p.id === room.host.id) {
        p.team = 0;
        teamRed.push(p);
      } else {
        p.team = "spectator";
      }
    } else if (p.team === 0 && teamRed.length < cap) {
      teamRed.push(p);
    } else if (p.team === 1 && teamBlue.length < cap) {
      teamBlue.push(p);
    } else if (p.id === room.host.id) {
      if (teamRed.length < cap) {
        p.team = 0;
        teamRed.push(p);
      } else {
        p.team = 1;
        teamBlue.push(p);
      }
    } else {
      p.team = "spectator";
    }
  }
  return { teamRed, teamBlue };
}
function syncRoles(room) {
  if (room.rules.variant !== "raid_boss" && room.rules.teamSize === 1 && room.members.length > 0) {
    const { teamBlue: teamBlue2 } = getTeams(room);
    if (teamBlue2.length === 0) {
      const candidate = room.members.find((m) => m.id === room.activeChallengerId && m.team !== 0) || room.members.find((m) => m.connected && m.team !== 0) || room.members.find((m) => m.team !== 0) || null;
      if (candidate) {
        candidate.team = 1;
      }
    }
  }
  const { teamRed, teamBlue } = getTeams(room);
  room.host.role = "host";
  room.host.ready = true;
  for (const m of room.members) {
    m.role = m.team === 0 || m.team === 1 ? "guest" : "spectator";
  }
  const primaryOpponent = room.rules.variant === "raid_boss" ? teamRed.find((m) => m.id !== room.host.id) || null : room.host.team === 0 ? teamBlue[0] || null : teamRed[0] || null;
  room.activeChallengerId = primaryOpponent ? primaryOpponent.id : null;
  return primaryOpponent;
}
function findPlayerInRoom(room, memberId) {
  if (room.host.id === memberId) return room.host;
  return room.members.find((m) => m.id === memberId) || null;
}
function toPublicPlayer(p) {
  return {
    id: p.id,
    userId: p.userId,
    role: p.role,
    team: p.team,
    name: p.name,
    characterId: p.characterId,
    characterLevel: p.characterLevel,
    skinId: p.skinId,
    accessories: p.accessories,
    accessoryLevels: p.accessoryLevels,
    ready: p.ready,
    connected: p.connected,
    wins: p.wins,
    pingMs: p.pingMs ?? null
  };
}
function toPublicRoom(room) {
  const activeGuest = syncRoles(room);
  const { teamRed, teamBlue } = getTeams(room);
  return {
    code: room.code,
    roomName: room.roomName,
    visibility: room.visibility,
    maxPlayers: room.maxPlayers,
    status: room.status,
    countdownSeconds: room.countdownSeconds,
    host: toPublicPlayer(room.host),
    guest: activeGuest ? toPublicPlayer(activeGuest) : null,
    teamRed: teamRed.map(toPublicPlayer),
    teamBlue: teamBlue.map(toPublicPlayer),
    members: room.members.map(toPublicPlayer),
    activeChallengerId: room.activeChallengerId,
    autoRotateWinner: room.autoRotateWinner,
    rules: room.rules,
    expiresAt: room.expiresAt
  };
}
function getPublicRoomList() {
  const now = Date.now();
  const list = [];
  for (const room of rooms.values()) {
    if (room.visibility !== "public") continue;
    if (now > room.expiresAt) continue;
    list.push({
      code: room.code,
      roomName: room.roomName,
      hostName: room.host.name,
      status: room.status,
      memberCount: 1 + room.members.length,
      maxPlayers: room.maxPlayers,
      teamSize: room.rules.teamSize,
      variant: room.rules.variant,
      mapId: room.rules.mapId
    });
  }
  list.sort((a, b) => {
    const aWait = a.status === "waiting" ? 0 : 1;
    const bWait = b.status === "waiting" ? 0 : 1;
    if (aWait !== bWait) return aWait - bWait;
    return b.memberCount - a.memberCount;
  });
  return list;
}
function broadcastPublicRooms(io) {
  io.emit("room:public_list", getPublicRoomList());
}
function touchRoom(room) {
  const now = Date.now();
  room.lastActivityAt = now;
  room.expiresAt = now + ROOM_IDLE_TTL_MS;
}
function cancelCountdown(room) {
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.status === "countdown") {
    room.status = "waiting";
    room.countdownSeconds = 0;
  }
}
function destroyRoom(io, room, reason, message) {
  cancelCountdown(room);
  if (room.host.disconnectTimer) clearTimeout(room.host.disconnectTimer);
  socketToRoom.delete(room.host.socketId);
  for (const m of room.members) {
    if (m.disconnectTimer) clearTimeout(m.disconnectTimer);
    socketToRoom.delete(m.socketId);
  }
  io.to(room.code).emit("room:closed", { code: room.code, reason, message });
  io.in(room.code).socketsLeave(room.code);
  rooms.delete(room.code);
  broadcastPublicRooms(io);
}
function leavePreviousMembership(io, socket) {
  const existing = socketToRoom.get(socket.id);
  if (!existing) return;
  const room = rooms.get(existing.code);
  socketToRoom.delete(socket.id);
  socket.leave(existing.code);
  if (!room) return;
  if (existing.memberId === room.host.id) {
    destroyRoom(io, room, "host_left", "Host \u0111\xE3 r\u1EDDi ph\xF2ng v\xE0 \u0111\xF3ng tr\u1EADn \u0111\u1EA5u.");
    return;
  }
  const idx = room.members.findIndex((m) => m.id === existing.memberId);
  if (idx < 0) return;
  const leaving = room.members[idx];
  if (leaving.disconnectTimer) clearTimeout(leaving.disconnectTimer);
  const wasSeated = leaving.team === 0 || leaving.team === 1;
  const wasPlaying = wasSeated && room.status === "playing";
  room.members.splice(idx, 1);
  room.lastInputSeqByMember.delete(leaving.id);
  if (wasSeated) {
    cancelCountdown(room);
    if (leaving.id === room.activeChallengerId) {
      room.activeChallengerId = null;
    }
    syncRoles(room);
    const { teamRed, teamBlue } = getTeams(room);
    const matchCollapsed = room.rules.variant === "raid_boss" ? teamRed.length < 2 : teamRed.length === 0 || teamBlue.length === 0;
    if (wasPlaying && matchCollapsed) {
      room.status = "waiting";
    }
    touchRoom(room);
    io.to(room.code).emit("room:peer_left", {
      role: "guest",
      wasPlaying: wasPlaying && matchCollapsed,
      message: wasPlaying ? `${leaving.name} \u0111\xE3 tho\xE1t tr\u1EADn \u0111\u1EA5u.` : `${leaving.name} \u0111\xE3 r\u1EDDi \u0111\u1ED9i h\xECnh.`
    });
  } else {
    touchRoom(room);
  }
  io.to(room.code).emit("room:state", toPublicRoom(room));
  broadcastPublicRooms(io);
}
function validateMatchReady(room) {
  syncRoles(room);
  const { teamRed, teamBlue } = getTeams(room);
  if (!room.host.connected) {
    return { ok: false, error: "Host ch\u01B0a k\u1EBFt n\u1ED1i \u1ED5n \u0111\u1ECBnh." };
  }
  if (room.rules.variant === "raid_boss") {
    if (teamRed.length < 2 || teamRed.length > 4) {
      return {
        ok: false,
        error: "C\u1EA7n t\u1EEB 2 \u0111\u1EBFn 4 ng\u01B0\u1EDDi ch\u01A1i \u1EDF \u0110\u1ED9i \u0110\u1ECF \u0111\u1EC3 b\u1EAFt \u0111\u1EA7u Co-op Raid Boss."
      };
    }
    for (const p of teamRed) {
      if (!p.connected) {
        return { ok: false, error: `${p.name} \u0111ang m\u1EA5t k\u1EBFt n\u1ED1i.` };
      }
      if (p.id !== room.host.id && !p.ready) {
        return { ok: false, error: `${p.name} ch\u01B0a nh\u1EA5n S\u1EB5n s\xE0ng.` };
      }
    }
    return { ok: true };
  }
  if (teamRed.length === 0 || teamBlue.length === 0) {
    return {
      ok: false,
      error: "C\u1EA7n \xEDt nh\u1EA5t 1 ng\u01B0\u1EDDi ch\u01A1i \u1EDF c\u1EA3 \u0110\u1ED9i \u0110\u1ECF v\xE0 \u0110\u1ED9i Xanh \u0111\u1EC3 b\u1EAFt \u0111\u1EA7u."
    };
  }
  for (const p of [...teamRed, ...teamBlue]) {
    if (!p.connected) {
      return { ok: false, error: `${p.name} \u0111ang m\u1EA5t k\u1EBFt n\u1ED1i.` };
    }
    if (p.id !== room.host.id && !p.ready) {
      return { ok: false, error: `${p.name} ch\u01B0a nh\u1EA5n S\u1EB5n s\xE0ng.` };
    }
  }
  return { ok: true };
}
async function startServer() {
  loadDb();
  const app = express();
  app.use(express.json({ limit: "16kb" }));
  const httpServer = http.createServer(app);
  httpServer.on("connection", (tcpSocket) => {
    tcpSocket.setNoDelay(true);
    tcpSocket.setKeepAlive(true, 1e4);
  });
  const io = new Server(httpServer, {
    cors: { origin: true, credentials: true },
    transports: ["websocket", "polling"],
    allowUpgrades: true,
    upgradeTimeout: 5e3,
    perMessageDeflate: false,
    httpCompression: false,
    pingInterval: 1e4,
    pingTimeout: 8e3,
    maxHttpBufferSize: 512 * 1024
  });
  setupSocial(io, {
    getRoomInfo: (socketId) => {
      const membership = socketToRoom.get(socketId);
      if (!membership) return null;
      const room = rooms.get(membership.code);
      if (!room) return null;
      return {
        code: room.code,
        roomName: room.roomName,
        status: room.status,
        memberCount: 1 + room.members.length,
        maxPlayers: room.maxPlayers
      };
    }
  });
  app.get("/api/health", (_req, res) => {
    const stats = getPresenceStats();
    res.json({
      ok: true,
      activeRooms: rooms.size,
      online: stats.online,
      accounts: stats.accounts
    });
  });
  io.on("connection", (socket) => {
    socket.on(
      "net:ping",
      (clientPayload, ack) => {
        const clientTs = typeof clientPayload === "number" ? clientPayload : typeof clientPayload?.ts === "number" ? clientPayload.ts : Date.now();
        const reportedPing = clientPayload && typeof clientPayload === "object" && typeof clientPayload.pingMs === "number" ? clientPayload.pingMs : null;
        if (reportedPing !== null && Number.isFinite(reportedPing) && reportedPing > 0 && reportedPing < 9999) {
          const membership = socketToRoom.get(socket.id);
          if (membership) {
            const room = rooms.get(membership.code);
            const player = room ? findPlayerInRoom(room, membership.memberId) : null;
            if (room && player) {
              const cleanPing = Math.max(1, Math.min(9999, Math.round(reportedPing)));
              if (player.pingMs !== cleanPing) {
                player.pingMs = cleanPing;
                const pings = {};
                for (const m of [room.host, ...room.members]) {
                  if (typeof m.pingMs === "number") {
                    pings[m.id] = m.pingMs;
                  }
                }
                io.to(room.code).emit("room:pings", pings);
              }
            }
          }
        }
        if (typeof ack === "function") {
          ack(Date.now(), clientTs);
        }
      }
    );
    socket.on("room:list_public", (_payload, ack) => {
      const list = getPublicRoomList();
      ack?.({ ok: true, rooms: list });
      socket.emit("room:public_list", list);
    });
    socket.on("room:create", (payload, ack) => {
      if (!checkRateLimit(socket.id, "room_write", 8, 1e4)) {
        ack?.({ ok: false, error: "B\u1EA1n thao t\xE1c qu\xE1 nhanh, vui l\xF2ng th\u1EED l\u1EA1i sau v\xE0i gi\xE2y." });
        return;
      }
      leavePreviousMembership(io, socket);
      const p = payload && typeof payload === "object" ? payload : {};
      const code = generateRoomCode();
      const token = crypto3.randomUUID();
      const memberId = crypto3.randomUUID().slice(0, 10);
      const hostName = sanitizeName(p.name, "Player 1");
      const visibility = sanitizeVisibility(p.visibility, "private");
      const rules = sanitizeRules(p.rules);
      const maxPlayers = Math.max(rules.teamSize * 2, sanitizeMaxPlayers(p.maxPlayers, Math.max(6, rules.teamSize * 2)));
      const roomName = sanitizeName(p.roomName, `Ph\xF2ng c\u1EE7a ${hostName}`, 28);
      const now = Date.now();
      const hostCharId = sanitizeCharId(p.characterId);
      const hostSkinCheck = sanitizeVerifiedSkin(socket.id, hostCharId, p.skinId);
      const room = {
        code,
        roomName,
        visibility,
        maxPlayers,
        autoRotateWinner: Boolean(p.autoRotateWinner),
        status: "waiting",
        countdownSeconds: 0,
        countdownTimer: null,
        host: {
          id: memberId,
          userId: hostSkinCheck.userId,
          role: "host",
          team: 0,
          socketId: socket.id,
          token,
          name: hostName,
          characterId: hostCharId,
          characterLevel: sanitizeCharLevel(p.characterLevel),
          skinId: hostSkinCheck.skinId,
          accessories: sanitizeAccessories(p.accessories),
          accessoryLevels: sanitizeAccLevels(p.accessoryLevels),
          ready: true,
          connected: true,
          wins: 0,
          pingMs: null,
          disconnectTimer: null
        },
        members: [],
        activeChallengerId: null,
        rules,
        expiresAt: now + ROOM_IDLE_TTL_MS,
        lastActivityAt: now,
        lastInputSeqByMember: /* @__PURE__ */ new Map(),
        lastSnapshotTick: -1,
        lastSnapshot: null,
        chatHistory: []
      };
      rooms.set(code, room);
      socketToRoom.set(socket.id, { code, memberId });
      socket.join(code);
      const state = toPublicRoom(room);
      ack?.({ ok: true, role: "host", memberId, playerToken: token, room: state, chatHistory: [] });
      socket.emit("room:state", state);
      broadcastPublicRooms(io);
    });
    socket.on("room:join", (payload, ack) => {
      if (!checkRateLimit(socket.id, "room_write", 8, 1e4)) {
        ack?.({ ok: false, error: "B\u1EA1n th\u1EED v\xE0o ph\xF2ng qu\xE1 nhanh, vui l\xF2ng \u0111\u1EE3i." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const code = typeof p.code === "string" ? p.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
      if (code.length < 4 || code.length > 8) {
        ack?.({ ok: false, error: "M\xE3 ph\xF2ng kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      const room = rooms.get(code);
      if (!room) {
        ack?.({ ok: false, error: "Ph\xF2ng kh\xF4ng t\u1ED3n t\u1EA1i ho\u1EB7c \u0111\xE3 h\u1EBFt h\u1EA1n." });
        return;
      }
      if (Date.now() > room.expiresAt) {
        destroyRoom(io, room, "expired", "Ph\xF2ng \u0111\xE3 h\u1EBFt h\u1EA1n do kh\xF4ng ho\u1EA1t \u0111\u1ED9ng.");
        ack?.({ ok: false, error: "Ph\xF2ng \u0111\xE3 h\u1EBFt h\u1EA1n." });
        return;
      }
      if (1 + room.members.length >= room.maxPlayers) {
        ack?.({ ok: false, error: `Ph\xF2ng \u0111\xE3 \u0111\u1EA7y (${room.maxPlayers}/${room.maxPlayers} ng\u01B0\u1EDDi)!` });
        return;
      }
      leavePreviousMembership(io, socket);
      const token = crypto3.randomUUID();
      const memberId = crypto3.randomUUID().slice(0, 10);
      const { teamRed, teamBlue } = getTeams(room);
      const cap = room.rules.teamSize;
      let assignedTeam = "spectator";
      if (room.status === "waiting" || room.status === "ended") {
        if (room.rules.variant === "raid_boss") {
          if (teamRed.length < 4) assignedTeam = 0;
        } else if (teamBlue.length < cap && teamBlue.length <= teamRed.length) {
          assignedTeam = 1;
        } else if (teamRed.length < cap) {
          assignedTeam = 0;
        } else if (teamBlue.length < cap) {
          assignedTeam = 1;
        }
      }
      const memberCharId = sanitizeCharId(p.characterId);
      const memberSkinCheck = sanitizeVerifiedSkin(socket.id, memberCharId, p.skinId);
      const member = {
        id: memberId,
        userId: memberSkinCheck.userId,
        role: assignedTeam === "spectator" ? "spectator" : "guest",
        team: assignedTeam,
        socketId: socket.id,
        token,
        name: sanitizeName(p.name, `Ng\u01B0\u1EDDi ch\u01A1i ${room.members.length + 2}`),
        characterId: memberCharId,
        characterLevel: sanitizeCharLevel(p.characterLevel),
        skinId: memberSkinCheck.skinId,
        accessories: sanitizeAccessories(p.accessories),
        accessoryLevels: sanitizeAccLevels(p.accessoryLevels),
        ready: false,
        connected: true,
        wins: 0,
        pingMs: null,
        disconnectTimer: null
      };
      room.members.push(member);
      syncRoles(room);
      touchRoom(room);
      socketToRoom.set(socket.id, { code, memberId: member.id });
      socket.join(code);
      const state = toPublicRoom(room);
      ack?.({
        ok: true,
        role: member.role,
        memberId: member.id,
        playerToken: token,
        room: state,
        lastSnapshot: room.status === "playing" ? room.lastSnapshot : null,
        chatHistory: room.chatHistory
      });
      io.to(code).emit("room:state", state);
      broadcastPublicRooms(io);
    });
    socket.on("room:rejoin", (payload, ack) => {
      const p = payload && typeof payload === "object" ? payload : {};
      const code = typeof p.code === "string" ? p.code.trim().toUpperCase() : "";
      const token = typeof p.playerToken === "string" ? p.playerToken : "";
      const room = rooms.get(code);
      if (!room || !token) {
        ack?.({ ok: false, error: "Ph\xF2ng kh\xF4ng c\xF2n t\u1ED3n t\u1EA1i." });
        return;
      }
      let matched = null;
      if (room.host.token === token) matched = room.host;
      else matched = room.members.find((m) => m.token === token) || null;
      if (!matched) {
        ack?.({ ok: false, error: "Phi\xEAn k\u1EBFt n\u1ED1i kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      if (matched.disconnectTimer) {
        clearTimeout(matched.disconnectTimer);
        matched.disconnectTimer = null;
      }
      socketToRoom.delete(matched.socketId);
      matched.socketId = socket.id;
      matched.connected = true;
      socketToRoom.set(socket.id, { code, memberId: matched.id });
      socket.join(code);
      touchRoom(room);
      const state = toPublicRoom(room);
      ack?.({
        ok: true,
        role: matched.role,
        memberId: matched.id,
        room: state,
        lastSnapshot: room.status === "playing" ? room.lastSnapshot : null,
        chatHistory: room.chatHistory
      });
      io.to(code).emit("room:state", state);
      if (matched.role !== "spectator") {
        socket.to(code).emit("room:peer_reconnected", {
          role: matched.role,
          name: matched.name
        });
      }
    });
    socket.on("room:select", (payload) => {
      if (!checkRateLimit(socket.id, "lobby_update", 20, 5e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || room.status !== "waiting" && room.status !== "ended") return;
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;
      const p = payload && typeof payload === "object" ? payload : {};
      if (p.characterId !== void 0) {
        player.characterId = sanitizeCharId(p.characterId);
      }
      if (p.skinId !== void 0 || p.characterId !== void 0) {
        const verified = sanitizeVerifiedSkin(socket.id, player.characterId, p.skinId !== void 0 ? p.skinId : player.skinId);
        player.userId = verified.userId || player.userId;
        player.skinId = verified.skinId;
      }
      if (p.characterLevel !== void 0) player.characterLevel = sanitizeCharLevel(p.characterLevel);
      if (p.accessories !== void 0) player.accessories = sanitizeAccessories(p.accessories);
      if (p.accessoryLevels !== void 0) player.accessoryLevels = sanitizeAccLevels(p.accessoryLevels);
      if (p.name !== void 0) player.name = sanitizeName(p.name, player.name);
      touchRoom(room);
      io.to(room.code).emit("room:state", toPublicRoom(room));
      if (player.role === "host" && p.name !== void 0) {
        broadcastPublicRooms(io);
      }
    });
    socket.on("room:switch_team", (payload, ack) => {
      if (!checkRateLimit(socket.id, "lobby_update", 15, 5e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || room.status !== "waiting" && room.status !== "ended") {
        ack?.({ ok: false, error: "Kh\xF4ng th\u1EC3 \u0111\u1ED5i \u0111\u1ED9i khi tr\u1EADn \u0111ang di\u1EC5n ra." });
        return;
      }
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;
      const p = payload && typeof payload === "object" ? payload : {};
      const targetTeam = p.targetTeam === 0 || p.targetTeam === 1 || p.targetTeam === "spectator" ? p.targetTeam : null;
      if (targetTeam === null) {
        ack?.({ ok: false, error: "\u0110\u1ED9i m\u1EE5c ti\xEAu kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      if (player.id === room.host.id && targetTeam === "spectator") {
        ack?.({ ok: false, error: "Host ph\u1EA3i \u1EDF m\u1ED9t trong hai \u0111\u1ED9i thi \u0111\u1EA5u." });
        return;
      }
      if (player.team === targetTeam) {
        ack?.({ ok: true, room: toPublicRoom(room) });
        return;
      }
      if (room.rules.variant === "raid_boss" && targetTeam === 1) {
        ack?.({
          ok: false,
          error: "Trong ch\u1EBF \u0111\u1ED9 Raid Boss Co-op, t\u1EA5t c\u1EA3 ng\u01B0\u1EDDi ch\u01A1i c\xF9ng chi\u1EBFn \u0111\u1EA5u \u1EDF \u0110\u1ED9i \u0110\u1ECF ch\u1ED1ng H\u1EAFc \u0110\u1EBF H\u01B0 Kh\xF4ng."
        });
        return;
      }
      const { teamRed, teamBlue } = getTeams(room);
      const cap = room.rules.variant === "raid_boss" ? 4 : room.rules.teamSize;
      if (targetTeam === 0 && teamRed.length >= cap) {
        ack?.({ ok: false, error: `\u0110\u1ED9i \u0110\u1ECF \u0111\xE3 \u0111\u1EE7 ${cap}/${cap} ng\u01B0\u1EDDi.` });
        return;
      }
      if (targetTeam === 1 && teamBlue.length >= cap) {
        ack?.({ ok: false, error: `\u0110\u1ED9i Xanh \u0111\xE3 \u0111\u1EE7 ${cap}/${cap} ng\u01B0\u1EDDi.` });
        return;
      }
      cancelCountdown(room);
      player.team = targetTeam;
      if (player.id !== room.host.id) {
        player.ready = false;
      }
      syncRoles(room);
      touchRoom(room);
      const state = toPublicRoom(room);
      io.to(room.code).emit("room:state", state);
      ack?.({ ok: true, room: state });
    });
    socket.on("room:ready", (payload) => {
      if (!checkRateLimit(socket.id, "lobby_update", 15, 5e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room) return;
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;
      const p = payload && typeof payload === "object" ? payload : {};
      player.ready = player.id === room.host.id ? true : Boolean(p.ready);
      if (!player.ready && room.status === "countdown" && (player.team === 0 || player.team === 1)) {
        cancelCountdown(room);
      }
      touchRoom(room);
      io.to(room.code).emit("room:state", toPublicRoom(room));
    });
    socket.on("room:update_rules", (payload) => {
      if (!checkRateLimit(socket.id, "lobby_update", 20, 5e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;
      if (room.status !== "waiting" && room.status !== "ended") return;
      const prevVariant = room.rules.variant;
      const prevSize = room.rules.teamSize;
      room.rules = sanitizeRules(payload, room.rules);
      room.maxPlayers = Math.max(room.maxPlayers, room.rules.teamSize * 2);
      if (room.rules.variant === "raid_boss" && prevVariant !== "raid_boss") {
        cancelCountdown(room);
        for (const m of room.members) {
          if (m.team === 1 || m.team === "spectator") {
            const { teamRed } = getTeams(room);
            if (teamRed.length < 4) {
              m.team = 0;
              m.ready = false;
            }
          }
        }
      } else if (room.rules.teamSize !== prevSize) {
        cancelCountdown(room);
        if (room.rules.teamSize > prevSize) {
          for (const m of room.members) {
            if (m.team !== "spectator") continue;
            const { teamRed, teamBlue } = getTeams(room);
            if (room.rules.variant === "raid_boss") {
              if (teamRed.length < 4) {
                m.team = 0;
                m.ready = false;
              }
            } else if (teamBlue.length < room.rules.teamSize && teamBlue.length <= teamRed.length) {
              m.team = 1;
              m.ready = false;
            } else if (teamRed.length < room.rules.teamSize) {
              m.team = 0;
              m.ready = false;
            } else if (teamBlue.length < room.rules.teamSize) {
              m.team = 1;
              m.ready = false;
            }
          }
        }
      }
      syncRoles(room);
      touchRoom(room);
      io.to(room.code).emit("room:state", toPublicRoom(room));
      broadcastPublicRooms(io);
    });
    socket.on("room:update_settings", (payload) => {
      if (!checkRateLimit(socket.id, "lobby_update", 15, 5e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;
      const p = payload && typeof payload === "object" ? payload : {};
      if (p.visibility !== void 0) room.visibility = sanitizeVisibility(p.visibility, room.visibility);
      if (p.roomName !== void 0) room.roomName = sanitizeName(p.roomName, room.roomName, 28);
      if (p.maxPlayers !== void 0) {
        const minReq = Math.max(1 + room.members.length, room.rules.teamSize * 2);
        room.maxPlayers = Math.max(minReq, sanitizeMaxPlayers(p.maxPlayers, room.maxPlayers));
      }
      if (typeof p.autoRotateWinner === "boolean") {
        room.autoRotateWinner = p.autoRotateWinner;
      }
      touchRoom(room);
      io.to(room.code).emit("room:state", toPublicRoom(room));
      broadcastPublicRooms(io);
    });
    socket.on("room:set_challenger", (payload, ack) => {
      if (!checkRateLimit(socket.id, "lobby_update", 15, 5e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) {
        ack?.({ ok: false, error: "Ch\u1EC9 Host m\u1EDBi c\xF3 th\u1EC3 \u0111i\u1EC1u ch\u1EC9nh ng\u01B0\u1EDDi \u0111\u1EA5u." });
        return;
      }
      if (room.status === "playing") {
        ack?.({ ok: false, error: "Kh\xF4ng th\u1EC3 \u0111\u1ED5i ng\u01B0\u1EDDi \u0111\u1EA5u khi tr\u1EADn \u0111ang di\u1EC5n ra." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const targetId = typeof p.memberId === "string" ? p.memberId : "";
      const target = room.members.find((m) => m.id === targetId);
      if (!target) {
        ack?.({ ok: false, error: "Kh\xF4ng t\xECm th\u1EA5y th\xE0nh vi\xEAn trong ph\xF2ng." });
        return;
      }
      cancelCountdown(room);
      const opponentTeam = room.host.team === 0 ? 1 : 0;
      const { teamRed, teamBlue } = getTeams(room);
      const oppRoster = opponentTeam === 1 ? teamBlue : teamRed;
      if (oppRoster.length >= room.rules.teamSize && oppRoster.length > 0) {
        const bumped = oppRoster[oppRoster.length - 1];
        if (bumped && bumped.id !== target.id) {
          bumped.team = "spectator";
          bumped.ready = false;
        }
      }
      target.team = opponentTeam;
      target.ready = false;
      room.activeChallengerId = target.id;
      syncRoles(room);
      touchRoom(room);
      const pub = toPublicRoom(room);
      io.to(room.code).emit("room:state", pub);
      ack?.({ ok: true, room: pub });
    });
    socket.on("room:chat", (payload) => {
      if (!checkRateLimit(socket.id, "room_chat", 16, 8e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room) return;
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;
      const p = payload && typeof payload === "object" ? payload : {};
      const rawText = typeof p.text === "string" ? p.text : "";
      const text = rawText.replace(/[\x00-\x1F\x7F]/g, "").trim().slice(0, 200);
      if (!text) return;
      touchRoom(room);
      const msg = {
        id: crypto3.randomUUID().slice(0, 8),
        senderId: player.id,
        senderName: player.name,
        senderRole: player.role,
        senderTeam: player.team,
        text,
        timestamp: Date.now()
      };
      room.chatHistory.push(msg);
      if (room.chatHistory.length > 50) {
        room.chatHistory.splice(0, room.chatHistory.length - 50);
      }
      io.to(room.code).emit("room:chat", msg);
    });
    socket.on("room:start", (_payload, ack) => {
      if (!checkRateLimit(socket.id, "room_write", 6, 1e4)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) {
        ack?.({ ok: false, error: "Ch\u1EC9 Host m\u1EDBi c\xF3 quy\u1EC1n b\u1EAFt \u0111\u1EA7u tr\u1EADn \u0111\u1EA5u." });
        return;
      }
      if (room.status !== "waiting" && room.status !== "ended") return;
      const check = validateMatchReady(room);
      if (!check.ok) {
        ack?.({ ok: false, error: check.error });
        return;
      }
      cancelCountdown(room);
      room.status = "countdown";
      room.countdownSeconds = 3;
      room.lastInputSeqByMember.clear();
      room.lastSnapshotTick = -1;
      room.lastSnapshot = null;
      touchRoom(room);
      io.to(room.code).emit("room:state", toPublicRoom(room));
      broadcastPublicRooms(io);
      ack?.({ ok: true });
      room.countdownTimer = setInterval(() => {
        if (!rooms.has(room.code) || room.status !== "countdown") {
          cancelCountdown(room);
          return;
        }
        const recheck = validateMatchReady(room);
        if (!recheck.ok) {
          cancelCountdown(room);
          io.to(room.code).emit("room:state", toPublicRoom(room));
          broadcastPublicRooms(io);
          return;
        }
        room.countdownSeconds -= 1;
        if (room.countdownSeconds <= 0) {
          cancelCountdown(room);
          room.status = "playing";
          room.countdownSeconds = 0;
          room.activeMatchToken = issueMatchVerificationToken(room.host.userId, room.code);
          room.matchStartedAt = Date.now();
          touchRoom(room);
          const pub = toPublicRoom(room);
          io.to(room.code).emit("room:state", pub);
          io.to(room.code).emit("room:match_start", { ...pub, matchToken: room.activeMatchToken });
          broadcastPublicRooms(io);
        } else {
          io.to(room.code).emit("room:state", toPublicRoom(room));
        }
      }, 1e3);
    });
    socket.on("room:return_lobby", () => {
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;
      cancelCountdown(room);
      room.status = "waiting";
      room.lastSnapshot = null;
      room.lastInputSeqByMember.clear();
      room.lastSnapshotTick = -1;
      if (room.autoRotateWinner && room.rules.teamSize === 1 && room.members.length >= 2) {
        const currIdx = room.members.findIndex((m) => m.id === room.activeChallengerId);
        if (currIdx >= 0) {
          const prevMember = room.members[currIdx];
          const nextIdx = (currIdx + 1) % room.members.length;
          const nextMember = room.members[nextIdx];
          if (prevMember && nextMember && prevMember.id !== nextMember.id) {
            prevMember.team = "spectator";
            nextMember.team = room.host.team === 0 ? 1 : 0;
            room.activeChallengerId = nextMember.id;
          }
        }
      }
      for (const m of room.members) {
        m.ready = false;
      }
      syncRoles(room);
      touchRoom(room);
      const pub = toPublicRoom(room);
      io.to(room.code).emit("room:state", pub);
      io.to(room.code).emit("room:returned_lobby", pub);
      broadcastPublicRooms(io);
    });
    socket.on("room:leave", () => {
      leavePreviousMembership(io, socket);
    });
    socket.on("room:close", () => {
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;
      destroyRoom(io, room, "host_closed", "Host \u0111\xE3 \u0111\xF3ng ph\xF2ng.");
    });
    socket.on("battle:input", (payload) => {
      if (!checkRateLimit(socket.id, "battle_input", 120, 1e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || room.status !== "playing" || !room.host.connected) return;
      if (membership.memberId === room.host.id) return;
      const { teamRed, teamBlue } = getTeams(room);
      const seatedOrder = [...teamRed, ...teamBlue];
      const fighterIndex = seatedOrder.findIndex((p2) => p2.id === membership.memberId);
      if (fighterIndex < 0) return;
      if (!payload || typeof payload !== "object") return;
      const p = payload;
      const seq = Number(p.seq);
      const prevSeq = room.lastInputSeqByMember.get(membership.memberId) ?? -1;
      if (!Number.isInteger(seq) || seq < 0 || seq <= prevSeq) return;
      if (!p.actions || typeof p.actions !== "object") return;
      const rawActions = p.actions;
      const cleanActions = {};
      for (const act of CONTROL_ACTIONS) {
        cleanActions[act] = Boolean(rawActions[act]);
      }
      const dtd = p.doubleTapDashDir === -1 || p.doubleTapDashDir === 1 ? p.doubleTapDashDir : 0;
      room.lastInputSeqByMember.set(membership.memberId, seq);
      room.lastActivityAt = Date.now();
      io.to(room.host.socketId).emit("battle:input", {
        seq,
        actions: cleanActions,
        doubleTapDashDir: dtd,
        fighterIndex
      });
    });
    socket.on("battle:snapshot", (payload) => {
      if (!checkRateLimit(socket.id, "battle_snapshot", 80, 1e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id || room.status !== "playing") return;
      if (!payload || typeof payload !== "object") return;
      const p = payload;
      const tick = Number(p.tick);
      if (!Number.isInteger(tick) || tick < 0 || tick <= room.lastSnapshotTick) return;
      if (!Array.isArray(p.fighters) || p.fighters.length < 2 || p.fighters.length > 8) return;
      room.lastSnapshotTick = tick;
      room.lastSnapshot = payload;
      room.lastActivityAt = Date.now();
      socket.to(room.code).emit("battle:snapshot", payload);
    });
    socket.on("battle:match_over", (payload) => {
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id || room.status !== "playing") return;
      const p = payload && typeof payload === "object" ? payload : {};
      const { teamRed, teamBlue } = getTeams(room);
      const winTeam = p.winnerTeam === 0 || p.winnerTeam === 1 ? p.winnerTeam : p.winner === "p1" ? 0 : p.winner === "p2" ? 1 : null;
      if (winTeam === 0) {
        for (const player of teamRed) player.wins += 1;
      } else if (winTeam === 1) {
        for (const player of teamBlue) player.wins += 1;
      }
      const tokenValid = room.activeMatchToken ? consumeMatchVerificationToken(room.activeMatchToken) : false;
      room.activeMatchToken = void 0;
      const serverDurationMs = Math.max(2e3, Date.now() - (room.matchStartedAt || Date.now()));
      const durationSec = Math.max(2, Math.min(3600, Math.round(serverDurationMs / 1e3)));
      const isRaid = room.rules.variant === "raid_boss";
      let broadcastPayload = { ...p };
      if (tokenValid && durationSec >= 3) {
        const rawStatsObj = p.p1Stats && typeof p.p1Stats === "object" ? p.p1Stats : {};
        const fallbackCombo = Number.isFinite(Number(rawStatsObj.maxCombo)) ? Math.max(0, Math.min(250, Math.floor(Number(rawStatsObj.maxCombo)))) : 0;
        if (isRaid) {
          const submittedRaw = Array.isArray(p.raidContributions) ? p.raidContributions : [];
          const raidNoDeaths = Boolean(p.raidNoDeaths);
          let serverShares = void 0;
          if (winTeam === 0 && teamRed.length > 0) {
            const playerCount = Math.max(2, Math.min(4, teamRed.length));
            const basePool = RAID_BALANCE.REWARDS.COOP_POOL_BASE + (playerCount - 2) * RAID_BALANCE.REWARDS.COOP_POOL_PER_EXTRA_PLAYER;
            const speedBonus = durationSec <= 120 ? 80 : durationSec <= 200 ? 40 : 0;
            const totalPool = Math.min(1200, basePool + speedBonus + (raidNoDeaths ? 70 : 0));
            serverShares = computeRaidRewardShares(
              teamRed.map((pl, idx) => {
                const sub = submittedRaw.find(
                  (entry) => entry && typeof entry === "object" && Number(entry.fighterIndex) === idx
                );
                return {
                  fighterIndex: idx,
                  playerName: pl.name,
                  userId: pl.userId,
                  damageDealt: Math.max(0, Math.min(2e5, Number(sub?.damageDealt ?? 0))),
                  mechanicScore: Math.max(0, Math.min(2e4, Number(sub?.mechanicScore ?? 0))),
                  supportScore: Math.max(0, Math.min(2e4, Number(sub?.supportScore ?? 0))),
                  survived: sub?.survived !== void 0 ? Boolean(sub.survived) : true
                };
              }),
              totalPool
            );
            broadcastPayload = {
              ...broadcastPayload,
              raidContributions: serverShares,
              raidClearTimeMs: serverDurationMs
            };
          }
          teamRed.forEach((pl, idx) => {
            const authedUser = (pl.userId ? getUserById(pl.userId) : null) || getAuthenticatedUserBySocketId(pl.socketId);
            if (!authedUser) return;
            const shareRow = serverShares?.find((s) => s.fighterIndex === idx);
            recordServerValidatedMatchResult(authedUser, {
              mode: pl.id === room.host.id ? "online_host" : "online_guest",
              charId: pl.characterId,
              oppCharId: RAID_BOSS_ID,
              won: winTeam === 0,
              durationSec,
              maxCombo: fallbackCombo,
              isRaid: true,
              raidClearTimeMs: winTeam === 0 ? serverDurationMs : void 0,
              raidNoDeaths: winTeam === 0 && raidNoDeaths,
              coinsAwarded: shareRow ? shareRow.coinsAwarded : 0
            });
          });
        } else {
          for (const pl of [...teamRed, ...teamBlue]) {
            const authedUser = (pl.userId ? getUserById(pl.userId) : null) || getAuthenticatedUserBySocketId(pl.socketId);
            if (!authedUser) continue;
            const oppCharId = (pl.team === 0 ? teamBlue[0]?.characterId : teamRed[0]?.characterId) || "doraemon";
            recordServerValidatedMatchResult(authedUser, {
              mode: pl.id === room.host.id ? "online_host" : "online_guest",
              charId: pl.characterId,
              oppCharId,
              won: winTeam === 0 && pl.team === 0 || winTeam === 1 && pl.team === 1,
              durationSec,
              maxCombo: fallbackCombo
            });
          }
        }
      }
      room.status = "ended";
      touchRoom(room);
      socket.to(room.code).emit("battle:match_over", broadcastPayload);
      io.to(room.code).emit("room:state", toPublicRoom(room));
      broadcastPublicRooms(io);
    });
    socket.on("disconnect", () => {
      clearSocketRates(socket.id);
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room) {
        socketToRoom.delete(socket.id);
        return;
      }
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player || player.socketId !== socket.id) return;
      player.connected = false;
      if (player.id === room.host.id || player.team === 0 || player.team === 1) {
        cancelCountdown(room);
        socket.to(room.code).emit("room:peer_disconnected", {
          role: player.role,
          name: player.name,
          graceSeconds: Math.round(RECONNECT_GRACE_MS / 1e3)
        });
      }
      io.to(room.code).emit("room:state", toPublicRoom(room));
      if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
      player.disconnectTimer = setTimeout(() => {
        const currentRoom = rooms.get(room.code);
        if (!currentRoom) return;
        const currentPlayer = findPlayerInRoom(currentRoom, membership.memberId);
        if (!currentPlayer || currentPlayer.connected) return;
        if (currentPlayer.id === currentRoom.host.id) {
          destroyRoom(
            io,
            currentRoom,
            "host_disconnected",
            "Host m\u1EA5t k\u1EBFt n\u1ED1i qu\xE1 l\xE2u, ph\xF2ng \u0111\xE3 \u0111\xF3ng."
          );
        } else {
          socketToRoom.delete(currentPlayer.socketId);
          currentRoom.lastInputSeqByMember.delete(currentPlayer.id);
          const idx = currentRoom.members.findIndex((m) => m.id === currentPlayer.id);
          const wasSeated = currentPlayer.team === 0 || currentPlayer.team === 1;
          const wasPlaying = wasSeated && currentRoom.status === "playing";
          if (idx >= 0) currentRoom.members.splice(idx, 1);
          if (wasSeated) {
            if (currentPlayer.id === currentRoom.activeChallengerId) {
              currentRoom.activeChallengerId = null;
            }
            syncRoles(currentRoom);
            const { teamRed, teamBlue } = getTeams(currentRoom);
            const collapsed = currentRoom.rules.variant === "raid_boss" ? teamRed.length < 2 : teamRed.length === 0 || teamBlue.length === 0;
            if (wasPlaying && collapsed) {
              currentRoom.status = "waiting";
            }
            touchRoom(currentRoom);
            io.to(currentRoom.code).emit("room:peer_left", {
              role: "guest",
              wasPlaying: wasPlaying && collapsed,
              message: wasPlaying ? `${currentPlayer.name} m\u1EA5t k\u1EBFt n\u1ED1i qu\xE1 l\xE2u v\xE0 \u0111\xE3 tho\xE1t tr\u1EADn.` : `${currentPlayer.name} \u0111\xE3 m\u1EA5t k\u1EBFt n\u1ED1i.`
            });
          } else {
            touchRoom(currentRoom);
          }
          io.to(currentRoom.code).emit("room:state", toPublicRoom(currentRoom));
          broadcastPublicRooms(io);
        }
      }, RECONNECT_GRACE_MS);
    });
  });
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (now > room.expiresAt) {
        destroyRoom(io, room, "expired", "Ph\xF2ng \u0111\xE3 h\u1EBFt h\u1EA1n do qu\xE1 th\u1EDDi gian ch\u1EDD.");
      }
    }
  }, 3e4);
  const isDev = process.argv.includes("--dev");
  if (isDev) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexFile = path2.resolve(distDir, "index.html");
      if (fs2.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build output not found.");
      }
    });
  }
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Frx Arena! server listening on http://0.0.0.0:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
