"use client";
import { useEffect, useRef } from "react";

// Layer a fine mesh over a diffuse trail. The two edges twist at different rates.
export function Waves() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0,
      last = -100,
      width = 0,
      height = 0;
    const draw = (time: number) => {
      const t = motion.matches ? 0 : time / 3900;
      ctx.clearRect(0, 0, width, height);
      const small = width < 720;
      for (const side of [0, 1]) {
        ctx.save();
        if (side) {
          ctx.translate(width, 0);
          ctx.scale(-1, 1);
        }
        const span = width * (small ? 0.48 : 0.55);
        const grad = ctx.createLinearGradient(0, 0, span, 0);
        grad.addColorStop(0, side ? "#47fbc6" : "#27ccd7");
        grad.addColorStop(0.28, side ? "#20ddc1" : "#58ffcb");
        grad.addColorStop(0.65, "#169aaa88");
        grad.addColorStop(1, "#158cb000");
        ctx.strokeStyle = grad;
        for (let i = 0; i < 76; i++) {
          const p = i / 75;
          const shift = 26 * Math.sin(t + side * 3 + p * 2);
          const start = (side ? 205 : 250) + (side ? 205 : 166) * p + shift;
          const end = 590 + p * 110;
          ctx.beginPath();
          ctx.moveTo(-2, start);
          ctx.bezierCurveTo(
            span * 0.39,
            (side ? 360 : 405) - 295 * p + shift,
            span * 0.38,
            end + 85 * p + shift,
            span,
            end,
          );
          ctx.lineWidth = 0.8;
          ctx.globalAlpha =
            0.11 + 0.43 * Math.pow(Math.abs(Math.cos(p * 3.14)), 6);
          ctx.stroke();
          if (i % 4 === 0) {
            ctx.lineWidth = 26;
            ctx.globalAlpha = 0.037;
            ctx.stroke();
          }
        }
        ctx.restore();
      }
      for (let i = 1; i < 220; i++) {
        const x = ((i * 337.7) % 997) / 997;
        if (Math.abs(x - 0.5) < 0.21) continue;
        ctx.fillStyle = i % 4 === 0 ? "#90ffed" : "#2bcab5";
        ctx.globalAlpha = 0.32 + 0.27 * Math.sin(i * 25 + t * 2);
        ctx.beginPath();
        ctx.arc(
          x * width,
          ((i * 173.76) % 630) + 9 * Math.sin(i + t),
          i % 11 === 0 ? 1.6 : 0.85,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    };
    function animate(now: number) {
      if (now - last >= 45) {
        draw(now);
        last = now;
      }
      frame = requestAnimationFrame(animate);
    }
    function resize() {
      cancelAnimationFrame(frame);
      const dpr = Math.min(window.devicePixelRatio, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.scale(dpr, dpr);
      draw(0);
      if (!motion.matches && !document.hidden && visible)
        frame = requestAnimationFrame(animate);
    }
    let visible = true;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      resize();
    });
    observer.observe(canvas);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", resize);
    motion.addEventListener("change", resize);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", resize);
      motion.removeEventListener("change", resize);
    };
  }, []);
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 h-[740px] overflow-hidden opacity-55 dark:opacity-100"
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_78%,#00d3af22,transparent_58%)]" />
      <canvas ref={ref} className="h-full w-full max-sm:opacity-50" />
    </div>
  );
}
