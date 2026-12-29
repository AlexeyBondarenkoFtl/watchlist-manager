import type { TransitionConfig } from "svelte/transition";

export function motion(ms: number): number {
  if (typeof window === "undefined") {
    return 0;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms;
}

// Width, not a transform, so the next button is pushed for the whole move.
export function arrive(node: Element): TransitionConfig {
  const duration = motion(280);
  const width = node instanceof HTMLElement ? node.offsetWidth : 0;
  return {
    duration,
    css: (t) =>
      `width:${t * width}px;min-width:0;opacity:${t};overflow:hidden;transform:translateX(${(1 - t) * -8}px);`,
  };
}

export function depart(node: Element): TransitionConfig {
  const duration = motion(220);
  const width = node instanceof HTMLElement ? node.offsetWidth : 0;
  return {
    duration,
    css: (t) => `width:${t * width}px;min-width:0;opacity:${t};overflow:hidden;`,
  };
}
