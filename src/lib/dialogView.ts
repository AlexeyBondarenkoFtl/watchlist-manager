export function fitDialogView(node: HTMLElement | null): void {
  const view = window.visualViewport;
  if (node && view) {
    node.style.setProperty("--dialog-view", `${view.height}px`);
  }
}

export function clearDialogView(node: HTMLElement | null): void {
  node?.style.removeProperty("--dialog-view");
}

export function watchDialogView(fit: () => void): () => void {
  const viewport = window.visualViewport;
  viewport?.addEventListener("resize", fit);
  viewport?.addEventListener("scroll", fit);
  window.addEventListener("resize", fit);
  return () => {
    viewport?.removeEventListener("resize", fit);
    viewport?.removeEventListener("scroll", fit);
    window.removeEventListener("resize", fit);
  };
}
