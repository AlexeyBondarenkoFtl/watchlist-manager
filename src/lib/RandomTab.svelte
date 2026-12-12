<script lang="ts">
  import { api, ApiError, type Movie } from "$lib/api";
  import { messageFor } from "$lib/messages";
  import MovieCard from "$lib/MovieCard.svelte";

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

  async function choose() {
    const from = yearBound(yearFrom);
    const to = yearBound(yearTo);
    if (!from.accepted || !to.accepted) {
      error = "Введите год.";
      looked = false;
      return;
    }
    try {
      picked = await api.randomMovie(from.year, to.year);
      looked = true;
      error = null;
    } catch (caught) {
      picked = null;
      looked = false;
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
      <MovieCard movie={picked} />
    {:else if looked}
      <p class="empty">Нет непросмотренных фильмов по этим параметрам.</p>
    {/if}
  {/if}
</section>
