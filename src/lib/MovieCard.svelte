<script lang="ts">
  import type { Movie, Rarity } from "$lib/api";
  import RarityMark from "$lib/RarityMark.svelte";

  export type PosterReport = {
    phase: "none" | "loading" | "shown" | "failed";
    source: "fanart" | "kinopoisk" | null;
    fanart: "off" | "missing" | "pending" | "shown" | "failed";
  };

  let {
    movie,
    flippable = false,
    flipped = false,
    turns = 0,
    alternativePosters = false,
    eager = false,
    onposter,
  }: {
    movie: Movie;
    flippable?: boolean;
    flipped?: boolean;
    turns?: number;
    alternativePosters?: boolean;
    eager?: boolean;
    onposter?: (report: PosterReport) => void;
  } = $props();

  let stage = $state<HTMLDivElement | null>(null);
  let shownId = "";
  let tiltFrame = 0;
  let pendingTilt: { node: HTMLElement; x: number; y: number } | null = null;
  let failedAlternative = $state(false);
  let loadedSrc = $state<string | null>(null);
  let failedSrc = $state<string | null>(null);
  const alternativePoster = $derived.by(() => {
    if (
      alternativePosters &&
      movie.alternativePosterUrl &&
      /^https?:\/\//i.test(movie.alternativePosterUrl)
    ) {
      return movie.alternativePosterUrl;
    }
    return null;
  });
  const kinopoiskPoster = $derived(
    movie.posterUrl && /^https?:\/\//i.test(movie.posterUrl) ? movie.posterUrl : null,
  );
  const poster = $derived.by(() => {
    if (alternativePoster && !failedAlternative) {
      return alternativePoster;
    }
    return kinopoiskPoster;
  });

  const labels: Record<Rarity, string> = {
    common: "Обычная",
    uncommon: "Необычная",
    rare: "Редкая",
    holo_rare: "Голо",
    ultra_rare: "Ультра",
    secret_rare: "Секрет",
  };

  const angles = [18, 48, 78, 108];

  function finishAngle(pattern: number): string {
    return `${angles[pattern] ?? 18}deg`;
  }

  // A cached poster is already complete on mount. Waiting for load leaves one frame of the empty face.
  function revealPoster(node: HTMLImageElement): void {
    if (node.complete && node.naturalWidth > 0) {
      node.classList.add("is-loaded");
      loadedSrc = node.getAttribute("src");
    }
  }

  function posterShown(event: Event): void {
    const node = event.currentTarget;
    if (node instanceof HTMLImageElement) {
      node.classList.add("is-loaded");
      loadedSrc = node.getAttribute("src");
    }
  }

  // Svelte rewrites every dynamic attribute of this img together. Putting src
  // there reloads the file when loading flips, and Fanart then drops the burst.
  function bindPoster(node: HTMLImageElement, src: string) {
    node.setAttribute("src", src);
    return {
      update(next: string) {
        if (node.getAttribute("src") !== next) {
          node.setAttribute("src", next);
        }
      },
    };
  }

  function posterFailed(event: Event): void {
    const node = event.currentTarget;
    if (node instanceof HTMLImageElement) {
      node.classList.remove("is-loaded");
      failedSrc = node.getAttribute("src");
    }
    if (alternativePoster && poster === alternativePoster && kinopoiskPoster && kinopoiskPoster !== alternativePoster) {
      failedAlternative = true;
    }
  }

  const posterReport = $derived.by((): PosterReport => {
    const fanart = !alternativePosters
      ? "off"
      : failedAlternative
        ? "failed"
        : alternativePoster
          ? poster === alternativePoster && loadedSrc === alternativePoster
            ? "shown"
            : "pending"
          : "missing";
    if (!poster) {
      return {
        phase: alternativePoster && failedSrc === alternativePoster ? "failed" : "none",
        source: alternativePoster && failedSrc === alternativePoster ? "fanart" : null,
        fanart: alternativePoster && failedSrc === alternativePoster ? "failed" : fanart,
      };
    }
    const source = poster === alternativePoster ? "fanart" : "kinopoisk";
    if (failedSrc === poster) {
      return { phase: "failed", source, fanart: source === "fanart" ? "failed" : fanart };
    }
    if (loadedSrc === poster) {
      return { phase: "shown", source, fanart: source === "fanart" ? "shown" : fanart };
    }
    return { phase: "loading", source, fanart };
  });

  // The angle is written on the stage so the tilt and the foil share it without rerendering the card.
  // The rect is the stage, not the card: the card's box moves as it turns.
  function tilt(event: PointerEvent) {
    const node = stageOf(event);
    if (node === null || !canTilt(event)) {
      return;
    }
    // Touch tilt starts on press, so a scroll across the grid does not turn every card.
    if (event.pointerType !== "mouse" && !node.classList.contains("is-pressed")) {
      return;
    }
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return;
    }
    const x = Math.min(1, Math.max(-1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    const y = Math.min(1, Math.max(-1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
    pendingTilt = { node, x, y };
    if (tiltFrame !== 0) {
      return;
    }
    tiltFrame = requestAnimationFrame(flushTilt);
  }

  function flushTilt() {
    tiltFrame = 0;
    const next = pendingTilt;
    pendingTilt = null;
    if (next === null) {
      return;
    }
    next.node.classList.add("is-lifted");
    next.node.style.setProperty("--tilt-x", next.x.toFixed(3));
    next.node.style.setProperty("--tilt-y", next.y.toFixed(3));
  }

  function rest(event: PointerEvent) {
    const node = stageOf(event);
    if (node === null) {
      return;
    }
    cancelTilt();
    node.classList.remove("is-lifted", "is-pressed");
    node.style.setProperty("--tilt-x", "0");
    node.style.setProperty("--tilt-y", "0");
  }

  function press(event: PointerEvent) {
    const node = stageOf(event);
    if (node === null) {
      return;
    }
    node.classList.add("is-pressed");
    if (event.pointerType !== "mouse") {
      tilt(event);
    }
  }

  function release(event: PointerEvent) {
    const node = stageOf(event);
    node?.classList.remove("is-pressed");
    if (event.pointerType !== "mouse") {
      rest(event);
    }
  }

  function stageOf(event: PointerEvent): HTMLElement | null {
    const card = event.currentTarget;
    if (!(card instanceof HTMLElement)) {
      return null;
    }
    const parent = card.closest(".card-stage");
    return parent instanceof HTMLElement ? parent : null;
  }

  function canTilt(event: PointerEvent): boolean {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return false;
    }
    if (event.pointerType === "touch" || event.pointerType === "pen") {
      return true;
    }
    return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  }

  function cancelTilt(): void {
    if (tiltFrame !== 0) {
      cancelAnimationFrame(tiltFrame);
      tiltFrame = 0;
    }
    pendingTilt = null;
  }

  function level(): void {
    const node = stage;
    cancelTilt();
    if (!node) {
      return;
    }
    node.classList.remove("is-lifted", "is-pressed");
    node.style.setProperty("--tilt-x", "0");
    node.style.setProperty("--tilt-y", "0");
  }

  // A new film reuses this node, so the previous angle would otherwise stay.
  $effect(() => {
    const id = movie.id;
    const node = stage;
    if (!node || id === "") {
      shownId = "";
      return;
    }
    if (id === shownId) {
      return;
    }
    shownId = id;
    level();
  });

  // A flip starts from a flat card. The tilt lives on the stage, not on the turning face.
  $effect(() => {
    flipped;
    level();
  });

  $effect(() => {
    return () => cancelTilt();
  });

  $effect(() => {
    movie.id;
    alternativePoster;
    alternativePosters;
    failedAlternative = false;
  });

  $effect(() => {
    onposter?.(posterReport);
  });
</script>

<div
  class="card-stage"
  bind:this={stage}
  data-rarity={movie.rarity ?? "plain"}
  style:--finish-angle={finishAngle(movie.pattern)}
  style:--flip-turn={turns}
>
  <div class="card-fit">
    <div class="card-view">
      <div class="card-shadow" aria-hidden="true"></div>
      <div class="card-tilt">
        <div class="card-flip" class:is-flipped={flippable && flipped} style:--flip-turn={turns}>
          <div class="card-face" inert={flippable && flipped ? true : undefined}>
            <article
              class="card"
              data-rarity={movie.rarity ?? "plain"}
              data-pattern={movie.pattern}
              onpointerdown={press}
              onpointerup={release}
              onpointermove={tilt}
              onpointerleave={rest}
              onpointercancel={rest}
            >
              <div class="card-texture" aria-hidden="true"></div>
              <div class="card-foil" aria-hidden="true"></div>
              <div class="card-glare" aria-hidden="true"></div>
              <div class="card-frame">
                <header class="card-head">
                  <p class="card-year">{movie.year ?? "Год не указан"}</p>
                  {#if movie.rarity !== null}
                    <p class="card-rarity">
                      <RarityMark rarity={movie.rarity} />
                      <span class="card-rarity-label">{labels[movie.rarity]}</span>
                    </p>
                  {/if}
                </header>
                <div class="card-art">
                  {#if poster}
                    {#key `${movie.id}:${poster}`}
                      <img
                        class="card-poster"
                        alt=""
                        loading={eager ? "eager" : "lazy"}
                        fetchpriority={eager ? "low" : "auto"}
                        referrerpolicy="no-referrer"
                        draggable="false"
                        use:bindPoster={poster}
                        use:revealPoster
                        onload={posterShown}
                        onerror={posterFailed}
                      />
                    {/key}
                  {/if}
                  <h3 title={movie.title}>{movie.title}</h3>
                </div>
              </div>
            </article>
          </div>
          {#if flippable}
            <div
              class="card-face card-face-back"
              inert={!flipped ? true : undefined}
              aria-hidden={flipped ? undefined : true}
            >
              <article
                class="card card-back"
                aria-label="Оборот"
                data-rarity={movie.rarity ?? "plain"}
                data-pattern={movie.pattern}
                onpointerdown={press}
                onpointerup={release}
                onpointermove={tilt}
                onpointerleave={rest}
                onpointercancel={rest}
              >
                <div class="card-texture" aria-hidden="true"></div>
                <div class="card-foil" aria-hidden="true"></div>
                <div class="card-glare" aria-hidden="true"></div>
                <div class="card-frame">
                  {#if movie.rarity !== null}
                    <div class="card-back-mark">
                      <RarityMark rarity={movie.rarity} />
                    </div>
                  {/if}
                </div>
              </article>
            </div>
          {/if}
        </div>
      </div>
    </div>
  </div>
</div>
