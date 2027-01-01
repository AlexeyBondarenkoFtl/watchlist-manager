<script lang="ts">
  import { untrack } from "svelte";
  import type { Movie } from "$lib/api";
  import { getPosters } from "$lib/posters";
  import { rarityLabels } from "$lib/rarityLabels";
  import RarityMark from "$lib/RarityMark.svelte";

  let {
    movie,
    flippable = false,
    flipped = false,
    turns = 0,
    active = true,
    eager = false,
  }: {
    movie: Movie;
    flippable?: boolean;
    flipped?: boolean;
    turns?: number;
    active?: boolean;
    eager?: boolean;
  } = $props();

  let stage = $state<HTMLDivElement | null>(null);
  let shownId = "";
  let tiltFrame = 0;
  let pendingTilt: { node: HTMLElement; x: number; y: number } | null = null;
  const posters = getPosters();
  const input = $derived(posters.request(movie));
  const key = $derived(input?.key);
  const view = $derived(key ? posters.views[key] : undefined);
  let nearby = $state(false);
  let previous = $state<{ id: string; generation: number; src: string } | null>(null);
  const previousSrc = $derived(
    previous && previous.id === input?.id && previous.generation === input.generation ? previous.src : null,
  );
  const poster = $derived(view ? view.src : previousSrc);

  $effect(() => {
    if (stage && active && !eager) {
      return posters.observe(stage, (visible) => (nearby = visible));
    }
    nearby = false;
  });

  $effect(() => {
    // Catalog edits replace the movie object, but do not necessarily change its URLs.
    if (key && active && (eager || nearby)) {
      const request = untrack(() => input);
      if (request) {
        return posters.watch(request, untrack(() => previousSrc));
      }
    }
  });

  $effect.pre(() => {
    if (view?.src && input) {
      previous = { id: input.id, generation: input.generation, src: view.src };
    } else if (view?.phase === "none" || view?.phase === "failed") {
      previous = null;
    }
  });

  const labels = rarityLabels;

  const angles = [18, 48, 78, 108];

  function finishAngle(pattern: number): string {
    return `${angles[pattern] ?? 18}deg`;
  }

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
                    {#key movie.id}
                      <img
                        class="card-poster is-loaded"
                        alt=""
                        referrerpolicy="no-referrer"
                        draggable="false"
                        src={poster}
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
