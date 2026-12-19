import { CHARACTERS } from './characters';
import { MAPS } from './maps';
import { RAID_BOSS_DEF } from './raidBoss';
import { renderCharacterPortraitToCanvas } from './renderer';
import { CHARACTER_SKINS } from './skins';
import { CharacterSkinDef } from './types';

export interface PreloadProgress {
  percent: number;
  loaded: number;
  total: number;
  stageLabel: string;
  done: boolean;
}

const PORTRAIT_SIZE = 136;

const charPortraitCache = new Map<string, HTMLCanvasElement>();
const skinPortraitCache = new Map<string, HTMLCanvasElement>();
let preloadCompleted = false;

function createPortraitCanvas(
  charId: string,
  skinDef: CharacterSkinDef | null = null
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PORTRAIT_SIZE;
  canvas.height = PORTRAIT_SIZE;
  try {
    renderCharacterPortraitToCanvas(
      canvas,
      charId,
      0,
      'idle',
      false,
      skinDef?.useDefaultModel ? null : skinDef
    );
  } catch {
    // Keep empty fallback canvas so loading screen or Gacha never crashes
  }
  return canvas;
}

export function getCachedCharPortrait(charId: string): HTMLCanvasElement {
  let cached = charPortraitCache.get(charId);
  if (!cached) {
    cached = createPortraitCanvas(charId, null);
    charPortraitCache.set(charId, cached);
  }
  return cached;
}

export function getCachedSkinPortrait(skin: CharacterSkinDef): HTMLCanvasElement {
  if (skin.useDefaultModel) {
    return getCachedCharPortrait(skin.charId);
  }
  let cached = skinPortraitCache.get(skin.id);
  if (!cached) {
    cached = createPortraitCanvas(skin.charId, skin);
    skinPortraitCache.set(skin.id, cached);
  }
  return cached;
}

export function isGameAssetsPreloaded(): boolean {
  return preloadCompleted;
}

function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 16);
    }
  });
}

async function waitForFontsWithTimeout(timeoutMs = 1500): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    // Ignore font loading errors so boot never blocks
  }
}

export async function runGameAssetPreload(
  onProgress: (p: PreloadProgress) => void,
  signal?: { cancelled: boolean }
): Promise<void> {
  if (preloadCompleted) {
    onProgress({
      percent: 100,
      loaded: 1,
      total: 1,
      stageLabel: 'Tài nguyên đã sẵn sàng!',
      done: true,
    });
    return;
  }

  const allChars = [...CHARACTERS, RAID_BOSS_DEF];
  const allSkins = CHARACTER_SKINS.filter((s) => !s.useDefaultModel);
  const totalSteps = Math.max(1, 2 + allChars.length + allSkins.length + MAPS.length);
  let completed = 0;

  const report = (stageLabel: string, done = false) => {
    if (signal?.cancelled) return;
    const pct = done
      ? 100
      : Math.min(99, Math.max(2, Math.round((completed / totalSteps) * 100)));
    onProgress({
      percent: Number.isFinite(pct) ? pct : 100,
      loaded: Math.min(completed, totalSteps),
      total: totalSteps,
      stageLabel,
      done,
    });
  };

  try {
    report('Đang tải phông chữ & giao diện...');
    await waitForFontsWithTimeout(1400);
    completed += 2;
    if (signal?.cancelled) return;
    report(`Đang nạp ${allChars.length} mô hình chiến binh...`);
    await nextAnimationFrame();

    // Pre-render all fighter base portraits in frame-budgeted batches (~6ms/frame)
    let charIdx = 0;
    while (charIdx < allChars.length) {
      if (signal?.cancelled) return;
      const batchStart = performance.now();
      while (charIdx < allChars.length && performance.now() - batchStart < 6) {
        const ch = allChars[charIdx];
        if (!charPortraitCache.has(ch.id)) {
          charPortraitCache.set(ch.id, createPortraitCanvas(ch.id, null));
        }
        charIdx++;
        completed++;
      }
      report(`Đang nạp chiến binh (${charIdx}/${allChars.length})...`);
      await nextAnimationFrame();
    }

    // Pre-render custom-palette skins into offscreen canvas bitmaps for zero-lag Gacha & Shop
    // (Mythical Prime skins automatically reuse the already-cached default character portrait!)
    let skinIdx = 0;
    while (skinIdx < allSkins.length) {
      if (signal?.cancelled) return;
      const batchStart = performance.now();
      while (skinIdx < allSkins.length && performance.now() - batchStart < 6.5) {
        const skin = allSkins[skinIdx];
        if (!skinPortraitCache.has(skin.id)) {
          skinPortraitCache.set(skin.id, createPortraitCanvas(skin.charId, skin));
        }
        skinIdx++;
        completed++;
      }
      report(`Đang tải trang phục & Gacha (${skinIdx}/${allSkins.length})...`);
      await nextAnimationFrame();
    }

    // Warm up map gradient/backdrop pipeline on a tiny offscreen canvas
    try {
      const warmCanvas = document.createElement('canvas');
      warmCanvas.width = 160;
      warmCanvas.height = 90;
      const wCtx = warmCanvas.getContext('2d');
      for (let i = 0; i < MAPS.length; i++) {
        if (signal?.cancelled) return;
        const m = MAPS[i];
        if (wCtx) {
          const grad = wCtx.createLinearGradient(0, 0, 0, 90);
          grad.addColorStop(0, m.skyTop);
          grad.addColorStop(1, m.skyBottom);
          wCtx.fillStyle = grad;
          wCtx.fillRect(0, 0, 160, 90);
        }
        completed++;
      }
    } catch {
      completed += MAPS.length;
    }
  } catch {
    // Never leave the app stuck on loading screen if a browser/canvas error occurs
  }

  if (signal?.cancelled) return;
  preloadCompleted = true;
  onProgress({
    percent: 100,
    loaded: totalSteps,
    total: totalSteps,
    stageLabel: 'Hoàn tất tải tài nguyên! Sẵn sàng chiến đấu!',
    done: true,
  });
}
