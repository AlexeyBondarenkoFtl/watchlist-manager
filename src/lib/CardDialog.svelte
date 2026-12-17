<script lang="ts">
  import Calendar from "@lucide/svelte/icons/calendar";
  import Eye from "@lucide/svelte/icons/eye";
  import FaceSlightlySmiling from "@lucide/svelte/icons/face-slightly-smiling";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import TagsIcon from "@lucide/svelte/icons/tags";
  import X from "@lucide/svelte/icons/x";
  import { tick } from "svelte";
  import type { Movie, Rarity } from "$lib/api";
  import MovieCard from "$lib/MovieCard.svelte";
  import Tags from "$lib/Tags.svelte";

  let {
    movie,
    origin,
    onclose,
    onwatched,
  }: {
    movie: Movie | null;
    origin: HTMLElement | null;
    onclose: () => void;
    onwatched: (movie: Movie, watched: boolean) => void;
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

  const names: Record<Rarity, string> = {
    common: "Обычная",
    uncommon: "Необычная",
    rare: "Редкая",
    holo_rare: "Голографическая",
    ultra_rare: "Ультраредкая",
    secret_rare: "Секретная",
  };

  const finishes: Record<Rarity, string> = {
    common: "Линованная бумага. Рамка без орнамента, подпись редкости в овале.",
    uncommon: "Точечная ткань. Глиняная рамка с короткими уголками, без светлой кромки.",
    rare: "Металлические полосы. Ромб у подписи, тиснёная рамка и блик фольги.",
    holo_rare: "Голографическая кромка и перелив фольги. Блики следуют за наклоном.",
    ultra_rare: "Металлическая пластина. Название в овале.",
    secret_rare: "Ночное поле со звездой. Радужное кольцо по краю.",
  };

  $effect(() => {
    if (movie) {
      held = movie;
    }
  });

  $effect(() => {
    const node = slot;
    const scroller = layout;
    if (!settled || !node) {
      return;
    }
    const follow = () => {
      if (moving || closing) {
        return;
      }
      place(node.getBoundingClientRect());
    };
    window.addEventListener("resize", follow);
    scroller?.addEventListener("scroll", follow);
    return () => {
      window.removeEventListener("resize", follow);
      scroller?.removeEventListener("scroll", follow);
    };
  });

  $effect(() => {
    const next = movie;
    const node = dialog;
    if (!node) {
      return;
    }
    if (next === null) {
      if (node.open && !closing) {
        void runClose();
      } else if (!node.open) {
        dismiss = false;
      }
      return;
    }
    if (!node.open && !dismiss) {
      void runOpen(next);
    }
  });

  function place(rect: DOMRect): void {
    top = rect.top;
    left = rect.left;
    width = rect.width;
    height = rect.height;
  }

  // The fixed box sits on `to` and is translated back onto `from`, so clearing
  // the transform carries the card to the slot without animating width.
  function shift(from: DOMRect, to: DOMRect): string {
    const sx = to.width === 0 ? 1 : from.width / to.width;
    const sy = to.height === 0 ? 1 : from.height / to.height;
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    return `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
  }

  function faceBox(node: HTMLElement, back: boolean): DOMRect {
    const selector = back ? ".card-back" : ".card:not(.card-back)";
    const card = node.querySelector(selector);
    if (card instanceof HTMLElement) {
      return card.getBoundingClientRect();
    }
    return node.getBoundingClientRect();
  }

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

  function flightEnd(): Promise<void> {
    const node = flight;
    if (!node) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let done = false;
      const stop = () => {
        if (done) {
          return;
        }
        done = true;
        node.removeEventListener("transitionend", onEnd);
        window.clearTimeout(timer);
        resolve();
      };
      const onEnd = (event: TransitionEvent) => {
        if (event.target !== node) {
          return;
        }
        if (event.propertyName === "transform" || event.propertyName === "opacity") {
          stop();
        }
      };
      node.addEventListener("transitionend", onEnd);
      const timer = window.setTimeout(stop, 700);
    });
  }

  // The grid card is only the front. Turn the flying card home before it is swapped away.
  function flipEnd(): Promise<void> {
    const node = flight?.querySelector(".card-flip");
    if (!(node instanceof HTMLElement)) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let done = false;
      const stop = () => {
        if (done) {
          return;
        }
        done = true;
        node.removeEventListener("transitionend", onEnd);
        window.clearTimeout(timer);
        resolve();
      };
      const onEnd = (event: TransitionEvent) => {
        if (event.target !== node || event.propertyName !== "--flip-turn") {
          return;
        }
        stop();
      };
      node.addEventListener("transitionend", onEnd);
      const timer = window.setTimeout(stop, 800);
    });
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
    from?.classList.add("is-source");
    settled = false;
    if (from && !reduced) {
      const source = faceBox(from, false);
      place(source);
      transform = "none";
    }
    await tick();
    if (token !== motion || !dialog) {
      return;
    }
    dialog.showModal();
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
    await flightEnd();
    if (token !== motion) {
      return;
    }
    const landed = slot?.getBoundingClientRect();
    if (landed) {
      place(landed);
    }
    moving = false;
    settled = true;
  }

  async function runClose() {
    const node = dialog;
    if (!node || !node.open || closing) {
      return;
    }
    closing = true;
    dismiss = true;
    motion += 1;
    opened = false;
    const from = origin;
    const visual = flight ? faceBox(flight, flipped) : null;
    if (!visual || reducedMotion()) {
      finish(node);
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
    await flightEnd();
    if (flipped && from?.isConnected) {
      turns += 1;
      flipped = false;
      await flipEnd();
    }
    if (dialog) {
      finish(dialog);
    }
  }

  function finish(node: HTMLDialogElement): void {
    // The grid card is hidden for the whole flight. Clear every source: the
    // prop can already point at a later card if the list rendered again.
    for (const source of document.querySelectorAll(".is-source")) {
      source.classList.remove("is-source");
    }
    if (node.open) {
      node.close();
    }
    moving = false;
    settled = false;
    gone = false;
    opened = false;
    flipped = false;
    held = null;
    closing = false;
    onclose();
  }

  function outside(event: MouseEvent) {
    const surface = panel;
    const card = flight;
    if (!(event.target instanceof Node)) {
      return;
    }
    if (surface && (event.target === surface || surface.contains(event.target))) {
      return;
    }
    if (card && (event.target === card || card.contains(event.target))) {
      return;
    }
    void runClose();
  }

  // Each turn adds half a rotation, so the way back keeps turning the same way.
  function turnCard() {
    turns += 1;
    flipped = turns % 2 === 1;
  }

  function watch(event: Event) {
    const input = event.currentTarget;
    const shown = held;
    if (!(input instanceof HTMLInputElement) || !shown) {
      return;
    }
    onwatched(shown, input.checked);
  }
</script>

<dialog
  bind:this={dialog}
  class="card-dialog"
  class:is-open={opened}
  aria-label={held?.title ?? "Карточка"}
  oncancel={(event) => {
    event.preventDefault();
    void runClose();
  }}
  onclick={outside}
>
  {#if held}
    <div class="inspect-panel" bind:this={panel}>
      <button class="ghost inspect-close" type="button" onclick={() => void runClose()}>
        <X class="icon" aria-hidden="true" />
        Закрыть
      </button>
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
        </div>
        <div class="inspect-copy">
          <p class="inspect-kicker">Фильм</p>
          <h2>{held.title}</h2>
          <dl class="inspect-facts">
            <div>
              <dt class="with-icon">
                <Calendar class="icon icon-card" aria-hidden="true" />
                Год
              </dt>
              <dd>{held.year ?? "Год не указан"}</dd>
            </div>
            <div>
              <dt class="with-icon">
                <Eye class="icon icon-card" aria-hidden="true" />
                Статус
              </dt>
              <dd>
                <label class="check">
                  <input type="checkbox" checked={held.watched} onclick={watch} />
                  Просмотрен
                </label>
              </dd>
            </div>
            <div>
              <dt class="with-icon">
                <TagsIcon class="icon icon-card" aria-hidden="true" />
                Теги
              </dt>
              <dd>
                {#if held.tags.length === 0}
                  <span class="muted">Тегов нет.</span>
                {:else}
                  <Tags tags={held.tags} />
                {/if}
              </dd>
            </div>
          </dl>
          <p class="inspect-kicker">Карточка</p>
          {#if held.rarity === null}
            <p class="inspect-rarity">Без редкости</p>
            <p>У карточки нет редкости, пока её не зададут.</p>
          {:else}
            <p class="inspect-rarity">{names[held.rarity]}</p>
            {#if held.source === "random" && held.share !== null}
              <p>Такая редкость выпадает у {held.share} из 100 фильмов.</p>
            {/if}
            <p>
              Рисунок фактуры: {held.pattern + 1} из 4. Он меняет шаг узора и не меняет редкость.
            </p>
            <p>{finishes[held.rarity]}</p>
          {/if}
        </div>
      </div>
    </div>
    <div
      class="inspect-flight"
      class:is-quiet={origin === null}
      class:is-moving={moving}
      class:is-gone={gone}
      style:--flight-top="{top}px"
      style:--flight-left="{left}px"
      style:--flight-width="{width}px"
      style:--flight-height="{height}px"
      style:transform
      bind:this={flight}
    >
      <MovieCard movie={held} flippable {flipped} {turns} />
    </div>
  {/if}
</dialog>
