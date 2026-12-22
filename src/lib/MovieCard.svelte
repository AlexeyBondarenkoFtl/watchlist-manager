<script lang="ts">
  import type { Movie, Rarity } from "$lib/api";
  import RarityMark from "$lib/RarityMark.svelte";

  let {
    movie,
    flippable = false,
    flipped = false,
    turns = 0,
  }: {
    movie: Movie;
    flippable?: boolean;
    flipped?: boolean;
    turns?: number;
  } = $props();

  let stage = $state<HTMLDivElement | null>(null);
  let shownId = "";
  const poster = $derived(movie.posterUrl && /^https?:\/\//i.test(movie.posterUrl) ? movie.posterUrl : null);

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

  // The angle is written on the stage so the tilt and the foil share it without rerendering the card.
  // The rect is the stage, not the card: the card's box moves as it turns.
  function tilt(event: PointerEvent) {
    const stage = stageOf(event);
    if (stage === null || !canTilt()) {
      return;
    }
    const rect = stage.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return;
    }
    const x = Math.min(1, Math.max(-1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    const y = Math.min(1, Math.max(-1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
    stage.classList.add("is-lifted");
    stage.style.setProperty("--tilt-x", x.toFixed(3));
    stage.style.setProperty("--tilt-y", y.toFixed(3));
  }

  function rest(event: PointerEvent) {
    const stage = stageOf(event);
    if (stage === null) {
      return;
    }
    stage.classList.remove("is-lifted", "is-pressed");
    stage.style.setProperty("--tilt-x", "0");
    stage.style.setProperty("--tilt-y", "0");
  }

  function press(event: PointerEvent) {
    stageOf(event)?.classList.add("is-pressed");
  }

  function release(event: PointerEvent) {
    stageOf(event)?.classList.remove("is-pressed");
  }

  function stageOf(event: PointerEvent): HTMLElement | null {
    const card = event.currentTarget;
    if (!(card instanceof HTMLElement)) {
      return null;
    }
    const parent = card.closest(".card-stage");
    return parent instanceof HTMLElement ? parent : null;
  }

  function canTilt(): boolean {
    return (
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function level(): void {
    const node = stage;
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
</script>

<div class="card-stage" bind:this={stage} style:--finish-angle={finishAngle(movie.pattern)}>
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
                        src={poster}
                        alt=""
                        loading="lazy"
                        referrerpolicy="no-referrer"
                        draggable="false"
                        onload={(event) => event.currentTarget.classList.add("is-loaded")}
                        onerror={(event) => event.currentTarget.classList.remove("is-loaded")}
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
