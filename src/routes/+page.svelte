<script lang="ts">
  import ChartBar from "@lucide/svelte/icons/chart-bar";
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
  import { flushSync, onMount } from "svelte";
  import { api, ApiError, type DropboxLink, type FanartStatus, type KinopoiskStatus, type Movie, type PosterProgress } from "$lib/api";
  import {
    fillDone,
    fillKindLabel,
    fillResultText,
    fillResultTone,
    type FillEvent,
    type FillKind,
    type FillResult,
    type FillStage,
    type FillView,
  } from "$lib/fill";
  import ListTab from "$lib/ListTab.svelte";
  import { messageFor } from "$lib/messages";
  import RandomTab from "$lib/RandomTab.svelte";
  import { pickQuote } from "$lib/quotes";
  import {
    hrefForTab,
    readStamp,
    samePlace,
    tabFromHash,
    tabPlace,
    writeState,
    type Overlay,
    type Place,
    type Stamp,
    type Tab,
  } from "$lib/place";
  import RateTab from "$lib/RateTab.svelte";
  import SettingsDialog from "$lib/SettingsDialog.svelte";
  import StatsTab from "$lib/StatsTab.svelte";
  import SyncStatus from "$lib/SyncStatus.svelte";

  const diceFaces = [Dice1, Dice2, Dice3, Dice4, Dice5, Dice6];

  function rollFace(): LucideIcon {
    return diceFaces[Math.floor(Math.random() * diceFaces.length)] ?? Dice1;
  }

  let randomFace = $state(rollFace());

  const tabs: { id: Tab; label: string; narrow?: string; icon: LucideIcon }[] = $derived([
    { id: "list", label: "Фильмы", icon: Videotape },
    { id: "random", label: "Случайный фильм", narrow: "Случайный", icon: randomFace },
    { id: "rate", label: "Оценка", icon: SquareStar },
    { id: "stats", label: "Статистика", icon: ChartBar },
  ]);

  const startTab = tabFromHash(window.location.hash);
  let tab = $state<Tab>(startTab);
  let place = $state<Place>(tabPlace(startTab));
  let randomSeen = $state(startTab === "random");
  let rateSeen = $state(startTab === "rate");
  let statsSeen = $state(startTab === "stats");
  let ratePick = $state<Movie | null>(null);
  let rateStamp = $state(0);
  let generation = $state(0);
  let posterRevision = $state(0);
  let settingsOpen = $state(false);
  let settingsSection = $state<"library" | "sync" | "integrations">("library");
  let settingsPane = $state(false);
  let kinopoisk = $state<KinopoiskStatus>("off");
  let kinopoiskError = $state<string | null>(null);
  let fanart = $state<FanartStatus>({ status: "off", alternativePosters: false });
  let fanartError = $state<string | null>(null);
  let alternativePosters = $state(false);
  let importing = $state(false);
  let filling = $state(false);
  let fillKind = $state<FillKind | null>(null);
  let fillStage = $state<FillStage | null>(null);
  let fillView = $state<FillView | null>(null);
  let fillResult = $state<FillResult | null>(null);
  let fillEvents = $state<FillEvent[]>([]);
  let fillAbort: AbortController | null = null;
  let fillEventId = 0;
  let posterNotice = $state("");
  let showPosterNotice = $state(false);
  let dropbox = $state<DropboxLink>({
    link: "off",
    choicePending: false,
    conflicts: [],
    activity: "idle",
    pending: 0,
    lastSyncedAt: null,
    problem: null,
  });

  $effect(() => {
    if (showPosterNotice) {
      const timer = window.setTimeout(() => (showPosterNotice = false), 7000);
      return () => window.clearTimeout(timer);
    }
  });

  let stamp: Stamp = { seq: 0, depth: 0, place: tabPlace("list") };
  let trail: Stamp[] = [stamp];

  onMount(() => {
    window.history.scrollRestoration = "manual";
    bootPlace();
    window.addEventListener("popstate", onPop);
    window.addEventListener("hashchange", onHash);
    const stop = api.watchDropbox((report) => {
      if (report.libraryChanged) {
        generation += 1;
      }
      if (report.settingsChanged) {
        void refreshKinopoisk();
        void refreshFanart();
      }
      void refreshDropbox();
    });
    const stopStatus = api.watchDropboxStatus(() => {
      void refreshDropbox();
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void pullDropbox();
      }
    };
    const onHidden = () => {
      void pullDropbox();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        onHidden();
        return;
      }
      onVisible();
    };
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);
    window.addEventListener("pagehide", onHidden);
    document.addEventListener("visibilitychange", onVisibility);
    void startDropbox();
    return () => {
      stop();
      stopStatus();
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
      window.removeEventListener("pagehide", onHidden);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  });

  async function startDropbox() {
    const params = new URLSearchParams(window.location.search);
    try {
      if (params.has("code") || params.has("error")) {
        dropbox = await api.finishDropboxConnect(window.location.search);
        const clean = hrefForTab(place.tab, window.location.pathname, "");
        window.history.replaceState(writeState(stamp, window.history.state), "", clean);
        generation += 1;
        openSettings("sync", true);
      } else {
        await pullDropbox();
      }
      await refreshKinopoisk();
      await refreshFanart();
      await refreshDropbox();
      if (dropbox.choicePending || dropbox.conflicts.length > 0) {
        openSettings("sync", true);
      }
    } catch {
      await refreshDropbox();
      await refreshKinopoisk();
      await refreshFanart();
    }
  }

  async function pullDropbox() {
    try {
      const report = await api.syncDropbox();
      if (report.libraryChanged) {
        generation += 1;
      }
      if (report.settingsChanged) {
        await refreshKinopoisk();
        await refreshFanart();
      }
      await refreshDropbox();
    } catch {
      await refreshDropbox();
    }
  }

  async function refreshDropbox() {
    try {
      dropbox = await api.dropboxStatus();
    } catch {
      // The widget keeps the last known Dropbox status if this read fails.
    }
  }

  function openSettings(section: "library" | "sync" | "integrations" = "library", pane = false) {
    go({ tab: place.tab, overlay: { kind: "settings", section, pane } });
  }

  async function refreshKinopoisk() {
    try {
      kinopoisk = await api.kinopoiskStatus();
    } catch (caught) {
      kinopoiskError = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  async function refreshFanart() {
    try {
      fanart = await api.fanartStatus();
      alternativePosters = fanart.alternativePosters;
    } catch (caught) {
      fanartError = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  function libraryChanged() {
    generation += 1;
    void refreshDropbox();
    void refreshKinopoisk();
    void refreshFanart();
  }

  const quote = pickQuote();
  let listScreen = $state<HTMLDivElement | null>(null);
  let randomScreen = $state<HTMLDivElement | null>(null);
  let rateScreen = $state<HTMLDivElement | null>(null);
  let statsScreen = $state<HTMLDivElement | null>(null);
  // `hidden` drops scrollTop, so each screen keeps the place it had when it was left.
  const scrollPlace: Record<Tab, number> = { list: 0, random: 0, rate: 0, stats: 0 };

  function screenNode(): HTMLDivElement | null {
    if (tab === "list") {
      return listScreen;
    }
    if (tab === "random") {
      return randomScreen;
    }
    if (tab === "rate") {
      return rateScreen;
    }
    return statsScreen;
  }

  function bootPlace() {
    const held = readStamp(window.history.state);
    const next = tabPlace(held?.place.tab ?? tabFromHash(window.location.hash));
    stamp = { seq: 0, depth: 0, place: next };
    trail = [stamp];
    window.history.replaceState(
      writeState(stamp, window.history.state),
      "",
      hrefForTab(next.tab, window.location.pathname, window.location.search),
    );
    applyPlace(next);
  }

  function currentUrl(id: Tab): string {
    return hrefForTab(id, window.location.pathname, window.location.search);
  }

  function remember(next: Stamp) {
    stamp = next;
    trail = trail.filter((item) => item.seq < next.seq);
    trail.push(next);
  }

  function commit(mode: "push" | "replace", next: Place) {
    const held: Stamp = {
      seq: mode === "replace" ? stamp.seq : stamp.seq + 1,
      depth: next.overlay === null ? 0 : mode === "replace" ? stamp.depth : stamp.depth + 1,
      place: next,
    };
    const state = writeState(held, window.history.state);
    if (mode === "push") {
      window.history.pushState(state, "", currentUrl(next.tab));
    } else {
      window.history.replaceState(state, "", currentUrl(next.tab));
    }
    remember(held);
    applyPlace(next);
  }

  function go(next: Place) {
    if (samePlace(place, next)) {
      return;
    }
    commit("push", next);
  }

  function swap(next: Place) {
    if (samePlace(place, next)) {
      return;
    }
    commit("replace", next);
  }

  function leave() {
    if (stamp.depth > 0) {
      window.history.back();
    }
  }

  function leaveToTab() {
    if (stamp.depth > 0) {
      window.history.go(-stamp.depth);
    }
  }

  function leaveToSettings() {
    const target = [...trail].reverse().find((item) => item.place.overlay?.kind === "settings");
    if (target === undefined) {
      leave();
      return;
    }
    const delta = target.seq - stamp.seq;
    if (delta !== 0) {
      window.history.go(delta);
    }
  }

  function applyPlace(next: Place) {
    if (next.tab === "random" && tab !== "random") {
      randomFace = rollFace();
    }
    if (next.tab !== tab) {
      showTab(next.tab);
    } else {
      markSeen(next.tab);
    }
    place = next;
    applySettings(next.overlay);
  }

  function applySettings(overlay: Overlay | null) {
    if (overlay?.kind === "settings") {
      settingsSection = overlay.section;
      settingsPane = overlay.pane;
      settingsOpen = true;
      return;
    }
    if (overlay?.kind === "import" || overlay?.kind === "wipe") {
      settingsOpen = true;
      return;
    }
    settingsOpen = false;
    settingsSection = "library";
    settingsPane = false;
  }

  function onPop() {
    const held = readStamp(window.history.state);
    if (held !== null) {
      stamp = held;
      trail = trail.filter((item) => item.seq <= held.seq);
      if (!trail.some((item) => item.seq === held.seq)) {
        trail.push(held);
      }
      applyPlace(held.place);
      return;
    }
    const next = tabPlace(tabFromHash(window.location.hash));
    stamp = { seq: stamp.seq, depth: 0, place: next };
    trail = trail.filter((item) => item.seq < stamp.seq);
    trail.push(stamp);
    window.history.replaceState(writeState(stamp, window.history.state), "", currentUrl(next.tab));
    applyPlace(next);
  }

  function onHash() {
    const id = tabFromHash(window.location.hash);
    if (id === place.tab) {
      return;
    }
    const next = tabPlace(id);
    stamp = { seq: stamp.seq + 1, depth: 0, place: next };
    remember(stamp);
    window.history.replaceState(writeState(stamp, window.history.state), "", currentUrl(id));
    applyPlace(next);
  }

  function markSeen(id: Tab) {
    if (id === "random") {
      randomSeen = true;
    } else if (id === "rate") {
      rateSeen = true;
    } else if (id === "stats") {
      statsSeen = true;
    }
  }

  function showTab(id: Tab) {
    const current = screenNode();
    if (current) {
      scrollPlace[tab] = current.scrollTop;
    }
    markSeen(id);
    tab = id;
    // Show the screen and put its scroll back before the browser paints the switch.
    flushSync();
    const next = screenNode();
    if (next) {
      next.scrollTop = scrollPlace[id];
    }
  }

  function openTabLink(id: Tab, event: MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    if (id === "random") {
      randomFace = rollFace();
    }
    go(tabPlace(id));
  }

  function placeOverlay(overlay: Overlay) {
    go({ tab: place.tab, overlay });
  }

  function rateMovie(movie: Movie) {
    ratePick = movie;
    rateStamp += 1;
    go(tabPlace("rate"));
  }

  function startFill(kind: FillKind) {
    void runFill(kind);
  }

  function cancelFill() {
    fillAbort?.abort();
  }

  function retryFill() {
    if (fillResult) {
      void runFill(fillResult.kind);
    }
  }

  function noteFill(tone: FillEvent["tone"], text: string, detail?: string) {
    fillEventId += 1;
    fillEvents = [{ id: fillEventId, at: Date.now(), tone, text, detail }, ...fillEvents];
  }

  function viewOf(report: PosterProgress): FillView {
    return {
      done: fillDone(report),
      total: report.total,
      added: report.added,
      skipped: report.skipped,
      failed: report.failed,
    };
  }

  function addReports(left: PosterProgress, right: PosterProgress): PosterProgress {
    return {
      total: left.total + right.total,
      added: left.added + right.added,
      skipped: left.skipped + right.skipped,
      failed: left.failed + right.failed,
    };
  }

  function detailsOf(report: PosterProgress, stopped: string): string[] {
    const lines = [
      `Обновлено: ${report.added}.`,
      `Не найдено: ${report.skipped}.`,
      `Ошибок: ${report.failed}.`,
    ];
    if (stopped) {
      lines.push(stopped);
    }
    if (report.skipped > 0) {
      lines.push("Часть фильмов не удалось однозначно сопоставить или для них нет подходящей обложки.");
    }
    if (report.failed > 0) {
      lines.push("Ошибки отдельных фильмов не остановили обработку остальных. Можно повторить попытку.");
    }
    return lines;
  }

  async function runFill(kind: FillKind) {
    const kinopoiskReady = kinopoisk === "connected";
    const fanartReady = kinopoiskReady && fanart.status === "connected";
    if (filling || importing) {
      return;
    }
    if ((kind === "data" || kind === "all") && !kinopoiskReady) {
      return;
    }
    if ((kind === "alternative" || kind === "all") && !fanartReady) {
      return;
    }
    const controller = new AbortController();
    fillAbort = controller;
    filling = true;
    fillKind = kind;
    fillStage = null;
    fillView = null;
    fillResult = null;
    kinopoiskError = null;
    fanartError = null;
    posterNotice = "";
    noteFill("neutral", `Начато: ${fillKindLabel(kind).toLowerCase()}.`);
    let report: PosterProgress = { total: 0, added: 0, skipped: 0, failed: 0 };
    let live: PosterProgress = { total: 0, added: 0, skipped: 0, failed: 0 };
    let stopped = "";
    const showView = (view: FillView) => {
      fillView = view;
      live = {
        total: view.total,
        added: view.added,
        skipped: view.skipped,
        failed: view.failed,
      };
    };
    try {
      if (kind === "data" || kind === "all") {
        fillStage = "imdb";
        const imdb = await api.fillMissingImdbIds((step) => {
          showView(viewOf(step));
        }, controller.signal);
        report = addReports(report, imdb);
        live = report;
        if (!controller.signal.aborted) {
          fillStage = "posters";
          const posters = await api.fillMissingPosters((step) => {
            showView({
              done: fillDone(imdb) + fillDone(step),
              total: imdb.total + step.total,
              added: imdb.added + step.added,
              skipped: imdb.skipped + step.skipped,
              failed: imdb.failed + step.failed,
            });
          }, controller.signal);
          report = addReports(report, posters);
          live = report;
        }
        if (!controller.signal.aborted) {
          fillStage = "kinopoisk";
          const before = report;
          const urls = await api.fillMissingKinopoiskUrls((step) => {
            showView({
              done: fillDone(before) + fillDone(step),
              total: before.total + step.total,
              added: before.added + step.added,
              skipped: before.skipped + step.skipped,
              failed: before.failed + step.failed,
            });
          }, controller.signal);
          report = addReports(report, urls);
          live = report;
        }
      }
      if ((kind === "alternative" || kind === "all") && !controller.signal.aborted && !stopped) {
        fillStage = "alternative";
        const before = report;
        const posters = await api.fillMissingAlternativePosters((step) => {
          showView(kind === "all"
            ? {
                done: fillDone(before) + fillDone(step),
                total: before.total + step.total,
                added: before.added + step.added,
                skipped: before.skipped + step.skipped,
                failed: before.failed + step.failed,
              }
            : viewOf(step));
        }, controller.signal);
        report = addReports(report, posters);
        live = report;
      }
    } catch (caught) {
      if (controller.signal.aborted) {
        report = live;
      } else {
        const code = caught instanceof ApiError ? caught.code : "io";
        if (code === "kinopoisk_key") {
          kinopoisk = "invalid";
        }
        if (code === "fanart_key") {
          fanart = { ...fanart, status: "invalid" };
        }
        stopped = messageFor(code);
      }
    } finally {
      filling = false;
      fillAbort = null;
      fillStage = null;
      if (report.added > 0) {
        posterRevision += 1;
      }
      const result: FillResult = {
        kind,
        cancelled: controller.signal.aborted,
        added: report.added,
        skipped: report.skipped,
        failed: report.failed,
        stopped,
        details: detailsOf(report, stopped),
      };
      fillResult = result;
      fillView = viewOf(report);
      posterNotice = fillResultText(result);
      noteFill(fillResultTone(result), posterNotice, result.details.join(" "));
      showPosterNotice = !settingsOpen;
    }
  }

  // A later layout pass can still drop the place `hidden` cleared. Restore it again after that pass.
  $effect(() => {
    const id = tab;
    const node = screenNode();
    if (node === null) {
      return;
    }
    node.scrollTop = scrollPlace[id];
  });

</script>

<div class="shell">
  <aside class="sidebar">
    <div class="sidebar-head">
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
        <a
          class="tab"
          href={hrefForTab(item.id, "", "")}
          aria-current={tab === item.id ? "page" : undefined}
          onclick={(event) => openTabLink(item.id, event)}
        >
          <Icon class="icon icon-nav" aria-hidden="true" />
          <span class="tab-copy">{item.label}</span>
          {#if item.narrow}
            <span class="tab-narrow">{item.narrow}</span>
          {/if}
        </a>
      {/each}
      <div class="sidebar-foot">
        <SyncStatus {dropbox} onclick={() => openSettings("sync", true)} />
        <button
          class="tab tab-settings"
          type="button"
          aria-label="Настройки"
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
          aria-controls="settings-dialog"
          onclick={() => openSettings()}
        >
          <Cog class="icon icon-nav" aria-hidden="true" />
          <span class="tab-copy">Настройки</span>
        </button>
      </div>
    </nav>
  </aside>
  <main class="content">
    <div class="screen" hidden={tab !== "list"} inert={tab !== "list" ? true : undefined} bind:this={listScreen}>
      <ListTab
        {generation}
        {posterRevision}
        shown={tab === "list"}
        overlay={place.overlay}
        kinopoiskEnabled={kinopoisk === "connected" && !settingsOpen}
        {alternativePosters}
        oninvalidkey={() => (kinopoisk = "invalid")}
        onrate={rateMovie}
        onplace={placeOverlay}
        onleave={leave}
      />
    </div>
    {#if randomSeen}
      <div
        class="screen"
        hidden={tab !== "random"}
        inert={tab !== "random" ? true : undefined}
        bind:this={randomScreen}
      >
        <RandomTab
          {generation}
          {posterRevision}
          shown={tab === "random"}
          overlay={place.overlay}
          onrate={rateMovie}
          onplace={placeOverlay}
          onleave={leave}
          {alternativePosters}
        />
      </div>
    {/if}
    {#if rateSeen}
      <div
        class="screen"
        hidden={tab !== "rate"}
        inert={tab !== "rate" ? true : undefined}
        bind:this={rateScreen}
      >
        <RateTab
          generation={generation + posterRevision}
          shown={tab === "rate"}
          overlay={place.overlay}
          {ratePick}
          {rateStamp}
          {alternativePosters}
          onplace={placeOverlay}
          onleave={leave}
        />
      </div>
    {/if}
    {#if statsSeen}
      <div
        class="screen"
        hidden={tab !== "stats"}
        inert={tab !== "stats" ? true : undefined}
        bind:this={statsScreen}
      >
        <StatsTab {generation} shown={tab === "stats"} />
      </div>
    {/if}
  </main>
</div>
{#if showPosterNotice && !settingsOpen && posterNotice}
  <p class="poster-notice" role="status">{posterNotice}</p>
{/if}
<SettingsDialog
  open={settingsOpen}
  startSection={settingsSection}
  preferPane={settingsPane}
  bind:kinopoisk
  bind:kinopoiskError
  bind:fanart
  bind:fanartError
  bind:alternativePosters
  bind:importing
  {filling}
  {fillKind}
  {fillStage}
  {fillView}
  {fillResult}
  {fillEvents}
  generation={generation + posterRevision}
  onfill={startFill}
  oncancel={cancelFill}
  onretry={retryFill}
  overlay={place.overlay}
  onplace={placeOverlay}
  onswap={(overlay) => swap({ tab: place.tab, overlay })}
  onleave={leave}
  onclosetab={leaveToTab}
  onclosesettings={leaveToSettings}
  onlibrary={libraryChanged}
/>
