import { useEffect, useRef } from "react";

/** Single-key shortcuts. Ignored while typing, in a menu or dialog, or with a modifier held. */
export function useShortcuts(keys: Record<string, (() => void) | undefined>) {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (target.closest?.("input, textarea, select, [contenteditable], [role=combobox], [role=listbox], [role=dialog]")) return;
      if (document.querySelector("[role=dialog]")) return;
      // Enter keeps its normal meaning on links and buttons.
      if (e.key === "Enter" && target.closest?.("a, button")) return;
      const action = latest.current[e.key];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
