<script lang="ts">
  import ArrowDownAZ from "@lucide/svelte/icons/arrow-down-a-z";
  import CalendarDays from "@lucide/svelte/icons/calendar-days";
  import ListChecks from "@lucide/svelte/icons/list-checks";
  import Sparkles from "@lucide/svelte/icons/sparkles";
  import type { LucideIcon } from "@lucide/svelte";
  import { api, ApiError, type Movie, type SortKey } from "$lib/api";
  import CardDialog from "$lib/CardDialog.svelte";
  import FilterBar from "$lib/FilterBar.svelte";
  import {
    appliedFilters,
    sameApplied,
    toMovieFilters,
    type ActiveFilter,
    type AppliedFilters,
  } from "$lib/filters";
  import { messageFor } from "$lib/messages";
  import MovieCard from "$lib/MovieCard.svelte";
  import type { Overlay } from "$lib/place";

  let {
    generation,
    revision,
    titleQuery,
    filters,
    tags,
    pickedId,
    pickStamp,
    overlay = null,
    onmovies,
    onchange,
    onrate,
    onplace,
    onleave,
    active = true,
    alternativePosters = false,
    posterSourceReady = true,
  }: {
    generation: number;
    revision: number;
    titleQuery: string;
    filters: ActiveFilter[];
    tags: string[];
    pickedId: string | null;
    pickStamp: number;
    overlay?: Overlay | null;
    onmovies: (movies: Movie[]) => void;
    onchange: (filters: ActiveFilter[]) => void;
    onrate: (movie: Movie) => void;
    onplace: (overlay: Overlay) => void;
    onleave: () => void;
    active?: boolean;
    alternativePosters?: boolean;
    posterSourceReady?: boolean;
  } = $props();

  let movies = $state<Movie[]>([]);
  let warnings = $state<string[]>([]);
  let total = $state(0);
  let error = $state<string | null>(null);
  let ready = $state(false);
  let sortKey = $state<SortKey>("rarity");
  let ascending = $state(false);
  let selected = $state<Movie | null>(null);
  let origin = $state<HTMLElement | null>(null);
  let grid = $state<HTMLDivElement | null>(null);
  let request = 0;
  let openedPick = 0;
  let showed = false;

  const sorts: { key: SortKey; label: string; icon: LucideIcon }[] = [
    { key: "title", label: "Название", icon: ArrowDownAZ },
    { key: "year", label: "Год", icon: CalendarDays },
    { key: "rarity", label: "Редкость", icon: Sparkles },
    { key: "watched", label: "Статус", icon: ListChecks },
  ];

  async function load(
    opened: number,
    key: SortKey,
    asc: boolean,
    applied: AppliedFilters,
    title: string,
    stamp: number,
  ) {
    const current = ++request;
    try {
      const list = await api.listMovies(key, asc, toMovieFilters(applied, title));
      if (
        current !== request ||
        opened !== generation ||
        key !== sortKey ||
        asc !== ascending ||
        !sameApplied(applied, appliedFilters(filters)) ||
        title !== titleQuery ||
        stamp !== revision
      ) {
        return;
      }
      movies = list.movies;
      warnings = list.warnings;
      total = list.total;
      error = null;
      ready = true;
      showed = true;
      onmovies(movies);
    } catch (caught) {
      if (current !== request || opened !== generation) {
        return;
      }
      movies = [];
      warnings = [];
      total = 0;
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
      ready = true;
      showed = true;
      onmovies(movies);
    }
  }

  $effect(() => {
    if (!active) {
      selected = null;
      origin = null;
      return;
    }
    if (overlay?.kind === "card" && overlay.source === "collection") {
      const movie = movies.find((item) => item.id === overlay.movieId) ?? null;
      selected = movie;
      return;
    }
    selected = null;
    origin = null;
  });

  $effect(() => {
    const opened = generation;
    const key = sortKey;
    const asc = ascending;
    const applied = appliedFilters(filters);
    const title = titleQuery;
    const stamp = revision;
    if (!showed) {
      ready = false;
    }
    void load(opened, key, asc, applied, title, stamp);
  });

  $effect(() => {
    const stamp = pickStamp;
    const id = pickedId;
    const node = grid;
    if (stamp === 0 || id === null || stamp === openedPick || node === null) {
      return;
    }
    const movie = movies.find((item) => item.id === id);
    if (movie === undefined) {
      return;
    }
    const button = node.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (!(button instanceof HTMLElement)) {
      return;
    }
    openedPick = stamp;
    button.scrollIntoView({ block: "nearest" });
    origin = button;
    selected = movie;
    onplace({ kind: "card", source: "collection", movieId: movie.id });
  });

  function chooseSort(key: SortKey) {
    if (sortKey === key) {
      ascending = !ascending;
    } else {
      sortKey = key;
      ascending = key !== "rarity";
    }
  }

  function open(movie: Movie, event: MouseEvent) {
    const button = event.currentTarget;
    if (!(button instanceof HTMLElement)) {
      return;
    }
    origin = button;
    selected = movie;
    onplace({ kind: "card", source: "collection", movieId: movie.id });
  }

  function close() {
    selected = null;
    origin = null;
    onleave();
  }

  function replace(id: string, watched: boolean) {
    movies = movies.map((item) => (item.id === id ? { ...item, watched } : item));
    if (selected?.id === id) {
      selected = { ...selected, watched };
    }
  }

  function forget(movie: Movie) {
    movies = movies.filter((item) => item.id !== movie.id);
    if (selected?.id === movie.id) {
      selected = null;
      onleave();
    }
    reload();
  }

  function adopt(updated: Movie) {
    movies = movies.map((item) => (item.id === updated.id ? updated : item));
    if (selected?.id === updated.id) {
      selected = updated;
    }
    reload();
  }

  function reload() {
    void load(generation, sortKey, ascending, appliedFilters(filters), titleQuery, revision);
  }

  async function toggle(movie: Movie, watched: boolean) {
    const previous = movie.watched;
    replace(movie.id, watched);
    try {
      const updated = await api.setWatched(movie.id, watched);
      movies = movies.map((item) => (item.id === updated.id ? updated : item));
      if (selected?.id === updated.id) {
        selected = updated;
      }
      error = null;
      reload();
    } catch (caught) {
      replace(movie.id, previous);
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }
</script>

<div class="collection-body">
  <FilterBar {filters} {tags} scope="collection" {active} {onchange} />
  <div class="sorts" role="group" aria-label="Сортировка">
    {#each sorts as item}
      {@const Icon = item.icon}
      <button type="button" aria-pressed={sortKey === item.key} onclick={() => chooseSort(item.key)}>
        <Icon class="icon" aria-hidden="true" />
        {item.label}
        {#if sortKey === item.key}
          <span class="sort-mark">{ascending ? "↑" : "↓"}</span>
        {/if}
      </button>
    {/each}
  </div>
  {#if !ready || !posterSourceReady}
    <p class="muted">Загрузка…</p>
  {:else}
    {#if error}
      <p class="banner">{error}</p>
    {/if}
    {#if movies.length === 0 && !error}
      {#if total === 0 && warnings.length === 0}
        <p class="empty">В этой папке пока нет фильмов.</p>
      {:else}
        <p class="empty">Нет фильмов по этим параметрам.</p>
      {/if}
    {:else}
      <div class="card-grid" bind:this={grid}>
        {#each movies as movie (movie.id)}
          <button
            class="card-open"
            type="button"
            data-id={movie.id}
            onclick={(event) => open(movie, event)}
          >
            <!-- The list keeps this grid hidden, and a lazy poster in a hidden pane never starts. -->
            <MovieCard {movie} {alternativePosters} eager={!active} />
            <span class="card-title">{movie.title}</span>
          </button>
        {/each}
      </div>
    {/if}
    {#if warnings.length > 0}
      <ul class="warnings">
        {#each warnings as warning}
          <li>Не удалось прочитать {warning}</li>
        {/each}
      </ul>
    {/if}
  {/if}
</div>

<CardDialog
  movie={selected}
  {origin}
  onclose={close}
  onwatched={(movie, watched) => void toggle(movie, watched)}
  onrevised={adopt}
  ondeleted={forget}
  {onrate}
  {alternativePosters}
/>
