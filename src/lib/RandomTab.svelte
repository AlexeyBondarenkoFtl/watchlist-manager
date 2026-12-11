<script lang="ts">
  import { api, ApiError, type Movie } from "$lib/api";
  import { messageFor } from "$lib/messages";

  let {
    sourcePath,
    onChoose,
  }: {
    sourcePath: string | null;
    onChoose: () => void;
  } = $props();

  let yearFrom = $state("");
  let yearTo = $state("");
  let picked = $state<Movie | null>(null);
  let looked = $state(false);
  let error = $state<string | null>(null);

  $effect(() => {
    sourcePath;
    picked = null;
    looked = false;
    error = null;
  });

  function bound(value: string | number | null): number | null {
    const trimmed = String(value ?? "").trim();
    if (!trimmed) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) ? parsed : Number.NaN;
  }

  async function choose() {
    const from = bound(yearFrom);
    const to = bound(yearTo);
    if (Number.isNaN(from) || Number.isNaN(to)) {
      error = "Введите год числом.";
      looked = false;
      return;
    }
    try {
      picked = await api.randomMovie(from, to);
      looked = true;
      error = null;
    } catch (caught) {
      picked = null;
      looked = false;
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  async function toggle(watched: boolean) {
    if (!picked) {
      return;
    }
    const previous = picked.watched;
    picked.watched = watched;
    try {
      picked = await api.setWatched(picked.id, watched);
      error = null;
    } catch (caught) {
      picked.watched = previous;
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }
</script>

<section class="panel">
  <h2>Случайный фильм</h2>
  {#if !sourcePath}
    <div class="empty">
      <p>Выберите папку с Markdown-файлами.</p>
      <button class="primary" type="button" onclick={onChoose}>Выбрать папку</button>
    </div>
  {:else}
    <div class="filters">
      <label>
        Год от
        <input bind:value={yearFrom} type="text" inputmode="numeric" />
      </label>
      <label>
        Год до
        <input bind:value={yearTo} type="text" inputmode="numeric" />
      </label>
      <button class="primary" type="button" onclick={choose}>Выбрать</button>
    </div>
    {#if error}
      <p class="banner">{error}</p>
    {:else if picked}
      <article class="card">
        <h3>{picked.title}</h3>
        <p class="muted">{picked.year ?? "Год не указан"}</p>
        {#if picked.tags.length > 0}
          <span class="tags">
            {#each picked.tags as tag}
              <span class="chip">{tag}</span>
            {/each}
          </span>
        {/if}
        <label class="check">
          <input
            type="checkbox"
            checked={picked.watched}
            onclick={(event) => toggle(event.currentTarget.checked)}
          />
          Просмотрен
        </label>
      </article>
    {:else if looked}
      <p class="empty">Нет непросмотренных фильмов по этим параметрам.</p>
    {/if}
  {/if}
</section>
