<script lang="ts">
  import Calendar from "@lucide/svelte/icons/calendar";
  import Dice5 from "@lucide/svelte/icons/dice-5";
  import { api, ApiError, type Movie } from "$lib/api";
  import CardDialog from "$lib/CardDialog.svelte";
  import { messageFor } from "$lib/messages";
  import MovieCard from "$lib/MovieCard.svelte";

  let { generation }: { generation: number } = $props();

  let yearFrom = $state("");
  let yearTo = $state("");
  let picked = $state<Movie | null>(null);
  let looked = $state(false);
  let error = $state<string | null>(null);
  let opened = $state(false);
  let origin = $state<HTMLElement | null>(null);

  $effect(() => {
    generation;
    picked = null;
    looked = false;
    error = null;
    opened = false;
    origin = null;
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

  function open(event: MouseEvent) {
    const button = event.currentTarget;
    if (!(button instanceof HTMLElement) || !picked) {
      return;
    }
    origin = button;
    opened = true;
  }

  function close() {
    opened = false;
    origin = null;
  }

  async function toggle(movie: Movie, watched: boolean) {
    const previous = movie.watched;
    picked = { ...movie, watched };
    try {
      picked = await api.setWatched(movie.id, watched);
      error = null;
    } catch (caught) {
      picked = { ...movie, watched: previous };
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }
</script>

<section class="panel">
  <h2>Случайный фильм</h2>
  <div class="filters">
    <label>
      <span class="with-icon">
        <Calendar class="icon" aria-hidden="true" />
        Год от
      </span>
      <input bind:value={yearFrom} type="text" inputmode="numeric" />
    </label>
    <label>
      <span class="with-icon">
        <Calendar class="icon" aria-hidden="true" />
        Год до
      </span>
      <input bind:value={yearTo} type="text" inputmode="numeric" />
    </label>
    <button class="primary" type="button" onclick={choose}>
      <Dice5 class="icon" aria-hidden="true" />
      Выбрать
    </button>
  </div>
  {#if error}
    <p class="banner">{error}</p>
  {:else if picked}
    <button class="card-open random-card" type="button" onclick={open}>
      <MovieCard movie={picked} />
    </button>
  {:else if looked}
    <p class="empty">Нет непросмотренных фильмов по этим параметрам.</p>
  {/if}
  <CardDialog
    movie={opened ? picked : null}
    {origin}
    onclose={close}
    onwatched={(movie, watched) => void toggle(movie, watched)}
  />
</section>
