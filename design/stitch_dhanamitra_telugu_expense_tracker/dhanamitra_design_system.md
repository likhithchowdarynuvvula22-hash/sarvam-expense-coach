---
name: "DhanaMitra — Festive Morning"
description: "A warm, trustworthy, mobile-first design system for DhanaMitra (ధనమిత్ర), a Telugu-first voice expense and savings coach inspired by a calm festive morning in India."
---

## Overview

DhanaMitra (ధనమిత్ర) is a calm, supportive voice-first expense and savings coach for everyday Indian households. Its visual language evokes a peaceful festive morning—warm off-white airiness kissed by soft saffron light from above, grounded by deep India green trust below, and anchored by crisp, legible rupee typography.

- **Style:** Warm Modern Minimalism with subtle cultural craft (faint rangoli dot motif behind the header only, tri-color saffron-white-green voice ring).
- **Audience:** Telugu-first and multilingual Indian smartphone users tracking daily cashflow, UPI spends, and savings goals without spreadsheet anxiety.
- **Voice & Mood:** Encouraging, unhurried, respectful, and clear.

## Colors

The palette pairs India's festive tri-color—saffron (`#FF9933`), pure white (`#FFFFFF`), and India green (`#138808`)—with a deep forest green (`#065F46`) for primary text and primary actions.

- **Primary (`#065F46`):** Deep green used for primary buttons, key rupee figures, and high-trust headings. Paired with `#FFFFFF` text.
- **Saffron (`#FF9933`):** Warm festive accent for the voice ring, active highlights, and top ambient glow. **Never place white text on saffron**; always pair saffron surfaces with deep green (`#065F46`) or deep brown (`#2E1500`) text.
- **India Green (`#138808`):** Grounding accent for the bottom of the voice ring, savings progress, and positive feedback.
- **Surface (`#F8FAF9`):** Warm off-white canvas with white (`#FFFFFF`) elevated cards and soft tonal containers (`#EFF1F0`, `#E9F3EC`, `#FFEEE2`).
- **Progress & Status:** Budget progress transitions from India green (`#138808`) to warm amber (`#D97706`) to coral (`#E05A47`) as spending approaches the limit.

```yaml
colors:
  light:
    primary: "#065F46"
    on-primary: "#FFFFFF"
    primary-soft: "#E9F3EC"
    on-primary-soft: "#065F46"
    saffron: "#FF9933"
    on-saffron: "#2E1500"
    saffron-soft: "#FFEEE2"
    on-saffron-soft: "#4C2700"
    india-green: "#138808"
    on-india-green: "#FFFFFF"
    surface: "#F8FAF9"
    on-surface: "#141E19"
    on-surface-muted: "#57615B"
    surface-card: "#FFFFFF"
    on-surface-card: "#141E19"
    surface-subtle: "#EFF1F0"
    on-surface-subtle: "#3F4944"
    outline: "#DAE5DE"
    outline-strong: "#BEC9C2"
    progress-amber: "#D97706"
    progress-coral: "#E05A47"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-soft: "#FFEDEA"
    on-error-soft: "#93000A"
    ink-green: "#071A12"
    on-ink-green: "#FFFFFF"
    ink-green-muted: "#B8D4C5"
  dark:
    primary: "#34C759"
    on-primary: "#071A12"
    primary-soft: "#143828"
    on-primary-soft: "#A7F3D0"
    saffron: "#FFA94D"
    on-saffron: "#071A12"
    saffron-soft: "#2D2111"
    on-saffron-soft: "#FFD199"
    india-green: "#34C759"
    on-india-green: "#071A12"
    surface: "#071A12"
    on-surface: "#F4F7F5"
    on-surface-muted: "#A7BBB0"
    surface-card: "#0F261C"
    on-surface-card: "#F4F7F5"
    surface-subtle: "#163024"
    on-surface-subtle: "#D1E0D8"
    outline: "#1F3D2F"
    outline-strong: "#2D5442"
    progress-amber: "#FFA94D"
    progress-coral: "#FF7A6B"
    error: "#FF7A6B"
    on-error: "#071A12"
    error-soft: "#3B1816"
    on-error-soft: "#FFB4AB"
    ink-green: "#071A12"
    on-ink-green: "#F4F7F5"
    ink-green-muted: "#A7BBB0"
```

## Typography

**Plus Jakarta Sans** handles Latin numerals, rupee amounts, and English UI labels with geometric warmth and tabular precision. **Noto Sans Telugu** (alongside native Indic script support) ensures Telugu, Hindi, Tamil, and Kannada phrases—like `"స్విగ్గీలో 340 రూపాయలకు బిర్యానీ ఆర్డర్ చేశాను"`—render with crisp legibility and balanced line-height.

- Every currency figure uses `tabular-nums` so rupee amounts align cleanly.
- Levels above `32px` include a `-mobile` counterpart for `390px` viewports.

```yaml
typography:
  display-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.4px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  telugu-md:
    fontFamily: "Noto Sans Telugu"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 22px
    letterSpacing: 0px
  telugu-sm:
    fontFamily: "Noto Sans Telugu"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

Mobile-first single-column fluid layout (`390px` target width) built on an `8px` spacing grid with a `4px` micro-step. Cards sit inside a `16px` horizontal page margin with `16px` vertical gaps between major sections, leaving generous breathing room around the central voice hero.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  page-margin: 16px
```

## Elevation & Depth

Hierarchy relies on **tonal layering and whisper-soft ambient shadows** rather than heavy borders.

- Primary cards (`Budget`, `Today`, `Recent transactions`) sit on pure white (`#FFFFFF`) over the `#F8FAF9` warm off-white canvas with a subtle `1px` `outline` border (`#DAE5DE`) and a soft warm shadow.
- The **Voice Hero** microphone button floats with a tri-color saffron-white-green ring and a soft saffron/green ambient halo, making it the unmistakable focal point.
- The **header** carries a faint, low-opacity rangoli dot pattern behind it only, fading smoothly into the warm off-white body.

## Shapes

Friendly, approachable rounded geometry: pills (`9999px`) for language selectors, sample voice chips, and the microphone ring; generous `20px` (`lg`)–`24px` (`xl`) corners for summary cards; and `12px` (`md`) for transaction icon badges.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 20px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Calm, responsive, and tactile. Language pills and sample phrase chips respond within `120ms`. The microphone button scales gently on press (`180ms`) with a subtle, non-distracting ring pulse only while actively listening.

```yaml
motion:
  tap-feedback:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  voice-press:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  card-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone:** Warm, encouraging, and practical—like a trusted family friend who helps you save without lecturing.
- **Multilingual clarity:** Telugu-first (`ధనమిత్ర`) with seamless support for Hindi, English, Tamil, and Kannada. Keep sample voice phrases natural and conversational.
- **Numbers:** Always format Indian Rupee amounts with the `₹` symbol and Indian comma grouping where applicable (e.g., `₹8,825`, `₹25,000`, `₹16,175`).
- **Clarity on exclusions:** Explicitly note when rent and bills are counted separately from the everyday spending limit so users never feel confused by their daily balance.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **List** → `@components/list.html` — `list-single`, `list-two-line`, `list-leading-icon`, `list-trailing-action`, `list-interactive`, `list-interactive-2`
