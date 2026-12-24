<script lang="ts">
  import Eye from "@lucide/svelte/icons/eye";
  import Plus from "@lucide/svelte/icons/plus";
  import Sparkles from "@lucide/svelte/icons/sparkles";
  import Star from "@lucide/svelte/icons/star";
  import TagsIcon from "@lucide/svelte/icons/tags";
  import X from "@lucide/svelte/icons/x";
  import type { LucideIcon } from "@lucide/svelte";
  import type { TransitionConfig } from "svelte/transition";
  import { scale } from "svelte/transition";
  import {
    defaultFilterValue,
    filterKinds,
    isScoreTag,
    rarities,
    scores,
    type ActiveFilter,
    type FilterKind,
  } from "$lib/filters";

  let {
    filters,
    tags,
    scope,
    active = true,
    onchange,
  }: {
    filters: ActiveFilter[];
    tags: string[];
    scope: string;
    active?: boolean;
    onchange: (filters: ActiveFilter[]) => void;
  } = $props();

  let menu = $state<FilterKind | "add" | null>(null);
  let root = $state<HTMLDivElement | null>(null);

  const icons: Record<FilterKind, LucideIcon> = {
    watched: Eye,
    tag: TagsIcon,
    rarity: Sparkles,
    rating: Star,
  };

  const slots = $derived([
    ...filters.map((filter) => ({ id: filter.kind, filter })),
    ...(filters.length < filterKinds.length ? [{ id: "add", filter: null }] : []),
  ]);

  const available = $derived(filterKinds.filter((item) => !filters.some((filter) => filter.kind === item.kind)));

  const menuId = $derived(`${scope}-filter-menu`);

  function motion(ms: number): number {
    if (typeof window === "undefined") {
      return 0;
    }
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms;
  }

  // Width, not a transform, so the next button is pushed for the whole move.
  function arrive(node: Element): TransitionConfig {
    const duration = motion(280);
    const width = node instanceof HTMLElement ? node.offsetWidth : 0;
    return {
      duration,
      css: (t) =>
        `width:${t * width}px;min-width:0;opacity:${t};overflow:hidden;transform:translateX(${(1 - t) * -8}px);`,
    };
  }

  function depart(node: Element): TransitionConfig {
    const duration = motion(220);
    const width = node instanceof HTMLElement ? node.offsetWidth : 0;
    return {
      duration,
      css: (t) => `width:${t * width}px;min-width:0;opacity:${t};overflow:hidden;`,
    };
  }

  function kindLabel(kind: FilterKind): string {
    return filterKinds.find((item) => item.kind === kind)?.label ?? kind;
  }

  function choices(filter: ActiveFilter): { value: string; label: string }[] {
    if (filter.kind === "watched") {
      return [
        { value: "any", label: "любой" },
        { value: "yes", label: "Просмотренные" },
        { value: "no", label: "Непросмотренные" },
      ];
    }
    if (filter.kind === "tag") {
      const extra = filter.value !== "" && !tags.includes(filter.value) ? [filter.value] : [];
      return [
        { value: "", label: "любой" },
        ...[...tags, ...extra]
          .filter((tag) => !isScoreTag(tag))
          .map((tag) => ({ value: tag, label: tag })),
      ];
    }
    if (filter.kind === "rating") {
      const known = new Set<string>(["", "none", ...scores.map(String)]);
      const extra = filter.value !== "" && !known.has(filter.value) ? [{ value: filter.value, label: filter.value }] : [];
      return [
        { value: "", label: "любой" },
        { value: "none", label: "Без оценки" },
        ...scores.map((score) => ({ value: String(score), label: `${score}/10` })),
        ...extra,
      ];
    }
    const extra =
      filter.value !== "" && !rarities.some((item) => item.id === filter.value)
        ? [{ value: filter.value, label: filter.value }]
        : [];
    return [
      { value: "", label: "любой" },
      ...rarities.map((item) => ({ value: item.id, label: item.label })),
      ...extra,
    ];
  }

  function choiceLabel(filter: ActiveFilter): string {
    return choices(filter).find((item) => item.value === filter.value)?.label ?? "любой";
  }

  function isSet(filter: ActiveFilter): boolean {
    return filter.value !== defaultFilterValue(filter.kind);
  }

  function toggleAdd() {
    menu = menu === "add" ? null : "add";
  }

  function toggleValue(kind: FilterKind) {
    menu = menu === kind ? null : kind;
  }

  function add(kind: FilterKind) {
    if (filters.some((filter) => filter.kind === kind)) {
      menu = null;
      return;
    }
    menu = null;
    onchange([...filters, { kind, value: defaultFilterValue(kind) }]);
  }

  function setValue(kind: FilterKind, value: string) {
    menu = null;
    onchange(filters.map((filter) => (filter.kind === kind ? { kind, value } : filter)));
  }

  function remove(kind: FilterKind) {
    menu = null;
    onchange(filters.filter((filter) => filter.kind !== kind));
  }

  $effect(() => {
    if (active) {
      return;
    }
    menu = null;
  });

  $effect(() => {
    if (menu === null) {
      return;
    }
    const close = (event: PointerEvent) => {
      if (root && event.target instanceof Node && root.contains(event.target)) {
        return;
      }
      menu = null;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        menu = null;
      }
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
    };
  });
</script>

<div class="filter-bar" bind:this={root}>
  {#each slots as slot (slot.id)}
    {@const filter = slot.filter}
    <div
      class="filter-slot"
      class:is-open={filter === null ? menu === "add" : menu === filter.kind}
      in:arrive
      out:depart
    >
      {#if filter === null}
        <button
          type="button"
          class="filter-add"
          aria-expanded={menu === "add"}
          aria-haspopup="menu"
          aria-controls={menu === "add" ? menuId : undefined}
          onclick={toggleAdd}
        >
          <Plus class="icon" aria-hidden="true" />
          {filters.length === 0 ? "Добавить фильтр" : "Добавить еще фильтр"}
        </button>
        {#if menu === "add"}
          <div
            class="filter-menu"
            id={menuId}
            role="menu"
            transition:scale={{ duration: motion(160), start: 0.96 }}
          >
            {#each available as item (item.kind)}
              {@const Icon = icons[item.kind]}
              <button type="button" role="menuitem" onclick={() => add(item.kind)}>
                <Icon class="icon" aria-hidden="true" />
                {item.label}
              </button>
            {/each}
          </div>
        {/if}
      {:else}
        {@const Icon = icons[filter.kind]}
        {@const label = kindLabel(filter.kind)}
        <div class="filter-chip" class:is-set={isSet(filter)}>
          <button
            type="button"
            class="filter-value"
            aria-expanded={menu === filter.kind}
            aria-haspopup="menu"
            aria-controls={menu === filter.kind ? menuId : undefined}
            onclick={() => toggleValue(filter.kind)}
          >
            <Icon class="icon" aria-hidden="true" />
            <span>{label}</span>
            <span class="filter-dot" aria-hidden="true">·</span>
            <span class="filter-choice">{choiceLabel(filter)}</span>
          </button>
          <button
            type="button"
            class="filter-remove"
            aria-label={`Убрать фильтр ${label}`}
            data-tip="Убрать фильтр"
            onclick={() => remove(filter.kind)}
          >
            <X class="icon" aria-hidden="true" />
          </button>
        </div>
        {#if menu === filter.kind}
          <div
            class="filter-menu"
            id={menuId}
            role="menu"
            transition:scale={{ duration: motion(160), start: 0.96 }}
          >
            {#each choices(filter) as choice (choice.value)}
              <button
                type="button"
                role="menuitemradio"
                aria-checked={choice.value === filter.value}
                onclick={() => setValue(filter.kind, choice.value)}
              >
                {choice.label}
              </button>
            {/each}
          </div>
        {/if}
      {/if}
    </div>
  {/each}
</div>
