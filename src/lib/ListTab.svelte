<script lang="ts">
  import { api, ApiError, type Movie, type SortKey } from "$lib/api";
  import { messageFor } from "$lib/messages";

  let {
    sourcePath,
    onChoose,
  }: {
    sourcePath: string | null;
    onChoose: () => void;
  } = $props();

  let movies = $state<Movie[]>([]);
  let warnings = $state<string[]>([]);
  let error = $state<string | null>(null);
  let ready = $state(false);
  let sortKey = $state<SortKey>("title");
  let ascending = $state(true);

  const columns: { key: SortKey; label: string }[] = [
    { key: "title", label: "Название" },
    { key: "watched", label: "Статус" },
    { key: "year", label: "Год" },
    { key: "tags", label: "Теги" },
  ];

  async function load(path: string, key: SortKey, asc: boolean) {
    try {
      const list = await api.listMovies(key, asc);
      if (path !== sourcePath || key !== sortKey || asc !== ascending) {
        return;
      }
      movies = list.movies;
      warnings = list.warnings;
      error = null;
      ready = true;
    } catch (caught) {
      if (path !== sourcePath) {
        return;
      }
      movies = [];
      warnings = [];
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
      ready = true;
    }
  }

  $effect(() => {
    const path = sourcePath;
    const key = sortKey;
    const asc = ascending;
    if (!path) {
      movies = [];
      warnings = [];
      error = null;
      ready = false;
      return;
    }
    ready = false;
    void load(path, key, asc);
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
</script>

<section class="panel">
  <h2>Список</h2>
  {#if !sourcePath}
    <div class="empty">
      <p>Выберите папку с Markdown-файлами.</p>
      <button class="primary" type="button" onclick={onChoose}>Выбрать папку</button>
    </div>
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
                    <span class="sort-mark">{ascending ? "▲" : "▼"}</span>
                  {/if}
                </button>
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each movies as movie (movie.id)}
            <tr>
              <td>{movie.title}</td>
              <td>
                <input
                  type="checkbox"
                  checked={movie.watched}
                  aria-label={`Просмотрен: ${movie.title}`}
                  onchange={(event) => toggle(movie, event.currentTarget.checked)}
                />
              </td>
              <td>{movie.year ?? "—"}</td>
              <td>
                {#if movie.tags.length === 0}
                  —
                {:else}
                  <span class="tags">
                    {#each movie.tags as tag}
                      <span class="tag">{tag}</span>
                    {/each}
                  </span>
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
