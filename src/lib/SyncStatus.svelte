<script lang="ts">
  import CloudSync from "@lucide/svelte/icons/cloud-sync";
  import type { DropboxLink } from "$lib/api";
  import { messageFor } from "$lib/messages";

  let {
    dropbox,
    onclick,
  }: {
    dropbox: DropboxLink;
    onclick: () => void;
  } = $props();

  const copy = $derived(statusCopy(dropbox));
  const tone = $derived(statusTone(dropbox));
  const label = $derived(copy.detail === "" ? copy.title : `${copy.title} ${copy.detail}`);

  function statusCopy(link: DropboxLink): { title: string; detail: string } {
    if (link.activity === "syncing") {
      return { title: "Синхронизация…", detail: "" };
    }
    if (link.problem === "dropbox_unavailable") {
      return {
        title: messageFor("dropbox_unavailable"),
        detail: link.pending > 0 ? pendingCopy(link.pending) : "",
      };
    }
    if (link.problem === "dropbox_auth" || link.problem === "io") {
      return { title: messageFor(link.problem), detail: "" };
    }
    if (link.choicePending) {
      return { title: "Нужно выбрать, как объединить библиотеки Dropbox.", detail: "" };
    }
    if (link.conflicts.length > 0) {
      return { title: "Есть конфликт синхронизации Dropbox.", detail: "" };
    }
    if (link.pending > 0) {
      return { title: pendingCopy(link.pending), detail: "" };
    }
    return { title: "Синхронизировано", detail: ago(link.lastSyncedAt) };
  }

  function statusTone(link: DropboxLink): "calm" | "warn" | "problem" {
    if (link.activity === "syncing") {
      return "calm";
    }
    if (link.problem !== null) {
      return "problem";
    }
    if (link.choicePending || link.conflicts.length > 0 || link.pending > 0) {
      return "warn";
    }
    return "calm";
  }

  function pendingCopy(count: number): string {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) {
      return `${count} правка ждёт отправки`;
    }
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      return `${count} правки ждут отправки`;
    }
    return `${count} правок ждут отправки`;
  }

  function ago(at: number | null): string {
    if (at === null) {
      return "";
    }
    const minutes = Math.floor((Date.now() - at) / 60_000);
    if (minutes < 1) {
      return "только что";
    }
    if (minutes < 60) {
      return `${minutes} мин назад`;
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
      return `${hours} ч назад`;
    }
    return `${Math.floor(hours / 24)} дн назад`;
  }
</script>

{#if dropbox.link === "on"}
  <button
    class="sync-status"
    class:is-warn={tone === "warn"}
    class:is-problem={tone === "problem"}
    type="button"
    aria-label={label}
    aria-haspopup="dialog"
    onclick={onclick}
  >
    <CloudSync class="icon icon-nav" aria-hidden="true" />
    <span class="sync-status-copy">
      {#key label}
        <span class="sync-status-text">
          <span class="sync-status-title">{copy.title}</span>
          {#if copy.detail}
            <span class="sync-status-detail">{copy.detail}</span>
          {/if}
        </span>
      {/key}
    </span>
    <span class="sync-status-dot" aria-hidden="true"></span>
  </button>
{/if}
