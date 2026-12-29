<script lang="ts">
  import Copy from "@lucide/svelte/icons/copy";
  import FileDown from "@lucide/svelte/icons/file-down";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { api, ApiError, type ExportKind } from "$lib/api";
  import { importPrompt } from "$lib/importPrompt";
  import { messageFor } from "$lib/messages";
  import type { Overlay } from "$lib/place";
  import { saveArchive, saveText, saveXlsx, saveZip, textBytes } from "$lib/transfer";
  import { xlsxFromRows } from "$lib/xlsx";

  let {
    importing = false,
    filling,
    wiping,
    libraryNotice = $bindable(null),
    onplace,
  }: {
    importing?: boolean;
    filling: boolean;
    wiping: boolean;
    libraryNotice?: string | null;
    onplace: (overlay: Overlay) => void;
  } = $props();
  let promptTipOpen = $state(false);
  let promptHelp = $state<HTMLSpanElement | null>(null);
  let exporting = $state(false);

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
</script>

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
  <button class="ghost wipe-open" type="button" disabled={importing || filling || wiping} onclick={() => onplace({ kind: "wipe" })}>
    <Trash2 class="icon" aria-hidden="true" />
    Стереть все данные
  </button>
</section>
