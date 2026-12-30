---
name: Watchlist
description: Dark warm cinema catalog for a personal movie library
colors:
  bg: "#141311"
  sidebar: "#1d1c19"
  ink: "#f4efe6"
  muted: "#b1a89c"
  line: "#34322c"
  accent: "#e7a08f"
  accent-soft: "#3a2a26"
  card: "#24211d"
  warn: "#e6c27a"
  on-accent: "#1a120f"
  danger: "#6d2c28"
  danger-hot: "#e15d52"
  ok: "#9dcc8a"
  score-1: "#e7a08f"
  score-soft-1: "#3a2a26"
  score-2: "#e7a98a"
  score-soft-2: "#3a2c25"
  score-3: "#e7b185"
  score-soft-3: "#3a2e23"
  score-4: "#e6ba7f"
  score-soft-4: "#3a3022"
  score-5: "#e6c27a"
  score-soft-5: "#3a3220"
  score-6: "#ddc37d"
  score-soft-6: "#373221"
  score-7: "#d3c580"
  score-soft-7: "#343222"
  score-8: "#cac684"
  score-soft-8: "#303322"
  score-9: "#c0c887"
  score-soft-9: "#2d3323"
  score-10: "#b7c98a"
  score-soft-10: "#2a3324"
  foil-1: "#c46a45"
  foil-2: "#f4efe2"
  foil-3: "#3f8f8a"
  foil-4: "#7a5ea8"
  foil-5: "#d4a24a"
  metal-steel: "#8e98a3"
  metal-copper: "#b5683d"
  metal-bronze: "#a07848"
  metal-olive: "#8a7a3a"
  metal-dark-brass: "#6e542c"
  ultra-ground: "#202329"
  ultra-inner: "#17191e"
  ultra-hi: "#aab4c2"
  secret-ground: "#19151e"
  secret-inner: "#100f15"
  secret-ink: "#f4efe6"
  secret-purple: "#a58bcb"
  secret-blue: "#728ec7"
  secret-gold: "#c4a66b"
  clay: "#c4a48a"
typography:
  display:
    fontFamily: "Space Grotesk, sans-serif"
    fontSize: "calc(32px * var(--ui-scale))"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.5px"
  headline:
    fontFamily: "Manrope, sans-serif"
    fontSize: "calc(24px * var(--ui-scale))"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "normal"
  title:
    fontFamily: "Manrope, sans-serif"
    fontSize: "calc(20px * var(--ui-scale))"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "normal"
  body:
    fontFamily: "Manrope, sans-serif"
    fontSize: "calc(14px * var(--ui-scale))"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "normal"
  label:
    fontFamily: "Manrope, sans-serif"
    fontSize: "calc(12px * var(--ui-scale))"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "normal"
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  tag: "10px"
  lg: "12px"
  xl: "14px"
  panel: "16px"
  card: "18px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  panel: "18px"
  screen: "28px"
  gutter: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    typography: "{typography.body}"
  button-primary-hover:
    backgroundColor: "color-mix(in srgb, #e7a08f 88%, white)"
    textColor: "{colors.on-accent}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  button-ghost-hover:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "#fff"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  nav-tab:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
  nav-tab-current:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
  input-text:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 10px"
  finder-field:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "0 8px 0 14px"
    height: "48px"
  tag:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    rounded: "{rounded.tag}"
    padding: "2px 8px"
  filter-chip:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "6px 10px"
  filter-chip-set:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    rounded: "{rounded.md}"
  table-wrap:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.lg}"
  movie-card:
    backgroundColor: "#22201c"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "7px"
    width: "280px"
    height: "420px"
  score-key:
    rounded: "{rounded.md}"
  rarity-key:
    backgroundColor: "{colors.card}"
    textColor: "{colors.muted}"
    rounded: "{rounded.md}"
  dialog-add:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "18px"
    width: "min(440px, calc(100vw - 32px))"
---

# Design System: Watchlist

## Overview

**Creative North Star: "The Private Screening Room"**

Watchlist is a personal movie library that stays in the browser. The shipped interface is a dark, warm cinema: near-black brown grounds, cream ink, a coral accent, and collectible cards whose rarity is carried by clay, metal, foil, steel, and secret-night finishes. The work is operate-mode. Scan the catalog, mark a watch, pick the next film, record a score. Expression lives on the cards and the metal scenes; chrome stays quiet so the list remains the truth of the library.

The page is locked to a dark scheme. A light system preference does not repaint the shell. Density is compact: 14px body, 8px control radii, 11×14 table cells, and a 232px sidebar. Past 1800px the chrome grows a little (`--ui-scale` up to 1.1) and posters grow more. At 720px the sidebar becomes a top bar, the table becomes stacked rows, and hit targets rise to 44px.

The Russian copy is part of the surface. Controls name the action (`Поиск/Добавить`, `Список`, `Коллекция`, `Оценка`). Empty states name the gap. The product has no marketing set; this system records only what the shipped UI already uses.

**Key Characteristics:**
- Dark warm cinema grounds with cream ink and a single coral accent
- Manrope for the interface; Space Grotesk only for the wordmark and stats figures
- Collectible 2:3 cards with rarity foils, metal scenes, and a coral-to-olive score ramp
- Compact operate chrome: sidebar, finder, table or poster grid, rating keys
- Dark scheme locked; phone layout at 720px with 44px targets

## Colors

Warm near-black cinema with cream type, coral action, and material colors reserved for rarity and scores.

### Primary
- **House Coral** (`#e7a08f`): Primary buttons, current nav, selected filters, focus rings, finder focus, progress fill, and the `list` half of the wordmark. Soft companion `#3a2a26` fills selected tabs, chips, and picked rows. Ink on coral is `#1a120f`.

### Secondary
- **Score Ramp** (`#e7a08f` → `#b7c98a`): Ten rating hues from coral through amber to olive, each with a matching soft ground. Used on rating tags, score keys, and stats bars. Score 1 matches house coral; score 5 matches warn gold.
- **Rarity Materials**: Clay `#c4a48a` for uncommon; copper, bronze, olive, and dark brass for rare; foil copper, cream, teal, violet, and gold for holo; steel `#8e98a3` and ultra `#aab4c2` on `#202329`; secret purple, blue, and gold on `#19151e`. These colors appear on cards, rarity keys, and stats rarity bars.

### Tertiary
- **Warn Gold** (`#e6c27a`): Warnings, Dropbox caution, integration hints, and inspect-year edit focus.
- **Hold Red** (`#6d2c28` / `#e15d52`): Delete hold fill and error dots.
- **Ready Green** (`#9dcc8a`): Connected integration status and successful fill events.

### Neutral
- **Cinema Black** (`#141311`): Page ground. The sidebar sits on this same ground inside a lined 16px frame.
- **Warm Panel** (`#1d1c19`): Settings nav, format cards, and inset code/pre blocks.
- **Card Brown** (`#24211d`): Tables, finder, menus, dialogs, stats cards.
- **Cream Ink** (`#f4efe6`): Primary text.
- **Dust** (`#b1a89c`): Secondary text, captions, empty states, idle icons.
- **Hairline** (`#34322c`): Borders and table rules.

### Named Rules
**The Locked Dark Rule.** `color-scheme` stays dark. A light OS scheme does not restyle the shell.

**The Coral Voice Rule.** House coral marks current place, primary action, and focus. Rarity and score colors stay on cards, keys, tags, and stats; they do not become a second chrome accent.

**The Material Rarity Rule.** Each rarity keeps its own face, well, edge, and metal. Common is warm charcoal; uncommon is clay; rare is metal; holo is a five-stop foil; ultra is cool steel; secret is purple-night with gold.

## Typography

**Display Font:** Space Grotesk (with sans-serif)
**Body Font:** Manrope (with sans-serif)
**Label/Mono Font:** ui-monospace stack, settings `code` only

**Character:** Manrope carries the Russian UI at a compact operate scale. Space Grotesk is a short display voice: the `watch`/`list` wordmark and the large stats figures, both at weight 600 with −0.5px tracking. Self-hosted Manrope is a variable face (200–800); Space Grotesk ships as a 600 cut with a Latin unicode-range.

### Hierarchy
- **Display** (600, `calc(32px * var(--ui-scale))`, 1.1, −0.5px): Stats metric values. Progress percent uses the same face at `calc(22px * var(--ui-scale))`. Wordmark is `calc(21px * var(--ui-scale))`.
- **Headline** (700, `calc(24px * var(--ui-scale))`, 1.2): Inspect movie title.
- **Title** (700, `calc(20px * var(--ui-scale))`, 1.25): Screen headings (`Фильмы`, `Оценка`, `Статистика`) and settings pane titles.
- **Movie** (600, `calc(17px * var(--ui-scale))`, 1.3): Table titles, finder input, card titles, stats card headings.
- **Body** (400, `calc(14px * var(--ui-scale))`, 1.45): Page copy. Buttons are the same size at weight 600.
- **Label** (500, `calc(12px * var(--ui-scale))`, 1.35): Catalog count, years, meta. Captions are 12px / 400. Badges are 12px / 700; card rarity badges are 11px / 700, uppercase, 0.08em tracking.

### Named Rules
**The Two-Face Rule.** Manrope is the interface. Space Grotesk is reserved for the wordmark and stats figures.

**The Scale Rule.** Type sizes multiply by `--ui-scale`, which stays 1 until 1800px and eases toward 1.1.

## Layout

Desktop is a four-track shell: leftover gutter, 232px sidebar, 12px gap, then the content column. The sidebar is inset 12px with 22×14×16 padding. The screen pads 28×32×40; extra width becomes right padding so the scrollbar sits on the screen edge. Content width follows `--content-max` (at least 1120px, capped from 1520px as posters grow). Panels stack at 18px; the rate panel tightens to 12px.

The list heading sits on one baseline row with a muted catalog count (`N фильмов · M просмотрено`) when the catalog is non-empty. Finder, view modes, then filters or the poster grid follow. Collection cards use two columns on a phone and `auto-fill` with `--poster-min` (198px, growing to 320px) from 720px. Card grids pad 12×24×36.

At `max-width: 720px` the shell stacks, height becomes `100dvh`, the sidebar becomes a horizontal tab bar with 44px hits, screen padding becomes 32×16, the table unwraps into stacked rows, score keys become a 5-column grid, and rarity keys a 3-column grid. Inputs bump to 16px to avoid iOS zoom. Settings becomes a full-screen two-step pane.

### Named Rules
**The Catalog Column Rule.** The list stays in a capped column; leftover width is gutter, not stretched table.

**The Phone Hit Rule.** Below 720px, primary controls and row actions keep a 44px minimum.

## Elevation & Depth

Depth is a hybrid. Chrome (tables, finder, menus, stats, scenes) uses a 1px contact shadow `0 1px 0 rgb(0 0 0 / 30%)` plus a hairline border. Movie cards sit on a blurred oval drop that tracks tilt and lift (`blur(14px + lift)`, offset following pointer). Random and rate scenes add an inset metal emboss (`inset 1px 1px 0` light, `inset -1px -1px 0` dark). Dialogs dim the room with `rgb(20 16 12 / 45–55%)`. Cards also use foil, glare, and inset poster rims; those are material, not drop shadows.

### Shadow Vocabulary
- **Contact edge** (`box-shadow: 0 1px 0 rgb(0 0 0 / 30%)`): Tables, finder, menus, stats, poster notice.
- **Card drop** (blurred black oval under the 2:3 stage): Rest and hover lift on movie cards.
- **Metal emboss** (`inset 1px 1px 0 rgb(255 255 255 / 24%), inset -1px -1px 0 rgb(0 0 0 / 48%)`): Rare card frames and random/rate scenes.
- **Selected ring** (`box-shadow: 0 0 0 2px color-mix(in srgb, var(--ink) 28%, transparent)`): Pressed score and rarity keys.

### Named Rules
**The Card Lift Rule.** Only the movie card leaves the page plane. Chrome stays on the contact edge.

**The Scene Metal Rule.** Random and rate plates keep a bronze hairline and inset emboss; steel wash for random, bronze wash for rate.

## Shapes

Corners are gently rounded and nested. Controls, tabs, inputs, and keys use 8px. Tags use 10px so a one-line chip reads as a small pill and a wrapped tag keeps a corner. Tables, finder, menus, and integration cards use 12px. Dialogs use 14px. Sidebar, inspect panel, and stats cards use 16px. Movie cards and metal scenes use 18px, with a 12px inner frame and a 10px poster well. Badges, segments, progress tracks, and the empty-tag add control use 999px. Checkboxes are 4px squares. Borders are 1px hairlines; score and rarity keys use 2px strokes in the key’s own hue.

### Named Rules
**The Nested Card Rule.** An 18px card holds a 12px frame and a 10px well. Do not flatten that nest into a single radius.

**The Key Stroke Rule.** Rating keys keep a 2px hue stroke; rarity keys keep the rarity metal or foil edge.

## Components

Quiet, tactile operate controls: 8px corners, coral selection, 160ms press scale, 2px coral focus.

### Buttons
- **Shape:** Gently curved (8px). Default padding 8×12. Icon buttons 36×36. Random-scene actions min-width 168px, padding 10×22.
- **Primary:** House coral fill, `#1a120f` label, no border. Hover on fine pointers mixes coral 88% with white.
- **Ghost:** Transparent fill, 1px hairline. Hover fills accent-soft and turns coral.
- **Danger:** `#6d2c28` fill, white label; hold paints `#e15d52` across the button.
- **Hover / Focus:** Background and color 140ms ease. Press scales to 0.97 over 160ms with `cubic-bezier(0.23, 1, 0.32, 1)`. Focus-visible is 2px coral outline, 2px offset. Reduced motion drops the scale.
- **Disabled:** Opacity 0.55–0.6, default cursor.

### Chips
- **Tag:** Accent-soft ground, coral type, 10px radius, 2×8 padding, 12px / 700. Rating tags swap in the score ramp.
- **Filter chip:** Hairline, 8px radius. Set state uses accent-soft and coral. Add-filter matches ghost padding 6×10.
- **Empty tag add:** Hairline pill, muted label (`Добавить тег` / `Добавить еще тег`). Hover fills accent-soft and turns coral.
- **View / sort / year:** Same 8px hairline buttons; `aria-pressed` uses accent-soft and coral.

### Cards / Containers
- **Movie card:** 280×420 stage, 2:3, 18px radius, 7px pad, 1px edge. Inner frame 12px, poster well 10px. Year at top left; rarity badge with mark and uppercase name at top right. Missing poster is a finished face with metal rules and the title. Hover tilts up to 8deg and lifts 12px; foil and glare follow. Narrow slots below 150px drop the rarity word and keep the mark.
- **Table wrap:** Card brown, 12px radius, hairline, contact shadow. Cells 11×14. Row hover mixes 7% ink into the card. Picked row uses accent-soft.
- **Stats:** 16px lined cards. Metric value in Space Grotesk. Progress track 12px pill with coral fill.
- **Scenes:** 18px metal plates. Random holds three reels; rate holds one card and the rating keys.

### Inputs / Fields
- **Style:** Card brown, 1px hairline, 8px radius, 8×10 padding. Selects hide the native arrow and draw a muted chevron.
- **Finder:** 48px tall, 12px radius, movie-size type. Focus-within turns the border coral. The inner input has no outline.
- **Inspect edit:** Mixed ground, 10px radius. Title/tag focus uses coral; year edit focus uses warn gold.
- **Checkbox:** 16px, 4px radius, 1.5px mixed stroke. Checked fills coral with a dark check. Phone hit is 22px inside a 44px target.
- **Placeholder:** Browser default; no `::placeholder` rule ships.

### Navigation
- **Sidebar tabs:** Full-width, 8px, 10×12, Lucide 18px icons in dust. Hover mixes 6% ink. Current page uses accent-soft and coral, including the icon.
- **Brand:** Space Grotesk wordmark; `list` in coral. Quote under the mark is a 3-line muted caption.
- **Phone:** Tabs become a nowrap scroller, labels shorten, settings and sync collapse to 44px icon hits. Content masks under the rounded bar.

### Rating Keys
Captions `Оценка` and `Редкость` sit above the rows in muted 12px. Ten score keys share the row as equal squares with tabular figures, 2px hue stroke, soft fill, and hue type. Pressed inverts fill and type and adds the cream selected ring. Six rarity keys show the authored mark; the current rarity name stays visible on the right of the caption row. Clear controls are 32px hairline squares. On a phone, keys become 44px grids.

### Movie Card Rarity
Common: charcoal face, muted badge, faint scanlines. Uncommon: clay dots and a warm foil sweep. Rare: metal edge, embossed frame, brushed lines; pattern picks copper, bronze, olive, or dark brass. Holo: transparent edge with a foil border and a sliding spectrum. Ultra: steel ground and a bright sweep. Secret: night ground, purple-gold border, star speck. Plain (no rarity) matches common and hides foil and glare.

## Do's and Don'ts

### Do:
- **Do** keep the page on cinema black `#141311` with cream ink `#f4efe6` and dust `#b1a89c` for secondary copy.
- **Do** use house coral `#e7a08f` for primary actions, current nav, selection, and the 2px focus ring.
- **Do** set interface type in Manrope and reserve Space Grotesk for the wordmark and stats figures.
- **Do** keep movie cards at 2:3 with the nested 18 / 12 / 10 radii and the rarity material of that band.
- **Do** show rating captions, the selected key ring, and the current rarity name together.
- **Do** put the catalog count on the list heading row in muted 12px / 500.
- **Do** raise phone targets to 44px and input type to 16px below 720px.
- **Do** honor `prefers-reduced-motion` by dropping tilt, press scale, reel spin, and card arrive.

### Don't:
- **Don't** restyle the shell for a light system color scheme.
- **Don't** use score or rarity colors as general chrome accents.
- **Don't** set body, table, or button type in Space Grotesk.
- **Don't** invent a new score hue or rarity metal outside the shipped ramps.
- **Don't** drop the rarity name from the card badge except in slots narrower than 150px, where the mark remains.
- **Don't** replace Lucide stroke icons (16px, stroke 2) with a second icon style in chrome.
- **Don't** stretch the catalog table edge-to-edge; leftover width stays as gutter.
