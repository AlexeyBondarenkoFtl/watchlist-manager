<script lang="ts">
  import ClipboardPaste from "@lucide/svelte/icons/clipboard-paste";
  import FileUp from "@lucide/svelte/icons/file-up";
  import FolderOpen from "@lucide/svelte/icons/folder-open";
  import { tick } from "svelte";
  import {
    api,
    ApiError,
    type ImportKind,
    type ImportPreview,
    type ImportProgress,
  } from "$lib/api";
  import { messageFor } from "$lib/messages";
  import { filesForImport, readTransfer, type TransferFile } from "$lib/transfer";

  type FormatId = "list" | "folder" | "csv" | "xlsx";

  const formats: {
    id: FormatId;
    kind: ImportKind;
    label: string;
    hint: string;
    sample: string;
  }[] = [
    {
      id: "list",
      kind: "list",
      label: "Список в одном .md файле",
      hint: "Один Markdown-файл со списком. Можно вставить текст.",
      sample: `# Фильмы

- Дюна (2021)
  просмотрен: нет
  теги: фантастика
- Прибытие (2016)
  просмотрен: да`,
    },
    {
      id: "folder",
      kind: "folder",
      label: "Папка с .md файлами",
      hint: "Каждый фильм — отдельный Markdown с шапкой YAML.",
      sample: `---
title: Дюна
year: 2021
watched: false
tags:
  - фантастика
---`,
    },
    {
      id: "csv",
      kind: "table",
      label: "Таблица .csv",
      hint: "Первая строка — заголовки. Дальше по фильму в строке.",
      sample: `title,year,watched,tags
Дюна,2021,false,фантастика
Прибытие,2016,true,драма`,
    },
    {
      id: "xlsx",
      kind: "table",
      label: "Таблица .xlsx",
      hint: "Первая строка — заголовки. Дальше по фильму в строке.",
      sample: `title    year    watched    tags
Дюна     2021    false      фантастика
Прибытие 2016    true       драма`,
    },
  ];

  let {
    open,
    step = 1,
    busy = $bindable(false),
    onclose,
    onback,
    onstep,
    onimported,
  }: {
    open: boolean;
    step?: 1 | 2 | 3;
    busy?: boolean;
    onclose: () => void;
    onback: () => void;
    onstep: (step: 1 | 2 | 3) => void;
    onimported: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement | null>(null);
  let fileInput = $state<HTMLInputElement | null>(null);
  let folderInput = $state<HTMLInputElement | null>(null);
  let pasteField = $state<HTMLTextAreaElement | null>(null);
  let format = $state<FormatId | null>(null);
  let files = $state<TransferFile[]>([]);
  let pasted = $state("");
  let preview = $state<ImportPreview | null>(null);
  let progress = $state<ImportProgress | null>(null);
  let error = $state<string | null>(null);
  let parsing = $state(false);
  let applying = $state(false);
  let movieCount = $state<number | null>(null);

  const chosen = $derived(formats.find((item) => item.id === format) ?? null);
  const kind = $derived(chosen?.kind ?? null);
  const canLeaveSource = $derived(
    kind === "list" ? pasted.trim() !== "" || files.length > 0 : files.length > 0,
  );
  const accept = $derived(
    format === "list" || format === "folder"
      ? ".md,.zip,text/markdown,application/zip"
      : format === "xlsx"
        ? ".xlsx,.zip,application/zip,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : ".csv,.zip,text/csv,application/zip",
  );

  $effect(() => {
    const node = dialog;
    const showing = open;
    if (!node) {
      return;
    }
    if (showing && !node.open) {
      reset();
      void loadMovieCount();
      node.showModal();
      return;
    }
    if (!showing && node.open) {
      node.close();
    }
  });

  function reset() {
    format = null;
    files = [];
    pasted = "";
    preview = null;
    progress = null;
    error = null;
    parsing = false;
    applying = false;
    busy = false;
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

  function cancel(event: Event) {
    event.preventDefault();
    if (parsing || applying) {
      return;
    }
    if (step === 1) {
      onclose();
      return;
    }
    back();
  }

  function back() {
    if (parsing || applying) {
      return;
    }
    error = null;
    onback();
  }

  $effect(() => {
    if (step < 3) {
      preview = null;
      progress = null;
    }
  });

  function choose(id: FormatId) {
    if (format !== id) {
      files = [];
      pasted = "";
      preview = null;
    }
    format = id;
  }

  async function next() {
    if (step === 1 && kind !== null) {
      onstep(2);
      error = null;
      await tick();
      if (kind === "list") {
        pasteField?.focus();
      }
      return;
    }
    if (step === 2 && canLeaveSource) {
      await parse();
    }
  }

  async function takeFiles(input: HTMLInputElement) {
    const picked = input.files === null ? [] : [...input.files];
    input.value = "";
    if (picked.length === 0) {
      return;
    }
    error = null;
    try {
      files = await readTransfer(picked);
      if (kind === "list") {
        pasted = "";
      }
    } catch {
      error = "Не удалось прочитать выбранные файлы.";
    }
  }

  async function pasteClipboard() {
    error = null;
    try {
      pasted = await navigator.clipboard.readText();
      files = [];
    } catch {
      error = "Не удалось прочитать буфер обмена.";
    }
  }

  async function parse() {
    if (kind === null || parsing) {
      return;
    }
    parsing = true;
    busy = true;
    error = null;
    preview = null;
    progress = { done: 0, total: 0 };
    onstep(3);
    try {
      const incoming = filesForImport(kind, files);
      preview = await api.prepareImport(kind, incoming, kind === "list" ? pasted : "", (report) => {
        progress = report;
      });
    } catch (caught) {
      error =
        caught instanceof ApiError
          ? messageFor(caught.code)
          : "Не удалось разобрать выбранные данные.";
    } finally {
      parsing = false;
      busy = false;
    }
  }

  async function finish() {
    if (preview === null || preview.imported === 0 || applying) {
      return;
    }
    applying = true;
    busy = true;
    error = null;
    try {
      const report = await api.importLibrary(preview.documents);
      if (report.stored === 0) {
        error = "Не удалось записать фильмы.";
        return;
      }
      onimported();
      onclose();
    } catch (caught) {
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      applying = false;
      busy = false;
    }
  }

  function fileLabel(): string {
    if (files.length === 0) {
      return "Файл не выбран";
    }
    if (files.length === 1) {
      return files[0]?.name ?? "Файл не выбран";
    }
    return `Выбрано файлов: ${files.length}`;
  }
</script>

<dialog
  class="import-wizard"
  bind:this={dialog}
  aria-labelledby="import-wizard-title"
  oncancel={cancel}
>
  <div class="import-wizard-panel">
    <header class="import-wizard-head">
      <h2 id="import-wizard-title">Импорт</h2>
      <p class="source-path">Шаг {step} из 3</p>
    </header>

    {#if step === 1}
      <p class="banner is-warn" role="status">Текущая библиотека будет заменена.</p>
      <p class="source-path">В каком виде у вас хранятся фильмы?</p>
      <div class="format-choices">
        {#each formats as item (item.id)}
          <button
            class="format-card"
            type="button"
            aria-pressed={format === item.id}
            onclick={() => choose(item.id)}
          >
            <span class="format-card-title">{item.label}</span>
            <span class="source-path">{item.hint}</span>
            <pre class="format-preview">{item.sample}</pre>
          </button>
        {/each}
      </div>
    {:else if step === 2}
      <p class="source-path">{chosen?.label}. Можно выбрать файл или архив с этим файлом.</p>
      <div class="settings-actions">
        <button class="ghost" type="button" onclick={() => fileInput?.click()}>
          <FileUp class="icon" aria-hidden="true" />
          Выбрать файл
        </button>
        {#if kind === "folder"}
          <button class="ghost" type="button" onclick={() => folderInput?.click()}>
            <FolderOpen class="icon" aria-hidden="true" />
            Выбрать папку
          </button>
        {/if}
      </div>
      <p class="source-path">{fileLabel()}</p>
      {#if kind === "list"}
        <label class="import-paste">
          <span>Или вставьте список</span>
          <textarea
            bind:this={pasteField}
            bind:value={pasted}
            rows="10"
            oninput={() => {
              if (pasted.trim() !== "") {
                files = [];
              }
            }}
          ></textarea>
        </label>
        <button class="ghost" type="button" onclick={() => void pasteClipboard()}>
          <ClipboardPaste class="icon" aria-hidden="true" />
          Вставить из буфера
        </button>
      {/if}
    {:else}
      {#if parsing}
        <p class="source-path" role="status">Разбираем данные…</p>
        {#if progress}
          <progress aria-label="Разбор импорта" value={progress.done} max={progress.total || 1}></progress>
          <p class="source-path">Обработано {progress.done} из {progress.total}</p>
        {/if}
      {:else if preview}
        <p role="status">
          Удалось импортировать: {preview.imported}. Не удалось: {preview.failed}.
        </p>
        {#if preview.errors.length > 0}
          <ul class="import-errors">
            {#each preview.errors as item, index (index)}
              <li>{item}</li>
            {/each}
          </ul>
        {/if}
        {#if preview.imported === 0}
          <p class="banner">Нет фильмов, которые можно записать. Библиотека не изменится.</p>
        {:else}
          <p class="source-path">
            {#if movieCount !== null}
              Сейчас в библиотеке {moviesCopy(movieCount)}.
            {/if}
            После замены будет {moviesCopy(preview.imported)}.
          </p>
        {/if}
      {/if}
    {/if}

    {#if error}
      <p class="banner" role="alert">{error}</p>
    {/if}

    <div class="picker-actions">
      {#if step === 1}
        <button class="ghost" type="button" disabled={parsing || applying} onclick={onclose}>Отмена</button>
        <button class="primary" type="button" disabled={format === null} onclick={() => void next()}>Далее</button>
      {:else if step === 2}
        <button class="ghost" type="button" onclick={back}>Назад</button>
        <button class="primary" type="button" disabled={!canLeaveSource} onclick={() => void next()}>Далее</button>
      {:else}
        <button class="ghost" type="button" disabled={parsing || applying} onclick={back}>Назад</button>
        <button
          class="primary"
          type="button"
          disabled={parsing || applying || preview === null || preview.imported === 0}
          onclick={() => void finish()}
        >
          Заменить библиотеку
        </button>
      {/if}
    </div>
  </div>
  <input
    bind:this={fileInput}
    type="file"
    multiple={kind === "folder"}
    {accept}
    hidden
    onchange={(event) => {
      const input = event.currentTarget;
      if (input instanceof HTMLInputElement) {
        void takeFiles(input);
      }
    }}
  />
  <input
    bind:this={folderInput}
    type="file"
    multiple
    webkitdirectory
    hidden
    onchange={(event) => {
      const input = event.currentTarget;
      if (input instanceof HTMLInputElement) {
        void takeFiles(input);
      }
    }}
  />
</dialog>
