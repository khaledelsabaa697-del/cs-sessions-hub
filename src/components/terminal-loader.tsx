"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

export type TerminalLoaderProps = {
  lines?: string[];
  typingSpeed?: number;
  lineDelay?: number;
  loopDelay?: number;
  accentColor?: string;
  delay?: number;
  minDuration?: number;
  fadeDuration?: number;
  loading?: boolean;
  className?: string;
  label?: string;
};

const DEFAULT_LINES = [
  "> initializing...",
  "> loading assets...",
  "> compiling content...",
];

export function TerminalLoader({
  lines: linesProp,
  typingSpeed = 45,
  lineDelay = 220,
  loopDelay = 1400,
  accentColor,
  delay = 300,
  minDuration = 500,
  fadeDuration = 300,
  loading = true,
  className,
  label = "Loading",
}: TerminalLoaderProps) {
  const reduced = useReducedMotion();
  const lines = linesProp && linesProp.length > 0 ? linesProp : DEFAULT_LINES;
  const accent = accentColor ?? "#39ff14";

  const [shown, setShown] = useState(false);
  const [exiting, setExiting] = useState(false);
  const shownAt = useRef<number | null>(null);

  const [completed, setCompleted] = useState<string[]>([]);
  const [current, setCurrent] = useState("");

  useEffect(() => {
    if (!loading) {
      if (shown && shownAt.current !== null) {
        const elapsed = Date.now() - shownAt.current;
        const remaining = Math.max(0, minDuration - elapsed);
        const t = window.setTimeout(() => setExiting(true), remaining);
        return () => window.clearTimeout(t);
      }
      setShown(false);
      setExiting(false);
      return;
    }
    setExiting(false);
    const t = window.setTimeout(() => {
      setShown(true);
      shownAt.current = Date.now();
    }, delay);
    return () => window.clearTimeout(t);
  }, [loading, delay, minDuration, shown]);

  useEffect(() => {
    if (!shown) return;

    if (reduced) {
      setCompleted(lines);
      setCurrent("");
      return;
    }

    let cancelled = false;
    let timer: number | undefined;

    setCompleted([]);
    setCurrent("");

    const typeLine = (index: number) => {
      if (cancelled) return;
      if (index >= lines.length) {
        timer = window.setTimeout(() => {
          if (cancelled) return;
          setCompleted([]);
          setCurrent("");
          typeLine(0);
        }, loopDelay);
        return;
      }
      const line = lines[index];
      let charIndex = 0;
      const step = () => {
        if (cancelled) return;
        if (charIndex < line.length) {
          charIndex += 1;
          setCurrent(line.slice(0, charIndex));
          timer = window.setTimeout(step, typingSpeed);
        } else {
          setCompleted((prev) => [...prev, line]);
          setCurrent("");
          timer = window.setTimeout(() => typeLine(index + 1), lineDelay);
        }
      };
      timer = window.setTimeout(step, typingSpeed);
    };

    typeLine(0);

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [shown, lines, typingSpeed, lineDelay, loopDelay, reduced]);

  if (!shown) return null;

  const cursor = (
    <span
      aria-hidden="true"
      className="ml-0.5 inline-block h-[1.05em] w-[0.55em] align-middle"
      style={{
        backgroundColor: accent,
        animation: reduced ? "none" : "terminal-blink 1s step-end infinite",
      }}
    />
  );

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={cn("terminal-loader w-full", className)}
      style={{
        opacity: exiting ? 0 : 1,
        transform: exiting ? "translateY(-4px)" : "translateY(0)",
        transition: `opacity ${fadeDuration}ms ease, transform ${fadeDuration}ms ease`,
      }}
    >
      <style>{`
        @keyframes terminal-blink {
          0%, 49% { opacity: 1; }
          50%, 100% { opacity: 0; }
        }
      `}</style>
      <div
        className="w-full rounded-lg border bg-[#0a0f1a] p-4 font-mono text-[13px] leading-relaxed text-slate-200 shadow-lg sm:p-5 sm:text-sm"
        style={{ borderColor: `${accent}55` }}
      >
        <div className="flex flex-col gap-0.5">
          {completed.map((line, i) => {
            const isLastCompleted =
              !current && completed.length === lines.length && i === completed.length - 1;
            return (
              <div key={`${i}-${line}`} className="whitespace-pre-wrap break-words">
                <span style={{ color: accent }}>{line.slice(0, 2)}</span>
                <span>{line.slice(2)}</span>
                {isLastCompleted ? cursor : null}
              </div>
            );
          })}
          {current ? (
            <div className="whitespace-pre-wrap break-words">
              <span style={{ color: accent }}>{current.startsWith("> ") ? "> " : ""}</span>
              <span>{current.startsWith("> ") ? current.slice(2) : current}</span>
              {cursor}
            </div>
          ) : null}
          {!current && completed.length < lines.length ? (
            <div className="whitespace-pre-wrap break-words">
              <span style={{ color: accent }}>&gt; </span>
              {cursor}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default TerminalLoader;
