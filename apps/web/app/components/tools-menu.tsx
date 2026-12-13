"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

export function ToolsMenu({ tools }: { tools: { href: string; label: string }[] }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  const search = useSearchParams().toString();

  function close() {
    if (menu.current) menu.current.open = false;
  }

  // The shared header survives navigation, including query-only changes.
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname, search]);

  useEffect(() => {
    function dismissOutside(event: Event) {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) {
        menu.current.open = false;
      }
    }
    function dismissEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("focusin", dismissOutside, true);
    document.addEventListener("keydown", dismissEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("focusin", dismissOutside, true);
      document.removeEventListener("keydown", dismissEscape);
    };
  }, []);

  return <details ref={menu} className="group relative">
    <summary className="cursor-pointer rounded-md border border-neutral-700 px-3 py-2 text-sm">Tools</summary>
    <nav aria-label="Tools" className="absolute left-0 z-50 mt-2 w-64 rounded-lg border border-neutral-800 bg-neutral-950 p-2 shadow-xl sm:right-0 sm:left-auto">
      {tools.map(tool => <Link key={tool.href} href={tool.href} onNavigate={close} className="block rounded-md px-3 py-3 text-sm text-neutral-200 hover:bg-neutral-800 focus:bg-neutral-800">{tool.label}</Link>)}
    </nav>
  </details>;
}
