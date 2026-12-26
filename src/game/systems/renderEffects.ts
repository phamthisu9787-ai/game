import type { GraphicsQuality, WeatherType } from '../types';

export interface WeatherDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  size: number;
}

export class WeatherEffectRenderer {
  private drops: WeatherDrop[] = [];
  private initKey: string | null = null;
  private cachedFogKey = '';
  private cachedFogGrad: CanvasGradient | null = null;

  public resetCache(): void {
    this.cachedFogKey = '';
    this.cachedFogGrad = null;
  }

  private ensureDrops(weather: WeatherType, w: number, h: number, quality: GraphicsQuality): void {
    const key = `${weather}:${quality}`;
    if (this.initKey === key && this.drops.length > 0) return;
    this.initKey = key;
    const density = quality === 'low' || quality === 'potato' ? 0 : quality === 'medium' ? 0.5 : 1.0;
    let count = 0;
    if (weather === 'rain' || weather === 'thunderstorm') count = Math.round(130 * density);
    else if (weather === 'snow') count = Math.round(85 * density);
    else if (weather === 'blizzard') count = Math.round(145 * density);
    else if (weather === 'sandstorm') count = Math.round(125 * density);
    else if (weather === 'heatwave') count = Math.round(35 * density);

    this.drops = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: 0,
      vy: 0,
      len: 8 + Math.random() * 14,
      size: 2 + Math.random() * 3.5,
    }));
  }

  public drawOverlay(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    time: number,
    weather: WeatherType,
    quality: GraphicsQuality
  ): void {
    if (quality === 'potato' || quality === 'low') return;
    this.ensureDrops(weather, w, h, quality);

    ctx.save();

    if (weather === 'fog') {
      const fogKey = `${h}`;
      if (this.cachedFogKey !== fogKey || !this.cachedFogGrad) {
        const fogGrad = ctx.createLinearGradient(0, 0, 0, h);
        fogGrad.addColorStop(0, 'rgba(148, 163, 184, 0.25)');
        fogGrad.addColorStop(1, 'rgba(203, 213, 225, 0.45)');
        this.cachedFogGrad = fogGrad;
        this.cachedFogKey = fogKey;
      }
      ctx.fillStyle = this.cachedFogGrad;
      ctx.fillRect(0, 0, w, h);
    } else if (weather === 'blizzard') {
      ctx.fillStyle = 'rgba(224, 242, 254, 0.24)';
      ctx.fillRect(0, 0, w, h);
    } else if (weather === 'sandstorm') {
      ctx.fillStyle = 'rgba(217, 119, 6, 0.22)';
      ctx.fillRect(0, 0, w, h);
    } else if (weather === 'heatwave') {
      ctx.fillStyle = `rgba(249, 115, 22, ${0.08 + Math.sin(time * 5) * 0.03})`;
      ctx.fillRect(0, 0, w, h);
    } else if (weather === 'thunderstorm') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(0, 0, w, h);
    }

    for (const d of this.drops) {
      if (weather === 'rain' || weather === 'thunderstorm') {
        d.x -= 4.5;
        d.y += 16;
        if (d.y > h) {
          d.y = -20;
          d.x = Math.random() * (w + 120);
        }
        if (d.x < -20) d.x = w + 20;
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - 4, d.y + d.len);
        ctx.stroke();
      } else if (weather === 'snow') {
        d.x += Math.sin(time * 2 + d.y * 0.02) * 0.9;
        d.y += 2.2;
        if (d.y > h) {
          d.y = -10;
          d.x = Math.random() * w;
        }
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (weather === 'blizzard') {
        d.x -= 11;
        d.y += 4.5;
        if (d.x < -10) d.x = w + 10;
        if (d.y > h) d.y = -10;
        ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (weather === 'sandstorm') {
        d.x += 13;
        d.y += Math.sin(time * 5 + d.x * 0.02) * 1.5;
        if (d.x > w + 10) d.x = -10;
        ctx.fillStyle = 'rgba(251, 191, 36, 0.55)';
        ctx.fillRect(d.x, d.y, d.size * 2.5, d.size * 0.8);
      } else if (weather === 'heatwave') {
        d.y -= 1.8;
        d.x += Math.sin(time * 3 + d.y * 0.05) * 0.7;
        if (d.y < -10) {
          d.y = h + 10;
          d.x = Math.random() * w;
        }
        ctx.fillStyle = 'rgba(251, 146, 60, 0.45)';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}
