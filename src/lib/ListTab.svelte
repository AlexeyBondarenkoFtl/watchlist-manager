<script lang="ts">
  import { api, ApiError, type Movie, type SortKey } from "$lib/api";
  import CollectionTab from "$lib/CollectionTab.svelte";
  import { messageFor } from "$lib/messages";
  import Tags from "$lib/Tags.svelte";

  let { generation }: { generation: number } = $props();

  let movies = $state<Movie[]>([]);
  let warnings = $state<string[]>([]);
  let error = $state<string | null>(null);
  let ready = $state(false);
  let sortKey = $state<SortKey>("year");
  let ascending = $state(true);
  let title = $state("");
  let year = $state("");
  let tags = $state("");
  let watched = $state(false);
  let formError = $state<string | null>(null);
  let saved = $state(false);
  let view = $state<"list" | "collection">("list");
  let revision = $state(0);
  let request = 0;

  const columns: { key: SortKey; label: string }[] = [
    { key: "title", label: "Название" },
    { key: "watched", label: "Статус" },
    { key: "year", label: "Год" },
    { key: "tags", label: "Теги" },
  ];

  async function load(opened: number, key: SortKey, asc: boolean) {
    const current = ++request;
    try {
      const list = await api.listMovies(key, asc);
      if (current !== request || opened !== generation || key !== sortKey || asc !== ascending) {
        return;
      }
      movies = list.movies;
      warnings = list.warnings;
      error = null;
      ready = true;
    } catch (caught) {
      if (current !== request || opened !== generation) {
        return;
      }
      movies = [];
      warnings = [];
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
      ready = true;
    }
  }

  $effect(() => {
    const opened = generation;
    const key = sortKey;
    const asc = ascending;
    const mode = view;
    if (mode !== "list") {
      request += 1;
      return;
    }
    ready = false;
    void load(opened, key, asc);
  });

  function chooseSort(key: SortKey) {
    if (sortKey === key) {
      ascending = !ascending;
    } else {
      sortKey = key;
      ascending = true;
    }
  }

  function replace(id: string, watched: boolean) {
    movies = movies.map((item) => (item.id === id ? { ...item, watched } : item));
  }

  async function toggle(movie: Movie, watched: boolean) {
    const previous = movie.watched;
    replace(movie.id, watched);
    try {
      const updated = await api.setWatched(movie.id, watched);
      movies = movies.map((item) => (item.id === updated.id ? updated : item));
      error = null;
    } catch (caught) {
      replace(movie.id, previous);
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    saved = false;
    if (title.trim() === "") {
      formError = "Введите название.";
      return;
    }
    const yearText = String(year ?? "").trim();
    const parsedYear = Number(yearText);
    if (yearText === "" || !Number.isInteger(parsedYear)) {
      formError = "Введите год.";
      return;
    }
    try {
      await api.addMovie({
        title,
        year: parsedYear,
        watched,
        tags: tags.split(","),
      });
      title = "";
      year = "";
      tags = "";
      watched = false;
      formError = null;
      saved = true;
      if (view === "collection") {
        revision += 1;
      } else {
        void load(generation, sortKey, ascending);
      }
    } catch (caught) {
      formError = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }
</script>

<section class="panel" class:collection={view === "collection"}>
  <h2>Список</h2>
  <form class="add-row" onsubmit={submit}>
      <label class="field-title">
        Название
        <input bind:value={title} type="text" name="title" autocomplete="off" />
      </label>
      <label class="field-status">
        Статус
        <input bind:checked={watched} type="checkbox" name="watched" aria-label="Просмотрен" />
      </label>
      <label class="field-year">
        Год
        <input bind:value={year} type="text" inputmode="numeric" name="year" />
      </label>
      <label class="field-tags">
        Теги
        <input
          bind:value={tags}
          type="text"
          name="tags"
          autocomplete="off"
          placeholder="через запятую"
        />
      </label>
      <button class="primary" type="submit">Добавить</button>
  </form>
    {#if formError}
      <p class="banner">{formError}</p>
    {:else if saved}
      <p class="status">Фильм добавлен.</p>
    {/if}
    <div class="view-modes" role="group" aria-label="Режим показа">
      <button type="button" aria-pressed={view === "list"} onclick={() => (view = "list")}>
        Список
      </button>
      <button
        type="button"
        aria-pressed={view === "collection"}
        onclick={() => (view = "collection")}
      >
        Коллекция
      </button>
    </div>
    {#if view === "collection"}
      <CollectionTab {generation} {revision} />
    {:else if !ready}
      <p class="muted">Загрузка…</p>
    {:else}
      {#if error}
        <p class="banner">{error}</p>
      {/if}
      {#if movies.length === 0 && warnings.length === 0}
        {#if !error}
          <p class="empty">В этой папке пока нет фильмов.</p>
        {/if}
      {:else}
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                {#each columns as column}
                  <th aria-sort={sortKey === column.key ? (ascending ? "ascending" : "descending") : "none"}>
                    <button type="button" onclick={() => chooseSort(column.key)}>
                      {column.label}
                      {#if sortKey === column.key}
                        <span class="sort-mark">{ascending ? "↑" : "↓"}</span>
                      {/if}
                    </button>
                  </th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each movies as movie (movie.id)}
                <tr>
                  <td class="cell-title">{movie.title}</td>
                  <td>
                    <input
                      type="checkbox"
                      checked={movie.watched}
                      aria-label={`Просмотрен: ${movie.title}`}
                      onclick={(event) => toggle(movie, event.currentTarget.checked)}
                    />
                  </td>
                  <td>{movie.year ?? "—"}</td>
                  <td>
                    {#if movie.tags.length === 0}
                      —
                    {:else}
                      <Tags tags={movie.tags} />
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if warnings.length > 0}
          <ul class="warnings">
            {#each warnings as warning}
              <li>Не удалось прочитать {warning}</li>
            {/each}
          </ul>
        {/if}
      {/if}
    {/if}
</section>
