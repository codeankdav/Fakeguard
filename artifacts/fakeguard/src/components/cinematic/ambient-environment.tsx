import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

/** Persistent, content-independent atmosphere for the private workspace. */
export function AmbientEnvironment() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !context) return;
    const host = canvas.parentElement;
    if (!host) return;
    const scrollContainer = host.querySelector<HTMLElement>(".workspace-scroll");
    let width = 0;
    let height = 0;
    let frame = 0;
    let visible = true;
    let lastFrame = 0;
    let elapsed = 0;
    let scrollY = scrollContainer?.scrollTop ?? window.scrollY;
    const columns = 13;
    const rows = 8;
    const pointer = { x: -1000, y: -1000 };

    // Stable grid points follow the same signal curve. No random walks or
    // per-frame particle allocation keeps the shared canvas inexpensive.
    const pointAt = (column: number, row: number, time: number) => {
      const baseX = (column / (columns - 1)) * width;
      const baseY = (row / (rows - 1)) * height;
      const phase = column * 0.42 + row * 0.68 + time * 0.00012 + scrollY * 0.00035;
      return {
        x: baseX + Math.sin(phase * 0.7) * 8,
        y: baseY + Math.sin(phase) * 13 + Math.sin(phase * 0.46) * 6,
      };
    };

    const resize = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.25);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw(performance.now());
    };
    const draw = (time: number) => {
      if (!reduced && time - lastFrame < 33) {
        frame = requestAnimationFrame(draw);
        return;
      }
      lastFrame = time;
      context.clearRect(0, 0, width, height);
      elapsed = time;
      const sample = (column: number, row: number) => pointAt(column, row, reduced ? 0 : elapsed);
      // A calm particle field follows broad, deterministic aurora currents.
      for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
        const point = sample(column, row);
        const distance = Math.hypot(point.x - pointer.x, point.y - pointer.y);
        const pointerGlow = Math.max(0, 1 - distance / 220);
        const phase = column * 0.8 + row * 1.2 + elapsed * .0001 + scrollY * .0002;
        const alpha = .18 + Math.sin(phase) * .06 + pointerGlow * .26;
        context.beginPath();
        context.arc(point.x, point.y, 1 + pointerGlow * .8, 0, Math.PI * 2);
        context.fillStyle = `rgba(${(column + row) % 6 === 0 ? "167,157,238" : (column + row) % 4 === 0 ? "94,202,158" : "91,197,211"},${alpha})`;
        context.fill();
      }
      if (!reduced && visible && document.visibilityState === "visible") frame = requestAnimationFrame(draw);
    };
    const onPointer = (event: PointerEvent) => {
      pointer.x = event.clientX; pointer.y = event.clientY;
      host.style.setProperty("--ambient-pointer-x", `${event.clientX}px`);
      host.style.setProperty("--ambient-pointer-y", `${event.clientY}px`);
    };
    const onScroll = () => { scrollY = scrollContainer?.scrollTop ?? window.scrollY; host.style.setProperty("--ambient-scroll", `${scrollY * -.035}px`); if (reduced) draw(performance.now()); };
    const onVisibilityChange = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      if (document.visibilityState === "visible") resize();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (visible && !reduced) { frame = 0; draw(performance.now()); }
    });
    observer.observe(host);
    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("pointermove", onPointer, { passive: true });
    (scrollContainer ?? window).addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    resize();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      (scrollContainer ?? window).removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [reduced]);

  return <div className="ambient-environment" aria-hidden="true">
    <svg className="ambient-emblem" viewBox="0 0 280 320" fill="none" focusable="false">
      <defs><linearGradient id="ambient-mark-tone" x1="20" y1="20" x2="260" y2="300"><stop stopColor="#67e8f9"/><stop offset=".55" stopColor="#8ddcf0"/><stop offset="1" stopColor="#a78bfa"/></linearGradient></defs>
      <path d="M140 12 260 57v94c0 77-48 130-120 169C68 281 20 228 20 151V57l120-45Z" />
      <path d="M140 54v82m-39-41h78m-39 37c-29 0-52 23-52 52v37m104-89c-29 0-52 23-52 52v37m-52 0h104" />
      <circle cx="140" cy="136" r="38" />
    </svg>
    <canvas ref={canvasRef} />
  </div>;
}
