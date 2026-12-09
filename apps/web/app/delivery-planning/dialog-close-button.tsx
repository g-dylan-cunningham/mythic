"use client";

import type { ReactNode } from "react";

export function DialogCloseButton({ children, className, label }: { children: ReactNode; className: string; label?: string }) {
  return <button type="button" className={className} aria-label={label} onClick={(event) => event.currentTarget.closest("dialog")?.close()}>{children}</button>;
}
