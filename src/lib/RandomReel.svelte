<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import type { Movie } from "$lib/api";
  import MovieCard from "$lib/MovieCard.svelte";

  let {
    movie,
    stamp,
    animate,
    paused = false,
    duration,
    deck,
    column,
    onstop,
    onopen,
    alternativePosters = false,
  }: {
    movie: Movie;
    stamp: number;
    animate: boolean;
    paused?: boolean;
    duration: string;
    deck: Movie[];
    column: number;
    onstop: (stamp: number) => void;
    onopen: (event: MouseEvent) => void;
    alternativePosters?: boolean;
  } = $props();

  // Cards above the result stay in view at the stop. The rest scroll through before it.
  const lead = 3;
  const travel = 8;
  const tail = 3;
  const enterEase = "cubic-bezier(0.42, 0.08, 0.16, 1)";
  const respinEase = "cubic-bezier(0.36, 0, 0.15, 1)";
  const carryEase = "cubic-bezier(0.3, 0.3, 0.16, 1)";

  type Cell = {
    key: string;
    role: "pass" | "land";
    movie: Movie | null;
    outgoing: boolean;
  };

  let reelEl = $state<HTMLDivElement | null>(null);
  let stripEl = $state<HTMLDivElement | null>(null);
  let revealed = $state(false);
  let grounded = $state(false);
  let settled = $state(false);
  let live = $state(false);
  let outgoingTurns = $state(1);
  // svelte-ignore state_referenced_locally
  let focus = $state(animate ? lead + travel : 0);
  // svelte-ignore state_referenced_locally
  let lift = $state(animate ? "var(--enter)" : "0px");
  // svelte-ignore state_referenced_locally
  let cells = $state<Cell[]>(
    animate ? entryCells(deck, movie.id, column, stamp) : [stillCell(stamp)],
  );

  // The movie on screen before this stamp. The prop is already the next film when a spin starts.
  // svelte-ignore state_referenced_locally
  let displayed: Movie = movie;
  // svelte-ignore state_referenced_locally
  let played = stamp;
  let runId = 0;
  let commitId = -1;
  let spinAnim: Animation | null = null;
  let spinMs = 0;
  let spinTimer = 0;
  let shadowTimer = 0;
  let flipTimer = 0;

  const face = $derived(animate ? (revealed ? 2 : 1) : 0);
  const spinning = $derived(animate && !grounded);
  const holding = $derived(animate && !settled);
  const openable = $derived(!animate || settled);

  function stillCell(spin: number): Cell {
    return { key: `land-${spin}`, role: "land", movie: null, outgoing: false };
  }

  function fillerCells(
    source: Movie[],
    skip: Set<string>,
    shift: number,
    count: number,
    prefix: string,
  ): Cell[] {
    const pool = source.filter((item) => !skip.has(item.id));
    const faces: Cell[] = [];
    for (let index = 0; index < count; index += 1) {
      const pick = pool.length > 0 && index % 2 === 0 ? pool[(shift + index) % pool.length] : null;
      faces.push({
        key: `${prefix}-${pick?.id ?? "back"}-${index}`,
        role: "pass",
        movie: pick,
        outgoing: false,
      });
    }
    return faces;
  }

  function entryCells(source: Movie[], skipId: string, col: number, spin: number): Cell[] {
    const fillers = fillerCells(
      source,
      new Set([skipId]),
      col + spin * 5,
      lead + travel + tail,
      `e${spin}-${col}`,
    );
    return [...fillers.slice(0, lead), stillCell(spin), ...fillers.slice(lead)];
  }

  // The outgoing card sits `travel` steps above the new result, which is where the window already is.
  function respinCells(source: Movie[], skip: Set<string>, col: number, spin: number, outgoing: Cell): Cell[] {
    const fillers = fillerCells(
      source,
      skip,
      col + spin * 5,
      lead + travel + tail - 1,
      `r${spin}-${col}`,
    );
    return [
      ...fillers.slice(0, lead),
      stillCell(spin),
      ...fillers.slice(lead, lead + travel - 1),
      outgoing,
      ...fillers.slice(lead + travel - 1),
    ];
  }

  function durationMs(value: string): number {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? Math.round(parsed * 1000) : 2000;
  }

  function clearSpinTimers() {
    window.clearTimeout(spinTimer);
    window.clearTimeout(shadowTimer);
    window.clearTimeout(flipTimer);
  }

  function beginCycle() {
    clearSpinTimers();
    commitId = -1;
    spinAnim?.cancel();
    spinAnim = null;
    runId += 1;
  }

  function usedPx(name: string): number {
    const reel = reelEl;
    if (!reel) {
      return 0;
    }
    const probe = document.createElement("div");
    probe.style.position = "absolute";
    probe.style.visibility = "hidden";
    probe.style.height = `var(${name})`;
    reel.appendChild(probe);
    const px = probe.getBoundingClientRect().height;
    probe.remove();
    return px;
  }

  function layout(): { stride: number; enter: number } | null {
    const stride = usedPx("--stride");
    const enter = usedPx("--enter");
    if (stride < 1 || enter < 1) {
      return null;
    }
    return { stride, enter };
  }

  function readFocus(): number {
    const strip = stripEl;
    if (!strip) {
      return focus;
    }
    const current = Number.parseFloat(getComputedStyle(strip).getPropertyValue("--reel-focus"));
    return Number.isFinite(current) ? current : focus;
  }

  function pinFocus(value: number) {
    const rounded = Math.round(value * 1000) / 1000;
    focus = rounded;
    lift = "0px";
    const strip = stripEl;
    if (!strip) {
      return rounded;
    }
    strip.style.setProperty("--reel-focus", String(rounded));
    strip.style.setProperty("--reel-lift", "0px");
    return rounded;
  }

  function playFocus(from: number, to: number, ms: number, easing: string, activeStamp: number) {
    const strip = stripEl;
    const start = pinFocus(from);
    const token = runId;
    if (!strip || ms <= 0) {
      pinFocus(to);
      land(activeStamp);
      return;
    }
    const anim = strip.animate(
      [
        { "--reel-focus": String(start), easing },
        { "--reel-focus": String(to) },
      ],
      { duration: ms, fill: "forwards" },
    );
    spinAnim = anim;
    spinMs = ms;
    anim.onfinish = () => {
      void commitSpin(token, to, activeStamp);
    };
    spinTimer = window.setTimeout(() => {
      if (token !== runId || grounded || paused) {
        return;
      }
      void commitSpin(token, to, activeStamp);
    }, ms + 220);
  }

  async function commitSpin(token: number, to: number, activeStamp: number) {
    if (token !== runId || grounded || commitId === token) {
      return;
    }
    commitId = token;
    pinFocus(to);
    await tick();
    if (token !== runId) {
      return;
    }
    spinAnim?.cancel();
    spinAnim = null;
    land(activeStamp);
  }

  function land(activeStamp: number) {
    if (grounded) {
      return;
    }
    grounded = true;
    onstop(activeStamp);
    if (!animate) {
      revealed = true;
      markSettled();
      return;
    }
    // The column stops, then the face turns. The shadow waits until that turn is done.
    shadowTimer = window.setTimeout(() => reveal(), 220);
  }

  function reveal() {
    if (revealed) {
      return;
    }
    revealed = true;
    flipTimer = window.setTimeout(() => markSettled(), 750);
  }

  function markSettled() {
    if (settled) {
      return;
    }
    settled = true;
    const current = cells.find((cell) => cell.role === "land") ?? stillCell(stamp);
    cells = [current];
    pinFocus(0);
  }

  function openedFace(event: TransitionEvent) {
    const node = event.target;
    if (!(node instanceof HTMLElement) || !node.classList.contains("card-flip")) {
      return;
    }
    if (event.propertyName !== "--flip-turn" || !revealed) {
      return;
    }
    markSettled();
  }

  function afterPaint(): Promise<void> {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve());
      });
    });
  }

  function showStill(activeStamp: number) {
    beginCycle();
    cells = [stillCell(activeStamp)];
    revealed = true;
    grounded = true;
    settled = true;
    pinFocus(0);
    onstop(activeStamp);
  }

  async function restSpin(previous: Movie, source: Movie[], col: number, time: string, activeStamp: number) {
    const front = face;
    const turn = revealed;
    const current = cells.find((cell) => cell.role === "land");
    beginCycle();
    const token = runId;
    const outgoing: Cell = {
      key: current?.key ?? `out-${activeStamp}`,
      role: "pass",
      movie: previous,
      outgoing: turn,
    };
    cells = respinCells(source, new Set([previous.id, movie.id]), col, activeStamp, outgoing);
    revealed = false;
    grounded = false;
    settled = false;
    if (turn) {
      outgoingTurns = front;
    }
    pinFocus(lead + travel);
    await tick();
    if (token !== runId) {
      return;
    }
    if (turn) {
      // The fast turn has to be installed before the angle changes, or the face snaps.
      await afterPaint();
      if (token !== runId) {
        return;
      }
      outgoingTurns = front + 1;
    }
    playFocus(lead + travel, lead, durationMs(time), respinEase, activeStamp);
  }

  async function carry(previous: Movie, source: Movie[], col: number, time: string, activeStamp: number) {
    const strip = stripEl;
    if (!strip) {
      await restSpin(previous, source, col, time, activeStamp);
      return;
    }
    const front = face;
    const turn = revealed;
    const focusNow = readFocus();
    // Keep the faces already in the window. Insert the new run above them and
    // move the focus by the same number of rows, so the picture does not jump.
    const keepFrom = Math.max(0, Math.floor(focusNow) - 2);
    const insert = Math.max(0, Math.ceil(travel - (focusNow - lead)));
    const runway = keepFrom + insert - lead - 1;
    const from = focusNow + insert;
    strip.style.setProperty("--reel-focus", String(focusNow));
    strip.style.setProperty("--reel-lift", "0px");
    beginCycle();
    const token = runId;
    const kept = cells.slice(keepFrom).map((cell) =>
      cell.role === "land"
        ? { key: cell.key, role: "pass" as const, movie: previous, outgoing: turn }
        : cell,
    );
    const fillers = fillerCells(
      source,
      new Set([previous.id, movie.id]),
      col + activeStamp * 5,
      Math.max(lead, lead + runway),
      `c${activeStamp}-${col}`,
    );
    cells = [...fillers.slice(0, lead), stillCell(activeStamp), ...fillers.slice(lead, lead + Math.max(0, runway)), ...kept];
    revealed = false;
    grounded = false;
    settled = false;
    if (turn) {
      outgoingTurns = front;
    }
    pinFocus(from);
    await tick();
    if (token !== runId) {
      return;
    }
    if (turn) {
      await afterPaint();
      if (token !== runId) {
        return;
      }
      outgoingTurns = front + 1;
    }
    const distance = Math.max(1, from - lead);
    const ms = Math.max(900, Math.round((distance / travel) * durationMs(time)));
    playFocus(from, lead, ms, carryEase, activeStamp);
  }

  function retarget(previous: Movie, source: Movie[], motion: boolean, col: number, time: string, activeStamp: number) {
    if (!motion) {
      showStill(activeStamp);
      return;
    }
    const playState = spinAnim?.playState;
    const alive = playState === "running" || playState === "paused";
    if (alive) {
      void carry(previous, source, col, time, activeStamp);
      return;
    }
    void restSpin(previous, source, col, time, activeStamp);
  }

  $effect.pre(() => {
    const nextStamp = stamp;
    const nextMovie = movie;
    const source = deck;
    const motion = animate;
    const col = column;
    const time = duration;
    if (nextStamp === played) {
      displayed = nextMovie;
      return;
    }
    const previous = displayed;
    played = nextStamp;
    displayed = nextMovie;
    untrack(() => retarget(previous, source, motion, col, time, nextStamp));
  });

  $effect(() => {
    const frozen = paused;
    untrack(() => {
      const anim = spinAnim;
      if (!anim) {
        return;
      }
      if (frozen) {
        if (anim.playState === "running") {
          anim.pause();
        }
        return;
      }
      if (anim.playState === "paused") {
        anim.play();
      }
    });
  });

  $effect(() => {
    const time = duration;
    untrack(() => {
      const anim = spinAnim;
      if (!anim || anim.playState === "finished" || anim.playState === "idle") {
        return;
      }
      const next = durationMs(time);
      if (next <= 0 || spinMs <= 0 || next >= spinMs) {
        return;
      }
      const elapsed = typeof anim.currentTime === "number" ? anim.currentTime : 0;
      const remaining = Math.max(0, spinMs - elapsed);
      const scaled = remaining * (next / spinMs);
      if (remaining > 0 && scaled > 0) {
        anim.updatePlaybackRate(anim.playbackRate * (remaining / scaled));
      }
      spinMs = next;
      window.clearTimeout(spinTimer);
      const token = runId;
      spinTimer = window.setTimeout(() => {
        if (token !== runId || grounded || paused) {
          return;
        }
        void commitSpin(token, lead, stamp);
      }, scaled + 220);
    });
  });

  onMount(() => {
    const frame = requestAnimationFrame(() => {
      live = true;
    });
    if (animate) {
      const metrics = layout();
      // Past the last card, so the column is empty and the first face eases in from above.
      const from = metrics
        ? cells.length - 1 + metrics.enter / metrics.stride
        : lead + travel + tail + 1;
      playFocus(from, lead, durationMs(duration), enterEase, stamp);
    } else {
      revealed = true;
      grounded = true;
      settled = true;
      onstop(stamp);
    }
    return () => {
      cancelAnimationFrame(frame);
      clearSpinTimers();
      spinAnim?.cancel();
      runId += 1;
    };
  });
</script>

{#snippet back()}
  <div class="card-stage" data-rarity="common" style:--finish-angle="18deg">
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

<div
  bind:this={reelEl}
  class="reel"
  class:is-live={live}
  class:is-spinning={spinning}
  class:is-holding={holding}
  class:is-grounded={grounded}
>
  <div bind:this={stripEl} class="reel-strip" style:--reel-focus={focus} style:--reel-lift={lift}>
    {#each cells as cell (cell.key)}
      {@const turns = cell.role === "land" ? face : cell.outgoing ? outgoingTurns : 1}
      {@const shown = cell.role === "land" ? movie : cell.movie}
      <div
        class="reel-cell"
        class:is-result={cell.role === "land"}
        class:is-outgoing={cell.outgoing}
        aria-hidden={cell.role === "pass" ? true : undefined}
      >
        {#if shown}
          <button
            class="card-open"
            type="button"
            aria-label={shown.title}
            disabled={cell.role !== "land" || !openable}
            onclick={cell.role === "land" ? onopen : undefined}
            ontransitionend={cell.role === "land" ? openedFace : undefined}
          >
            <MovieCard movie={shown} flippable flipped={turns % 2 === 1} {turns} {alternativePosters} />
            {#if cell.role === "land" && openable}
              <span class="card-title">{shown.title}</span>
            {/if}
          </button>
        {:else}
          {@render back()}
        {/if}
      </div>
    {/each}
  </div>
</div>
