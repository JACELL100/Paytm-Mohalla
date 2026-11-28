"use client";

import { useEffect, useRef } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { Check, ShieldCheck, TrendingUp } from "lucide-react";

/*
 * AAA Tactical Marol Grid:
 * - 60fps Canvas + requestAnimationFrame (no React state per frame)
 * - 3D pointer-tracking tilt & specular sheen via MotionValues (pure GPU transform)
 */

const W = 600;
const H = 480;
const CX = 300;
const CY = 252;
const TARGET = 40;
const START = 27;
const CYCLE = 11.5;

interface Shop {
  x: number;
  y: number;
  phase: number;
  demand: number;
  join: number;
  cases: number;
  cx: number;
  cy: number;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const H_STREETS = [62, 158, CY, 352, 432];
const V_STREETS = [74, 186, CX, 414, 526];

function buildShops(): Shop[] {
  const r = rng(2911);
  const shops: Shop[] = [];
  let guard = 0;
  while (shops.length < 44 && guard++ < 2000) {
    const horizontal = r() < 0.5;
    let x: number, y: number;
    if (horizontal) {
      y = H_STREETS[Math.floor(r() * H_STREETS.length)] + (r() < 0.5 ? -11 : 11);
      x = 30 + r() * (W - 60);
    } else {
      x = V_STREETS[Math.floor(r() * V_STREETS.length)] + (r() < 0.5 ? -11 : 11);
      y = 28 + r() * (H - 56);
    }
    if (Math.hypot(x - CX, y - CY) < 74) continue;
    if (shops.some((s) => Math.hypot(s.x - x, s.y - y) < 26)) continue;
    const mx = (x + CX) / 2;
    const my = (y + CY) / 2;
    const dx = CX - x;
    const dy = CY - y;
    const len = Math.hypot(dx, dy) || 1;
    const bend = (r() - 0.5) * 0.5 * len;
    shops.push({
      x,
      y,
      phase: r() * Math.PI * 2,
      demand: 0.35 + r() * 0.65,
      join: -1,
      cases: 0,
      cx: mx + (-dy / len) * bend,
      cy: my + (dx / len) * bend,
    });
  }
  const caseList = [2, 1, 2, 1, 2, 1, 2, 1, 1];
  const order = shops
    .map((s, i) => ({ i, d: s.demand + r() * 0.4 }))
    .sort((a, b) => b.d - a.d)
    .slice(0, caseList.length);
  order.forEach((o, k) => {
    shops[o.i].join = k;
    shops[o.i].cases = caseList[k];
  });
  return shops;
}

const LAUNCH0 = 2.0;
const LAUNCH_GAP = 0.48;
const TRAVEL = 1.45;
const LAST_ARRIVAL = LAUNCH0 + 8 * LAUNCH_GAP + TRAVEL;
const FUNDED_END = CYCLE - 1.1;

const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

function bez(s: Shop, t: number) {
  const u = 1 - t;
  return { x: u * u * s.x + 2 * u * t * s.cx + t * t * CX, y: u * u * s.y + 2 * u * t * s.cy + t * t * CY };
}

function makeGlow(color: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, color.replace("ALPHA", "0.7"));
  grd.addColorStop(0.45, color.replace("ALPHA", "0.22"));
  grd.addColorStop(1, color.replace("ALPHA", "0"));
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return c;
}

export function MohallaVisual() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);
  const fundedRef = useRef<HTMLDivElement>(null);
  const shopsRef = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();

  // 3D pointer tilt (pure GPU motion values)
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [5, -5]), { stiffness: 180, damping: 24 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-6, 6]), { stiffness: 180, damping: 24 });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const shops = buildShops();
    const glowBlue = makeGlow("rgba(0,186,242,ALPHA)");
    const glowGreen = makeGlow("rgba(0,229,137,ALPHA)");

    let scale = 1;
    const resize = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      scale = w / W;
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(() => {
      resize();
      if (reduce) draw(8.2);
    });
    ro.observe(wrap);

    let shownCount = -1;
    let shownFunded = -1;
    let ringP = START / TARGET;

    function draw(t: number) {
      ctx!.clearRect(0, 0, W, H);

      // Dark tactical street grid
      ctx!.lineCap = "round";
      for (const y of H_STREETS) {
        ctx!.strokeStyle = y === CY ? "rgba(0,186,242,0.16)" : "rgba(82,220,255,0.065)";
        ctx!.lineWidth = y === CY ? 8 : 4;
        ctx!.beginPath();
        ctx!.moveTo(14, y);
        ctx!.lineTo(W - 14, y);
        ctx!.stroke();
      }
      for (const x of V_STREETS) {
        ctx!.strokeStyle = x === CX ? "rgba(0,186,242,0.16)" : "rgba(82,220,255,0.065)";
        ctx!.lineWidth = x === CX ? 8 : 4;
        ctx!.beginPath();
        ctx!.moveTo(x, 14);
        ctx!.lineTo(x, H - 14);
        ctx!.stroke();
      }
      // Diagonal Marol Link Road
      ctx!.strokeStyle = "rgba(0,186,242,0.09)";
      ctx!.lineWidth = 6;
      ctx!.beginPath();
      ctx!.moveTo(20, 448);
      ctx!.quadraticCurveTo(300, 330, 585, 96);
      ctx!.stroke();

      // Subtle radar sweep
      const sweepAng = (t * 0.7) % (Math.PI * 2);
      ctx!.save();
      ctx!.translate(CX, CY);
      ctx!.rotate(sweepAng);
      const grad = ctx!.createLinearGradient(0, 0, 175, 0);
      grad.addColorStop(0, "rgba(0,186,242,0.18)");
      grad.addColorStop(1, "rgba(0,186,242,0)");
      ctx!.strokeStyle = grad;
      ctx!.lineWidth = 1.5;
      ctx!.beginPath();
      ctx!.moveTo(52, 0);
      ctx!.lineTo(185, 0);
      ctx!.stroke();
      ctx!.restore();

      // Progress calculation
      let count = START;
      for (const s of shops) if (s.join >= 0 && t >= LAUNCH0 + s.join * LAUNCH_GAP + TRAVEL) count += s.cases;
      const funded = t >= LAST_ARRIVAL && t < FUNDED_END;
      const resetting = t >= FUNDED_END;
      const targetP = resetting ? START / TARGET : count / TARGET;
      ringP += (targetP - ringP) * (reduce ? 1 : 0.09);

      // Connection conduits from joined shops
      for (const s of shops) {
        if (s.join < 0) continue;
        const arrive = LAUNCH0 + s.join * LAUNCH_GAP + TRAVEL;
        if (t < arrive || resetting) continue;
        const a = clamp01((t - arrive) / 0.6) * 0.35;
        ctx!.strokeStyle = funded ? `rgba(0,229,137,${a})` : `rgba(56,217,255,${a})`;
        ctx!.lineWidth = 1.4;
        ctx!.setLineDash([4, 5]);
        ctx!.beginPath();
        ctx!.moveTo(s.x, s.y);
        ctx!.quadraticCurveTo(s.cx, s.cy, CX, CY);
        ctx!.stroke();
        ctx!.setLineDash([]);
      }

      // Shop beacons
      for (const s of shops) {
        const breathe = 0.5 + 0.5 * Math.sin(t * 2.6 + s.phase);
        const launched = s.join >= 0 && t >= LAUNCH0 + s.join * LAUNCH_GAP && !resetting;
        const glowSize = 18 + 26 * s.demand * (0.55 + 0.45 * breathe);
        ctx!.globalAlpha = (0.4 + 0.6 * s.demand) * (launched ? 1 : 0.7);
        ctx!.drawImage(launched && funded ? glowGreen : glowBlue, s.x - glowSize / 2, s.y - glowSize / 2, glowSize, glowSize);
        ctx!.globalAlpha = 1;
        ctx!.fillStyle = launched ? (funded ? "#00E589" : "#38D9FF") : "rgba(100,145,220,0.65)";
        ctx!.beginPath();
        ctx!.arc(s.x, s.y, 3.2 + breathe * 0.9 * s.demand, 0, Math.PI * 2);
        ctx!.fill();
        ctx!.fillStyle = "#ffffff";
        ctx!.beginPath();
        ctx!.arc(s.x, s.y, 1.1, 0, Math.PI * 2);
        ctx!.fill();
      }

      // Streaming comet-trail order packets
      for (const s of shops) {
        if (s.join < 0) continue;
        const t0 = LAUNCH0 + s.join * LAUNCH_GAP;
        const p = (t - t0) / TRAVEL;
        if (p <= 0 || p >= 1) continue;
        for (let k = 6; k >= 0; k--) {
          const pk = ease(clamp01(p - k * 0.035));
          const pt = bez(s, pk);
          ctx!.globalAlpha = (1 - k / 7) * 0.95;
          ctx!.fillStyle = k === 0 ? "#ffffff" : "#00BAF2";
          ctx!.beginPath();
          ctx!.arc(pt.x, pt.y, k === 0 ? 3.8 : 2.8 - k * 0.25, 0, Math.PI * 2);
          ctx!.fill();
        }
        ctx!.globalAlpha = 1;
      }

      // Central Pool Reactor Node
      const R = 48;
      if (funded) {
        const bt = clamp01((t - LAST_ARRIVAL) / 1.3);
        ctx!.strokeStyle = `rgba(0,229,137,${0.65 * (1 - bt)})`;
        ctx!.lineWidth = 2.5;
        ctx!.beginPath();
        ctx!.arc(CX, CY, R + 6 + ease(bt) * 70, 0, Math.PI * 2);
        ctx!.stroke();
      }
      const halo = 78 + 10 * Math.sin(t * 1.8);
      ctx!.globalAlpha = funded ? 0.95 : 0.78;
      ctx!.drawImage(funded ? glowGreen : glowBlue, CX - halo, CY - halo, halo * 2, halo * 2);
      ctx!.globalAlpha = 1;

      // Dark reactor housing
      ctx!.fillStyle = "#060F24";
      ctx!.beginPath();
      ctx!.arc(CX, CY, R, 0, Math.PI * 2);
      ctx!.fill();
      ctx!.strokeStyle = funded ? "rgba(0,229,137,0.45)" : "rgba(0,186,242,0.35)";
      ctx!.lineWidth = 1.5;
      ctx!.stroke();

      // Track ring + progress arc
      ctx!.strokeStyle = "rgba(255,255,255,0.08)";
      ctx!.lineWidth = 6;
      ctx!.beginPath();
      ctx!.arc(CX, CY, R - 9, 0, Math.PI * 2);
      ctx!.stroke();
      ctx!.strokeStyle = funded ? "#00E589" : "#00BAF2";
      ctx!.lineCap = "round";
      ctx!.beginPath();
      ctx!.arc(CX, CY, R - 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, ringP));
      ctx!.stroke();

      // 20-case slab tick
      ctx!.fillStyle = "rgba(255,184,0,0.85)";
      ctx!.beginPath();
      ctx!.arc(CX, CY + (R - 9), 2.3, 0, Math.PI * 2);
      ctx!.fill();

      // DOM refs (no React re-render per frame)
      const c = resetting ? START : count;
      if (c !== shownCount && countRef.current) {
        shownCount = c;
        countRef.current.textContent = String(c);
      }
      const f = funded ? 1 : 0;
      if (f !== shownFunded && fundedRef.current) {
        shownFunded = f;
        fundedRef.current.style.opacity = String(f);
        fundedRef.current.style.transform = f ? "translateY(0) scale(1)" : "translateY(6px) scale(0.96)";
        if (shopsRef.current) shopsRef.current.textContent = f ? "20 shops · FUNDED" : "11 shops pooling";
      }
    }

    if (reduce) {
      ringP = 1;
      draw(8.2);
      return () => ro.disconnect();
    }

    let raf = 0;
    let visible = true;
    let last = performance.now();
    let t = 0.4;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t = (t + dt) % CYCLE;
      draw(t);
      raf = requestAnimationFrame(loop);
    };
    const startLoop = () => {
      if (raf || !visible || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const stopLoop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) startLoop();
      else stopLoop();
    });
    io.observe(wrap);
    const onVis = () => (document.hidden ? stopLoop() : startLoop());
    document.addEventListener("visibilitychange", onVis);
    startLoop();
    return () => {
      stopLoop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reduce]);

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduce) return;
    const rect = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
  };
  const onLeave = () => {
    mx.set(0);
    my.set(0);
  };

  return (
    <div className="relative" style={{ perspective: 1100 }}>
      <motion.div
        ref={wrapRef}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        style={reduce ? undefined : { rotateX: rx, rotateY: ry }}
        className="gpu relative aspect-[5/4] w-full overflow-hidden rounded-[28px] border border-[#00BAF2]/25 bg-[radial-gradient(circle_at_50%_45%,#091B3F_0%,#030816_78%)] shadow-[0_30px_90px_-20px_rgba(0,186,242,0.3)]"
      >
        {/* Tactical HUD corner reticles */}
        <span aria-hidden className="pointer-events-none absolute left-3 top-3 size-4 border-l-2 border-t-2 border-[#00BAF2]/60" />
        <span aria-hidden className="pointer-events-none absolute right-3 top-3 size-4 border-r-2 border-t-2 border-[#00BAF2]/60" />
        <span aria-hidden className="pointer-events-none absolute bottom-3 left-3 size-4 border-b-2 border-l-2 border-[#00BAF2]/60" />
        <span aria-hidden className="pointer-events-none absolute bottom-3 right-3 size-4 border-b-2 border-r-2 border-[#00BAF2]/60" />

        {/* Top HUD strip */}
        <div className="pointer-events-none absolute inset-x-4 top-3.5 z-10 flex items-center justify-between text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#7ECFFF]">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 animate-pulse rounded-full bg-[#00E589]" />
            MAROL · H3-8860A2
          </span>
          <span className="rounded bg-[#00BAF2]/12 px-2 py-0.5 text-[#38D9FF]">60FPS LIVE SIM</span>
        </div>

        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />

        {/* Center Reactor Readout */}
        <div
          className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
          style={{ left: `${(CX / W) * 100}%`, top: `${(CY / H) * 100}%` }}
        >
          <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#7ECFFF]">Cola 2L</span>
          <span className="tabular font-display text-[18px] font-bold leading-none tracking-[-0.02em] text-white sm:text-[23px]">
            <span ref={countRef}>{START}</span>
            <span className="text-[#64789c]">/{TARGET}</span>
          </span>
        </div>
        <div
          className="pointer-events-none absolute flex -translate-x-1/2 flex-col items-center gap-1.5"
          style={{ left: `${(CX / W) * 100}%`, top: `${((CY + 58) / H) * 100}%` }}
        >
          <div
            ref={fundedRef}
            className="inline-flex items-center gap-1 rounded-full bg-[#00E589] px-3 py-1 text-[11px] font-bold text-[#020612] shadow-[0_8px_24px_-4px_rgba(0,229,137,0.85)] transition-[opacity,transform] duration-500 sm:text-[12px]"
            style={{ opacity: 0, transform: "translateY(6px) scale(0.96)" }}
          >
            <Check className="size-3" strokeWidth={3} aria-hidden /> 6% SLAB UNLOCKED
          </div>
        </div>
        <span className="sr-only">
          Animation: shops on a Marol street grid pulse with demand and stream their orders into one pool, which fills from 27 to 40
          cases and unlocks a 6% discount slab.
        </span>
      </motion.div>

      {/* Floating Tactical HUD Badges */}
      <div className="pointer-events-none absolute -left-2 top-10 hidden animate-float sm:block lg:-left-6">
        <div className="hud-panel flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 backdrop-blur-md">
          <span className="grid size-8 place-items-center rounded-xl bg-[#00BAF2]/15 text-[#38D9FF]">
            <TrendingUp className="size-4" aria-hidden />
          </span>
          <div className="leading-tight">
            <p className="text-[12.5px] font-semibold text-white">Cold drinks ↑ 2.3x</p>
            <p className="font-mono text-[10.5px] text-[#7ECFFF]">NEW YEAR SURGE</p>
          </div>
        </div>
      </div>
      <div
        className="pointer-events-none absolute -right-2 bottom-6 hidden animate-float sm:block lg:-right-6"
        style={{ animationDelay: "-3s" }}
      >
        <div className="hud-panel flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 backdrop-blur-md">
          <span className="grid size-8 place-items-center rounded-xl bg-[#00E589]/15 text-[#00E589]">
            <ShieldCheck className="size-4" aria-hidden />
          </span>
          <div className="leading-tight">
            <p className="text-[12.5px] font-semibold text-white">Sepolia Escrow</p>
            <p className="font-mono text-[10.5px] text-[#00E589]">
              <span ref={shopsRef}>11 shops pooling</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
