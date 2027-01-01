<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import ChevronUp from "@lucide/svelte/icons/chevron-up";
  import FaceSlightlySmiling from "@lucide/svelte/icons/face-slightly-smiling";
  import Pencil from "@lucide/svelte/icons/pencil";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import SquareStar from "@lucide/svelte/icons/square-star";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import X from "@lucide/svelte/icons/x";
  import { tick } from "svelte";
  import { fade } from "svelte/transition";
  import { api, ApiError, type Movie } from "$lib/api";
  import { faceBox, flightEnd, flipEnd, paint, reducedMotion, shift } from "$lib/cardFlight";
  import { clearDialogView, fitDialogView, watchDialogView } from "$lib/dialogView";
  import { messageFor } from "$lib/messages";
  import { captionFor } from "$lib/posterCaption";
  import { getPosters } from "$lib/posters";
  import { yearText } from "$lib/yearField";
  import KinopoiskMark from "$lib/KinopoiskMark.svelte";
  import MovieCard from "$lib/MovieCard.svelte";
  import TagEditor from "$lib/TagEditor.svelte";

  let {
    movie,
    origin,
    prev = null,
    next = null,
    onclose,
    onwatched,
    onrevised,
    ondeleted,
    onrate,
    onstep,
  }: {
    movie: Movie | null;
    origin: HTMLElement | null;
    prev?: Movie | null;
    next?: Movie | null;
    onclose: () => void;
    onwatched: (movie: Movie, watched: boolean) => void;
    onrevised: (movie: Movie) => void;
    ondeleted: (movie: Movie) => void;
    onrate?: (movie: Movie) => void;
    onstep?: (movie: Movie) => void;
  } = $props();

  let dialog = $state<HTMLDialogElement | null>(null);
  let slot = $state<HTMLDivElement | null>(null);
  let flight = $state<HTMLDivElement | null>(null);
  let panel = $state<HTMLDivElement | null>(null);
  let held = $state<Movie | null>(null);
  let flipped = $state(false);
  let turns = $state(0);
  let opened = $state(false);
  let settled = $state(false);
  let layout = $state<HTMLDivElement | null>(null);
  let moving = $state(false);
  let gone = $state(false);
  let top = $state(0);
  let left = $state(0);
  let width = $state(0);
  let height = $state(0);
  let transform = $state("none");
  let dismiss = false;
  let closing = false;
  let motion = 0;
  let titleInput = $state<HTMLInputElement | null>(null);
  let yearInput = $state<HTMLInputElement | null>(null);
  let title = $state("");
  let year = $state("");
  let editingTitle = $state(false);
  let editingYear = $state(false);
  let catalogTags = $state<string[]>([]);
  let fieldError = $state<string | null>(null);
  let seenId = "";
  let catalogFor = "";
  let catalogRequest = 0;
  let tail: Promise<void> = Promise.resolve();
  let holding = $state(false);
  let removing = $state(false);
  let holdToken = 0;
  let holdTimer = 0;
  let pressOutside = false;
  let stepping = $state(false);
  let stepX = $state(0);
  let stepFade = $state(false);
  let stepCut = $state(false);
  let neighborLock = $state(false);
  let lockedPrev = $state<Movie | null>(null);
  let lockedNext = $state<Movie | null>(null);
  let pendingStep: { id: string; direction: 1 | -1 } | null = null;
  let stepPrev = $state<HTMLButtonElement | null>(null);
  let stepNext = $state<HTMLButtonElement | null>(null);
  let focusSink = $state<HTMLDivElement | null>(null);
  const stepPrevMovie = $derived(neighborLock ? lockedPrev : prev);
  const stepNextMovie = $derived(neighborLock ? lockedNext : next);
  const hasStep = $derived(stepPrevMovie !== null || stepNextMovie !== null);

  // The fill and the delete share this one second.
  const holdMs = 1000;
  const stepMs = 280;
  const stepShift = 64;

  const parsedYear = $derived(readYear(year));
  const posters = getPosters();
  const posterKey = $derived(held && posters.request(held)?.key);
  const posterCaption = $derived(captionFor(posterKey ? posters.views[posterKey] : null));

  $effect.pre(() => {
    if (posterKey && !settled) {
      return posters.freeze(posterKey);
    }
  });

  $effect(() => {
    if (!movie) {
      return;
    }
    if (!held || held.id === movie.id) {
      held = movie;
    }
  });

  $effect(() => {
    const shown = held;
    if (!shown) {
      return;
    }
    if (shown.id !== seenId) {
      seenId = shown.id;
      fieldError = null;
      editingTitle = false;
      editingYear = false;
    }
    if (!editingTitle) {
      title = shown.title;
    }
    if (!editingYear) {
      year = shown.year === null ? "" : String(shown.year);
    }
  });

  $effect(() => {
    const shown = held;
    if (!shown) {
      catalogFor = "";
      catalogTags = [];
      return;
    }
    if (shown.id === catalogFor) {
      return;
    }
    catalogFor = shown.id;
    const current = ++catalogRequest;
    void api
      .listMovies("title", true)
      .then((list) => {
        if (current !== catalogRequest || held?.id !== shown.id) {
          return;
        }
        catalogTags = list.catalog_tags;
      })
      .catch(() => {
        if (current !== catalogRequest) {
          return;
        }
        catalogTags = [];
      });
  });

  $effect(() => {
    const node = slot;
    const scroller = layout;
    const surface = dialog;
    if (!settled || !node) {
      return;
    }
    const follow = () => {
      if (moving || closing || stepping) {
        return;
      }
      fitDialogView(surface);
      place(node.getBoundingClientRect());
    };
    follow();
    scroller?.addEventListener("scroll", follow);
    const stopView = watchDialogView(follow);
    return () => {
      scroller?.removeEventListener("scroll", follow);
      stopView();
      clearDialogView(surface);
    };
  });

  $effect(() => {
    if (!opened || !dialog?.open) {
      return;
    }
    const onKey = (event: KeyboardEvent) => onDialogKey(event);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  $effect(() => {
    const next = movie;
    const node = dialog;
    if (!node) {
      return;
    }
    if (next === null) {
      if (node.open && !closing) {
        void runClose(false);
      } else if (!node.open) {
        // An open already waiting on a frame can still call showModal after this.
        motion += 1;
        dismiss = false;
        held = null;
        opened = false;
        settled = false;
        moving = false;
        for (const source of document.querySelectorAll(".is-source, .is-source-cut")) {
          source.classList.remove("is-source", "is-source-cut");
        }
      }
      return;
    }
    if (!node.open) {
      dismiss = false;
      void runOpen(next);
      return;
    }
    if (held && next.id !== held.id && !stepping && !closing) {
      const direction = pendingStep?.id === next.id ? pendingStep.direction : 1;
      pendingStep = null;
      void runStep(next, direction);
    }
  });

  function place(rect: DOMRect): void {
    top = rect.top;
    left = rect.left;
    width = rect.width;
    height = rect.height;
  }

  async function runOpen(next: Movie) {
    const node = dialog;
    if (!node || node.open) {
      return;
    }
    const token = ++motion;
    const from = origin;
    const reduced = reducedMotion();
    flipped = false;
    turns = 0;
    gone = false;
    held = next;
    moving = false;
    opened = reduced;
    settled = false;
    if (from && !reduced) {
      const source = faceBox(from, false);
      place(source);
      transform = "none";
    }
    await tick();
    if (token !== motion || !dialog || movie?.id !== next.id) {
      return;
    }
    dialog.showModal();
    holdDialogFocus();
    if (flight) {
      flight.style.visibility = "";
    }
    from?.classList.add("is-source");
    if (token !== motion || movie?.id !== next.id) {
      if (dialog.open) {
        dialog.close();
      }
      return;
    }
    fitDialogView(dialog);
    if (!from || reduced) {
      const box = slot?.getBoundingClientRect();
      if (box) {
        place(box);
      }
      transform = "none";
      if (!reduced) {
        // No source card to fly. Still wait a frame so the panel can fade in.
        await paint();
        if (token !== motion || !dialog?.open) {
          return;
        }
        const landed = slot?.getBoundingClientRect();
        if (landed) {
          place(landed);
        }
      }
      opened = true;
      settled = true;
      holdDialogFocus();
      return;
    }
    await paint();
    if (token !== motion) {
      return;
    }
    const box = slot?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) {
      opened = true;
      settled = true;
      holdDialogFocus();
      return;
    }
    const source = faceBox(from, false);
    place(box);
    transform = shift(source, box);
    await paint();
    if (token !== motion) {
      return;
    }
    moving = true;
    opened = true;
    transform = "none";
    await flightEnd(flight);
    if (token !== motion) {
      return;
    }
    const landed = slot?.getBoundingClientRect();
    if (landed) {
      place(landed);
    }
    moving = false;
    settled = true;
    holdDialogFocus();
  }

  async function runClose(notify = true) {
    const node = dialog;
    if (!node || !node.open || closing || stepping) {
      return;
    }
    closing = true;
    dismiss = true;
    motion += 1;
    opened = false;
    const from = origin;
    const visual = flight ? faceBox(flight, flipped) : null;
    if (!visual || reducedMotion()) {
      finish(node, notify);
      return;
    }
    settled = false;
    moving = false;
    gone = false;
    if (from?.isConnected) {
      const source = faceBox(from, false);
      place(source);
      transform = shift(visual, source);
    } else {
      place(visual);
      transform = "none";
    }
    await paint();
    moving = true;
    if (from?.isConnected) {
      transform = "none";
    } else {
      gone = true;
      transform = "scale(0.96)";
    }
    await flightEnd(flight);
    if (flipped && from?.isConnected) {
      turns += 1;
      flipped = false;
      await flipEnd(flight);
    }
    if (dialog) {
      finish(dialog, notify);
    }
  }

  function markSource(node: HTMLElement | null): void {
    for (const source of document.querySelectorAll(".is-source, .is-source-cut")) {
      source.classList.remove("is-source", "is-source-cut");
    }
    node?.classList.add("is-source");
  }

  function stepWait(): Promise<void> {
    return new Promise((resolve) => {
      window.setTimeout(resolve, stepMs);
    });
  }

  function flightTransform(): string {
    if (stepX === 0) {
      return transform;
    }
    const slide = `translateX(${stepX}px)`;
    return transform === "none" ? slide : `${transform} ${slide}`;
  }

  function holdDialogFocus(): void {
    // The dialog fills the window, so its focus ring reads as a frame around the page.
    (focusSink ?? dialog)?.focus({ preventScroll: true });
  }

  function dropCardFocus(): void {
    // close() returns focus to the opener. Escape is keyboard, so the card keeps a ring.
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) {
      return;
    }
    const card = active.closest(".card-open");
    if (card instanceof HTMLElement) {
      card.blur();
    }
  }

  function onDialogFocusIn(event: FocusEvent): void {
    if (event.target === dialog) {
      holdDialogFocus();
    }
  }

  function placeSlot(): void {
    const box = slot?.getBoundingClientRect();
    if (box) {
      place(box);
    }
  }

  function clearStepMotion(): void {
    stepping = false;
    stepX = 0;
    stepFade = false;
    stepCut = false;
    neighborLock = false;
  }

  async function runStep(nextMovie: Movie, direction: 1 | -1) {
    const node = dialog;
    if (!node?.open || stepping || closing) {
      return;
    }
    const token = ++motion;
    stepping = true;
    settled = false;
    const reduced = reducedMotion();
    // Parent already pointed origin at the next card, so the grid can crossfade with the exit.
    markSource(origin);
    if (!reduced) {
      stepFade = true;
      stepX = direction === 1 ? -stepShift : stepShift;
      await stepWait();
      if (token !== motion) {
        clearStepMotion();
        return;
      }
    }
    if (flipped) {
      turns += 1;
      flipped = false;
    }
    // Jump without a transition so the slot is measured at rest, not mid-slide.
    // Stay faded until the incoming offset is set, otherwise the new card flashes in place.
    stepCut = true;
    stepX = 0;
    stepFade = !reduced;
    held = nextMovie;
    seenId = nextMovie.id;
    fieldError = null;
    editingTitle = false;
    editingYear = false;
    neighborLock = false;
    await tick();
    if (token !== motion || !dialog?.open) {
      clearStepMotion();
      return;
    }
    placeSlot();
    transform = "none";
    if (reduced) {
      clearStepMotion();
      settled = true;
      opened = true;
      holdDialogFocus();
      return;
    }
    stepFade = true;
    stepX = direction === 1 ? stepShift : -stepShift;
    await paint();
    if (token !== motion) {
      clearStepMotion();
      return;
    }
    stepCut = false;
    await paint();
    if (token !== motion) {
      clearStepMotion();
      return;
    }
    stepX = 0;
    stepFade = false;
    await stepWait();
    if (token !== motion) {
      clearStepMotion();
      return;
    }
    placeSlot();
    stepping = false;
    settled = true;
    opened = true;
    holdDialogFocus();
    if (movie && movie.id !== nextMovie.id) {
      const direction = pendingStep?.id === movie.id ? pendingStep.direction : 1;
      pendingStep = null;
      void runStep(movie, direction);
    }
  }

  function finish(node: HTMLDialogElement, notify = true): void {
    // The grid card is hidden for the whole flight. Clear every source: the
    // prop can already point at a later card if the list rendered again.
    const closedId = held?.id;
    // Hide the flying card before the grid card returns, and skip the fade so
    // the cell is never empty and the two cards never sit on top of each other.
    if (flight) {
      flight.style.visibility = "hidden";
    }
    for (const source of document.querySelectorAll(".is-source")) {
      source.classList.add("is-source-cut");
      source.classList.remove("is-source");
    }
    if (node.open) {
      node.close();
    }
    dropCardFocus();
    requestAnimationFrame(() => {
      for (const source of document.querySelectorAll(".is-source-cut")) {
        source.classList.remove("is-source-cut");
      }
      dropCardFocus();
    });
    moving = false;
    settled = false;
    gone = false;
    opened = false;
    flipped = false;
    held = null;
    seenId = "";
    fieldError = null;
    editingTitle = false;
    editingYear = false;
    releaseHold();
    removing = false;
    closing = false;
    stepping = false;
    stepX = 0;
    stepFade = false;
    stepCut = false;
    neighborLock = false;
    pendingStep = null;
    if (notify) {
      onclose();
    }
    // A later card can already be selected while this close flight is still running.
    // The same card stays selected until the parent hears about the close, and
    // "Оценить" leaves without that notice, so reopening it would cover the next screen.
    if (movie && movie.id !== closedId && !node.open) {
      dismiss = false;
      void runOpen(movie);
    }
  }

  function hitsInside(event: PointerEvent): boolean {
    const x = event.clientX;
    const y = event.clientY;
    const surface = panel;
    const card = flight;
    if (surface) {
      const box = surface.getBoundingClientRect();
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
        return true;
      }
    }
    if (card) {
      const box = card.getBoundingClientRect();
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
        return true;
      }
    }
    for (const button of [stepPrev, stepNext]) {
      if (!button || button.disabled) {
        continue;
      }
      const box = button.getBoundingClientRect();
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
        return true;
      }
    }
    return false;
  }

  function onDialogPointerDown(event: PointerEvent) {
    if (event.button !== 0) {
      pressOutside = false;
      return;
    }
    pressOutside = !hitsInside(event);
  }

  function onDialogPointerUp(event: PointerEvent) {
    if (event.button !== 0) {
      return;
    }
    const startedOutside = pressOutside;
    pressOutside = false;
    if (startedOutside && !hitsInside(event)) {
      void runClose();
    }
  }

  function onDialogPointerCancel() {
    pressOutside = false;
  }

  function tagListOpen(): boolean {
    return dialog?.querySelector("#inspect-tag-list") != null;
  }

  function typingTarget(target: EventTarget | null): boolean {
    return target instanceof HTMLElement && target.closest("input, textarea, [contenteditable='true']") !== null;
  }

  function requestStep(direction: 1 | -1) {
    if (!onstep || stepping || closing || removing || !settled) {
      return;
    }
    if (editingTitle || editingYear) {
      return;
    }
    const target = direction === 1 ? next : prev;
    if (!target) {
      return;
    }
    lockedPrev = prev;
    lockedNext = next;
    neighborLock = true;
    pendingStep = { id: target.id, direction };
    onstep(target);
  }

  function onDialogKey(event: KeyboardEvent) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
      return;
    }
    if (event.repeat || editingTitle || editingYear || tagListOpen() || typingTarget(event.target)) {
      return;
    }
    event.preventDefault();
    holdDialogFocus();
    if (event.key === "ArrowLeft" && prev) {
      requestStep(-1);
      return;
    }
    if (event.key === "ArrowRight" && next) {
      requestStep(1);
    }
  }

  // Each turn adds half a rotation, so the way back keeps turning the same way.
  function turnCard() {
    turns += 1;
    flipped = turns % 2 === 1;
  }

  function pressDelete(event: PointerEvent) {
    if (event.button !== 0) {
      return;
    }
    const button = event.currentTarget;
    if (!(button instanceof HTMLElement)) {
      return;
    }
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    beginHold();
  }

  function releaseKey(event: KeyboardEvent) {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }
    releaseHold();
  }

  function keyDelete(event: KeyboardEvent) {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }
    if (event.repeat) {
      return;
    }
    event.preventDefault();
    beginHold();
  }

  function beginHold() {
    if (holding || removing) {
      return;
    }
    holding = true;
    const token = ++holdToken;
    holdTimer = window.setTimeout(() => {
      if (token !== holdToken) {
        return;
      }
      void completeDelete();
    }, holdMs);
  }

  function releaseHold() {
    if (!holding) {
      return;
    }
    holding = false;
    holdToken += 1;
    window.clearTimeout(holdTimer);
  }

  async function completeDelete() {
    const shown = held;
    holding = false;
    holdToken += 1;
    if (!shown || removing) {
      return;
    }
    removing = true;
    try {
      await api.deleteMovie(shown.id);
      ondeleted(shown);
      void runClose();
    } catch (caught) {
      removing = false;
      fieldError = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  function rate() {
    const shown = held;
    const node = dialog;
    if (!shown || !node || closing || removing) {
      return;
    }
    if (!onrate) {
      return;
    }
    const next = shown.watched ? shown : { ...shown, watched: true };
    if (!shown.watched) {
      onwatched(shown, true);
    }
    finish(node, false);
    onrate(next);
  }

  function watch(event: Event) {
    const input = event.currentTarget;
    const shown = held;
    if (!(input instanceof HTMLInputElement) || !shown) {
      return;
    }
    onwatched(shown, input.checked);
  }

  function readYear(text: string): { ok: true; year: number | null } | { ok: false } {
    const trimmed = text.trim();
    if (trimmed === "") {
      return { ok: true, year: null };
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed)) {
      return { ok: false };
    }
    return { ok: true, year: parsed };
  }

  function keepTyping(event: FocusEvent) {
    fieldError = null;
    const field = event.currentTarget;
    if (field instanceof HTMLElement) {
      field.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  function keepEditFocus(event: MouseEvent) {
    event.preventDefault();
  }

  async function startTitleEdit() {
    const shown = held;
    if (!shown) {
      return;
    }
    title = shown.title;
    fieldError = null;
    editingTitle = true;
    await tick();
    titleInput?.focus();
    titleInput?.select();
  }

  async function startYearEdit() {
    const shown = held;
    if (!shown) {
      return;
    }
    year = shown.year === null ? "" : String(shown.year);
    fieldError = null;
    editingYear = true;
    await tick();
    yearInput?.focus();
    yearInput?.select();
  }

  function cancelTitle() {
    const shown = held;
    title = shown?.title ?? "";
    editingTitle = false;
    fieldError = null;
  }

  function cancelYear() {
    const shown = held;
    year = shown?.year === null || shown?.year === undefined ? "" : String(shown.year);
    editingYear = false;
    fieldError = null;
  }

  function onTitleKey(event: KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      saveTitle();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancelTitle();
    }
  }

  function onYearKey(event: KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      saveYear();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancelYear();
    }
  }

  function clearTitle() {
    title = "";
    titleInput?.focus();
  }

  function stepYear(direction: 1 | -1) {
    if (!parsedYear.ok || parsedYear.year === null) {
      return;
    }
    year = String(parsedYear.year + direction);
  }

  function saveTitle() {
    const run = tail.then(() => saveTitleNow());
    tail = run.then(
      () => undefined,
      () => undefined,
    );
  }

  function saveYear() {
    const run = tail.then(() => saveYearNow());
    tail = run.then(
      () => undefined,
      () => undefined,
    );
  }

  async function saveTitleNow() {
    const shown = held;
    if (!shown || !editingTitle) {
      return;
    }
    const nextTitle = title.trim();
    if (nextTitle.length === 0) {
      fieldError = messageFor("empty_title");
      return;
    }
    if (nextTitle === shown.title) {
      fieldError = null;
      title = shown.title;
      editingTitle = false;
      return;
    }
    try {
      const updated = await api.reviseMovie(shown.id, {
        title: nextTitle,
        year: shown.year,
        tags: shown.tags,
      });
      if (held?.id === updated.id) {
        held = updated;
        title = updated.title;
      }
      fieldError = null;
      editingTitle = false;
      onrevised(updated);
    } catch (caught) {
      fieldError = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  async function saveYearNow() {
    const shown = held;
    if (!shown || !editingYear) {
      return;
    }
    const read = readYear(year);
    if (!read.ok) {
      fieldError = "Введите год.";
      return;
    }
    if (read.year === shown.year) {
      fieldError = null;
      year = shown.year === null ? "" : String(shown.year);
      editingYear = false;
      return;
    }
    try {
      const updated = await api.reviseMovie(shown.id, {
        title: shown.title,
        year: read.year,
        tags: shown.tags,
      });
      if (held?.id === updated.id) {
        held = updated;
        year = updated.year === null ? "" : String(updated.year);
      }
      fieldError = null;
      editingYear = false;
      onrevised(updated);
    } catch (caught) {
      fieldError = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  function saveTags(next: string[]) {
    const run = tail.then(() => saveTagsNow(next));
    tail = run.then(
      () => undefined,
      () => undefined,
    );
  }

  async function saveTagsNow(next: string[]) {
    const shown = held;
    if (!shown) {
      return;
    }
    if (next.length === shown.tags.length && next.every((tag, index) => tag === shown.tags[index])) {
      return;
    }
    const previous = shown.tags;
    held = { ...shown, tags: next };
    try {
      const updated = await api.reviseMovie(shown.id, {
        title: shown.title,
        year: shown.year,
        tags: next,
      });
      if (held?.id === updated.id) {
        held = updated;
      }
      for (const tag of updated.tags) {
        if (!catalogTags.includes(tag)) {
          catalogTags = [...catalogTags, tag];
        }
      }
      fieldError = null;
      onrevised(updated);
    } catch (caught) {
      if (held?.id === shown.id) {
        held = { ...held, tags: previous };
      }
      fieldError = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }
</script>

<dialog
  bind:this={dialog}
  class="card-dialog"
  class:is-open={opened}
  class:has-step={hasStep}
  tabindex="-1"
  aria-label={held?.title ?? "Карточка"}
  oncancel={(event) => {
    event.preventDefault();
    if (editingTitle) {
      cancelTitle();
      return;
    }
    if (editingYear) {
      cancelYear();
      return;
    }
    void runClose();
  }}
  onpointerdown={onDialogPointerDown}
  onpointerup={onDialogPointerUp}
  onpointercancel={onDialogPointerCancel}
  onfocusin={onDialogFocusIn}
>
  {#if held}
    <div class="inspect-focus" tabindex="-1" bind:this={focusSink}></div>
    <div
      class="inspect-frame"
      class:is-stepping={stepping && !reducedMotion()}
      class:is-step-cut={stepCut}
      style:transform={stepX === 0 ? undefined : `translateX(${stepX}px)`}
      style:opacity={stepFade ? 0 : undefined}
    >
    {#if hasStep}
      <button
        bind:this={stepPrev}
        class="inspect-step inspect-step-prev"
        class:is-away={stepPrevMovie === null}
        type="button"
        aria-label="Предыдущий фильм"
        disabled={stepPrevMovie === null}
        onclick={() => requestStep(-1)}
      >
        <ChevronLeft class="icon" aria-hidden="true" />
      </button>
    {/if}
    <div
      class="inspect-panel"
      bind:this={panel}
    >
      <button
        class="ghost icon-button inspect-close"
        type="button"
        aria-label="Закрыть"
        onclick={() => void runClose()}
      >
        <X class="icon" aria-hidden="true" />
      </button>
      <div class="inspect-actions">
        {#if onrate}
          <button class="ghost inspect-rate" type="button" disabled={removing} onclick={rate}>
            <SquareStar class="icon" aria-hidden="true" />
            <span class="inspect-rate-long">{held.watched ? "Оценить" : "Отметить просмотренным и оценить"}</span>
            <span class="inspect-rate-short">{held.watched ? "Оценить" : "Посмотрел · Оценить"}</span>
          </button>
        {/if}
        {#if held.kinopoiskUrl}
          <a class="ghost inspect-kinopoisk" href={held.kinopoiskUrl} target="_blank" rel="noreferrer">
            <KinopoiskMark class="icon" />
            <span>Кинопоиск</span>
          </a>
        {/if}
        <button
          class="inspect-delete"
          class:is-holding={holding}
          style:--hold="{holdMs}ms"
          type="button"
          disabled={removing}
          onpointerdown={pressDelete}
          onpointerup={releaseHold}
          onpointercancel={releaseHold}
          onlostpointercapture={releaseHold}
          onkeydown={keyDelete}
          onkeyup={releaseKey}
          onblur={releaseHold}
          oncontextmenu={(event) => event.preventDefault()}
        >
          <span class="inspect-delete-label">
            <Trash2 class="icon" aria-hidden="true" />
            Удалить
          </span>
        </button>
      </div>
      <div class="inspect-layout" bind:this={layout}>
        <div class="inspect-side">
          <div class="inspect-slot" bind:this={slot}></div>
          <button class="ghost inspect-turn" type="button" onclick={turnCard}>
            {#if flipped}
              <FaceSlightlySmiling class="icon" aria-hidden="true" />
            {:else}
              <RotateCcw class="icon" aria-hidden="true" />
            {/if}
            {flipped ? "Лицевая сторона" : "Оборот"}
          </button>
          <p class="inspect-poster-source">
            {#key posterCaption}
              <span in:fade={{ duration: reducedMotion() ? 0 : 140 }} out:fade={{ duration: reducedMotion() ? 0 : 100 }}>
                {posterCaption}
              </span>
            {/key}
          </p>
        </div>
        <div class="inspect-copy">
          <div class="inspect-heading">
            {#if editingTitle}
              <div class="inspect-box inspect-box-title">
                <input
                  bind:this={titleInput}
                  bind:value={title}
                  type="text"
                  name="title"
                  aria-label="Название"
                  autocomplete="off"
                  onfocus={keepTyping}
                  onkeydown={onTitleKey}
                />
                <button
                  class="inspect-clear"
                  type="button"
                  aria-label="Очистить название"
                  onmousedown={keepEditFocus}
                  onclick={clearTitle}
                >
                  <X class="icon" aria-hidden="true" />
                </button>
                <button
                  class="inspect-edit-ok"
                  type="button"
                  aria-label="Сохранить название"
                  onmousedown={keepEditFocus}
                  onclick={saveTitle}
                >
                  <Check class="icon" aria-hidden="true" />
                </button>
                <button
                  class="inspect-edit-cancel"
                  type="button"
                  aria-label="Отменить правку названия"
                  onmousedown={keepEditFocus}
                  onclick={cancelTitle}
                >
                  <X class="icon" aria-hidden="true" />
                </button>
              </div>
            {:else}
              <div class="inspect-view">
                <h2 class="inspect-title">{held.title}</h2>
                <button
                  class="inspect-pencil"
                  type="button"
                  aria-label="Изменить название"
                  onclick={() => void startTitleEdit()}
                >
                  <Pencil class="icon" aria-hidden="true" />
                </button>
              </div>
            {/if}
          </div>
          <div class="inspect-year-row">
            {#if editingYear}
              <div class="inspect-box inspect-box-year">
                <input
                  bind:this={yearInput}
                  value={year}
                  type="text"
                  inputmode="numeric"
                  name="year"
                  maxlength="4"
                  aria-label="Год"
                  autocomplete="off"
                  oninput={(event) => (year = yearText(event))}
                  onfocus={keepTyping}
                  onkeydown={onYearKey}
                />
                <span class="inspect-spin">
                  <button
                    type="button"
                    aria-label="Следующий год"
                    disabled={!parsedYear.ok || parsedYear.year === null}
                    onmousedown={keepEditFocus}
                    onclick={() => stepYear(1)}
                  >
                    <ChevronUp class="icon" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Предыдущий год"
                    disabled={!parsedYear.ok || parsedYear.year === null}
                    onmousedown={keepEditFocus}
                    onclick={() => stepYear(-1)}
                  >
                    <ChevronDown class="icon" aria-hidden="true" />
                  </button>
                </span>
                <button
                  class="inspect-edit-ok"
                  type="button"
                  aria-label="Сохранить год"
                  onmousedown={keepEditFocus}
                  onclick={saveYear}
                >
                  <Check class="icon" aria-hidden="true" />
                </button>
                <button
                  class="inspect-edit-cancel"
                  type="button"
                  aria-label="Отменить правку года"
                  onmousedown={keepEditFocus}
                  onclick={cancelYear}
                >
                  <X class="icon" aria-hidden="true" />
                </button>
              </div>
            {:else}
              <div class="inspect-view">
                <p class="inspect-year" class:is-empty={held.year === null}>
                  {held.year === null ? "Год не указан" : held.year}
                </p>
                <button
                  class="inspect-pencil"
                  type="button"
                  aria-label="Изменить год"
                  onclick={() => void startYearEdit()}
                >
                  <Pencil class="icon" aria-hidden="true" />
                </button>
              </div>
            {/if}
          </div>
          <label class="check inspect-watched">
            <input type="checkbox" checked={held.watched} onchange={watch} />
            Просмотрен
          </label>
          {#key held.id}
            <TagEditor tags={held.tags} {catalogTags} onchange={saveTags} />
          {/key}
          {#if fieldError}
            <p class="banner">{fieldError}</p>
          {/if}
        </div>
      </div>
    </div>
    {#if hasStep}
      <button
        bind:this={stepNext}
        class="inspect-step inspect-step-next"
        class:is-away={stepNextMovie === null}
        type="button"
        aria-label="Следующий фильм"
        disabled={stepNextMovie === null}
        onclick={() => requestStep(1)}
      >
        <ChevronRight class="icon" aria-hidden="true" />
      </button>
    {/if}
    </div>
    <div
      class="inspect-flight"
      class:is-quiet={origin === null}
      class:is-moving={moving}
      class:is-gone={gone}
      class:is-stepping={stepping && !reducedMotion()}
      class:is-step-cut={stepCut}
      style:--flight-top="{top}px"
      style:--flight-left="{left}px"
      style:--flight-width="{width}px"
      style:--flight-height="{height}px"
      style:transform={flightTransform()}
      style:opacity={stepFade ? 0 : undefined}
      bind:this={flight}
    >
      {#key held.id}
        <MovieCard
          movie={held}
          flippable
          {flipped}
          {turns}
          eager
        />
      {/key}
    </div>
  {/if}
</dialog>
