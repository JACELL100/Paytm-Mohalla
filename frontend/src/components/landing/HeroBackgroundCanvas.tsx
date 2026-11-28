"use client";

import { useEffect, useRef } from "react";

/**
 * 60fps GPU-friendly tactical background canvas for the AAA Hero stage:
 * perspective grid, pulsing H3 hex nodes, and drifting liquidity motes.
 * Automatically pauses when scrolled out of view or when tab is hidden.
 */
export function HeroBackgroundCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let w = 0;
    let h = 0;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Deterministic particles & hex anchors
    const motes = Array.from({ length: 42 }, (_, i) => ({
      x: ((i * 197) % 1000) / 1000,
      y: ((i * 313) % 1000) / 1000,
      vx: (((i % 7) - 3) * 0.008) || 0.006,
      vy: -0.012 - (i % 5) * 0.004,
      r: 1 + (i % 3) * 0.7,
      cyan: i % 4 !== 0,
      phase: i * 0.7,
    }));

    const drawHex = (cx: number, cy: number, r: number, stroke: string, fill?: string) => {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k + Math.PI / 6;
        const px = cx + r * Math.cos(a);
        const py = cy + r * Math.sin(a);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);

      // Subtle architectural horizon perspective lines
      const horizonY = h * 0.62;
      ctx.strokeStyle = "rgba(0, 186, 242, 0.055)";
      ctx.lineWidth = 1;
      for (let i = -8; i <= 8; i++) {
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + i * 36, horizonY);
        ctx.lineTo(w * 0.5 + i * 210, h);
        ctx.stroke();
      }
      for (let j = 0; j < 6; j++) {
        const p = Math.pow((j + 1) / 6, 1.8);
        const y = horizonY + (h - horizonY) * p;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Faint H3 cluster honeycomb around stage right
      const clusterX = w * 0.72;
      const clusterY = h * 0.48;
      const hr = 44;
      for (let q = -2; q <= 2; q++) {
        for (let r = -1; r <= 1; r++) {
          const hx = clusterX + q * hr * 1.5;
          const hy = clusterY + (r + q * 0.5) * hr * 1.732;
          const pulse = 0.5 + 0.5 * Math.sin(t * 1.4 + q * 0.9 + r * 1.3);
          drawHex(
            hx,
            hy,
            hr - 2,
            `rgba(0, 186, 242, ${0.04 + pulse * 0.06})`,
            pulse > 0.85 ? "rgba(0, 186, 242, 0.035)" : undefined,
          );
        }
      }

      // Drifting data motes
      for (const m of motes) {
        const mx = (((m.x + t * m.vx) % 1) + 1) % 1;
        const my = (((m.y + t * m.vy) % 1) + 1) % 1;
        const alpha = 0.2 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2 + m.phase));
        ctx.fillStyle = m.cyan ? `rgba(56, 217, 255, ${alpha})` : `rgba(0, 229, 137, ${alpha})`;
        ctx.beginPath();
        ctx.arc(mx * w, my * h, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (reduce) {
      draw(0);
      return () => ro.disconnect();
    }

    let raf = 0;
    let visible = true;
    let last = performance.now();
    let t = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      draw(t);
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (raf || !visible || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(canvas);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);
    start();

    return () => {
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />;
}
