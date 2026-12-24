<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import CloudSync from "@lucide/svelte/icons/cloud-sync";
  import Copy from "@lucide/svelte/icons/copy";
  import FileDown from "@lucide/svelte/icons/file-down";
  import Library from "@lucide/svelte/icons/library";
  import Plug from "@lucide/svelte/icons/plug";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import X from "@lucide/svelte/icons/x";
  import type { LucideIcon } from "@lucide/svelte";
  import { tick } from "svelte";
  import {
    api,
    ApiError,
    type ConflictChoice,
    type DropboxLink,
    type ExportKind,
    type KinopoiskStatus,
    type LibraryChoice,
    type PosterProgress,
  } from "$lib/api";
  import ImportWizard from "$lib/ImportWizard.svelte";
  import { importPrompt } from "$lib/importPrompt";
  import { messageFor } from "$lib/messages";
  import type { Overlay, SettingsSection } from "$lib/place";
  import { saveArchive, saveText, saveXlsx, saveZip, textBytes } from "$lib/transfer";
  import { xlsxFromRows } from "$lib/xlsx";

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
    importing = $bindable(false),
    filling,
    progress,
    posterNotice,
    generation = 0,
    onposters,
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
    importing?: boolean;
    filling: boolean;
    progress: PosterProgress | null;
    posterNotice: string;
    generation?: number;
    onposters: () => void;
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
  let promptHelp = $state<HTMLSpanElement | null>(null);
  let section = $state<SectionId>("library");
  const wizardOpen = $derived(overlay?.kind === "import");
  const wizardStep = $derived(overlay?.kind === "import" ? overlay.step : 1);
  const wipeOpen = $derived(overlay?.kind === "wipe");
  let libraryNotice = $state<string | null>(null);
  let promptTipOpen = $state(false);
  let exporting = $state(false);
  let wiping = $state(false);
  let wipeWord = $state("");
  let apiKey = $state("");
  let checking = $state(false);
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
  let posterFilled = $state<number | null>(null);
  let posterTotal = $state(0);
  let posterCountRequest = 0;
  let narrow = $state(false);
  let shown = $state(false);
  // A narrow window cannot hold the section list beside the section.
  // The list opens first; choosing a section replaces it until Back.
  let showPane = $state(false);
  let closing = false;
  let motion = 0;

  const current = $derived(sections.find((item) => item.id === section) ?? sections[0]);

  async function loadPosterCount() {
    const current = ++posterCountRequest;
    try {
      const list = await api.listMovies("title", true);
      if (current !== posterCountRequest) {
        return;
      }
      posterTotal = list.total;
      posterFilled = list.movies.filter((movie) => Boolean(movie.posterUrl)).length;
    } catch {
      if (current !== posterCountRequest) {
        return;
      }
      posterFilled = null;
      posterTotal = 0;
    }
  }

  async function loadDropbox() {
    try {
      dropbox = await api.dropboxStatus();
      dropboxError = null;
    } catch (caught) {
      dropboxError = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  async function connectDropbox() {
    if (dropboxBusy) {
      return;
    }
    dropboxBusy = true;
    dropboxError = null;
    try {
      window.location.assign(await api.beginDropboxConnect(window.location.origin));
    } catch (caught) {
      dropboxError = messageFor(caught instanceof ApiError ? caught.code : "io");
      dropboxBusy = false;
    }
  }

  async function disconnectDropbox() {
    if (dropboxBusy) {
      return;
    }
    dropboxBusy = true;
    dropboxError = null;
    try {
      await api.disconnectDropbox();
      await loadDropbox();
      onlibrary();
    } catch (caught) {
      dropboxError = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      dropboxBusy = false;
    }
  }

  async function chooseLibrary(choice: LibraryChoice) {
    if (dropboxBusy) {
      return;
    }
    dropboxBusy = true;
    dropboxError = null;
    try {
      const report = await api.chooseDropboxLibrary(choice);
      await loadDropbox();
      if (report.libraryChanged || report.settingsChanged) {
        onlibrary();
      }
      if (report.settingsChanged) {
        kinopoisk = await api.kinopoiskStatus();
      }
    } catch (caught) {
      dropboxError = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      dropboxBusy = false;
    }
  }

  async function resolveConflict(name: string, choice: ConflictChoice) {
    if (dropboxBusy) {
      return;
    }
    dropboxBusy = true;
    dropboxError = null;
    try {
      const report = await api.resolveDropboxConflict(name, choice);
      await loadDropbox();
      if (report.libraryChanged || report.settingsChanged) {
        onlibrary();
      }
      if (report.settingsChanged) {
        kinopoisk = await api.kinopoiskStatus();
      }
    } catch (caught) {
      dropboxError = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      dropboxBusy = false;
    }
  }

  function conflictTitle(name: string): string {
    return name === "settings.json" ? "Ключ Кинопоиска" : name;
  }

  async function saveKey(key: string | null) {
    if (checking || filling || key === "") {
      return;
    }
    checking = true;
    kinopoiskError = null;
    try {
      await api.saveKinopoiskKey(key);
      kinopoisk = key === null ? "off" : "connected";
      apiKey = "";
    } catch (caught) {
      kinopoiskError = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      checking = false;
    }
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
      apiKey = "";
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
    const showing = open;
    const stamp = generation;
    const busy = filling;
    if (!showing || busy) {
      return;
    }
    void stamp;
    void loadPosterCount();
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
      const timer = window.setTimeout(stop, 500);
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
    onleave();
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
    const surface = panel;
    if (!(event.target instanceof Node) || surface === null) {
      return;
    }
    if (event.target === surface || surface.contains(event.target)) {
      return;
    }
    onclosetab();
  }

  $effect(() => {
    if (!promptTipOpen) {
      return;
    }
    const root = promptHelp;
    const close = (event: PointerEvent) => {
      if (root && event.target instanceof Node && root.contains(event.target)) {
        return;
      }
      promptTipOpen = false;
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  });

  async function copyImportPrompt() {
    libraryNotice = null;
    try {
      await navigator.clipboard.writeText(importPrompt);
      libraryNotice = "Промт скопирован.";
    } catch {
      libraryNotice = "Не удалось скопировать промт.";
    }
  }

  async function exportKind(kind: ExportKind, mode: "file" | "archive" | "clipboard") {
    if (exporting || importing || filling) {
      return;
    }
    exporting = true;
    libraryNotice = null;
    try {
      const payload = await api.exportLibrary(kind);
      if (kind === "folder") {
        saveZip(payload.documents, "watchlist.zip");
      } else if (kind === "list") {
        if (mode === "clipboard") {
          await navigator.clipboard.writeText(payload.text);
          libraryNotice = "Список скопирован.";
        } else if (mode === "archive") {
          saveArchive([{ name: "watchlist.md", bytes: textBytes(payload.text) }]);
        } else {
          saveText(payload.text, "watchlist.md", "text/markdown");
        }
      } else if (mode === "archive") {
        saveArchive([{ name: "watchlist.csv", bytes: textBytes(payload.text) }]);
      } else {
        saveText(payload.text, "watchlist.csv", "text/csv");
      }
    } catch (caught) {
      libraryNotice = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      exporting = false;
    }
  }

  async function exportTableXlsx(mode: "file" | "archive") {
    if (exporting || importing || filling) {
      return;
    }
    exporting = true;
    libraryNotice = null;
    try {
      const payload = await api.exportLibrary("table");
      if (mode === "archive") {
        saveArchive([{ name: "watchlist.xlsx", bytes: xlsxFromRows(payload.rows) }]);
      } else {
        saveXlsx(payload.rows);
      }
    } catch (caught) {
      libraryNotice = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      exporting = false;
    }
  }

  function openWipe() {
    onplace({ kind: "wipe" });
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
        aria-label="Настройки"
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
      <nav class="settings-nav" aria-label="Разделы настроек" bind:this={nav}>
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
      <div class="settings-pane" id="settings-pane">
        {#if section === "integrations"}
          <div class="kinopoisk-heading">
            <h3>
              <a href="https://kinopoiskapiunofficial.tech/" target="_blank" rel="noreferrer">Kinopoisk Api Unofficial</a>
            </h3>
            <span role="status" class:is-on={kinopoisk === "connected" && !checking}>
              {checking ? "Проверка…" : kinopoisk === "connected" ? "Подключено" : kinopoisk === "invalid" ? "Ключ недействителен" : "Не подключено"}
            </span>
          </div>
          <p class="source-path">
            Интеграция Kinopoisk Api Unofficial добавляется фильмам обложки и помогает при поиске.
            Бесплатный тариф — 500 запросов в сутки.
          </p>
          <form class="kinopoisk-key" onsubmit={(event) => {
            event.preventDefault();
            void saveKey(apiKey.trim());
          }}>
            <input
              type="password"
              aria-label="API-ключ Кинопоиска"
              autocomplete="off"
              placeholder={kinopoisk === "off" ? "API-ключ" : "Новый API-ключ"}
              bind:value={apiKey}
              disabled={checking || filling}
            />
            <button class="primary" disabled={checking || filling || !apiKey.trim()}>Проверить и сохранить</button>
            {#if kinopoisk !== "off"}
              <button class="ghost" type="button" disabled={checking || filling} onclick={() => void saveKey(null)}>
                Удалить ключ
              </button>
            {/if}
          </form>
          {#if kinopoiskError}
            <p class="banner" role="alert">{kinopoiskError}</p>
          {/if}
          <button
            class="ghost"
            type="button"
            disabled={kinopoisk !== "connected" || checking || filling || importing}
            onclick={onposters}
          >
            Загрузить обложки
          </button>
          {#if posterFilled !== null}
            <p class="source-path">Обложки: {posterFilled} из {posterTotal}</p>
          {/if}
          <div class="source-path" role="status">
            {#if filling && progress}
              {@const done = progress.added + progress.skipped + progress.failed}
              <progress aria-label="Загрузка обложек" value={done} max={progress.total || 1}></progress>
              Обработано {done} из {progress.total}
            {:else if filling}
              Читаем библиотеку…
            {:else}
              {posterNotice || "Только для фильмов без обложки во всей библиотеке."}
            {/if}
          </div>
        {:else if section === "sync"}
          <div class="kinopoisk-heading">
            <h3>Dropbox</h3>
            <span role="status" class:is-on={dropbox.link === "on"}>
              {dropbox.link === "on" ? "Подключено" : "Не подключено"}
            </span>
          </div>
          {#if dropbox.link === "off"}
            <button class="primary" type="button" disabled={dropboxBusy} onclick={() => void connectDropbox()}>
              Подключить Dropbox
            </button>
          {:else}
            <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => void disconnectDropbox()}>
              Отключить Dropbox
            </button>
          {/if}
          {#if dropbox.choicePending}
            <p class="source-path">В этом браузере и в Dropbox уже есть фильмы. Выберите, как объединить библиотеки.</p>
            <div class="settings-actions">
              <button class="primary" type="button" disabled={dropboxBusy} onclick={() => void chooseLibrary("merge")}>
                Объединить
              </button>
              <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => void chooseLibrary("local")}>
                Оставить библиотеку этого браузера
              </button>
              <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => void chooseLibrary("remote")}>
                Взять библиотеку из Dropbox
              </button>
            </div>
          {/if}
          {#each dropbox.conflicts as conflict (conflict.name)}
            <div class="sync-conflict">
              <p class="source-path">Конфликт: {conflictTitle(conflict.name)}</p>
              <div class="sync-versions">
                <div class="sync-version">
                  <p class="sync-version-label">Этот браузер</p>
                  <pre>{conflict.localText ?? "Удалено в этом браузере"}</pre>
                  <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => void resolveConflict(conflict.name, "local")}>
                    Оставить эту версию
                  </button>
                </div>
                <div class="sync-version">
                  <p class="sync-version-label">Dropbox</p>
                  <pre>{conflict.remoteText ?? "Удалено в Dropbox"}</pre>
                  <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => void resolveConflict(conflict.name, "remote")}>
                    Взять из Dropbox
                  </button>
                </div>
              </div>
              {#if conflict.name !== "settings.json"}
                <div class="settings-actions">
                  <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => void resolveConflict(conflict.name, "both")}>
                    Сохранить обе
                  </button>
                </div>
              {/if}
            </div>
          {/each}
          {#if dropboxError}
            <p class="banner" role="alert">{dropboxError}</p>
          {/if}
        {:else if section === "library"}
          {#if libraryNotice}
            <p class="banner">{libraryNotice}</p>
          {/if}
          <section class="library-block">
            <h3>Импорт</h3>
            <p class="source-path">Импорт заменяет библиотеку.</p>
            <button class="primary" type="button" disabled={importing || filling || wiping} onclick={() => onplace({ kind: "import", step: 1 })}>
              Импортировать
            </button>
            <div class="import-prompt-row">
              <button class="ghost" type="button" onclick={() => void copyImportPrompt()}>
                <Copy class="icon" aria-hidden="true" />
                Скопировать промт
              </button>
              <span class="import-help" class:is-open={promptTipOpen} bind:this={promptHelp}>
                <button
                  class="import-help-button"
                  type="button"
                  aria-expanded={promptTipOpen}
                  aria-label="Что копирует эта кнопка"
                  onclick={() => (promptTipOpen = !promptTipOpen)}
                >?</button>
                <span class="import-tip" role="tooltip">
                  Копирует промт который поможет преобразовать ваши данные в подходящий формат
                </span>
              </span>
            </div>
          </section>
          <section class="library-block">
            <h3>Экспорт</h3>
            <div class="export-group">
              <p class="export-label">Список в одном <code>.md</code> файле</p>
              <div class="export-row">
                <button class="ghost" type="button" disabled={exporting || importing} onclick={() => void exportKind("list", "file")}>
                  <FileDown class="icon" aria-hidden="true" />
                  Скачать <code>.md</code>
                </button>
                <button class="ghost" type="button" disabled={exporting || importing} onclick={() => void exportKind("list", "archive")}>
                  Скачать <code>.zip</code>
                </button>
                <button class="ghost" type="button" disabled={exporting || importing} onclick={() => void exportKind("list", "clipboard")}>
                  <Copy class="icon" aria-hidden="true" />
                  Скопировать
                </button>
              </div>
            </div>
            <div class="export-group">
              <p class="export-label">Папка с <code>.md</code> файлами</p>
              <div class="export-row">
                <button class="ghost" type="button" disabled={exporting || importing} onclick={() => void exportKind("folder", "archive")}>
                  <FileDown class="icon" aria-hidden="true" />
                  Скачать <code>.zip</code>
                </button>
              </div>
            </div>
            <div class="export-group">
              <p class="export-label">Таблица <code>.csv</code></p>
              <div class="export-row">
                <button class="ghost" type="button" disabled={exporting || importing} onclick={() => void exportKind("table", "file")}>
                  Скачать <code>.csv</code>
                </button>
                <button class="ghost" type="button" disabled={exporting || importing} onclick={() => void exportKind("table", "archive")}>
                  Скачать <code>.zip</code>
                </button>
              </div>
            </div>
            <div class="export-group">
              <p class="export-label">Таблица <code>.xlsx</code></p>
              <div class="export-row">
                <button class="ghost" type="button" disabled={exporting || importing} onclick={() => void exportTableXlsx("file")}>
                  Скачать <code>.xlsx</code>
                </button>
                <button class="ghost" type="button" disabled={exporting || importing} onclick={() => void exportTableXlsx("archive")}>
                  Скачать <code>.zip</code>
                </button>
              </div>
            </div>
          </section>
          <section class="library-block">
            <h3>Удаление данных</h3>
            <p class="source-path">Стирает все фильмы, и в браузере, и в облаке, назад пути не будет.</p>
            <button class="ghost wipe-open" type="button" disabled={importing || filling || wiping} onclick={openWipe}>
              <Trash2 class="icon" aria-hidden="true" />
              Стереть все данные
            </button>
          </section>
        {/if}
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
    <h2 id="wipe-title">Вы уверены?</h2>
    <p class="source-path">Введите «уверен», чтобы стереть все фильмы.</p>
    <input
      bind:this={wipeInput}
      bind:value={wipeWord}
      type="text"
      autocomplete="off"
      aria-label="Подтверждение удаления"
    />
    <div class="picker-actions">
      <button class="ghost" type="button" disabled={wiping} onclick={dismissWipe}>Нет</button>
      <button class="primary" type="submit" disabled={wiping || wipeWord.trim() !== "уверен"}>Да</button>
    </div>
  </form>
</dialog>
