<script lang="ts">
  import { api, ApiError, type Movie } from "$lib/api";
  import { messageFor } from "$lib/messages";
  import Tags from "$lib/Tags.svelte";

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
  let stage = $state<HTMLDivElement | null>(null);
  let shownId = "";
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

  // The angle is written on the stage so the tilt and the sheen share it without rerendering the tab.
  // The rect is the stage, not the card: the card's box moves as it turns.
  function tilt(event: PointerEvent) {
    const stage = stageOf(event);
    if (stage === null || !canTilt()) {
      return;
    }
    const rect = stage.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return;
    }
    const x = Math.min(1, Math.max(-1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    const y = Math.min(1, Math.max(-1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
    stage.classList.add("is-lifted");
    stage.style.setProperty("--tilt-x", x.toFixed(3));
    stage.style.setProperty("--tilt-y", y.toFixed(3));
  }

  function rest(event: PointerEvent) {
    const stage = stageOf(event);
    if (stage === null) {
      return;
    }
    stage.classList.remove("is-lifted");
    stage.style.setProperty("--tilt-x", "0");
    stage.style.setProperty("--tilt-y", "0");
  }

  function stageOf(event: PointerEvent): HTMLElement | null {
    const card = event.currentTarget;
    if (!(card instanceof HTMLElement)) {
      return null;
    }
    const parent = card.parentElement;
    return parent instanceof HTMLElement ? parent : null;
  }

  // A new film reuses this node, so the previous angle would otherwise stay.
  $effect(() => {
    const id = picked?.id ?? "";
    const node = stage;
    if (!node || id === "") {
      shownId = "";
      return;
    }
    if (id === shownId) {
      return;
    }
    shownId = id;
    node.classList.remove("is-lifted");
    node.style.setProperty("--tilt-x", "0");
    node.style.setProperty("--tilt-y", "0");
  });

  function canTilt(): boolean {
    return (
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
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
      <div class="card-stage" bind:this={stage}>
        <div class="card-shadow" aria-hidden="true"></div>
        <article
          class="card"
          onpointermove={tilt}
          onpointerleave={rest}
          onpointercancel={rest}
        >
          <div class="card-frame">
            <div class="card-art">
              <h3 title={picked.title}>{picked.title}</h3>
            </div>
            <p class="card-year">{picked.year ?? "Год не указан"}</p>
            {#if picked.tags.length > 0}
              <Tags tags={picked.tags} />
            {/if}
            <p class="card-status">{picked.watched ? "Смотрел" : "Буду смотреть"}</p>
          </div>
        </article>
      </div>
    {:else if looked}
      <p class="empty">Нет непросмотренных фильмов по этим параметрам.</p>
    {/if}
  {/if}
</section>
