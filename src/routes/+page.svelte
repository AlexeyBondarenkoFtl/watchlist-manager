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
  import { api, ApiError, type DropboxLink, type FanartStatus, type KinopoiskStatus, type Movie } from "$lib/api";
  import {
    finishDropboxReturn,
    pullDropbox,
    readDropbox,
    watchDropboxPage,
  } from "$lib/dropboxPage";
  import {
    fillKindLabel,
    type FillEvent,
    type FillKind,
    type FillResult,
    type FillStage,
    type FillView,
  } from "$lib/fill";
  import { canStartFill, runFillJob, viewOf } from "$lib/fillJob";
  import ListTab from "$lib/ListTab.svelte";
  import { messageFor } from "$lib/messages";
  import { createPosters, setPosters, type PosterView } from "$lib/posters";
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
    type SettingsSection,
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
  let settingsSection = $state<SettingsSection>("library");
  let settingsPane = $state(false);
  let kinopoisk = $state<KinopoiskStatus>("off");
  let kinopoiskError = $state<string | null>(null);
  let fanart = $state<FanartStatus>({ status: "off", alternativePosters: false });
  let fanartError = $state<string | null>(null);
  let fanartRequest = 0;
  let fanartProbe = 0;
  let fanartProbed = false;
  let fanartReachable = $state(false);
  let fanartChecking = $state(false);
  let savingAlternative = $state(false);
  let posterSourceReady = $state(false);
  const posterViews = $state<Record<string, PosterView>>({});
  setPosters(createPosters(posterViews, () => ({
    ready: posterSourceReady,
    enabled: fanart.alternativePosters && fanart.status === "connected" && fanartReachable,
    generation,
  })));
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
    const stopWatch = watchDropboxPage({
      onReport: (report) => {
        if (report.libraryChanged) {
          generation += 1;
        }
        if (report.settingsChanged) {
          void refreshKinopoisk();
          void refreshFanart();
        }
        void refreshDropbox();
      },
      onStatus: () => {
        void refreshDropbox();
      },
      onVisible: () => {
        if (document.visibilityState === "visible") {
          void pullDropboxNow();
        }
      },
      onHidden: () => {
        void pullDropboxNow();
      },
    });
    void refreshFanart();
    void startDropbox();
    return () => {
      stopWatch();
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("hashchange", onHash);
    };
  });

  async function startDropbox() {
    const params = new URLSearchParams(window.location.search);
    try {
      if (params.has("code") || params.has("error")) {
        dropbox = await finishDropboxReturn(window.location.search, stamp, place.tab);
        generation += 1;
        openSettings("sync", true);
      } else {
        await pullDropboxNow();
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

  async function pullDropboxNow() {
    const report = await pullDropbox();
    if (report === null) {
      await refreshDropbox();
      return;
    }
    if (report.libraryChanged) {
      generation += 1;
    }
    if (report.settingsChanged) {
      await refreshKinopoisk();
      await refreshFanart();
    }
    await refreshDropbox();
  }

  async function refreshDropbox() {
    const next = await readDropbox();
    if (next !== null) {
      dropbox = next;
    }
  }

  function openSettings(section: SettingsSection = rememberedSettingsSection(), pane = false) {
    rememberSettingsSection(section);
    go({ tab: place.tab, overlay: { kind: "settings", section, pane } });
  }

  // sessionStorage lasts for this tab only; a new visit starts on Library again.
  function rememberedSettingsSection(): SettingsSection {
    try {
      const held = sessionStorage.getItem("watchlist.settings.section");
      if (held === "library" || held === "sync" || held === "integrations") {
        return held;
      }
    } catch {
      return "library";
    }
    return "library";
  }

  function rememberSettingsSection(section: SettingsSection) {
    try {
      sessionStorage.setItem("watchlist.settings.section", section);
    } catch {
      // Private mode can refuse sessionStorage; the dialog still opens.
    }
  }

  async function refreshKinopoisk() {
    try {
      kinopoisk = await api.kinopoiskStatus();
    } catch (caught) {
      kinopoiskError = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  async function refreshFanart() {
    const request = ++fanartRequest;
    const before = fanart;
    try {
      const next = await api.fanartStatus();
      if (request === fanartRequest && before === fanart && !savingAlternative) {
        fanart = next;
      }
    } catch (caught) {
      if (request === fanartRequest && before === fanart) {
        fanartError = messageFor(caught instanceof ApiError ? caught.code : "io");
      }
    } finally {
      if (request === fanartRequest) {
        posterSourceReady = true;
        if (fanart.status === "connected") {
          void probeFanart();
        } else {
          fanartReachable = false;
          fanartChecking = false;
        }
      }
    }
  }

  async function probeFanart() {
    if (fanart.status !== "connected" || fanartProbed || fanartChecking) {
      return;
    }
    const request = ++fanartProbe;
    const postersOn = fanart.alternativePosters;
    fanartChecking = true;
    fanartReachable = false;
    try {
      const next = await api.checkFanart();
      if (request !== fanartProbe) {
        return;
      }
      if (!savingAlternative) {
        fanart = next;
      } else {
        fanart = { ...next, alternativePosters: fanart.alternativePosters };
      }
      fanartReachable = next.status === "connected";
      if (!fanartReachable && (postersOn || next.alternativePosters)) {
        noteFanartFallback();
      }
    } catch {
      if (request !== fanartProbe) {
        return;
      }
      fanartReachable = false;
      if (postersOn || fanart.alternativePosters) {
        noteFanartFallback();
      }
    } finally {
      if (request === fanartProbe) {
        fanartChecking = false;
        fanartProbed = true;
      }
    }
  }

  function noteFanartFallback() {
    posterNotice = "Fanart.tv не загрузится. Будут использованы обложки Кинопоиска.";
    showPosterNotice = !settingsOpen;
  }

  function fanartKeySaved(connected: boolean) {
    fanartProbe += 1;
    fanartChecking = false;
    fanartProbed = connected;
    fanartReachable = connected;
  }

  async function toggleAlternative(enabled: boolean) {
    if (savingAlternative || filling) {
      return;
    }
    const previous = fanart.alternativePosters;
    const request = ++fanartRequest;
    savingAlternative = true;
    fanartError = null;
    fanart = { ...fanart, alternativePosters: enabled };
    try {
      await api.saveAlternativePosters(enabled);
    } catch (caught) {
      fanart = { ...fanart, alternativePosters: previous };
      fanartError = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      savingAlternative = false;
      if (request !== fanartRequest) {
        void refreshFanart();
      }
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
      rememberSettingsSection(overlay.section);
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

  async function runFill(kind: FillKind) {
    if (!canStartFill(kind, kinopoisk, fanart, filling, importing, fanartReachable)) {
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
    try {
      const done = await runFillJob(kind, {
        signal: controller.signal,
        onStage: (stage) => {
          fillStage = stage;
        },
        onView: (view) => {
          fillView = view;
        },
        onKinopoisk: (status) => {
          kinopoisk = status;
        },
        onFanartInvalid: () => {
          fanart = { ...fanart, status: "invalid" };
        },
      });
      filling = false;
      fillAbort = null;
      fillStage = null;
      if (done.report.added > 0) {
        posterRevision += 1;
      }
      fillResult = done.result;
      fillView = viewOf(done.report);
      posterNotice = done.notice;
      noteFill(done.tone, posterNotice, done.result.details.join(" "));
      showPosterNotice = !settingsOpen;
    } finally {
      filling = false;
      fillAbort = null;
      fillStage = null;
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
        oninvalidkey={() => (kinopoisk = "invalid")}
        onrate={rateMovie}
        onplace={placeOverlay}
        onswap={(overlay) => swap({ tab: place.tab, overlay })}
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
          onswap={(overlay) => swap({ tab: place.tab, overlay })}
          onleave={leave}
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
          {generation}
          {posterRevision}
          shown={tab === "rate"}
          overlay={place.overlay}
          {ratePick}
          {rateStamp}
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
  <p class="poster-notice" role="status" aria-live="polite">{posterNotice}</p>
{/if}
<SettingsDialog
  open={settingsOpen}
  startSection={settingsSection}
  preferPane={settingsPane}
  bind:kinopoisk
  bind:kinopoiskError
  bind:fanart
  bind:fanartError
  {fanartReachable}
  {fanartChecking}
  onfanartkey={fanartKeySaved}
  {savingAlternative}
  ontogglealternative={toggleAlternative}
  bind:importing
  {filling}
  {fillKind}
  {fillStage}
  {fillView}
  {fillResult}
  {fillEvents}
  {generation}
  {posterRevision}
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
