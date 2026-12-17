<script lang="ts">
  import { onMount } from "svelte";
  import type { Movie } from "$lib/api";
  import MovieCard from "$lib/MovieCard.svelte";

  let {
    movie,
    stamp,
    animate,
    duration,
    deck,
    column,
    onstop,
    onopen,
  }: {
    movie: Movie;
    stamp: number;
    animate: boolean;
    duration: string;
    deck: Movie[];
    column: number;
    onstop: (stamp: number) => void;
    onopen: (event: MouseEvent) => void;
  } = $props();

  // Cards above the result stay in view at the stop. The rest scroll through before it.
  const lead = 3;
  const travel = 8;
  const tail = 3;

  type ReelFace =
    | { kind: "movie"; key: string; movie: Movie }
    | { kind: "back"; key: string };

  // Even steps are real films, face down. Odd steps are a back with no film.
  function reelFaces(source: Movie[], skipId: string, shift: number, count: number): ReelFace[] {
    const pool = source.filter((item) => item.id !== skipId);
    const faces: ReelFace[] = [];
    for (let index = 0; index < count; index += 1) {
      const pick = pool.length > 0 && index % 2 === 0 ? pool[(shift + index) % pool.length] : null;
      if (pick === null) {
        faces.push({ kind: "back", key: `back-${shift}-${index}` });
      } else {
        faces.push({ kind: "movie", key: `${pick.id}-${shift}-${index}`, movie: pick });
      }
    }
    return faces;
  }

  const faces = $derived(reelFaces(deck, movie.id, column, lead + travel + tail));
  const before = $derived(faces.slice(0, lead));
  const after = $derived(faces.slice(lead));

  let revealed = $state(false);
  let grounded = $state(false);
  let live = $state(false);
  let settled = $state(false);
  let spinTimer = 0;
  let shadowTimer = 0;
  let flipTimer = 0;

  const face = $derived(animate ? (revealed ? 2 : 1) : 0);
  const spinning = $derived(animate && !grounded);
  const holding = $derived(animate && !settled);
  const openable = $derived(!animate || settled);

  function reveal() {
    if (revealed) {
      return;
    }
    revealed = true;
    flipTimer = window.setTimeout(() => {
      settled = true;
    }, 750);
  }

  function land() {
    if (grounded) {
      return;
    }
    grounded = true;
    onstop(stamp);
    if (!animate) {
      reveal();
      settled = true;
      return;
    }
    // The shadow fades in after the column stops, and the face turns once that fade is done.
    shadowTimer = window.setTimeout(() => reveal(), 480);
  }

  function finish(event: AnimationEvent) {
    if (event.target !== event.currentTarget) {
      return;
    }
    if (!event.animationName.includes("reel-spin")) {
      return;
    }
    land();
  }

  function openedFace(event: TransitionEvent) {
    const node = event.target;
    if (!(node instanceof HTMLElement) || !node.classList.contains("card-flip")) {
      return;
    }
    if (event.propertyName !== "--flip-turn" || !revealed) {
      return;
    }
    settled = true;
  }

  onMount(() => {
    const frame = requestAnimationFrame(() => {
      live = true;
    });
    if (animate) {
      // The spin normally ends on animationend. This still opens the face if that event never arrives.
      const ms = Math.round(parseFloat(duration) * 1000) + 180;
      spinTimer = window.setTimeout(() => land(), ms);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(spinTimer);
      window.clearTimeout(shadowTimer);
      window.clearTimeout(flipTimer);
    };
  });
</script>

{#snippet back()}
  <div class="card-stage" style:--finish-angle="18deg">
    <div class="card-fit">
      <div class="card-view">
        <div class="card-shadow" aria-hidden="true"></div>
        <article class="card card-back" data-rarity="common" data-pattern="0">
          <div class="card-texture" aria-hidden="true"></div>
          <div class="card-foil" aria-hidden="true"></div>
          <div class="card-glare" aria-hidden="true"></div>
          <div class="card-frame">
            <div class="card-back-mark">
              <svg class="rarity-mark" viewBox="0 0 64 64" aria-hidden="true">
                <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="8" />
              </svg>
            </div>
          </div>
        </article>
      </div>
    </div>
  </div>
{/snippet}

{#snippet passed(face: ReelFace)}
  <div class="reel-cell" aria-hidden="true">
    {#if face.kind === "movie"}
      <MovieCard movie={face.movie} flippable flipped turns={1} />
    {:else}
      {@render back()}
    {/if}
  </div>
{/snippet}

<div
  class="reel"
  class:is-live={live}
  class:is-spinning={spinning}
  class:is-holding={holding}
  class:is-grounded={grounded}
  style:--lead={lead}
  style:--travel={travel}
  style:--spin={duration}
>
  <div class="reel-strip" onanimationend={finish}>
    {#if holding}
      {#each before as face (face.key)}
        {@render passed(face)}
      {/each}
    {/if}
    <div class="reel-cell">
      <button
        class="card-open"
        type="button"
        aria-label={movie.title}
        disabled={!openable}
        onclick={onopen}
        ontransitionend={openedFace}
      >
        <MovieCard {movie} flippable flipped={face % 2 === 1} turns={face} />
      </button>
    </div>
    {#if holding}
      {#each after as face (face.key)}
        {@render passed(face)}
      {/each}
    {/if}
  </div>
</div>
