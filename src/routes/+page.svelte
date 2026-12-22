<script lang="ts">
  import Cog from "@lucide/svelte/icons/cog";
  import Dice1 from "@lucide/svelte/icons/dice-1";
  import Dice2 from "@lucide/svelte/icons/dice-2";
  import Dice3 from "@lucide/svelte/icons/dice-3";
  import Dice4 from "@lucide/svelte/icons/dice-4";
  import Dice5 from "@lucide/svelte/icons/dice-5";
  import Dice6 from "@lucide/svelte/icons/dice-6";
  import SquareStar from "@lucide/svelte/icons/square-star";
  import Videotape from "@lucide/svelte/icons/videotape";
  import type { LucideIcon } from "@lucide/svelte";
  import { onMount } from "svelte";
  import { api, ApiError, type ImportReport, type KinopoiskStatus, type Movie, type PosterProgress } from "$lib/api";
  import ListTab from "$lib/ListTab.svelte";
  import { messageFor } from "$lib/messages";
  import RandomTab from "$lib/RandomTab.svelte";
  import { pickQuote } from "$lib/quotes";
  import RateTab from "$lib/RateTab.svelte";
  import SettingsDialog from "$lib/SettingsDialog.svelte";
  import { readTransfer, saveZip } from "$lib/transfer";

  type Tab = "list" | "random" | "rate";

  const diceFaces = [Dice1, Dice2, Dice3, Dice4, Dice5, Dice6];

  function rollFace(): LucideIcon {
    return diceFaces[Math.floor(Math.random() * diceFaces.length)] ?? Dice1;
  }

  let randomFace = $state(rollFace());

  const tabs: { id: Tab; label: string; narrow?: string; icon: LucideIcon }[] = $derived([
    { id: "list", label: "Фильмы", icon: Videotape },
    { id: "random", label: "Случайный фильм", narrow: "Случайный", icon: randomFace },
    { id: "rate", label: "Оценка", icon: SquareStar },
  ]);

  let tab = $state<Tab>("list");
  let randomSeen = $state(false);
  let rateSeen = $state(false);
  let ratePick = $state<Movie | null>(null);
  let rateStamp = $state(0);
  let generation = $state(0);
  let posterRevision = $state(0);
  let notice = $state<string | null>(null);
  let settingsOpen = $state(false);
  let kinopoisk = $state<KinopoiskStatus>("off");
  let kinopoiskError = $state<string | null>(null);
  let importing = $state(false);
  let filling = $state(false);
  let progress = $state<PosterProgress | null>(null);
  let posterNotice = $state("");
  let showPosterNotice = $state(false);

  $effect(() => {
    if (showPosterNotice) {
      const timer = window.setTimeout(() => (showPosterNotice = false), 7000);
      return () => window.clearTimeout(timer);
    }
  });

  onMount(() => {
    void api.kinopoiskStatus().then((status) => {
      kinopoisk = status;
    }).catch((caught) => {
      kinopoiskError = messageFor(caught instanceof ApiError ? caught.code : "io");
    });
  });

  const quote = pickQuote();
  let listScreen = $state<HTMLDivElement | null>(null);
  let randomScreen = $state<HTMLDivElement | null>(null);
  let rateScreen = $state<HTMLDivElement | null>(null);
  let head = $state<HTMLDivElement | null>(null);
  // `hidden` drops scrollTop, so each screen keeps the place it had when it was left.
  const scrollPlace: Record<Tab, number> = { list: 0, random: 0, rate: 0 };

  function screenNode(): HTMLDivElement | null {
    if (tab === "list") {
      return listScreen;
    }
    if (tab === "random") {
      return randomScreen;
    }
    return rateScreen;
  }

  function openTab(id: Tab) {
    if (id === "random") {
      randomFace = rollFace();
    }
    if (id === tab) {
      return;
    }
    const current = screenNode();
    if (current) {
      scrollPlace[tab] = current.scrollTop;
    }
    if (id === "random") {
      randomSeen = true;
    } else if (id === "rate") {
      rateSeen = true;
    }
    tab = id;
  }

  function rateMovie(movie: Movie) {
    ratePick = movie;
    rateStamp += 1;
    openTab("rate");
  }

  async function loadPosters() {
    if (filling || importing || kinopoisk !== "connected") {
      return;
    }
    filling = true;
    kinopoiskError = null;
    posterNotice = "";
    progress = null;
    let stopped = "";
    try {
      await api.fillMissingPosters((report) => (progress = report));
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : "io";
      if (code === "kinopoisk_key") {
        kinopoisk = "invalid";
      }
      stopped = messageFor(code);
    } finally {
      filling = false;
      finishPosters(progress, stopped);
      showPosterNotice = !settingsOpen;
    }
  }

  function finishPosters(report: PosterProgress | null, stopped: string) {
    if (report === null || report.total === 0) {
      posterNotice = stopped || "Нет фильмов без обложек.";
      return;
    }
    if (report.added > 0) {
      posterRevision += 1;
    }
    const status = stopped || (report.failed ? "Загрузка завершена с ошибками." : "Загрузка завершена.");
    posterNotice = `${status} Добавлено: ${report.added}. Пропущено: ${report.skipped}. Ошибок: ${report.failed}.`;
  }

  async function takeFiles(input: HTMLInputElement) {
    const files = input.files === null ? [] : [...input.files];
    input.value = "";
    if (files.length === 0 || importing || filling) {
      return;
    }
    importing = true;
    try {
      const report = await api.importLibrary(await readTransfer(files));
      if (report.stored > 0) {
        posterNotice = "";
        generation += 1;
      }
      notice = importNotice(report);
    } catch (caught) {
      notice = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      importing = false;
    }
  }

  function importNotice(report: ImportReport): string | null {
    if (report.stored === 0) {
      return "В выбранных файлах нет Markdown.";
    }
    if (report.skipped.length > 0) {
      return "Часть файлов пропущена.";
    }
    return null;
  }

  // Restored before the logo measures, so a tab change does not paint the previous scroll.
  $effect(() => {
    const id = tab;
    const node = screenNode();
    if (node === null) {
      return;
    }
    node.scrollTop = scrollPlace[id];
  });

  // The top bar gives up the logo as the page scrolls, one pixel at a time.
  $effect(() => {
    const scroller = screenNode();
    const block = head;
    if (!scroller || !block) {
      return;
    }
    const query = window.matchMedia("(max-width: 720px)");
    let full = 0;
    const sync = () => {
      if (!query.matches) {
        block.style.height = "";
        block.style.marginBottom = "";
        block.style.opacity = "";
        return;
      }
      const shrink = Math.min(1, Math.max(0, scroller.scrollTop / (full + 10)));
      block.style.height = `${full * (1 - shrink)}px`;
      block.style.marginBottom = `${10 * (1 - shrink)}px`;
      block.style.opacity = (1 - shrink).toFixed(3);
    };
    const measure = () => {
      block.style.height = "auto";
      block.style.marginBottom = "";
      block.style.opacity = "";
      full = block.offsetHeight;
      sync();
    };
    measure();
    scroller.addEventListener("scroll", sync, { passive: true });
    query.addEventListener("change", measure);
    window.addEventListener("resize", measure);
    // The browser chrome shows and hides without a window resize, and the logo height would stick.
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", measure);
    return () => {
      scroller.removeEventListener("scroll", sync);
      query.removeEventListener("change", measure);
      window.removeEventListener("resize", measure);
      viewport?.removeEventListener("resize", measure);
    };
  });

  async function exportLibrary() {
    try {
      saveZip(await api.exportLibrary());
      notice = null;
    } catch (caught) {
      notice = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }
</script>

<div class="shell">
  <aside class="sidebar">
    <div class="sidebar-head" bind:this={head}>
      <p class="brand">
        <span class="brand-mark">
          <span class="brand-name">Watchlist</span>
          <span aria-hidden="true">watch</span><span class="brand-list" aria-hidden="true">list</span>
        </span>
      </p>
      <p class="sidebar-quote">{quote}</p>
    </div>
    <nav class="tabs" aria-label="Разделы">
      {#each tabs as item}
        {@const Icon = item.icon}
        <button
          class="tab"
          type="button"
          aria-current={tab === item.id ? "page" : undefined}
          onclick={() => openTab(item.id)}
        >
          <Icon class="icon icon-nav" aria-hidden="true" />
          <span class="tab-copy">{item.label}</span>
          {#if item.narrow}
            <span class="tab-narrow">{item.narrow}</span>
          {/if}
        </button>
      {/each}
      <button
        class="tab tab-settings"
        type="button"
        aria-label="Настройки"
        aria-haspopup="dialog"
        aria-expanded={settingsOpen}
        aria-controls="settings-dialog"
        onclick={() => (settingsOpen = true)}
      >
        <Cog class="icon icon-nav" aria-hidden="true" />
        <span class="tab-copy">Настройки</span>
      </button>
    </nav>
  </aside>
  <main class="content">
    <div class="screen" hidden={tab !== "list"} inert={tab !== "list" ? true : undefined} bind:this={listScreen}>
      <ListTab
        {generation}
        {posterRevision}
        shown={tab === "list"}
        kinopoiskEnabled={kinopoisk === "connected" && !settingsOpen}
        oninvalidkey={() => (kinopoisk = "invalid")}
        onrate={rateMovie}
      />
    </div>
    {#if randomSeen}
      <div
        class="screen"
        hidden={tab !== "random"}
        inert={tab !== "random" ? true : undefined}
        bind:this={randomScreen}
      >
        <RandomTab {generation} {posterRevision} shown={tab === "random"} onrate={rateMovie} />
      </div>
    {/if}
    {#if rateSeen}
      <div
        class="screen"
        hidden={tab !== "rate"}
        inert={tab !== "rate" ? true : undefined}
        bind:this={rateScreen}
      >
        <RateTab generation={generation + posterRevision} shown={tab === "rate"} {ratePick} {rateStamp} />
      </div>
    {/if}
  </main>
</div>
{#if showPosterNotice && !settingsOpen && posterNotice}
  <p class="poster-notice" role="status">{posterNotice}</p>
{/if}
<SettingsDialog
  open={settingsOpen}
  {notice}
  bind:kinopoisk
  bind:kinopoiskError
  {importing}
  {filling}
  {progress}
  {posterNotice}
  onposters={() => void loadPosters()}
  onclose={() => (settingsOpen = false)}
  onfiles={(input) => void takeFiles(input)}
  onexport={() => void exportLibrary()}
/>
