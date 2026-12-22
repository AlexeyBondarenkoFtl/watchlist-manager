<script lang="ts">
  import Calendar from "@lucide/svelte/icons/calendar";
  import Dices from "@lucide/svelte/icons/dices";
  import Eraser from "@lucide/svelte/icons/eraser";
  import Eye from "@lucide/svelte/icons/eye";
  import Star from "@lucide/svelte/icons/star";
  import TagsIcon from "@lucide/svelte/icons/tags";
  import { api, ApiError, type Movie } from "$lib/api";
  import CardDialog from "$lib/CardDialog.svelte";
  import { messageFor } from "$lib/messages";
  import RandomReel from "$lib/RandomReel.svelte";

  let {
    generation,
    posterRevision,
    shown = true,
    onrate,
  }: { generation: number; posterRevision: number; shown?: boolean; onrate: (movie: Movie) => void } = $props();

  const scores = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
  type ScorePick = "any" | "none" | (typeof scores)[number];

  let watched = $state<boolean | null>(false);
  let count = $state<1 | 2 | 3>(3);
  let yearFrom = $state("");
  let yearTo = $state("");
  let score = $state<ScorePick>("any");
  let tag = $state("");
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
  let extrasOpen = $state(false);
  let clearStamp = 0;
  let clearTimer = 0;

  const extrasSummary = $derived(filterSummary(yearFrom, yearTo, score, tag));

  const openedMovie = $derived(
    openedId === null ? null : (movies.find((movie) => movie.id === openedId) ?? null),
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
    if (shown) {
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
      catalogTags = list.catalog_tags;
      // A cover refresh keeps the current draw and its order.
      for (const movie of movies) {
        const fresh = catalog.find((item) => item.id === movie.id);
        if (fresh?.posterUrl) {
          movie.posterUrl = fresh.posterUrl;
        }
      }
      if (tag !== "" && !catalogTags.includes(tag)) {
        tag = "";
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

  function ratedPick(pick: ScorePick): boolean | number | null {
    if (pick === "any") {
      return null;
    }
    if (pick === "none") {
      return false;
    }
    return pick;
  }

  function yearText(event: Event): string {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) {
      return "";
    }
    const next = input.value.replace(/\D/gu, "").slice(0, 4);
    input.value = next;
    return next;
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
    yearFrom = from;
    yearTo = to;
  }

  function filterSummary(from: string, to: string, pick: ScorePick, chosen: string): string {
    const parts: string[] = [];
    if (from !== "" || to !== "") {
      parts.push(from !== "" && to !== "" ? `${from}–${to}` : from !== "" ? `от ${from}` : `до ${to}`);
    }
    if (pick === "none") {
      parts.push("без оценки");
    } else if (pick !== "any") {
      parts.push(`оценка ${pick}`);
    }
    if (chosen !== "") {
      parts.push(chosen);
    }
    return parts.length === 0 ? "Год, оценка и тег не заданы" : parts.join(" · ");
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
    return `${(2.05 + index * 0.6).toFixed(2)}s`;
  }

  function sceneIsClear(): boolean {
    return (
      watched === false &&
      count === 3 &&
      yearFrom === "" &&
      yearTo === "" &&
      score === "any" &&
      tag === "" &&
      movies.length === 0 &&
      empty === null &&
      error === null &&
      !spinning &&
      openedId === null &&
      !busy
    );
  }

  function dropResult() {
    movies = [];
    empty = null;
    spinning = false;
    animate = false;
    stops = 0;
    clearing = false;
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
    if (clearing || sceneIsClear()) {
      return;
    }
    epoch += 1;
    watched = false;
    count = 3;
    yearFrom = "";
    yearTo = "";
    score = "any";
    tag = "";
    extrasOpen = false;
    error = null;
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

  async function choose() {
    if (busy) {
      return;
    }
    const from = yearBound(yearFrom);
    const to = yearBound(yearTo);
    if (!from.accepted || !to.accepted) {
      error = "Введите год.";
      return;
    }
    window.clearTimeout(clearTimer);
    clearStamp += 1;
    clearing = false;
    const stamp = epoch;
    busy = true;
    try {
      const picked = await api.randomMovie({
        watched,
        count,
        yearFrom: from.year,
        yearExact: null,
        yearTo: to.year,
        tag: tag === "" ? null : tag,
        rated: ratedPick(score),
      });
      if (stamp !== epoch) {
        return;
      }
      const motion = picked.length > 0 && !reduceMotion();
      spinDeck = catalog;
      stops = 0;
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
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      busy = false;
    }
  }

  function reelStopped(stamp: number) {
    if (stamp !== draw) {
      return;
    }
    stops += 1;
    if (stops >= movies.length) {
      spinning = false;
    }
  }

  function open(movie: Movie, event: MouseEvent) {
    const button = event.currentTarget;
    if (!(button instanceof HTMLElement)) {
      return;
    }
    origin = button;
    openedId = movie.id;
  }

  function close() {
    openedId = null;
    origin = null;
  }

  function adopt(updated: Movie) {
    movies = movies.map((item) => (item.id === updated.id ? updated : item));
  }

  function forget(movie: Movie) {
    movies = movies.filter((item) => item.id !== movie.id);
    catalog = catalog.filter((item) => item.id !== movie.id);
    if (openedId === movie.id) {
      openedId = null;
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
  <div class="random-scene" class:is-clearing={clearing} aria-busy={spinning}>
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
  <div class="random-params">
    <div class="random-field random-status">
      <span class="with-icon" id="random-status">
        <Eye class="icon" aria-hidden="true" />
        Статус
      </span>
      <div class="segment segment-wide" role="group" aria-labelledby="random-status">
        <button type="button" aria-pressed={watched === false} onclick={() => (watched = false)}>
          Непросмотренный
        </button>
        <button type="button" aria-pressed={watched === true} onclick={() => (watched = true)}>
          Просмотренный
        </button>
        <button type="button" aria-pressed={watched === null} onclick={() => (watched = null)}>
          Любой
        </button>
      </div>
    </div>
    <div class="random-field random-count">
      <span class="with-icon" id="random-count">Количество</span>
      <div class="segment" role="group" aria-labelledby="random-count">
        <button type="button" aria-pressed={count === 1} onclick={() => (count = 1)}>1</button>
        <button type="button" aria-pressed={count === 2} onclick={() => (count = 2)}>2</button>
        <button type="button" aria-pressed={count === 3} onclick={() => (count = 3)}>3</button>
      </div>
    </div>
    <button
      class="ghost random-more"
      type="button"
      aria-expanded={extrasOpen}
      aria-controls="random-extra"
      onclick={() => (extrasOpen = !extrasOpen)}
    >
      <span>Ещё параметры</span>
      <span class="random-more-summary">{extrasSummary}</span>
    </button>
    <div class="random-extra" id="random-extra" class:is-open={extrasOpen}>
      <div class="random-field">
        <span class="with-icon" id="random-year">
          <Calendar class="icon" aria-hidden="true" />
          Год
        </span>
        <div class="year-controls">
          <div class="year-set" role="group" aria-labelledby="random-year">
            <label>
              От
              <input
                value={yearFrom}
                type="text"
                inputmode="numeric"
                maxlength="4"
                oninput={(event) => (yearFrom = yearText(event))}
              />
            </label>
            <label>
              До
              <input
                value={yearTo}
                type="text"
                inputmode="numeric"
                maxlength="4"
                oninput={(event) => (yearTo = yearText(event))}
              />
            </label>
          </div>
          <div class="segment year-presets" role="group" aria-label="Период">
            {#each yearPresets() as preset (preset.label)}
              <button
                type="button"
                aria-pressed={yearFrom === preset.from && yearTo === preset.to}
                onclick={() => applyYearPreset(preset.from, preset.to)}
              >
                {preset.label}
              </button>
            {/each}
          </div>
        </div>
      </div>
      <div class="random-field random-score">
        <span class="with-icon" id="random-score">
          <Star class="icon" aria-hidden="true" />
          Оценка
        </span>
        <div class="score-picks" role="group" aria-labelledby="random-score">
          <button type="button" aria-pressed={score === "any"} onclick={() => (score = "any")}>Любой</button>
          <button type="button" aria-pressed={score === "none"} onclick={() => (score = "none")}>
            Без оценки
          </button>
        </div>
        <div class="segment segment-score" role="group" aria-label="Оценка числом">
          {#each scores as value (value)}
            <button type="button" aria-pressed={score === value} onclick={() => (score = value)}>
              {value}
            </button>
          {/each}
        </div>
      </div>
      <div class="random-field random-tag">
        <label>
          <span class="with-icon">
            <TagsIcon class="icon" aria-hidden="true" />
            Тег
          </span>
          <select bind:value={tag}>
            <option value="">Не выбран</option>
            {#each catalogTags as name (name)}
              <option value={name}>{name}</option>
            {/each}
          </select>
        </label>
      </div>
    </div>
  </div>
  <div class="random-action">
    <button class="primary" type="button" disabled={busy} onclick={choose}>
      <Dices class="icon" aria-hidden="true" />
      Выбрать
    </button>
    <button class="ghost" type="button" onclick={reset}>
      <Eraser class="icon" aria-hidden="true" />
      Сбросить
    </button>
  </div>
  <CardDialog
    movie={openedMovie}
    {origin}
    onclose={close}
    onwatched={(movie, next) => void toggle(movie, next)}
    onrevised={adopt}
    ondeleted={forget}
    {onrate}
  />
</section>
