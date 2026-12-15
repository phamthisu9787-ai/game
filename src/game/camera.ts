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
    this.updatePoints(
      dt,
      [
        { x: p1x, y: p1y },
        { x: p2x, y: p2y },
      ],
      worldWidth,
      worldHeight,
      viewportW,
      viewportH,
      shakeEnabled,
      compactMobile
    );
  }

  public updatePoints(
    dt: number,
    points: { x: number; y: number }[],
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
      dt <= 0 ||
      points.length === 0
    ) {
      return;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of points) {
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return;

    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5 + (compactMobile ? 18 : -80);
    const dist = Math.hypot(maxX - minX, maxY - minY);

    // Zoom in when close, zoom out smoothly when far apart (and scale down on mobile touch view)
    const minZoom = Math.max(viewportW / worldWidth, compactMobile ? 0.42 : 0.52);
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

    const minBoundX = halfViewW;
    const maxBoundX = Math.max(minBoundX, worldWidth - halfViewW);
    const minBoundY = halfViewH;
    const bottomPad = compactMobile ? 160 : 0;
    const maxBoundY = Math.max(minBoundY, worldHeight + bottomPad - halfViewH);

    this.x = Math.max(minBoundX, Math.min(maxBoundX, this.x));
    this.y = Math.max(minBoundY, Math.min(maxBoundY, this.y));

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
