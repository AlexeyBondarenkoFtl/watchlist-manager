// The fixed box sits on `to` and is translated back onto `from`, so clearing
// the transform carries the card to the slot without animating width.
export function shift(from: DOMRect, to: DOMRect): string {
  const sx = to.width === 0 ? 1 : from.width / to.width;
  const sy = to.height === 0 ? 1 : from.height / to.height;
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  return `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
}

export function faceBox(node: HTMLElement, back: boolean): DOMRect {
  const selector = back ? ".card-back" : ".card:not(.card-back)";
  const card = node.querySelector(selector);
  if (card instanceof HTMLElement) {
    return card.getBoundingClientRect();
  }
  return node.getBoundingClientRect();
}

export function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function paint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

export function flightEnd(node: HTMLElement | null): Promise<void> {
  if (!node) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const stop = () => {
      if (done) {
        return;
      }
      done = true;
      node.removeEventListener("transitionend", onEnd);
      window.clearTimeout(timer);
      resolve();
    };
    const onEnd = (event: TransitionEvent) => {
      if (event.target !== node) {
        return;
      }
      if (event.propertyName === "transform" || event.propertyName === "opacity") {
        stop();
      }
    };
    node.addEventListener("transitionend", onEnd);
    const timer = window.setTimeout(stop, 700);
  });
}

// The grid card is only the front. Turn the flying card home before it is swapped away.
export function flipEnd(flight: HTMLElement | null): Promise<void> {
  const node = flight?.querySelector(".card-flip");
  if (!(node instanceof HTMLElement)) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const stop = () => {
      if (done) {
        return;
      }
      done = true;
      node.removeEventListener("transitionend", onEnd);
      window.clearTimeout(timer);
      resolve();
    };
    const onEnd = (event: TransitionEvent) => {
      if (event.target !== node || event.propertyName !== "--flip-turn") {
        return;
      }
      stop();
    };
    node.addEventListener("transitionend", onEnd);
    const timer = window.setTimeout(stop, 800);
  });
}
