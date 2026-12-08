import type { ReactNode } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * TrustShield R1 — Premium Cinematic Motion & Design Primitives.
 * Uses Framer Motion with automatic prefers-reduced-motion compliance.
 */

export function CinematicReveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.35, delay: reduce ? 0 : delay, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerContainer({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : "hidden"}
      animate="visible"
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: reduce ? 0 : 0.06 } },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      variants={{
        hidden: reduce ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 },
        visible: { opacity: 1, y: 0, transition: { duration: reduce ? 0 : 0.3 } },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function PageTransition({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduce ? 0 : 0.2 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function CyberPanel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border border-cyan-500/20 bg-[#0B1120]/85 p-6 shadow-[0_0_32px_-14px_rgba(6,182,212,0.28)] backdrop-blur-sm transition-colors duration-300 hover:border-cyan-400/40 motion-reduce:transition-none",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PulseStatusDot({
  active = true,
  label,
}: {
  active?: boolean;
  label?: string;
}) {
  return (
    <span className="font-mono-tech inline-flex items-center gap-2 text-xs font-medium text-cyan-300">
      <span className="relative flex h-2 w-2">
        {active ? (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75 motion-reduce:animate-none" />
        ) : null}
        <span
          className={cn(
            "relative inline-flex h-2 w-2 rounded-full",
            active ? "bg-cyan-400" : "bg-slate-500",
          )}
        />
      </span>
      {label}
    </span>
  );
}

/** Animates only a supplied, real count; it does not imply additional progress. */
export function AnimatedValue({ value }: { value: number }) {
  const reduce = useReducedMotion();
  const motionValue = useMotionValue(reduce ? value : 0);
  const formatted = useTransform(motionValue, (current) => Math.round(current).toLocaleString());
  const [text, setText] = useState(reduce ? value.toLocaleString() : "0");

  useEffect(() => {
    const unsubscribe = formatted.on("change", setText);
    if (reduce) {
      motionValue.set(value);
      setText(value.toLocaleString());
      return unsubscribe;
    }
    const control = animate(motionValue, value, { duration: 0.75, ease: "easeOut" });
    return () => { unsubscribe(); control.stop(); };
  }, [formatted, motionValue, reduce, value]);

  return <span aria-label={value.toLocaleString()}>{text}</span>;
}
