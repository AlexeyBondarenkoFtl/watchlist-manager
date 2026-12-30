<script lang="ts">
  import {
    api,
    ApiError,
    type ConflictChoice,
    type DropboxLink,
    type FanartStatus,
    type KinopoiskStatus,
    type LibraryChoice,
  } from "$lib/api";
  import { messageFor } from "$lib/messages";
  import { syncStatusCopy } from "$lib/syncCopy";

  let {
    dropbox = $bindable(),
    dropboxError = $bindable(),
    dropboxBusy = $bindable(),
    kinopoisk = $bindable(),
    fanart = $bindable(),
    alternativePosters = $bindable(),
    onlibrary,
  }: {
    dropbox: DropboxLink;
    dropboxError: string | null;
    dropboxBusy: boolean;
    kinopoisk: KinopoiskStatus;
    fanart: FanartStatus;
    alternativePosters: boolean;
    onlibrary: () => void;
  } = $props();

  let confirmDisconnect = $state(false);
  const status = $derived(syncStatusCopy(dropbox));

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
      confirmDisconnect = false;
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
        fanart = await api.fanartStatus();
        alternativePosters = fanart.alternativePosters;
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
        fanart = await api.fanartStatus();
        alternativePosters = fanart.alternativePosters;
      }
    } catch (caught) {
      dropboxError = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      dropboxBusy = false;
    }
  }

  async function resolveAllConflicts(choice: ConflictChoice) {
    if (dropboxBusy) {
      return;
    }
    dropboxBusy = true;
    dropboxError = null;
    const names = dropbox.conflicts.map((conflict) => conflict.name);
    let libraryChanged = false;
    let settingsChanged = false;
    try {
      for (const name of names) {
        const report = await api.resolveDropboxConflict(name, choice);
        libraryChanged = libraryChanged || report.libraryChanged;
        settingsChanged = settingsChanged || report.settingsChanged;
      }
    } catch (caught) {
      dropboxError = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
    const resolveError = dropboxError;
    try {
      await loadDropbox();
      if (libraryChanged || settingsChanged) {
        onlibrary();
      }
      if (settingsChanged) {
        kinopoisk = await api.kinopoiskStatus();
        fanart = await api.fanartStatus();
        alternativePosters = fanart.alternativePosters;
      }
    } catch (caught) {
      dropboxError = resolveError ?? messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      if (resolveError) {
        dropboxError = resolveError;
      }
      dropboxBusy = false;
    }
  }

  function conflictTitle(name: string): string {
    return name === "settings.json" ? "Настройки API" : name;
  }
</script>

<div class="kinopoisk-heading">
  <h3>Синхронизация</h3>
  <span role="status" class:is-on={dropbox.link === "on"}>
    {dropbox.link === "on" ? status.title : "Не подключено"}
  </span>
</div>
{#if dropbox.link === "on" && status.detail}
  <p class="source-path">{status.detail}</p>
{/if}
{#if dropbox.link === "off"}
  <p class="source-path">
    Без Dropbox библиотека остаётся в этом браузере. Подключение нужно только чтобы открыть тот же список на другом устройстве.
  </p>
  <button class="primary sync-connect" type="button" disabled={dropboxBusy} onclick={() => void connectDropbox()}>
    Подключить Dropbox
  </button>
{:else if confirmDisconnect}
  <div class="integration-confirm" role="alertdialog" aria-labelledby="dropbox-off-title">
    <p id="dropbox-off-title">
      Список останется в этом браузере. Синхронизация с Dropbox остановится, пока вы снова его не подключите.
    </p>
    <div class="integration-confirm-actions">
      <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => (confirmDisconnect = false)}>Отмена</button>
      <button class="danger" type="button" disabled={dropboxBusy} onclick={() => void disconnectDropbox()}>
        Отключить
      </button>
    </div>
  </div>
{:else}
  <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => (confirmDisconnect = true)}>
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
{#if dropbox.conflicts.length > 1}
  <p class="source-path">Несколько конфликтов. Можно выбрать сразу для всех.</p>
  <div class="settings-actions">
    <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => void resolveAllConflicts("local")}>
      Оставить все версии этого браузера
    </button>
    <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => void resolveAllConflicts("remote")}>
      Взять все из Dropbox
    </button>
    {#if dropbox.conflicts.every((conflict) => conflict.name !== "settings.json")}
      <button class="ghost" type="button" disabled={dropboxBusy} onclick={() => void resolveAllConflicts("both")}>
        Сохранить обе для всех
      </button>
    {/if}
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
