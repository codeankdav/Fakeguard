import { useState, type PointerEvent } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";

/** Decorative signal instrument. Its labels describe interface layers, never report findings. */
export function IntelligenceCore({ focused = false, active = false, compact = false }: { focused?: boolean; active?: boolean; compact?: boolean }) {
  const reduce = useReducedMotion();
  const [point, setPoint] = useState({ x: 50, y: 50 });
  const x = useSpring(useMotionValue(0), { stiffness: 80, damping: 20 });
  const y = useSpring(useMotionValue(0), { stiffness: 80, damping: 20 });
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    setPoint({ x: px * 100, y: py * 100 });
    x.set((px - 0.5) * 9);
    y.set((py - 0.5) * -9);
  };
  const reset = () => { x.set(0); y.set(0); setPoint({ x: 50, y: 50 }); };
  return <div onPointerMove={onPointerMove} onPointerLeave={reset} className={`intelligence-core ${compact ? "intelligence-core-compact" : ""} ${focused ? "is-focused" : ""} ${active ? "is-active" : ""}`} aria-hidden="true" style={{ "--light-x": `${point.x}%`, "--light-y": `${point.y}%` } as React.CSSProperties}>
    <div className="core-coordinate core-coordinate-top">SIGNAL CHAMBER <span>01 / 04</span></div>
    <div className="core-grid" />
    <motion.div className="core-tilt" style={reduce ? undefined : { rotateX: y, rotateY: x }}>
      <div className="core-halo" />
      <div className="core-ring core-ring-a" />
      <div className="core-ring core-ring-b" />
      <div className="core-ring core-ring-c" />
      <svg className="core-mark" viewBox="0 0 280 280" fill="none">
        <defs><linearGradient id="core-stroke" x1="45" y1="30" x2="238" y2="250"><stop stopColor="#a5f3fc"/><stop offset=".56" stopColor="#22d3ee"/><stop offset="1" stopColor="#a78bfa"/></linearGradient><radialGradient id="core-fill"><stop stopColor="#17617a" stopOpacity=".46"/><stop offset="1" stopColor="#111529" stopOpacity=".18"/></radialGradient></defs>
        <path d="M140 24 223 56v69c0 60-35 105-83 139-48-34-83-79-83-139V56l83-32Z" fill="url(#core-fill)" stroke="url(#core-stroke)" strokeWidth="1.5"/>
        <path d="M140 49v77m-38-38h76" stroke="#a5f3fc" strokeOpacity=".45"/>
        <circle cx="140" cy="125" r="38" stroke="#a5f3fc" strokeOpacity=".5"/>
        <circle cx="140" cy="125" r="5" fill="#d9fbff"/><path d="M102 183c20 0 24 27 43 27 18 0 25-47 47-47" stroke="#c4b5fd" strokeWidth="1.5" strokeLinecap="round"/>
      </svg>
      <span className="core-node core-node-one"><i/>SOURCE</span><span className="core-node core-node-two"><i/>SIGNAL</span><span className="core-node core-node-three"><i/>CONTEXT</span>
      {!reduce && <div className="core-scan" />}
    </motion.div>
    <div className="core-coordinate core-coordinate-bottom"><span>{active ? "REQUEST IN MOTION" : focused ? "INPUT CHANNEL OPEN" : "AWAITING SOURCE MATERIAL"}</span><span className="core-state"><i/>{active ? "PROCESSING" : "IDLE"}</span></div>
  </div>;
}
