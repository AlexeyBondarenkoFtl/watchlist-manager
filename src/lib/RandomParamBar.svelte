<script lang="ts">
  import Calendar from "@lucide/svelte/icons/calendar";
  import Eraser from "@lucide/svelte/icons/eraser";
  import Eye from "@lucide/svelte/icons/eye";
  import Hash from "@lucide/svelte/icons/hash";
  import Plus from "@lucide/svelte/icons/plus";
  import Star from "@lucide/svelte/icons/star";
  import TagsIcon from "@lucide/svelte/icons/tags";
  import X from "@lucide/svelte/icons/x";
  import type { LucideIcon } from "@lucide/svelte";
  import type { TransitionConfig } from "svelte/transition";
  import { scale } from "svelte/transition";
  import { isScoreTag, scores } from "$lib/filters";
  import {
    defaultRandomParamValue,
    randomParamKinds,
    type RandomParam,
    type RandomParamKind,
  } from "$lib/randomParams";

  let {
    params,
    tags,
    years,
    active = true,
    onchange,
  }: {
    params: RandomParam[];
    tags: string[];
    years: number[];
    active?: boolean;
    onchange: (params: RandomParam[]) => void;
  } = $props();

  let menu = $state<RandomParamKind | "add" | null>(null);
  let root = $state<HTMLDivElement | null>(null);
  let yearDraft = $state("");

  const icons: Record<RandomParamKind, LucideIcon> = {
    watched: Eye,
    yearFrom: Calendar,
    yearTo: Calendar,
    tag: TagsIcon,
    rating: Star,
    count: Hash,
  };

  const slots = $derived([
    ...params.map((param) => ({ id: param.kind, param })),
    ...(params.length < randomParamKinds.length ? [{ id: "add", param: null }] : []),
    ...(params.length > 0 ? [{ id: "clear", param: null }] : []),
  ]);

  const available = $derived(
    randomParamKinds.filter((item) => !params.some((param) => param.kind === item.kind)),
  );

  const menuId = "random-param-menu";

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

  function kindLabel(kind: RandomParamKind): string {
    return randomParamKinds.find((item) => item.kind === kind)?.label ?? kind;
  }

  function yearChoices(param: RandomParam): { value: string; label: string }[] {
    const fallback = param.kind === "yearFrom" ? "минимальный" : "максимальный";
    const known = new Set(years.map(String));
    const extra = param.value !== "" && !known.has(param.value) ? [param.value] : [];
    const listed = [...years.map(String), ...extra].sort((left, right) => Number(left) - Number(right));
    return [{ value: "", label: fallback }, ...listed.map((year) => ({ value: year, label: year }))];
  }

  function choices(param: RandomParam): { value: string; label: string }[] {
    if (param.kind === "watched") {
      return [
        { value: "no", label: "Непросмотренные" },
        { value: "yes", label: "Просмотренные" },
        { value: "any", label: "любой" },
      ];
    }
    if (param.kind === "yearFrom" || param.kind === "yearTo") {
      return yearChoices(param);
    }
    if (param.kind === "tag") {
      const extra = param.value !== "" && !tags.includes(param.value) ? [param.value] : [];
      return [
        { value: "", label: "любой" },
        ...[...tags, ...extra]
          .filter((tag) => !isScoreTag(tag))
          .map((tag) => ({ value: tag, label: tag })),
      ];
    }
    if (param.kind === "rating") {
      const known = new Set<string>(["", "none", ...scores.map(String)]);
      const extra =
        param.value !== "" && !known.has(param.value) ? [{ value: param.value, label: param.value }] : [];
      return [
        { value: "", label: "любой" },
        { value: "none", label: "Без оценки" },
        ...scores.map((score) => ({ value: String(score), label: `${score}/10` })),
        ...extra,
      ];
    }
    return [
      { value: "1", label: "1" },
      { value: "2", label: "2" },
      { value: "3", label: "3" },
    ];
  }

  function choiceLabel(param: RandomParam): string {
    return choices(param).find((item) => item.value === param.value)?.label ?? param.value;
  }

  function isSet(param: RandomParam): boolean {
    return param.value !== defaultRandomParamValue(param.kind);
  }

  function toggleAdd() {
    menu = menu === "add" ? null : "add";
  }

  function toggleValue(kind: RandomParamKind) {
    const next = menu === kind ? null : kind;
    menu = next;
    if (next === "yearFrom" || next === "yearTo") {
      yearDraft = params.find((param) => param.kind === next)?.value ?? "";
    }
  }

  function add(kind: RandomParamKind) {
    if (params.some((param) => param.kind === kind)) {
      menu = null;
      return;
    }
    menu = null;
    onchange([...params, { kind, value: defaultRandomParamValue(kind) }]);
  }

  function setValue(kind: RandomParamKind, value: string) {
    menu = null;
    onchange(params.map((param) => (param.kind === kind ? { kind, value } : param)));
  }

  function remove(kind: RandomParamKind) {
    menu = null;
    onchange(params.filter((param) => param.kind !== kind));
  }

  function clear() {
    menu = null;
    onchange([]);
  }

  function yearText(event: Event): string {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) {
      return "";
    }
    const next = input.value.replace(/\D/gu, "").slice(0, 4);
    input.value = next;
    return next;
  }

  function applyYearDraft(kind: RandomParamKind) {
    const trimmed = yearDraft.trim();
    if (trimmed === "") {
      setValue(kind, "");
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed)) {
      return;
    }
    setValue(kind, String(parsed));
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
    {@const param = slot.param}
    <div
      class="filter-slot"
      class:is-open={slot.id === "add" ? menu === "add" : param !== null && menu === param.kind}
      in:arrive
      out:depart
    >
      {#if slot.id === "clear"}
        <button
          type="button"
          class="filter-clear"
          aria-label="Очистить параметры"
          data-tip="Очистить параметры"
          onclick={clear}
        >
          <Eraser class="icon" aria-hidden="true" />
        </button>
      {:else if param === null}
        <button
          type="button"
          class="filter-add"
          aria-expanded={menu === "add"}
          aria-haspopup="menu"
          aria-controls={menu === "add" ? menuId : undefined}
          onclick={toggleAdd}
        >
          <Plus class="icon" aria-hidden="true" />
          {params.length === 0 ? "Добавить параметр" : "Добавить еще параметр"}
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
        {@const Icon = icons[param.kind]}
        {@const label = kindLabel(param.kind)}
        <div class="filter-chip" class:is-set={isSet(param)}>
          <button
            type="button"
            class="filter-value"
            aria-expanded={menu === param.kind}
            aria-haspopup="menu"
            aria-controls={menu === param.kind ? menuId : undefined}
            onclick={() => toggleValue(param.kind)}
          >
            <Icon class="icon" aria-hidden="true" />
            <span>{label}</span>
            <span class="filter-dot" aria-hidden="true">·</span>
            <span class="filter-choice">{choiceLabel(param)}</span>
          </button>
          <button
            type="button"
            class="filter-remove"
            aria-label={`Убрать параметр ${label}`}
            data-tip="Убрать параметр"
            onclick={() => remove(param.kind)}
          >
            <X class="icon" aria-hidden="true" />
          </button>
        </div>
        {#if menu === param.kind}
          <div
            class="filter-menu"
            id={menuId}
            role="menu"
            transition:scale={{ duration: motion(160), start: 0.96 }}
          >
            {#if param.kind === "yearFrom" || param.kind === "yearTo"}
              <input
                class="filter-year"
                value={yearDraft}
                type="text"
                inputmode="numeric"
                maxlength="4"
                placeholder="Год"
                aria-label={label}
                oninput={(event) => (yearDraft = yearText(event))}
                onkeydown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    applyYearDraft(param.kind);
                  }
                }}
              />
            {/if}
            {#each choices(param) as choice (choice.value)}
              <button
                type="button"
                role="menuitemradio"
                aria-checked={choice.value === param.value}
                onclick={() => setValue(param.kind, choice.value)}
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
