<script lang="ts">
  import Film from "@lucide/svelte/icons/film";
  import Image from "@lucide/svelte/icons/image";
  import { api, ApiError, type FanartStatus, type KinopoiskStatus } from "$lib/api";
  import fanartLogo from "$lib/icons/fanart.svg";
  import kinopoiskLogo from "$lib/icons/kinopoisk.svg";
  import {
    eventTime,
    fillKindLabel,
    fillPercent,
    fillResultText,
    fillStageLabel,
    type FillEvent,
    type FillKind,
    type FillResult,
    type FillStage,
    type FillView,
  } from "$lib/fill";
  import { messageFor } from "$lib/messages";

  let {
    open,
    kinopoisk = $bindable(),
    kinopoiskError = $bindable(),
    fanart = $bindable(),
    fanartError = $bindable(),
    fanartReachable,
    fanartChecking,
    onfanartkey,
    savingAlternative,
    ontogglealternative,
    importing = false,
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
  }: {
    open: boolean;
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
  } = $props();

  let apiKey = $state("");
  let fanartKey = $state("");
  let checking = $state(false);
  let checkingFanart = $state(false);
  let kinopoiskForm = $state(false);
  let fanartForm = $state(false);
  let confirmKinopoiskOff = $state(false);
  let confirmFanartOff = $state(false);
  let movieTotal = $state(0);
  let dataFilled = $state<number | null>(null);
  let dataPending = $state(0);
  let altFilled = $state(0);
  let altEligible = $state(0);
  let altPending = $state(0);
  let missingImdb = $state(0);
  let countRequest = 0;
  let eventsOpen = $state(false);
  let detailsOpen = $state(false);
  let eventDetail = $state<number | null>(null);

  const kinopoiskReady = $derived(kinopoisk === "connected");
  const fanartConnected = $derived(kinopoiskReady && fanart.status === "connected");
  const fanartReady = $derived(fanartConnected && fanartReachable && !fanartChecking);
  const fanartBlocked = $derived(fanartConnected && !fanartChecking && !fanartReachable);
  const busy = $derived(checking || checkingFanart || filling);
  const shownEvents = $derived(eventsOpen ? fillEvents : fillEvents.slice(0, 3));
  const canFillAll = $derived(kinopoiskReady && fanartReady && (dataPending > 0 || altPending > 0));

  async function loadCounts() {
    const current = ++countRequest;
    try {
      const list = await api.listMovies("title", true);
      if (current !== countRequest) {
        return;
      }
      movieTotal = list.total;
      dataFilled = list.movies.filter((movie) => Boolean(movie.imdbId) && Boolean(movie.posterUrl) && Boolean(movie.kinopoiskUrl)).length;
      dataPending = list.movies.filter((movie) => !movie.imdbId || !movie.posterUrl || !movie.kinopoiskUrl).length;
      missingImdb = list.movies.filter((movie) => !movie.imdbId).length;
      altEligible = list.movies.filter((movie) => Boolean(movie.imdbId)).length;
      altFilled = list.movies.filter((movie) => Boolean(movie.imdbId) && Boolean(movie.alternativePosterUrl)).length;
      altPending = list.movies.filter((movie) => Boolean(movie.imdbId) && !movie.alternativePosterUrl).length;
    } catch {
      if (current !== countRequest) {
        return;
      }
      dataFilled = null;
      movieTotal = 0;
      dataPending = 0;
      altFilled = 0;
      altEligible = 0;
      altPending = 0;
      missingImdb = 0;
    }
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
      kinopoiskForm = false;
      confirmKinopoiskOff = false;
    } catch (caught) {
      kinopoiskError = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      checking = false;
    }
  }

  function askDisconnectKinopoisk() {
    if (fanart.status !== "off") {
      confirmKinopoiskOff = true;
      return;
    }
    void saveKey(null);
  }

  async function saveFanart(key: string | null) {
    if (checkingFanart || filling || key === "") {
      return;
    }
    if (key !== null && !kinopoiskReady) {
      fanartError = messageFor("fanart_needs_kinopoisk");
      return;
    }
    checkingFanart = true;
    fanartError = null;
    try {
      await api.saveFanartKey(key);
      fanart = { ...fanart, status: key === null ? "off" : "connected" };
      onfanartkey(key !== null);
      fanartKey = "";
      fanartForm = false;
      confirmFanartOff = false;
    } catch (caught) {
      fanartError = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      checkingFanart = false;
    }
  }

  function kinopoiskStatusText(): string {
    if (checking) {
      return "Проверка…";
    }
    if (kinopoisk === "connected") {
      return "Подключено";
    }
    if (kinopoisk === "invalid") {
      return "Ключ недействителен";
    }
    return "Не подключено";
  }

  function fanartStatusText(): string {
    if (!kinopoiskReady) {
      return fanart.status === "off" ? "Не подключено" : "Ожидает Кинопоиск API";
    }
    if (checkingFanart || fanartChecking) {
      return "Проверка…";
    }
    if (fanart.status === "connected" && !fanartReachable) {
      return "Не загружается";
    }
    if (fanart.status === "connected") {
      return "Подключено";
    }
    if (fanart.status === "invalid") {
      return "Ключ недействителен";
    }
    return "Не подключено";
  }

  $effect(() => {
    const showing = open;
    const stamp = generation;
    const posters = posterRevision;
    const busyFill = filling;
    if (!showing || busyFill) {
      return;
    }
    void stamp;
    void posters;
    void loadCounts();
  });

  $effect(() => {
    if (!open) {
      apiKey = "";
      fanartKey = "";
      kinopoiskForm = false;
      fanartForm = false;
      confirmKinopoiskOff = false;
      confirmFanartOff = false;
    }
  });
</script>

<section class="integrations-pane">
  <header class="integrations-intro">
    <h3>Интеграции</h3>
    <p class="source-path">
      Подключите сервисы, чтобы быстрее добавлять фильмы и получать альтернативные обложки. Все интеграции необязательны.
    </p>
  </header>

  <article class="integration-card">
    <div class="integration-card-main">
      <span class="integration-icon" aria-hidden="true">
        <img src={kinopoiskLogo} alt="" width="40" height="40" />
      </span>
      <div class="integration-copy">
        <div class="integration-title">
          <h4>
            <a href="https://kinopoiskapiunofficial.tech/" target="_blank" rel="noreferrer">Кинопоиск API (Unofficial)</a>
          </h4>
          <span
            class="integration-status"
            class:is-on={kinopoisk === "connected" && !checking}
            class:is-warn={kinopoisk === "invalid"}
            role="status"
          >
            {kinopoiskStatusText()}
          </span>
        </div>
        <p class="source-path">Подсказки при поиске фильмов и автоматическое заполнение данных и обложек.</p>
      </div>
      <div class="integration-actions">
        {#if kinopoisk === "connected"}
          <button class="ghost" type="button" disabled={busy} onclick={() => (kinopoiskForm = !kinopoiskForm)}>
            {kinopoiskForm ? "Скрыть" : "Настроить"}
          </button>
        {:else}
          <button class="ghost" type="button" disabled={busy} onclick={() => (kinopoiskForm = true)}>
            Подключить
          </button>
        {/if}
      </div>
    </div>
    {#if kinopoiskForm || kinopoisk === "invalid"}
      <form
        class="integration-form"
        onsubmit={(event) => {
          event.preventDefault();
          void saveKey(apiKey.trim());
        }}
      >
        <input
          type="password"
          aria-label="API-ключ Кинопоиска"
          autocomplete="off"
          placeholder={kinopoisk === "off" ? "API-ключ" : "Новый API-ключ"}
          bind:value={apiKey}
          disabled={busy}
        />
        <button class="primary" disabled={busy || !apiKey.trim()}>Проверить и сохранить</button>
        <button
          class="ghost"
          type="button"
          disabled={busy}
          onclick={() => {
            apiKey = "";
            kinopoiskForm = false;
            kinopoiskError = null;
          }}
        >
          Отмена
        </button>
        {#if kinopoisk !== "off"}
          <button class="ghost" type="button" disabled={busy} onclick={askDisconnectKinopoisk}>
            Удалить ключ
          </button>
        {/if}
      </form>
    {/if}
    {#if confirmKinopoiskOff}
      <div class="integration-confirm" role="alertdialog" aria-labelledby="kinopoisk-off-title">
        <p id="kinopoisk-off-title">
          Fanart.tv останется сохранённым, но загрузка альтернативных обложек остановится, пока снова не будет подключён Кинопоиск API.
          Уже записанные данные фильмов и обложки не удалятся.
        </p>
        <div class="integration-confirm-actions">
          <button class="ghost" type="button" disabled={busy} onclick={() => (confirmKinopoiskOff = false)}>Отмена</button>
          <button class="danger" type="button" disabled={busy} onclick={() => void saveKey(null)}>Отключить</button>
        </div>
      </div>
    {/if}
    {#if kinopoiskError}
      <p class="banner" role="alert">{kinopoiskError}</p>
    {/if}
  </article>

  <article class="integration-card" class:is-blocked={!kinopoiskReady}>
    <div class="integration-card-main">
      <span class="integration-icon" aria-hidden="true">
        <img src={fanartLogo} alt="" width="40" height="40" />
      </span>
      <div class="integration-copy">
        <div class="integration-title">
          <h4>
            <a href="https://fanart.tv/" target="_blank" rel="noreferrer">Fanart.tv</a>
          </h4>
          <span
            class="integration-status"
            class:is-on={fanartReady && !checkingFanart}
            class:is-warn={(fanart.status === "invalid" || fanartBlocked) && kinopoiskReady}
            role="status"
          >
            {fanartStatusText()}
          </span>
        </div>
        <p class="source-path">Альтернативные обложки для фильмов из вашей библиотеки.</p>
        {#if fanartBlocked}
          <p class="source-path">Fanart.tv не загружается, используются обложки Кинопоиска.</p>
        {/if}
      </div>
      <div class="integration-actions">
        {#if fanart.status === "connected" && kinopoiskReady}
          <button class="ghost" type="button" disabled={busy} onclick={() => (fanartForm = !fanartForm)}>
            {fanartForm ? "Скрыть" : "Настроить"}
          </button>
        {:else}
          <button
            class="ghost"
            type="button"
            disabled={busy || !kinopoiskReady}
            onclick={() => (fanartForm = true)}
          >
            Подключить
          </button>
        {/if}
      </div>
    </div>
    {#if !kinopoiskReady}
      <p class="integration-hint">Сначала подключите Кинопоиск API.</p>
    {/if}
    {#if (fanartForm || fanart.status === "invalid") && kinopoiskReady}
      <form
        class="integration-form"
        onsubmit={(event) => {
          event.preventDefault();
          void saveFanart(fanartKey.trim());
        }}
      >
        <input
          type="password"
          aria-label="API-ключ Fanart.tv"
          autocomplete="off"
          placeholder={fanart.status === "off" ? "API-ключ" : "Новый API-ключ"}
          bind:value={fanartKey}
          disabled={busy}
        />
        <button class="primary" disabled={busy || !fanartKey.trim()}>Проверить и сохранить</button>
        <button
          class="ghost"
          type="button"
          disabled={busy}
          onclick={() => {
            fanartKey = "";
            fanartForm = false;
            fanartError = null;
          }}
        >
          Отмена
        </button>
        {#if fanart.status !== "off"}
          <button class="ghost" type="button" disabled={busy} onclick={() => (confirmFanartOff = true)}>
            Удалить ключ
          </button>
        {/if}
      </form>
    {/if}
    {#if confirmFanartOff}
      <div class="integration-confirm" role="alertdialog" aria-labelledby="fanart-off-title">
        <p id="fanart-off-title">
          Ключ Fanart.tv будет удалён. Уже загруженные альтернативные обложки останутся.
        </p>
        <div class="integration-confirm-actions">
          <button class="ghost" type="button" disabled={busy} onclick={() => (confirmFanartOff = false)}>Отмена</button>
          <button class="danger" type="button" disabled={busy} onclick={() => void saveFanart(null)}>Удалить ключ</button>
        </div>
      </div>
    {/if}
    {#if fanartConnected}
      <label class="fanart-toggle">
        <input
          type="checkbox"
          checked={fanart.alternativePosters}
          disabled={filling || savingAlternative}
          onchange={(event) => ontogglealternative(event.currentTarget.checked)}
        />
        Использовать альтернативные обложки
      </label>
    {/if}
    {#if fanartError}
      <p class="banner" role="alert">{fanartError}</p>
    {/if}
  </article>

  <section class="library-fill">
    <header class="integrations-intro">
      <h3>Заполнение библиотеки</h3>
      <p class="source-path">Заполните недостающие данные и загрузите обложки для уже добавленных фильмов.</p>
    </header>
    {#if canFillAll}
      <button
        class="primary fill-all"
        type="button"
        disabled={busy || importing}
        onclick={() => onfill("all")}
      >
        Заполнить всё
      </button>
    {/if}
    <div class="fill-grid">
      <article class="fill-card">
        <div class="fill-card-copy">
          <Film class="icon" aria-hidden="true" />
          <div>
            <h4>Заполнить данные фильмов</h4>
            {#if dataFilled !== null}
              <p class="source-path">Заполнено {dataFilled} из {movieTotal}.</p>
            {/if}
          </div>
        </div>
        {#if !kinopoiskReady}
          <p class="source-path">Нужен Кинопоиск API.</p>
        {:else if dataPending === 0}
          <p class="fill-done">Всё заполнено</p>
        {:else}
          <button class="ghost" type="button" disabled={busy || importing} onclick={() => onfill("data")}>
            Заполнить
          </button>
        {/if}
      </article>
      <article class="fill-card">
        <div class="fill-card-copy">
          <Image class="icon" aria-hidden="true" />
          <div>
            <h4>Загрузить альтернативные обложки</h4>
            {#if dataFilled !== null}
              <p class="source-path">Загружено для {altFilled} из {altEligible}.</p>
            {/if}
          </div>
        </div>
        {#if fanartBlocked}
          <p class="source-path">Fanart.tv не загружается, используются обложки Кинопоиска.</p>
        {:else if !fanartReady}
          <p class="source-path">Нужны Кинопоиск API и Fanart.tv.</p>
        {:else if altPending === 0}
          <p class="fill-done">Все доступные обложки загружены</p>
        {:else}
          <button class="ghost" type="button" disabled={busy || importing} onclick={() => onfill("alternative")}>
            Загрузить
          </button>
        {/if}
        {#if missingImdb > 0}
          <p class="integration-hint">
            У {missingImdb} фильмов нет данных для поиска обложек. Сначала заполните данные фильмов.
          </p>
        {/if}
      </article>
    </div>
  </section>

  {#if filling}
    <section class="fill-process" role="status">
      <div class="fill-process-head">
        <h4>Текущий процесс</h4>
        <button class="ghost" type="button" onclick={oncancel}>Отменить</button>
      </div>
      <p class="fill-process-name">{fillKind ? fillKindLabel(fillKind) : "Заполняем библиотеку"}</p>
      <p class="source-path">{fillStageLabel(fillStage)}</p>
      <div class="fill-process-bar">
        <progress
          aria-label="Ход заполнения"
          value={fillView?.done ?? 0}
          max={fillView?.total || 1}
        ></progress>
        <span>{fillPercent(fillView)}%</span>
      </div>
      <p class="source-path">
        {#if fillView}
          Обработано {fillView.done} из {fillView.total} фильмов
        {:else}
          Читаем библиотеку…
        {/if}
      </p>
    </section>
  {/if}

  {#if fillResult && !filling}
    <section class="fill-result" role="status">
      <p>{fillResultText(fillResult)}</p>
      <div class="fill-result-actions">
        {#if fillResult.details.length > 0}
          <button class="ghost" type="button" onclick={() => (detailsOpen = !detailsOpen)}>
            {detailsOpen ? "Скрыть подробности" : "Подробнее"}
          </button>
        {/if}
        {#if fillResult.failed > 0 || fillResult.skipped > 0 || fillResult.cancelled}
          <button class="ghost" type="button" disabled={busy || importing} onclick={onretry}>Повторить</button>
        {/if}
      </div>
      {#if detailsOpen}
        <ul class="fill-details">
          {#each fillResult.details as line (line)}
            <li>{line}</li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  {#if fillEvents.length > 0}
    <section class="fill-events">
      <div class="fill-events-head">
        <h4>Последние события</h4>
        {#if fillEvents.length > 3}
          <button class="ghost" type="button" onclick={() => (eventsOpen = !eventsOpen)}>
            {eventsOpen ? "Свернуть" : "Показать все"}
          </button>
        {/if}
      </div>
      <ul>
        {#each shownEvents as event (event.id)}
          <li class="fill-event" class:is-ok={event.tone === "ok"} class:is-warn={event.tone === "warn"} class:is-error={event.tone === "error"}>
            <span class="fill-event-dot" aria-hidden="true"></span>
            <span class="fill-event-time">{eventTime(event.at)}</span>
            <span class="fill-event-text">{event.text}</span>
            {#if event.detail}
              <button
                class="ghost fill-event-more"
                type="button"
                onclick={() => (eventDetail = eventDetail === event.id ? null : event.id)}
              >
                Подробнее
              </button>
            {/if}
            {#if event.detail && eventDetail === event.id}
              <p class="source-path fill-event-detail">{event.detail}</p>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</section>
