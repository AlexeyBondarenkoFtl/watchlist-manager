<script lang="ts">
  import Dices from "@lucide/svelte/icons/dices";
  import Eraser from "@lucide/svelte/icons/eraser";
  import { api, ApiError, type Movie } from "$lib/api";
  import CardDialog from "$lib/CardDialog.svelte";
  import { messageFor } from "$lib/messages";
  import type { Overlay } from "$lib/place";
  import { plainTags } from "$lib/filters";
  import RandomParamBar from "$lib/RandomParamBar.svelte";
  import { randomParamValue, type RandomParam } from "$lib/randomParams";
  import RandomReel from "$lib/RandomReel.svelte";

  let {
    generation,
    posterRevision,
    shown = true,
    overlay = null,
    onrate,
    onplace,
    onswap,
    onleave,
  }: {
    generation: number;
    posterRevision: number;
    shown?: boolean;
    overlay?: Overlay | null;
    onrate: (movie: Movie) => void;
    onplace: (overlay: Overlay) => void;
    onswap: (overlay: Overlay) => void;
    onleave: () => void;
  } = $props();

  let params = $state<RandomParam[]>([]);
  let catalog = $state<Movie[]>([]);
  let spinDeck = $state<Movie[]>([]);
  let catalogTags = $state<string[]>([]);
  let movies = $state<Movie[]>([]);
  let empty = $state<string | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);
  let spinning = $state(false);
  let animate = $state(false);
  let draw = $state(0);
  let stops = 0;
  let openedId = $state<string | null>(null);
  let origin = $state<HTMLElement | null>(null);
  let tagRequest = 0;
  let epoch = 0;
  let clearing = $state(false);
  let clearStamp = 0;
  let clearTimer = 0;
  let boost = $state(0);
  const boostCap = 4;
  let queued = false;
  let skipBoost = false;

  const catalogYears = $derived(
    [...new Set(catalog.map((movie) => movie.year).filter((year): year is number => year !== null))].sort(
      (left, right) => left - right,
    ),
  );

  const openedMovie = $derived(
    openedId === null ? null : (movies.find((movie) => movie.id === openedId) ?? null),
  );
  const openedIndex = $derived(
    openedId === null ? -1 : movies.findIndex((movie) => movie.id === openedId),
  );
  const randomPrev = $derived(movies.length > 1 && openedIndex > 0 ? movies[openedIndex - 1] : null);
  const randomNext = $derived(
    movies.length > 1 && openedIndex >= 0 && openedIndex < movies.length - 1 ? movies[openedIndex + 1] : null,
  );

  $effect(() => {
    generation;
    window.clearTimeout(clearTimer);
    clearStamp += 1;
    clearing = false;
    movies = [];
    empty = null;
    error = null;
    spinning = false;
    animate = false;
    boost = 0;
    queued = false;
    skipBoost = false;
    openedId = null;
    origin = null;
  });

  $effect(() => {
    posterRevision;
    void loadTags(generation);
  });

  $effect(() => {
    return () => window.clearTimeout(clearTimer);
  });

  // A modal card stays in the top layer. Close it when this screen is hidden.
  $effect(() => {
    if (!shown) {
      openedId = null;
      origin = null;
      return;
    }
    if (overlay?.kind === "card" && overlay.source === "random") {
      openedId = overlay.movieId;
      return;
    }
    openedId = null;
    origin = null;
  });

  async function loadTags(opened: number) {
    const current = ++tagRequest;
    try {
      const list = await api.listMovies("title", true);
      if (current !== tagRequest || opened !== generation) {
        return;
      }
      catalog = list.movies;
      catalogTags = plainTags(list.catalog_tags);
      // A cover refresh keeps the current draw and its order.
      for (const movie of movies) {
        const fresh = catalog.find((item) => item.id === movie.id);
        if (fresh) {
          movie.posterUrl = fresh.posterUrl;
          movie.alternativePosterUrl = fresh.alternativePosterUrl;
        }
        if (fresh?.imdbId) {
          movie.imdbId = fresh.imdbId;
        }
      }
      const tag = randomParamValue(params, "tag");
      if (tag !== "" && !catalogTags.includes(tag)) {
        params = params.map((param) => (param.kind === "tag" ? { kind: "tag", value: "" } : param));
      }
    } catch (caught) {
      if (current !== tagRequest || opened !== generation) {
        return;
      }
      catalog = [];
      catalogTags = [];
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  type YearBound = { accepted: true; year: number | null } | { accepted: false };

  function watchedPick(): boolean | null {
    const value = randomParamValue(params, "watched");
    if (value === "yes") {
      return true;
    }
    if (value === "any") {
      return null;
    }
    return false;
  }

  function countPick(): 1 | 2 | 3 {
    const value = randomParamValue(params, "count");
    if (value === "1" || value === "2") {
      return Number(value) as 1 | 2;
    }
    return 3;
  }

  function ratedPick(): boolean | number | null {
    const pick = randomParamValue(params, "rating");
    if (pick === "" || pick === "any") {
      return null;
    }
    if (pick === "none") {
      return false;
    }
    const score = Number(pick);
    return Number.isInteger(score) ? score : null;
  }

  // Bounds are inclusive. "До 1980" keeps 1980; "После 2000" starts at 2001.
  // The current year is one of the ten.
  function recentYearRange(): { from: string; to: string } {
    const to = new Date().getFullYear();
    return { from: String(to - 9), to: String(to) };
  }

  function yearPresets(): { label: string; from: string; to: string }[] {
    const recent = recentYearRange();
    return [
      { label: "Последние 10 лет", from: recent.from, to: recent.to },
      { label: "До 1980", from: "", to: "1980" },
      { label: "1980-2000", from: "1980", to: "2000" },
      { label: "После 2000", from: "2001", to: "" },
    ];
  }

  function applyYearPreset(from: string, to: string) {
    params = setYearBound(setYearBound(params, "yearFrom", from), "yearTo", to);
  }

  function setYearBound(list: RandomParam[], kind: "yearFrom" | "yearTo", value: string): RandomParam[] {
    if (value === "") {
      return list.filter((param) => param.kind !== kind);
    }
    if (list.some((param) => param.kind === kind)) {
      return list.map((param) => (param.kind === kind ? { kind, value } : param));
    }
    return [...list, { kind, value }];
  }

  function yearPresetActive(from: string, to: string): boolean {
    return randomParamValue(params, "yearFrom") === from && randomParamValue(params, "yearTo") === to;
  }

  function yearBound(text: string): YearBound {
    const trimmed = text.trim();
    if (trimmed === "") {
      return { accepted: true, year: null };
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed)) {
      return { accepted: false };
    }
    return { accepted: true, year: parsed };
  }

  function reduceMotion(): boolean {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function spinDuration(index: number): string {
    const base = 2.05 + index * 0.6;
    const factor = Math.max(0.58, 1 / (1 + boost * 0.18));
    return `${(base * factor).toFixed(2)}s`;
  }

  function resultIsClear(): boolean {
    return movies.length === 0 && empty === null && !spinning && openedId === null && !busy;
  }

  function dropResult() {
    movies = [];
    empty = null;
    spinning = false;
    animate = false;
    stops = 0;
    clearing = false;
    boost = 0;
    queued = false;
    skipBoost = false;
  }

  function finishClear(stamp: number) {
    if (stamp !== clearStamp) {
      return;
    }
    clearStamp += 1;
    window.clearTimeout(clearTimer);
    dropResult();
  }

  function onResultFade(event: TransitionEvent) {
    if (!clearing || event.target !== event.currentTarget || event.propertyName !== "opacity") {
      return;
    }
    finishClear(clearStamp);
  }

  function reset() {
    if (clearing || resultIsClear()) {
      return;
    }
    epoch += 1;
    openedId = null;
    origin = null;
    const hasResult = movies.length > 0 || empty !== null;
    if (!hasResult || reduceMotion()) {
      dropResult();
      return;
    }
    const stamp = ++clearStamp;
    clearing = true;
    spinning = false;
    window.clearTimeout(clearTimer);
    clearTimer = window.setTimeout(() => finishClear(stamp), 450);
  }

  function raiseBoost() {
    if (spinning) {
      boost = Math.min(boostCap, boost + 1);
    } else {
      boost = 0;
    }
  }

  async function choose() {
    if (busy) {
      if (spinning) {
        queued = true;
        raiseBoost();
      }
      return;
    }
    const from = yearBound(randomParamValue(params, "yearFrom"));
    const to = yearBound(randomParamValue(params, "yearTo"));
    if (!from.accepted || !to.accepted) {
      error = "Введите год.";
      return;
    }
    window.clearTimeout(clearTimer);
    clearStamp += 1;
    clearing = false;
    if (!skipBoost) {
      raiseBoost();
    }
    skipBoost = false;
    const stamp = epoch;
    const watched = watchedPick();
    const tag = randomParamValue(params, "tag");
    busy = true;
    try {
      const picked = await api.randomMovie({
        watched,
        count: countPick(),
        yearFrom: from.year,
        yearExact: null,
        yearTo: to.year,
        tag: tag === "" ? null : tag,
        rated: ratedPick(),
      });
      if (stamp !== epoch) {
        return;
      }
      const motion = picked.length > 0 && !reduceMotion();
      spinDeck = catalog;
      stops = 0;
      if (!motion) {
        boost = 0;
      }
      draw += 1;
      movies = picked;
      animate = motion;
      spinning = motion;
      openedId = null;
      origin = null;
      empty =
        picked.length === 0
          ? watched === null
            ? "Нет фильмов по этим параметрам."
            : watched
              ? "Нет просмотренных фильмов по этим параметрам."
              : "Нет непросмотренных фильмов по этим параметрам."
          : null;
      error = null;
    } catch (caught) {
      if (stamp !== epoch) {
        return;
      }
      movies = [];
      empty = null;
      spinning = false;
      animate = false;
      boost = 0;
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      busy = false;
      if (queued) {
        queued = false;
        skipBoost = true;
        void choose();
      }
    }
  }

  function reelStopped(stamp: number) {
    if (stamp !== draw) {
      return;
    }
    stops += 1;
    if (stops >= movies.length) {
      spinning = false;
      boost = 0;
    }
  }

  function open(movie: Movie, event: MouseEvent) {
    const button = event.currentTarget;
    if (!(button instanceof HTMLElement)) {
      return;
    }
    origin = button;
    openedId = movie.id;
    onplace({ kind: "card", source: "random", movieId: movie.id });
  }

  function randomOrigin(id: string): HTMLElement | null {
    const index = movies.findIndex((movie) => movie.id === id);
    if (index < 0) {
      return null;
    }
    const reel = document.querySelectorAll(".reels .reel")[index];
    const button = reel?.querySelector(".reel-cell.is-result .card-open");
    return button instanceof HTMLElement ? button : null;
  }

  function stepRandom(movie: Movie) {
    const button = randomOrigin(movie.id);
    if (button) {
      origin = button;
    }
    openedId = movie.id;
    onswap({ kind: "card", source: "random", movieId: movie.id });
  }

  function close() {
    openedId = null;
    origin = null;
    onleave();
  }

  function adopt(updated: Movie) {
    movies = movies.map((item) => (item.id === updated.id ? updated : item));
  }

  function forget(movie: Movie) {
    movies = movies.filter((item) => item.id !== movie.id);
    catalog = catalog.filter((item) => item.id !== movie.id);
    if (openedId === movie.id) {
      openedId = null;
      onleave();
    }
    void loadTags(generation);
  }

  async function toggle(movie: Movie, next: boolean) {
    const previous = movie.watched;
    movies = movies.map((item) => (item.id === movie.id ? { ...item, watched: next } : item));
    try {
      const updated = await api.setWatched(movie.id, next);
      movies = movies.map((item) => (item.id === updated.id ? updated : item));
      error = null;
    } catch (caught) {
      movies = movies.map((item) =>
        item.id === movie.id ? { ...item, watched: previous } : item,
      );
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }
</script>

<section class="panel random-panel">
  <h2>Случайный фильм</h2>
  <div class="random-scene" class:is-clearing={clearing} class:is-spinning={spinning} aria-busy={spinning}>
    {#if movies.length > 0}
      <div class="reels" ontransitionend={onResultFade}>
        <!-- The column keeps its node across draws, so the next spin leaves from the card on screen. -->
        {#each movies as movie, index (index)}
          <RandomReel
            {movie}
            stamp={draw}
            {animate}
            paused={clearing}
            duration={spinDuration(index)}
            deck={spinDeck}
            column={index}
            onstop={reelStopped}
            onopen={(event) => open(movie, event)}
            active={shown}
          />
        {/each}
      </div>
    {:else if empty}
      <p class="random-empty" ontransitionend={onResultFade}>{empty}</p>
    {/if}
  </div>
  {#if error}
    <p class="banner">{error}</p>
  {/if}
  <div class="random-action">
    <button class="primary" type="button" disabled={busy && !spinning} onclick={choose}>
      <Dices class="icon" aria-hidden="true" />
      Выбрать
    </button>
    <button class="ghost" type="button" onclick={reset}>
      <Eraser class="icon" aria-hidden="true" />
      Сбросить
    </button>
  </div>
  <div class="random-params">
    <div class="year-presets" role="group" aria-label="Период">
      {#each yearPresets() as preset (preset.label)}
        <button
          type="button"
          aria-pressed={yearPresetActive(preset.from, preset.to)}
          onclick={() => applyYearPreset(preset.from, preset.to)}
        >
          {preset.label}
        </button>
      {/each}
    </div>
    <RandomParamBar
      {params}
      tags={catalogTags}
      years={catalogYears}
      active={shown}
      onchange={(next) => (params = next)}
    />
  </div>
  <CardDialog
    movie={openedMovie}
    {origin}
    prev={randomPrev}
    next={randomNext}
    onclose={close}
    onwatched={(movie, next) => void toggle(movie, next)}
    onrevised={adopt}
    ondeleted={forget}
    onstep={stepRandom}
    {onrate}
  />
</section>
