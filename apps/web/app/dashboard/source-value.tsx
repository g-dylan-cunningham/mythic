"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { formatSnapshotTime, type OrderSource } from "@/lib/printavo/operations-orders";
import styles from "./operations-desk.module.css";

type Position = { left: number; top: number; above: boolean; maxHeight: number; width: number };

/** Mouse, keyboard, and touch source notes, outside the table's clipping context. */
export function SourceValue({ children, source, label, className }: {
  children: ReactNode; source: OrderSource; label: string; className?: string;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pinned = useRef(false);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<Position>({ left: 12, top: 12, above: false, maxHeight: 320, width: 360 });

  function show() {
    clearTimeout(timer.current);
    const bounds = trigger.current?.getBoundingClientRect();
    if (!bounds) return;
    const width = Math.min(360, window.innerWidth - 24);
    const below = window.innerHeight - bounds.bottom - 20;
    const above = bounds.top - 20;
    const useAbove = below < 240 && above > below;
    setPosition({ left: Math.max(12, Math.min(bounds.left + bounds.width / 2 - width / 2, window.innerWidth - width - 12)), top: useAbove ? bounds.top - 8 : bounds.bottom + 8, above: useAbove, maxHeight: Math.max(100, useAbove ? above : below), width });
    setOpen(true);
  }
  function leave() { if (!pinned.current) timer.current = setTimeout(() => setOpen(false), 160); }
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return;
    function hide() { pinned.current = false; clearTimeout(timer.current); setOpen(false); }
    function keydown(event: KeyboardEvent) { if (event.key === "Escape") { event.preventDefault(); hide(); } }
    function outside(event: PointerEvent) { if (event.target instanceof Node && !trigger.current?.contains(event.target) && !tooltip.current?.contains(event.target)) hide(); }
    function scroll(event: Event) { if (!(event.target instanceof Node) || !tooltip.current?.contains(event.target)) hide(); }
    window.addEventListener("keydown", keydown);
    window.addEventListener("resize", hide);
    window.addEventListener("scroll", scroll, true);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("resize", hide);
      window.removeEventListener("scroll", scroll, true);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open]);

  return <>
    <button type="button" ref={trigger} className={`${styles.sourceValue} ${className ?? ""}`} aria-label={label} aria-describedby={open ? id : undefined}
      onMouseEnter={show} onMouseLeave={leave} onFocus={show}
      onBlur={() => { pinned.current = false; clearTimeout(timer.current); setOpen(false); }}
      onClick={() => { if (pinned.current) { pinned.current = false; setOpen(false); } else { pinned.current = true; show(); } }}>{children}</button>
    {open ? createPortal(<div ref={tooltip} id={id} role="tooltip" className={styles.sourceTooltip}
      style={{ left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight, transform: position.above ? "translateY(-100%)" : undefined }}
      onMouseEnter={() => clearTimeout(timer.current)} onMouseLeave={leave}>
      <p className={styles.sourceHeading}>{source.heading}</p><ul>{source.lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
      <p className={styles.sourceSaved}>{source.checkedAt?<>Last checked · {formatSnapshotTime(source.checkedAt)}<br/></>:null}Snapshot saved · {formatSnapshotTime(source.savedAt)}</p>
    </div>, document.body) : null}
  </>;
}
