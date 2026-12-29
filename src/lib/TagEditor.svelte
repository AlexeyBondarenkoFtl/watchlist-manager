<script lang="ts">
  import Plus from "@lucide/svelte/icons/plus";
  import X from "@lucide/svelte/icons/x";
  import { tick } from "svelte";
  import type { TransitionConfig } from "svelte/transition";
  import { isScoreTag, plainTags } from "$lib/filters";

  let {
    tags,
    catalogTags,
    onchange,
  }: {
    tags: string[];
    catalogTags: string[];
    onchange: (tags: string[]) => void;
  } = $props();

  let root = $state<HTMLDivElement | null>(null);
  let morph = $state<HTMLDivElement | null>(null);
  let addButton = $state<HTMLButtonElement | null>(null);
  let sizer = $state<HTMLSpanElement | null>(null);
  let input = $state<HTMLInputElement | null>(null);
  let editing = $state(false);
  let query = $state("");
  let menuOpen = $state(false);
  let active = $state(0);
  let morphing = $state(false);
  let armed = $state<string | null>(null);

  const typed = $derived(query.trim());
  const addLabel = $derived(plainTags(tags).length === 0 ? "Добавить тег" : "Добавить еще тег");
  const taken = $derived(new Set(tags));
  const matches = $derived(
    typed === ""
      ? []
      : catalogTags.filter((tag) => !taken.has(tag) && tag.toLowerCase().includes(typed.toLowerCase())),
  );
  const canAdd = $derived(typed !== "" && !taken.has(typed));
  const options = $derived(canAdd ? [typed, ...matches] : matches);
  const listOpen = $derived(editing && menuOpen && typed !== "" && options.length > 0);

  function scoreClass(tag: string): string {
    if (!isScoreTag(tag)) {
      return "tag inspect-tag";
    }
    return `tag inspect-tag rating rating-${tag.slice(0, tag.indexOf("/"))}`;
  }

  function optionId(index: number): string {
    return `inspect-tag-option-${index}`;
  }

  function motion(ms: number): number {
    if (typeof window === "undefined") {
      return 0;
    }
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms;
  }

  function reducedMotion(): boolean {
    return motion(1) === 0;
  }

  // Width, not a transform, so the next chip is pushed for the whole move.
  function arrive(node: Element): TransitionConfig {
    const duration = motion(280);
    const width = node instanceof HTMLElement ? node.offsetWidth : 0;
    return {
      duration,
      css: (t) =>
        `width:${t * width}px;min-width:0;opacity:${t};overflow:hidden;white-space:nowrap;overflow-wrap:normal;transform:translateX(${(1 - t) * -8}px);`,
    };
  }

  function depart(node: Element): TransitionConfig {
    const duration = motion(220);
    const width = node instanceof HTMLElement ? node.offsetWidth : 0;
    return {
      duration,
      css: (t) =>
        `width:${t * width}px;min-width:0;opacity:${t};overflow:hidden;white-space:nowrap;overflow-wrap:normal;`,
    };
  }

  function paint(): Promise<void> {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve());
      });
    });
  }

  function motionEnd(node: HTMLElement): Promise<void> {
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
        if (event.target !== node || event.propertyName !== "width") {
          return;
        }
        stop();
      };
      node.addEventListener("transitionend", onEnd);
      const timer = window.setTimeout(stop, 360);
    });
  }

  function fieldWidth(): number {
    return sizer?.offsetWidth ?? morph?.offsetWidth ?? 0;
  }

  async function morphTo(from: number, to: number) {
    const node = morph;
    if (!node || reducedMotion() || from === to) {
      node?.style.removeProperty("width");
      return;
    }
    morphing = true;
    node.style.width = `${from}px`;
    await paint();
    node.style.width = `${to}px`;
    await motionEnd(node);
    node.style.removeProperty("width");
    morphing = false;
  }

  function reveal(index: number) {
    void tick().then(() => {
      document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
    });
  }

  async function beginEdit() {
    if (editing || morphing) {
      return;
    }
    const from = addButton?.offsetWidth ?? morph?.offsetWidth ?? 0;
    editing = true;
    query = "";
    menuOpen = false;
    active = 0;
    await tick();
    await morphTo(from, fieldWidth());
    input?.focus();
  }

  async function collapse() {
    if (!editing || morphing) {
      return;
    }
    const from = morph?.offsetWidth ?? fieldWidth();
    menuOpen = false;
    query = "";
    editing = false;
    await tick();
    const to = addButton?.offsetWidth ?? from;
    await morphTo(from, to);
  }

  function onInput() {
    active = 0;
    menuOpen = typed !== "";
  }

  function onFocus() {
    if (typed !== "") {
      menuOpen = true;
    }
    input?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function onBlur() {
    if (typed === "") {
      void collapse();
    }
  }

  function clearQuery() {
    query = "";
    menuOpen = false;
    active = 0;
    input?.focus();
  }

  function choose(index: number) {
    const tag = options[index];
    if (tag === undefined) {
      return;
    }
    add(tag);
  }

  function add(tag: string) {
    const next = tag.trim();
    if (next === "" || taken.has(next)) {
      query = "";
      menuOpen = false;
      active = 0;
      input?.focus();
      return;
    }
    onchange([...tags, next]);
    void collapse();
  }

  function finePointer(): boolean {
    return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  }

  function arm(tag: string, event: MouseEvent) {
    if (finePointer()) {
      return;
    }
    if (event.target instanceof Element && event.target.closest(".inspect-tag-remove")) {
      return;
    }
    armed = armed === tag ? null : tag;
  }

  function remove(tag: string, event: MouseEvent) {
    const source = event.currentTarget;
    const chip = source instanceof Element ? source.closest(".inspect-tag") : null;
    if (chip instanceof HTMLElement) {
      chip.classList.add("is-leaving");
      const name = chip.querySelector(".inspect-tag-name");
      const button = chip.querySelector(".inspect-tag-remove");
      if (name instanceof HTMLElement) {
        name.style.opacity = "0";
      }
      if (button instanceof HTMLElement) {
        button.style.opacity = "1";
      }
    }
    armed = null;
    onchange(tags.filter((item) => item !== tag));
  }

  function onKey(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (menuOpen) {
        menuOpen = false;
        return;
      }
      void collapse();
      return;
    }
    if (typed === "") {
      return;
    }
    const count = options.length;
    if (count === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!menuOpen) {
        menuOpen = true;
        active = 0;
        reveal(0);
        return;
      }
      active = (active + 1) % count;
      reveal(active);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!menuOpen) {
        menuOpen = true;
        active = count - 1;
        reveal(active);
        return;
      }
      active = (active - 1 + count) % count;
      reveal(active);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      choose(menuOpen ? active : 0);
    }
  }

  $effect(() => {
    const count = options.length;
    if (active > count - 1) {
      active = 0;
    }
  });

  $effect(() => {
    if (!listOpen && armed === null) {
      return;
    }
    const node = root;
    const close = (event: PointerEvent) => {
      if (node && event.target instanceof Node && node.contains(event.target)) {
        return;
      }
      menuOpen = false;
      armed = null;
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  });
</script>

<div class="inspect-tags" bind:this={root} role="group" aria-label="Теги">
  <div class="inspect-tag-row">
    {#each tags as tag (tag)}
      <span class={scoreClass(tag)} class:is-armed={armed === tag} in:arrive out:depart onclick={(event) => arm(tag, event)}>
        <span class="inspect-tag-name">{tag}</span>
        <button
          class="inspect-tag-remove"
          type="button"
          aria-label={`Удалить тег ${tag}`}
          onclick={(event) => remove(tag, event)}
        >
          <X class="icon" aria-hidden="true" />
        </button>
      </span>
    {/each}
    <div class="inspect-tag-morph" class:is-open={editing} bind:this={morph}>
      <span class="inspect-tag-sizer" aria-hidden="true" bind:this={sizer}></span>
      <button
        bind:this={addButton}
        class="inspect-tag-add"
        class:is-away={editing}
        type="button"
        tabindex={editing ? -1 : 0}
        onclick={() => void beginEdit()}
      >
        <Plus class="icon" aria-hidden="true" />
        {addLabel}
      </button>
      <div class="inspect-tag-field" class:is-away={!editing}>
        <input
          bind:this={input}
          bind:value={query}
          type="text"
          role="combobox"
          aria-expanded={listOpen}
          aria-controls="inspect-tag-list"
          aria-activedescendant={listOpen ? optionId(active) : undefined}
          aria-autocomplete="list"
          aria-label="Теги"
          autocomplete="off"
          placeholder="Поиск/Добавить"
          tabindex={editing ? 0 : -1}
          oninput={onInput}
          onfocus={onFocus}
          onblur={onBlur}
          onkeydown={onKey}
        />
        {#if query !== ""}
          <button
            class="inspect-tag-clear"
            type="button"
            aria-label="Очистить"
            onmousedown={(event) => event.preventDefault()}
            onclick={clearQuery}
          >
            <X class="icon" aria-hidden="true" />
          </button>
        {/if}
      </div>
    </div>
  </div>
  {#if listOpen}
    <div class="inspect-tag-list" id="inspect-tag-list" role="listbox">
      {#each options as tag, index (index === 0 && canAdd ? `add-${tag}` : tag)}
        <button
          id={optionId(index)}
          type="button"
          role="option"
          tabindex={-1}
          aria-selected={active === index}
          class:is-active={active === index}
          class:is-add={index === 0 && canAdd}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => choose(index)}
        >
          {#if index === 0 && canAdd}
            <Plus class="icon" aria-hidden="true" />
            <span class="inspect-tag-option">Добавить тег «{typed}»?</span>
          {:else}
            <span class="inspect-tag-option">{tag}</span>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
</div>
