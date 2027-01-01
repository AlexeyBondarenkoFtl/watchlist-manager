<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import CloudSync from "@lucide/svelte/icons/cloud-sync";
  import Library from "@lucide/svelte/icons/library";
  import Plug from "@lucide/svelte/icons/plug";
  import X from "@lucide/svelte/icons/x";
  import type { LucideIcon } from "@lucide/svelte";
  import { tick } from "svelte";
  import {
    api,
    ApiError,
    type DropboxLink,
    type FanartStatus,
    type KinopoiskStatus,
  } from "$lib/api";
  import ImportWizard from "$lib/ImportWizard.svelte";
  import IntegrationsPane from "$lib/IntegrationsPane.svelte";
  import LibraryPane from "$lib/LibraryPane.svelte";
  import SyncPane from "$lib/SyncPane.svelte";
  import type { FillEvent, FillKind, FillResult, FillStage, FillView } from "$lib/fill";
  import { messageFor } from "$lib/messages";
  import type { Overlay, SettingsSection } from "$lib/place";

  type SectionId = SettingsSection;

  const sections: { id: SectionId; label: string; icon: LucideIcon }[] = [
    { id: "library", label: "Библиотека", icon: Library },
    { id: "sync", label: "Синхронизация", icon: CloudSync },
    { id: "integrations", label: "Интеграции", icon: Plug },
  ];

  let {
    open,
    startSection = "library",
    preferPane = false,
    overlay = null,
    kinopoisk = $bindable(),
    kinopoiskError = $bindable(),
    fanart = $bindable(),
    fanartError = $bindable(),
    fanartReachable,
    fanartChecking,
    onfanartkey,
    savingAlternative,
    ontogglealternative,
    importing = $bindable(false),
    filling,
    fillKind,
    fillStage,
    fillView,
    fillResult,
    fillEvents,
    generation = 0,
    posterRevision = 0,
    onfill,
    oncancel,
    onretry,
    onlibrary,
    onplace,
    onswap,
    onleave,
    onclosetab,
    onclosesettings,
  }: {
    open: boolean;
    startSection?: SectionId;
    preferPane?: boolean;
    overlay?: Overlay | null;
    kinopoisk: KinopoiskStatus;
    kinopoiskError: string | null;
    fanart: FanartStatus;
    fanartError: string | null;
    fanartReachable: boolean;
    fanartChecking: boolean;
    onfanartkey: (connected: boolean) => void;
    savingAlternative: boolean;
    ontogglealternative: (enabled: boolean) => void;
    importing?: boolean;
    filling: boolean;
    fillKind: FillKind | null;
    fillStage: FillStage | null;
    fillView: FillView | null;
    fillResult: FillResult | null;
    fillEvents: FillEvent[];
    generation?: number;
    posterRevision?: number;
    onfill: (kind: FillKind) => void;
    oncancel: () => void;
    onretry: () => void;
    onlibrary: () => void;
    onplace: (overlay: Overlay) => void;
    onswap: (overlay: Overlay) => void;
    onleave: () => void;
    onclosetab: () => void;
    onclosesettings: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement | null>(null);
  let panel = $state<HTMLDivElement | null>(null);
  let nav = $state<HTMLElement | null>(null);
  let backButton = $state<HTMLButtonElement | null>(null);
  let wipeDialog = $state<HTMLDialogElement | null>(null);
  let wipeInput = $state<HTMLInputElement | null>(null);
  let section = $state<SectionId>("library");
  const wizardOpen = $derived(overlay?.kind === "import");
  const wizardStep = $derived(overlay?.kind === "import" ? overlay.step : 1);
  const wipeOpen = $derived(overlay?.kind === "wipe");
  let libraryNotice = $state<string | null>(null);
  let wiping = $state(false);
  let wipeWord = $state("");
  let movieCount = $state<number | null>(null);
  let dropbox = $state<DropboxLink>({
    link: "off",
    choicePending: false,
    conflicts: [],
    activity: "idle",
    pending: 0,
    lastSyncedAt: null,
    problem: null,
  });
  let dropboxError = $state<string | null>(null);
  let dropboxBusy = $state(false);
  let narrow = $state(false);
  let shown = $state(false);
  // A narrow window cannot hold the section list beside the section.
  // The list opens first; choosing a section replaces it until Back.
  let showPane = $state(false);
  let closing = false;
  let motion = 0;

  const current = $derived(sections.find((item) => item.id === section) ?? sections[0]);

  async function loadDropbox() {
    try {
      dropbox = await api.dropboxStatus();
      dropboxError = null;
    } catch (caught) {
      dropboxError = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  async function loadMovieCount() {
    try {
      const list = await api.listMovies("title", true);
      movieCount = list.total;
    } catch {
      movieCount = null;
    }
  }

  function moviesCopy(count: number): string {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) {
      return `${count} фильм`;
    }
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      return `${count} фильма`;
    }
    return `${count} фильмов`;
  }

  $effect(() => {
    const query = window.matchMedia("(max-width: 720px)");
    const apply = () => {
      narrow = query.matches;
    };
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  });

  $effect(() => {
    const node = dialog;
    const showing = open;
    if (!node) {
      return;
    }
    if (showing) {
      const token = ++motion;
      closing = false;
      void loadDropbox();
      void loadMovieCount();
      if (!node.open) {
        const reduced = reducedMotion();
        shown = reduced;
        node.showModal();
        if (reduced) {
          void tick().then(() => focusCurrent());
          return;
        }
      }
      void reveal(node, token);
      return;
    }
    if (node.open && !closing) {
      closeWipe();
      void hide(node);
    }
  });

  $effect(() => {
    if (!open) {
      return;
    }
    section = startSection;
    showPane = narrow && preferPane;
  });

  $effect(() => {
    if (wipeOpen) {
      wipeWord = "";
      void tick().then(() => {
        if (wipeDialog && !wipeDialog.open) {
          wipeDialog.showModal();
        }
        wipeInput?.focus();
      });
      return;
    }
    closeWipe();
  });

  function reducedMotion(): boolean {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function paint(): Promise<void> {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve());
      });
    });
  }

  // The dialog opens hidden so the backdrop and panel can fade in.
  async function reveal(node: HTMLDialogElement, token: number) {
    await paint();
    if (token !== motion || !node.open) {
      return;
    }
    shown = true;
    await tick();
    focusCurrent();
  }

  // display:none on close cuts the transition, so the fade has to finish first.
  async function hide(node: HTMLDialogElement) {
    const token = ++motion;
    closing = true;
    if (!reducedMotion() && shown) {
      shown = false;
      await fadeEnd(node);
    }
    if (token !== motion) {
      return;
    }
    if (node.open) {
      node.close();
    }
    closing = false;
  }

  function fadeEnd(node: HTMLDialogElement): Promise<void> {
    const panelNode = node.querySelector(".settings-panel");
    if (!(panelNode instanceof HTMLElement)) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let done = false;
      const stop = () => {
        if (done) {
          return;
        }
        done = true;
        panelNode.removeEventListener("transitionend", onEnd);
        window.clearTimeout(timer);
        resolve();
      };
      const onEnd = (event: TransitionEvent) => {
        if (event.target !== panelNode || event.propertyName !== "opacity") {
          return;
        }
        stop();
      };
      panelNode.addEventListener("transitionend", onEnd);
      const timer = window.setTimeout(stop, 280);
    });
  }

  function focusCurrent() {
    if (narrow && showPane) {
      backButton?.focus();
      return;
    }
    const button = nav?.querySelector("[aria-current='true']");
    if (button instanceof HTMLButtonElement) {
      button.focus();
    }
  }

  function chooseSection(id: SectionId) {
    if (!narrow) {
      onswap({ kind: "settings", section: id, pane: false });
      return;
    }
    onplace({ kind: "settings", section: id, pane: true });
    void tick().then(() => backButton?.focus());
  }

  function back() {
    // History still holds the section from the previous pane. Swap keeps this section on the list.
    onswap({ kind: "settings", section, pane: false });
  }

  function cancel(event: Event) {
    event.preventDefault();
    if (narrow && showPane) {
      back();
      return;
    }
    onclosetab();
  }

  function outside(event: MouseEvent) {
    if (wipeOpen || wizardOpen) {
      return;
    }
    const surface = panel;
    if (!(event.target instanceof Node) || surface === null) {
      return;
    }
    if (event.target === surface || surface.contains(event.target)) {
      return;
    }
    onclosetab();
  }

  function closeWipe() {
    wipeWord = "";
    if (wipeDialog?.open) {
      wipeDialog.close();
    }
  }

  function dismissWipe() {
    if (!wiping) {
      onleave();
    }
  }

  async function wipeLibrary() {
    if (wipeWord.trim() !== "уверен" || wiping) {
      return;
    }
    wiping = true;
    libraryNotice = null;
    try {
      await api.clearLibrary();
      onleave();
      libraryNotice = "Все фильмы стёрты.";
      onlibrary();
    } catch (caught) {
      libraryNotice = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      wiping = false;
    }
  }</script>

<dialog
  id="settings-dialog"
  class="settings-dialog"
  class:is-open={shown}
  class:is-pane={narrow && showPane}
  bind:this={dialog}
  aria-labelledby="settings-title"
  oncancel={cancel}
  onclick={outside}
>
  <div class="settings-panel" bind:this={panel}>
    <header class="settings-head">
      <button
        bind:this={backButton}
        class="ghost icon-button settings-back"
        type="button"
        aria-label="К разделам"
        onclick={back}
      >
        <ChevronLeft class="icon" aria-hidden="true" />
      </button>
      <h2 id="settings-title">{narrow && showPane ? current.label : "Настройки"}</h2>
      <button
        class="ghost icon-button settings-close"
        type="button"
        aria-label="Закрыть"
        onclick={onclosetab}
      >
        <X class="icon" aria-hidden="true" />
      </button>
    </header>
    <div class="settings-body">
      <nav
        class="settings-nav"
        aria-label="Разделы настроек"
        bind:this={nav}
        inert={narrow && showPane ? true : undefined}
      >
        {#each sections as item (item.id)}
          {@const Icon = item.icon}
          <button
            type="button"
            aria-current={section === item.id ? "true" : undefined}
            onclick={() => chooseSection(item.id)}
          >
            <Icon class="icon icon-nav" aria-hidden="true" />
            {item.label}
          </button>
        {/each}
      </nav>
      <div
        class="settings-pane"
        id="settings-pane"
        inert={narrow && !showPane ? true : undefined}
      >
        {#key section}
        <div class="settings-pane-body">
        {#if section === "integrations"}
          <IntegrationsPane
            {open}
            bind:kinopoisk
            bind:kinopoiskError
            bind:fanart
            bind:fanartError
            {fanartReachable}
            {fanartChecking}
            {onfanartkey}
            {savingAlternative}
            {ontogglealternative}
            {importing}
            {filling}
            {fillKind}
            {fillStage}
            {fillView}
            {fillResult}
            {fillEvents}
            {generation}
            {posterRevision}
            {onfill}
            {oncancel}
            {onretry}
          />
        {:else if section === "sync"}
          <SyncPane
            bind:dropbox
            bind:dropboxError
            bind:dropboxBusy
            {onlibrary}
          />
        {:else if section === "library"}
          <LibraryPane
            {importing}
            {filling}
            {wiping}
            dropboxOn={dropbox.link === "on"}
            bind:libraryNotice
            {onplace}
          />
        {/if}
        </div>
        {/key}
      </div>
    </div>
  </div>
</dialog>
<ImportWizard
  open={wizardOpen}
  step={wizardStep}
  bind:busy={importing}
  onstep={(step) => onplace({ kind: "import", step })}
  onclose={onclosesettings}
  onback={onleave}
  onimported={() => {
    libraryNotice = "Библиотека обновлена.";
    onlibrary();
  }}
/>
<dialog
  class="wipe-dialog"
  bind:this={wipeDialog}
  aria-labelledby="wipe-title"
  oncancel={(event) => {
    event.preventDefault();
    if (!wiping) {
      dismissWipe();
    }
  }}
>
  <form
    class="wipe-form"
    onsubmit={(event) => {
      event.preventDefault();
      void wipeLibrary();
    }}
  >
    <h2 id="wipe-title">Стереть все фильмы?</h2>
    <p class="source-path">
      {#if movieCount !== null}
        Сейчас в библиотеке {moviesCopy(movieCount)}.
      {/if}
      Назад пути не будет.
      {#if dropbox.link === "on"}
        Копия в облаке тоже будет стёрта.
      {/if}
    </p>
    <label class="wipe-label">
      <span>Введите «уверен»</span>
      <input
        bind:this={wipeInput}
        bind:value={wipeWord}
        type="text"
        autocomplete="off"
      />
    </label>
    <div class="picker-actions">
      <button class="ghost" type="button" disabled={wiping} onclick={dismissWipe}>Отмена</button>
      <button class="danger" type="submit" disabled={wiping || wipeWord.trim() !== "уверен"}>Стереть</button>
    </div>
  </form>
</dialog>
