<script lang="ts">
  import Calendar from "@lucide/svelte/icons/calendar";
  import Dice5 from "@lucide/svelte/icons/dice-5";
  import Eye from "@lucide/svelte/icons/eye";
  import TagsIcon from "@lucide/svelte/icons/tags";
  import { api, ApiError, type Movie } from "$lib/api";
  import CardDialog from "$lib/CardDialog.svelte";
  import { messageFor } from "$lib/messages";
  import RandomReel from "$lib/RandomReel.svelte";

  let { generation }: { generation: number } = $props();

  let watched = $state(false);
  let count = $state<1 | 3>(3);
  let yearFrom = $state("");
  let yearExact = $state("");
  let yearTo = $state("");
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

  const openedMovie = $derived(
    openedId === null ? null : (movies.find((movie) => movie.id === openedId) ?? null),
  );

  $effect(() => {
    const opened = generation;
    movies = [];
    empty = null;
    error = null;
    spinning = false;
    animate = false;
    openedId = null;
    origin = null;
    void loadTags(opened);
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

  async function choose() {
    if (busy) {
      return;
    }
    const from = yearBound(yearFrom);
    const exact = yearBound(yearExact);
    const to = yearBound(yearTo);
    if (!from.accepted || !exact.accepted || !to.accepted) {
      error = "Введите год.";
      return;
    }
    busy = true;
    try {
      const picked = await api.randomMovie({
        watched,
        count,
        yearFrom: from.year,
        yearExact: exact.year,
        yearTo: to.year,
        tag: tag === "" ? null : tag,
        rated: null,
      });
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
          ? watched
            ? "Нет просмотренных фильмов по этим параметрам."
            : "Нет непросмотренных фильмов по этим параметрам."
          : null;
      error = null;
    } catch (caught) {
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
  <div class="random-scene" aria-busy={spinning}>
    {#if movies.length > 0}
      {#key draw}
        <div class="reels">
          {#each movies as movie, index (movie.id)}
            <RandomReel
              {movie}
              stamp={draw}
              {animate}
              duration={spinDuration(index)}
              deck={spinDeck}
              column={index}
              onstop={reelStopped}
              onopen={(event) => open(movie, event)}
            />
          {/each}
        </div>
      {/key}
    {:else if empty}
      <p class="random-empty">{empty}</p>
    {/if}
  </div>
  <div class="random-action">
    <button class="primary" type="button" disabled={busy} onclick={choose}>
      <Dice5 class="icon" aria-hidden="true" />
      Выбрать
    </button>
  </div>
  {#if error}
    <p class="banner">{error}</p>
  {/if}
  <div class="random-params">
    <div class="random-field">
      <span class="with-icon" id="random-status">
        <Eye class="icon" aria-hidden="true" />
        Статус
      </span>
      <div class="segment" role="group" aria-labelledby="random-status">
        <button type="button" aria-pressed={!watched} onclick={() => (watched = false)}>
          Непросмотренный
        </button>
        <button type="button" aria-pressed={watched} onclick={() => (watched = true)}>
          Просмотренный
        </button>
      </div>
    </div>
    <div class="random-field">
      <span class="with-icon" id="random-count">Количество</span>
      <div class="segment" role="group" aria-labelledby="random-count">
        <button type="button" aria-pressed={count === 1} onclick={() => (count = 1)}>1</button>
        <button type="button" aria-pressed={count === 3} onclick={() => (count = 3)}>3</button>
      </div>
    </div>
    <div class="random-field">
      <span class="with-icon" id="random-year">
        <Calendar class="icon" aria-hidden="true" />
        Год
      </span>
      <div class="year-set" role="group" aria-labelledby="random-year">
        <label>
          От
          <input bind:value={yearFrom} type="text" inputmode="numeric" />
        </label>
        <label>
          Точный
          <input bind:value={yearExact} type="text" inputmode="numeric" />
        </label>
        <label>
          До
          <input bind:value={yearTo} type="text" inputmode="numeric" />
        </label>
      </div>
    </div>
    <div class="random-field">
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
  <CardDialog
    movie={openedMovie}
    {origin}
    onclose={close}
    onwatched={(movie, next) => void toggle(movie, next)}
  />
</section>
