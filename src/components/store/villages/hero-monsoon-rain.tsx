'use client';

import { useEffect, useRef } from 'react';

interface Raindrop {
  x: number;
  y: number;
  /** Depth 0 (far mist) to 1 (foreground) */
  z: number;
  len: number;
  speed: number;
  opacity: number;
  width: number;
  /** Target Y fraction (0.58 - 0.98) where the drop hits the farmland and splashes */
  landingYFrac: number;
}

interface Splash {
  x: number;
  y: number;
  rx: number;
  maxRx: number;
  alpha: number;
  z: number;
  /** Tiny upward droplets on impact */
  droplets: Array<{ vx: number; vy: number; x: number; y: number }>;
}

/**
 * Natural, organic HTML5 canvas monsoon rainfall for the Our Villages hero.
 * Features multi-depth raindrops, gentle swaying monsoon breeze, and tiny splashes/ripples
 * where rain meets the wet farmland furrows. Automatically pauses offscreen and respects
 * prefers-reduced-motion.
 */
export function HeroMonsoonRain() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotion.matches) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let isInView = true;
    let isDocVisible = !document.hidden;
    let lastTime = performance.now();
    let elapsed = 0;

    const drops: Raindrop[] = [];
    const splashes: Splash[] = [];

    function spawnDrop(initial = false): Raindrop {
      const z = Math.pow(Math.random(), 1.35); // more distant fine drops, fewer close drops
      const speed = 340 + z * 560; // px/sec — calm, natural monsoon tempo
      const len = 14 + z * 34;
      const opacity = 0.08 + z * 0.24;
      const widthPx = 0.55 + z * 0.9;
      return {
        x: Math.random() * (width + 220) - 80,
        y: initial ? Math.random() * height : -len - Math.random() * 140,
        z,
        len,
        speed,
        opacity,
        width: widthPx,
        landingYFrac: 0.56 + z * 0.41 + (Math.random() * 0.06 - 0.03),
      };
    }

    function spawnSplash(x: number, y: number, z: number) {
      if (splashes.length > 42) return;
      const count = z > 0.55 ? 2 : 1;
      const droplets: Splash['droplets'] = [];
      for (let i = 0; i < count; i++) {
        droplets.push({
          x,
          y,
          vx: (Math.random() - 0.5) * (24 + z * 30),
          vy: -(22 + Math.random() * 26 * z),
        });
      }
      splashes.push({
        x,
        y,
        rx: 1.2,
        maxRx: 5 + z * 9,
        alpha: 0.18 + z * 0.22,
        z,
        droplets,
      });
    }

    function resize() {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Adapt drop count naturally to viewport width (lighter on mobile phones)
      const targetCount = Math.min(185, Math.max(70, Math.round(width / 8.5)));
      if (drops.length < targetCount) {
        while (drops.length < targetCount) drops.push(spawnDrop(true));
      } else if (drops.length > targetCount) {
        drops.length = targetCount;
      }
    }

    resize();

    const resizeObserver =
      'ResizeObserver' in window ? new ResizeObserver(() => resize()) : null;
    resizeObserver?.observe(canvas);

    const intersectionObserver =
      'IntersectionObserver' in window
        ? new IntersectionObserver(
            (entries) => {
              isInView = entries[0]?.isIntersecting ?? true;
              if (isInView && isDocVisible && !rafId) {
                lastTime = performance.now();
                rafId = window.requestAnimationFrame(tick);
              }
            },
            { threshold: 0.02 },
          )
        : null;
    intersectionObserver?.observe(canvas);

    function handleVisibility() {
      isDocVisible = !document.hidden;
      if (isInView && isDocVisible && !rafId) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    }
    document.addEventListener('visibilitychange', handleVisibility);

    function tick(now: number) {
      rafId = 0;
      if (!isInView || !isDocVisible) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      ctx!.clearRect(0, 0, width, height);

      // Gentle, natural Indian monsoon breeze slowly swaying in waves
      const windBase = -0.14 + Math.sin(elapsed * 0.42) * 0.045 + Math.sin(elapsed * 1.15) * 0.015;

      // 1. Update & draw raindrops
      ctx!.lineCap = 'round';
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i]!;
        const windX = windBase * (0.65 + d.z * 0.6);
        d.x += windX * d.speed * dt;
        d.y += d.speed * dt;

        const landingY = height * d.landingYFrac;
        if (d.y >= landingY) {
          // Occasional tiny ripple/splash on wet furrows
          if (Math.random() < 0.32 && d.x > 0 && d.x < width) {
            spawnSplash(d.x, landingY, d.z);
          }
          drops[i] = spawnDrop(false);
          continue;
        }

        const tailX = d.x - windX * d.len;
        const tailY = d.y - d.len;

        // Soft fade near the very top cloud edge so drops emerge organically from clouds
        const cloudFade = d.y < height * 0.14 ? Math.max(0, d.y / (height * 0.14)) : 1;
        const alpha = d.opacity * cloudFade;
        if (alpha <= 0.01) continue;

        const grad = ctx!.createLinearGradient(tailX, tailY, d.x, d.y);
        grad.addColorStop(0, 'rgba(244, 238, 225, 0)');
        grad.addColorStop(0.65, `rgba(244, 238, 225, ${(alpha * 0.72).toFixed(3)})`);
        grad.addColorStop(1, `rgba(255, 253, 248, ${alpha.toFixed(3)})`);

        ctx!.strokeStyle = grad;
        ctx!.lineWidth = d.width;
        ctx!.beginPath();
        ctx!.moveTo(tailX, tailY);
        ctx!.lineTo(d.x, d.y);
        ctx!.stroke();
      }

      // 2. Update & draw delicate wet-earth ripples & micro-splashes
      for (let i = splashes.length - 1; i >= 0; i--) {
        const s = splashes[i]!;
        s.rx += (18 + s.z * 22) * dt;
        s.alpha -= (0.45 + s.z * 0.25) * dt;

        if (s.alpha <= 0.01 || s.rx >= s.maxRx) {
          splashes.splice(i, 1);
          continue;
        }

        // Elliptical puddle ripple on the wet crop furrows
        ctx!.strokeStyle = `rgba(244, 238, 225, ${(s.alpha * 0.65).toFixed(3)})`;
        ctx!.lineWidth = 0.75;
        ctx!.beginPath();
        ctx!.ellipse(s.x, s.y, s.rx, s.rx * 0.28, 0, 0, Math.PI * 2);
        ctx!.stroke();

        // Tiny rising rain mist droplets
        ctx!.fillStyle = `rgba(255, 253, 248, ${(s.alpha * 0.85).toFixed(3)})`;
        for (const p of s.droplets) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 180 * dt;
          ctx!.beginPath();
          ctx!.arc(p.x, p.y, 0.7 + s.z * 0.45, 0, Math.PI * 2);
          ctx!.fill();
        }
      }

      rafId = window.requestAnimationFrame(tick);
    }

    rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full motion-reduce:hidden"
    />
  );
}
