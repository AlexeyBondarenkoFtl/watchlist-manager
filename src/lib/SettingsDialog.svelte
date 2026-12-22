<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import CloudSync from "@lucide/svelte/icons/cloud-sync";
  import DatabaseZap from "@lucide/svelte/icons/database-zap";
  import FileDown from "@lucide/svelte/icons/file-down";
  import FileUp from "@lucide/svelte/icons/file-up";
  import FolderOpen from "@lucide/svelte/icons/folder-open";
  import Palette from "@lucide/svelte/icons/palette";
  import Plug from "@lucide/svelte/icons/plug";
  import X from "@lucide/svelte/icons/x";
  import type { LucideIcon } from "@lucide/svelte";
  import { tick } from "svelte";
  import {
    api,
    ApiError,
    type ConflictChoice,
    type DropboxLink,
    type KinopoiskStatus,
    type LibraryChoice,
    type PosterProgress,
  } from "$lib/api";
  import { messageFor } from "$lib/messages";

  type SectionId = "appearance" | "exchange" | "sync" | "integrations";

  const sections: { id: SectionId; label: string; icon: LucideIcon }[] = [
    { id: "appearance", label: "Внешний вид", icon: Palette },
    { id: "exchange", label: "Импорт/экспорт", icon: DatabaseZap },
    { id: "sync", label: "Синхронизация", icon: CloudSync },
    { id: "integrations", label: "Интеграции", icon: Plug },
  ];

  let {
    open,
    startSection = "appearance",
    notice,
    kinopoisk = $bindable(),
    kinopoiskError = $bindable(),
    importing,
    filling,
    progress,
    posterNotice,
    onposters,
    onclose,
    onfiles,
    onexport,
    onlibrary,
  }: {
    open: boolean;
    startSection?: SectionId;
    notice: string | null;
    kinopoisk: KinopoiskStatus;
    kinopoiskError: string | null;
    importing: boolean;
    filling: boolean;
    progress: PosterProgress | null;
    posterNotice: string;
    onposters: () => void;
    onclose: () => void;
    onfiles: (input: HTMLInputElement) => void;
    onexport: () => void;
    onlibrary: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement | null>(null);
  let panel = $state<HTMLDivElement | null>(null);
  let nav = $state<HTMLElement | null>(null);
  let backButton = $state<HTMLButtonElement | null>(null);
  let fileInput = $state<HTMLInputElement | null>(null);
  let folderInput = $state<HTMLInputElement | null>(null);
  let section = $state<SectionId>("appearance");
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
      section = startSection;
      void loadDropbox();
      if (!node.open) {
        showPane = narrow && startSection !== "appearance";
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
      void hide(node);
    }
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
    section = id;
    if (!narrow) {
      return;
    }
    showPane = true;
    void tick().then(() => backButton?.focus());
  }

  function back() {
    showPane = false;
    void tick().then(() => focusCurrent());
  }

  function cancel(event: Event) {
    event.preventDefault();
    if (narrow && showPane) {
      back();
      return;
    }
    onclose();
  }

  function outside(event: MouseEvent) {
    const surface = panel;
    if (!(event.target instanceof Node) || surface === null) {
      return;
    }
    if (event.target === surface || surface.contains(event.target)) {
      return;
    }
    onclose();
  }

  function onFiles(event: Event) {
    const input = event.currentTarget;
    if (input instanceof HTMLInputElement) {
      onfiles(input);
    }
  }
</script>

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
        onclick={onclose}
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
        <h3>{current.label}</h3>
        {#if section === "integrations"}
          <div class="kinopoisk-heading">
            <a href="https://kinopoiskapiunofficial.tech/" target="_blank" rel="noreferrer">Кинопоиск</a>
            <span role="status">
              {checking ? "Проверка…" : kinopoisk === "connected" ? "Подключено" : kinopoisk === "invalid" ? "Ключ недействителен" : "Не подключено"}
            </span>
          </div>
          <p class="source-path">
            Кинопоиск получает текст поиска, а при загрузке обложек — названия и годы фильмов.
            Ключ хранится в этом браузере, не входит в экспорт и при подключённом Dropbox пишется в settings.json.
            Бесплатный лимит — 500 запросов в сутки.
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
            <span>Dropbox</span>
            <span role="status">{dropbox.link === "on" ? "Подключено" : "Не подключено"}</span>
          </div>
          <p class="source-path">
            Фильмы хранятся в папке приложения Watchlist1337. Ключ Кинопоиска лежит отдельно в settings.json.
            Токен Dropbox остаётся в этом браузере.
          </p>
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
                <pre>{conflict.localText ?? "Удалено в этом браузере"}</pre>
                <pre>{conflict.remoteText ?? "Удалено в Dropbox"}</pre>
              </div>
              <div class="settings-actions">
                <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => void resolveConflict(conflict.name, "local")}>
                  Оставить эту версию
                </button>
                <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => void resolveConflict(conflict.name, "remote")}>
                  Взять из Dropbox
                </button>
                {#if conflict.name !== "settings.json"}
                  <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => void resolveConflict(conflict.name, "both")}>
                    Сохранить обе
                  </button>
                {/if}
              </div>
            </div>
          {/each}
          {#if dropboxError}
            <p class="banner" role="alert">{dropboxError}</p>
          {/if}
        {:else if section === "exchange"}
          <p class="source-path">Импорт заменяет библиотеку.</p>
          {#if notice}
            <p class="banner">{notice}</p>
          {/if}
          <div class="settings-actions">
            <button class="ghost" type="button" disabled={importing || filling} onclick={() => fileInput?.click()}>
              <FileUp class="icon" aria-hidden="true" />
              Импорт
            </button>
            <button class="ghost" type="button" disabled={importing || filling} onclick={() => folderInput?.click()}>
              <FolderOpen class="icon" aria-hidden="true" />
              Папка
            </button>
            <button class="ghost" type="button" onclick={() => void onexport()}>
              <FileDown class="icon" aria-hidden="true" />
              Экспорт
            </button>
          </div>
        {/if}
      </div>
    </div>
    <input
      bind:this={fileInput}
      type="file"
      multiple
      accept=".md,.zip,text/markdown,application/zip"
      hidden
      onchange={onFiles}
    />
    <input
      bind:this={folderInput}
      type="file"
      multiple
      webkitdirectory
      hidden
      onchange={onFiles}
    />
  </div>
</dialog>
