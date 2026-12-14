export class DynamicCamera {
  public x = 1200;
  public y = 600;
  public zoom = 1.0;

  private targetX = 1200;
  private targetY = 600;
  private targetZoom = 1.0;

  private shakeTime = 0;
  private shakeIntensity = 0;
  public shakeOffsetX = 0;
  public shakeOffsetY = 0;

  public reset(worldWidth: number, groundY: number): void {
    this.x = worldWidth * 0.5;
    this.y = groundY - 140;
    this.zoom = 1.0;
    this.targetX = this.x;
    this.targetY = this.y;
    this.targetZoom = 1.0;
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.shakeOffsetX = 0;
    this.shakeOffsetY = 0;
  }

  public addShake(intensity: number, duration = 0.22): void {
    if (intensity > this.shakeIntensity || this.shakeTime <= 0) {
      this.shakeIntensity = intensity;
    }
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  public update(
    dt: number,
    p1x: number,
    p1y: number,
    p2x: number,
    p2y: number,
    worldWidth: number,
    worldHeight: number,
    viewportW: number,
    viewportH: number,
    shakeEnabled: boolean,
    compactMobile = false
  ): void {
    if (
      viewportW <= 0 ||
      viewportH <= 0 ||
      worldWidth <= 0 ||
      worldHeight <= 0 ||
      !Number.isFinite(dt) ||
      dt <= 0
    ) {
      return;
    }
    if (!Number.isFinite(p1x) || !Number.isFinite(p1y) || !Number.isFinite(p2x) || !Number.isFinite(p2y)) {
      return;
    }

    const midX = (p1x + p2x) * 0.5;
    const midY = (p1y + p2y) * 0.5 + (compactMobile ? 18 : -80);
    const dist = Math.hypot(p1x - p2x, p1y - p2y);

    // Zoom in when close, zoom out smoothly when far apart (and scale down on mobile touch view)
    const minZoom = Math.max(viewportW / worldWidth, compactMobile ? 0.44 : 0.58);
    const maxZoom = compactMobile ? 0.86 : 1.24;
    const baseSpan = compactMobile ? Math.max(660, dist + 580) : Math.max(520, dist + 440);
    const verticalSpan = compactMobile
      ? (460 * viewportW) / Math.max(240, viewportH)
      : 0;
    const desiredSpan = Math.max(baseSpan, verticalSpan);
    const computedZoom = viewportW / desiredSpan;
    this.targetZoom = Math.max(minZoom, Math.min(maxZoom, computedZoom));

    this.targetX = midX;
    this.targetY = midY;

    const smoothPos = 1 - Math.exp(-7.5 * dt);
    const smoothZoom = 1 - Math.exp(-5.0 * dt);

    this.zoom = Math.max(0.2, this.zoom + (this.targetZoom - this.zoom) * smoothZoom);
    this.x += (this.targetX - this.x) * smoothPos;
    this.y += (this.targetY - this.y) * smoothPos;

    if (!Number.isFinite(this.zoom) || !Number.isFinite(this.x) || !Number.isFinite(this.y)) {
      this.reset(worldWidth, worldHeight * 0.8);
    }

    // Clamp camera so viewport stays inside world bounds (allow bottom skirt padding in mobile compact view)
    const halfViewW = (viewportW * 0.5) / this.zoom;
    const halfViewH = (viewportH * 0.5) / this.zoom;

    const minX = halfViewW;
    const maxX = Math.max(minX, worldWidth - halfViewW);
    const minY = halfViewH;
    const bottomPad = compactMobile ? 160 : 0;
    const maxY = Math.max(minY, worldHeight + bottomPad - halfViewH);

    this.x = Math.max(minX, Math.min(maxX, this.x));
    this.y = Math.max(minY, Math.min(maxY, this.y));

    if (shakeEnabled && this.shakeTime > 0) {
      this.shakeTime -= dt;
      const decay = Math.max(0, this.shakeTime * 4);
      const amp = this.shakeIntensity * Math.min(1, decay);
      this.shakeOffsetX = (Math.random() - 0.5) * 2 * amp;
      this.shakeOffsetY = (Math.random() - 0.5) * 2 * amp;
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
      this.shakeIntensity = 0;
    }
  }
}
