<script lang="ts">
  import { api, ApiError, type Movie, type Rarity } from "$lib/api";
  import { messageFor } from "$lib/messages";
  import { rarityLabels } from "$lib/rarityLabels";
  import RarityMark from "$lib/RarityMark.svelte";

  let { generation, shown = true }: { generation: number; shown?: boolean } = $props();

  const scores = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1] as const;
  const rarities: { id: Rarity; label: string }[] = [
    { id: "secret_rare", label: rarityLabels.secret_rare },
    { id: "ultra_rare", label: rarityLabels.ultra_rare },
    { id: "holo_rare", label: rarityLabels.holo_rare },
    { id: "rare", label: rarityLabels.rare },
    { id: "uncommon", label: rarityLabels.uncommon },
    { id: "common", label: rarityLabels.common },
  ];

  let movies = $state<Movie[]>([]);
  let total = $state(0);
  let watched = $state(0);
  let error = $state<string | null>(null);
  let ready = $state(false);
  let filled = $state(false);
  let request = 0;

  const planned = $derived(Math.max(0, total - watched));
  const progress = $derived(total === 0 ? 0 : (watched / total) * 100);
  const progressText = $derived(progress.toFixed(2));
  const rated = $derived(movies.filter((movie) => movie.score !== null).length);
  const distribution = $derived(
    scores.map((score) => {
      const count = movies.filter((movie) => movie.score === score).length;
      return {
        score,
        count,
        share: rated === 0 ? 0 : Math.round((count / rated) * 100),
      };
    }),
  );
  // Plain cards have no shown rarity, so they stay out of this chart.
  const faced = $derived(movies.filter((movie) => movie.rarity !== null).length);
  const raritySpread = $derived(
    rarities.map((rarity) => {
      const count = movies.filter((movie) => movie.rarity === rarity.id).length;
      return {
        ...rarity,
        count,
        share: faced === 0 ? 0 : Math.round((count / faced) * 100),
      };
    }),
  );

  $effect(() => {
    generation;
    if (!shown) {
      return;
    }
    void load(generation);
  });

  $effect(() => {
    if (!shown || !ready || error !== null || total === 0) {
      filled = false;
      return;
    }
    filled = false;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      filled = true;
      return;
    }
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        filled = true;
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  });

  async function load(opened: number) {
    const current = ++request;
    try {
      const list = await api.listMovies("title", true);
      if (current !== request || opened !== generation) {
        return;
      }
      movies = list.movies;
      total = list.total;
      watched = list.watched_count;
      error = null;
      ready = true;
    } catch (caught) {
      if (current !== request || opened !== generation) {
        return;
      }
      movies = [];
      total = 0;
      watched = 0;
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
      ready = true;
    }
  }

  function ratedLabel(count: number): string {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) {
      return `${count} оценённый фильм`;
    }
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      return `${count} оценённых фильма`;
    }
    return `${count} оценённых фильмов`;
  }

  function facedLabel(count: number): string {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) {
      return `${count} фильм с редкостью`;
    }
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      return `${count} фильма с редкостью`;
    }
    return `${count} фильмов с редкостью`;
  }

  function barWidth(share: number): string {
    return filled ? `${share}%` : "0%";
  }
</script>

<section class="panel stats-panel">
  <h2>Статистика</h2>
  {#if !ready}
    <p class="muted">Загрузка…</p>
  {:else if error}
    <p class="banner">{error}</p>
  {:else if total === 0}
    <p class="empty">В этой папке пока нет фильмов.</p>
  {:else}
    <div class="stats-metrics">
      <article class="stats-metric">
        <p class="stats-metric-label">Всего фильмов</p>
        <p class="stats-metric-value">{total}</p>
      </article>
      <article class="stats-metric">
        <p class="stats-metric-label">Просмотрено</p>
        <p class="stats-metric-value is-watched">{watched}</p>
      </article>
      <article class="stats-metric">
        <p class="stats-metric-label">В планах</p>
        <p class="stats-metric-value">{planned}</p>
      </article>
    </div>

    <section class="stats-card" aria-labelledby="stats-progress-title">
      <div class="stats-card-head">
        <h3 id="stats-progress-title">Прогресс</h3>
        <p class="stats-progress-value">{progressText}%</p>
      </div>
      <div
        class="stats-progress"
        role="progressbar"
        aria-labelledby="stats-progress-title"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Number(progressText)}
      >
        <span class="stats-progress-fill" style:width={barWidth(progress)}></span>
      </div>
      <p class="stats-card-note">Просмотрено {watched} из {total}</p>
    </section>

    <section class="stats-card" aria-labelledby="stats-scores-title">
      <div class="stats-card-head">
        <h3 id="stats-scores-title">Распределение оценок</h3>
        {#if rated > 0}
          <p class="stats-card-note">{ratedLabel(rated)}</p>
        {/if}
      </div>
      {#if rated === 0}
        <p class="stats-card-note">Пока нет оценённых фильмов.</p>
      {:else}
        <ul class="stats-scores">
          {#each distribution as row (row.score)}
            <li class="stats-score">
              <span class="tag rating rating-{row.score}">{row.score}/10</span>
              <div
                class="stats-score-track"
                role="progressbar"
                aria-label="Оценка {row.score} из 10"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={row.share}
              >
                <span
                  class="stats-score-fill rating-{row.score}"
                  style:width={barWidth(row.share)}
                ></span>
              </div>
              <span class="stats-score-count">{row.count}</span>
              <span class="stats-score-share">{row.share}%</span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="stats-card" aria-labelledby="stats-rarity-title">
      <div class="stats-card-head">
        <h3 id="stats-rarity-title">Распределение редкостей</h3>
        {#if faced > 0}
          <p class="stats-card-note">{facedLabel(faced)}</p>
        {/if}
      </div>
      {#if faced === 0}
        <p class="stats-card-note">Пока нет фильмов с редкостью.</p>
      {:else}
        <ul class="stats-scores">
          {#each raritySpread as row (row.id)}
            <li class="stats-score stats-rarity">
              <span class="stats-rarity-name rarity-{row.id}">
                <RarityMark rarity={row.id} />
                {row.label}
              </span>
              <div
                class="stats-score-track"
                role="progressbar"
                aria-label={row.label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={row.share}
              >
                <span
                  class="stats-score-fill rarity-{row.id}"
                  style:width={barWidth(row.share)}
                ></span>
              </div>
              <span class="stats-score-count">{row.count}</span>
              <span class="stats-score-share">{row.share}%</span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</section>
