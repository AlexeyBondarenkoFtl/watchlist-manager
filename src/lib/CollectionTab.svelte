<script lang="ts">
  import { api, ApiError, type Movie, type Rarity, type SortKey } from "$lib/api";
  import CardDialog from "$lib/CardDialog.svelte";
  import { messageFor } from "$lib/messages";
  import MovieCard from "$lib/MovieCard.svelte";

  let {
    generation,
    revision,
  }: {
    generation: number;
    revision: number;
  } = $props();

  let movies = $state<Movie[]>([]);
  let warnings = $state<string[]>([]);
  let catalogTags = $state<string[]>([]);
  let total = $state(0);
  let watchedCount = $state(0);
  let error = $state<string | null>(null);
  let ready = $state(false);
  let sortKey = $state<SortKey>("title");
  let ascending = $state(true);
  let watchedFilter = $state("all");
  let tagFilter = $state("");
  let rarityFilter = $state("");
  let selected = $state<Movie | null>(null);
  let origin = $state<HTMLElement | null>(null);
  let previousGeneration = $state<number | null>(null);
  let request = 0;

  const sorts: { key: SortKey; label: string }[] = [
    { key: "title", label: "Название" },
    { key: "year", label: "Год" },
    { key: "rarity", label: "Редкость" },
    { key: "watched", label: "Статус" },
  ];

  const rarities: { id: Rarity; label: string }[] = [
    { id: "common", label: "Обычная" },
    { id: "uncommon", label: "Необычная" },
    { id: "rare", label: "Редкая" },
    { id: "holo_rare", label: "Голографическая" },
    { id: "ultra_rare", label: "Ультраредкая" },
    { id: "secret_rare", label: "Секретная" },
  ];

  async function load(
    opened: number,
    key: SortKey,
    asc: boolean,
    watched: string,
    tag: string,
    rarity: string,
    stamp: number,
  ) {
    const current = ++request;
    try {
      const list = await api.listMovies(key, asc, {
        watched: watched === "yes" ? true : watched === "no" ? false : undefined,
        tag: tag || undefined,
        rarity: rarities.find((item) => item.id === rarity)?.id,
      });
      if (
        current !== request ||
        opened !== generation ||
        key !== sortKey ||
        asc !== ascending ||
        watched !== watchedFilter ||
        tag !== tagFilter ||
        rarity !== rarityFilter ||
        stamp !== revision
      ) {
        return;
      }
      movies = list.movies;
      warnings = list.warnings;
      catalogTags = list.catalog_tags;
      total = list.total;
      watchedCount = list.watched_count;
      error = null;
      ready = true;
    } catch (caught) {
      if (current !== request || opened !== generation) {
        return;
      }
      movies = [];
      warnings = [];
      catalogTags = [];
      total = 0;
      watchedCount = 0;
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
      ready = true;
    }
  }

  $effect(() => {
    if (generation === previousGeneration) {
      return;
    }
    previousGeneration = generation;
    watchedFilter = "all";
    tagFilter = "";
    rarityFilter = "";
  });

  $effect(() => {
    const opened = generation;
    const key = sortKey;
    const asc = ascending;
    const watched = watchedFilter;
    const tag = tagFilter;
    const rarity = rarityFilter;
    const stamp = revision;
    ready = false;
    void load(opened, key, asc, watched, tag, rarity, stamp);
  });

  function chooseSort(key: SortKey) {
    if (sortKey === key) {
      ascending = !ascending;
    } else {
      sortKey = key;
      ascending = true;
    }
  }

  function open(movie: Movie, event: MouseEvent) {
    const button = event.currentTarget;
    if (!(button instanceof HTMLElement)) {
      return;
    }
    origin = button;
    selected = movie;
  }

  function close() {
    selected = null;
    origin = null;
  }

  function replace(id: string, watched: boolean) {
    movies = movies.map((item) => (item.id === id ? { ...item, watched } : item));
    if (selected?.id === id) {
      selected = { ...selected, watched };
    }
  }

  async function toggle(movie: Movie, watched: boolean) {
    const previous = movie.watched;
    replace(movie.id, watched);
    watchedCount += watched ? 1 : -1;
    try {
      const updated = await api.setWatched(movie.id, watched);
      movies = movies.map((item) => (item.id === updated.id ? updated : item));
      if (selected?.id === updated.id) {
        selected = updated;
      }
      error = null;
      void load(generation, sortKey, ascending, watchedFilter, tagFilter, rarityFilter, revision);
    } catch (caught) {
      replace(movie.id, previous);
      watchedCount += previous ? 1 : -1;
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }
</script>

<div class="collection-body">
  {#if ready && !error}
    <p class="collection-summary">
      Фильмов: {total}. Просмотрено: {watchedCount}.
      {#if movies.length !== total}
        Показано: {movies.length}.
      {/if}
    </p>
  {/if}
  <div class="filters collection-filters">
    <label>
      Статус
      <select bind:value={watchedFilter}>
        <option value="all">Все</option>
        <option value="yes">Просмотренные</option>
        <option value="no">Непросмотренные</option>
      </select>
    </label>
    <label>
      Тег
      <select bind:value={tagFilter}>
        <option value="">Все теги</option>
        {#each catalogTags as tag}
          <option value={tag}>{tag}</option>
        {/each}
      </select>
    </label>
    <label>
      Редкость
      <select bind:value={rarityFilter}>
        <option value="">Все редкости</option>
        {#each rarities as item}
          <option value={item.id}>{item.label}</option>
        {/each}
      </select>
    </label>
  </div>
  <div class="sorts" role="group" aria-label="Сортировка">
    {#each sorts as item}
      <button type="button" aria-pressed={sortKey === item.key} onclick={() => chooseSort(item.key)}>
        {item.label}
        {#if sortKey === item.key}
          <span class="sort-mark">{ascending ? "▲" : "▼"}</span>
        {/if}
      </button>
    {/each}
  </div>
  {#if !ready}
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
      <div class="card-grid">
        {#each movies as movie (movie.id)}
          <button class="card-open" type="button" onclick={(event) => open(movie, event)}>
            <MovieCard {movie} compact />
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

<CardDialog movie={selected} {origin} onclose={close} onwatched={(movie, watched) => void toggle(movie, watched)} />
