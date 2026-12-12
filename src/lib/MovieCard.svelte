<script lang="ts">
  import type { Movie, Rarity } from "$lib/api";
  import Tags from "$lib/Tags.svelte";

  let {
    movie,
    compact = false,
  }: {
    movie: Movie;
    compact?: boolean;
  } = $props();

  let stage = $state<HTMLDivElement | null>(null);
  let shownId = "";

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
    const parent = card.parentElement;
    return parent instanceof HTMLElement ? parent : null;
  }

  function canTilt(): boolean {
    return (
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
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
    node.classList.remove("is-lifted", "is-pressed");
    node.style.setProperty("--tilt-x", "0");
    node.style.setProperty("--tilt-y", "0");
  });
</script>

<div class="card-stage" bind:this={stage}>
  <div class="card-shadow" aria-hidden="true"></div>
  <article
    class="card"
    class:is-compact={compact}
    data-rarity={movie.rarity}
    data-pattern={movie.pattern}
    style:--finish-angle={finishAngle(movie.pattern)}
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
        <p class="card-rarity">{labels[movie.rarity]}</p>
      </header>
      <div class="card-art">
        <h3 title={movie.title}>{movie.title}</h3>
      </div>
      <footer class="card-foot">
        <p class="card-status">
          {#if movie.watched}
            <span class="card-stamp">Смотрел</span>
          {:else}
            Буду смотреть
          {/if}
        </p>
        {#if movie.tags.length > 0}
          <Tags tags={movie.tags} limit={compact ? 2 : undefined} />
        {/if}
      </footer>
    </div>
  </article>
</div>
