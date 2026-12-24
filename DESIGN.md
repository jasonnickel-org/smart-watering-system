# Taproot web UI - Design

The look the web UI already has, written down. It is not a redesign. If a case is not covered here or in the code, ask; do not invent a color, part or rule.

This file records the current build; it is not an approved final design and must not be cited as the owner's approval.

This file covers screens. `deploy/n8n-workflows/DESIGN.md` is unrelated (workflow design). Precedence: the maintainer's words, then this file and the tokens, then the `ui-standard` guidance. Paths are under `src/`.

## Colors

Use the tokens in `public/styles.css`. Light is `:root` (`public/styles.css:1-47`); dark is `[data-theme="dark"]` (`:49-76`), set by `public/theme.js`.

| Token | Light | Dark |
|---|---|---|
| `--bg` | `#edf2f7` | `#0f172a` |
| `--bg-gradient-start` | `#f8fbff` | `#0f172a` |
| `--surface` | `#ffffff` | `#1e293b` |
| `--surface-hover` | `#f7fafc` | `#263548` |
| `--text` | `#102a43` | `#e2e8f0` |
| `--muted` | `#52606d` | `#94a3b8` |
| `--border` | `#cbd2d9` | `#334155` |
| `--border-light` | `#eef2f7` | `#1e293b` |
| `--primary` | `#0b5fff` | `#60a5fa` |
| `--primary-dark` | `#0843b5` | `#93c5fd` |
| `--primary-bg` | `#e7f0ff` | `rgba(96, 165, 250, 0.12)` |
| `--primary-border` | `#bfd4ff` | `rgba(96, 165, 250, 0.25)` |
| `--success` / `--success-bg` | `#0f7b3e` / `#e6f6ec` | `#4ade80` / `rgba(74, 222, 128, 0.12)` |
| `--warning` / `--warning-bg` | `#a15c00` / `#fff4e5` | `#fbbf24` / `rgba(251, 191, 36, 0.12)` |
| `--danger` / `--danger-bg` | `#b42318` / `#feeceb` | `#f87171` / `rgba(248, 113, 113, 0.12)` |
| `--neutral-bg` | `#eef2f7` | `#334155` |
| `--focus` | `#ffbf47` | `#fbbf24` |
| `--header-bg` | `rgba(255, 255, 255, 0.94)` | `rgba(30, 41, 59, 0.94)` |
| `--input-bg` | `#ffffff` | `#0f172a` |
| `--code-bg` | `#eef2f7` | `#334155` |
| `--meter-track` | `#e4e7eb` | `#334155` |

Meanings: success is Live mode, fresh weather, or a WATER decision; warning is Shadow mode on the dashboard, Skip or caution; danger is failure or stale (`web/pages.js:465-475`, `:720`, `:814`). A green "Water" badge is a decision, not proof water ran: it also shows on shadow and failed runs, which add their own badge. In History the Shadow badge is neutral (`:814`).

Scales: spacing `--space-1` to `--space-8` (4 to 32px) and type `--text-xs` to `--text-xl` (`public/styles.css:5-19`). Font: the system stack, no web fonts (`:82`).

## Parts to reuse

| Need | Use | Do not use | Never |
|---|---|---|---|
| A page | `layout()` (header, nav, footer) (`web/html.js:68`) | a second shell | - |
| A section | `.card` with an `h2`; `.grid.grid-2` side by side (`public/styles.css:247-277`) | a new box style | - |
| Collapsed section | `details.card-details` (`:540-558`) | - | - |
| Buttons | `button()` / `.btn` with `primary`, `secondary`, `success`, `warning`, `danger` (`web/html.js:21`, `public/styles.css:290-331`) | a new variant | - |
| A status word | `badge(label, tone)` (`web/html.js:25`) | color with no word | - |
| Label and value rows | `.stat-list` / `.stat` (`public/styles.css:344-369`) | - | - |
| Result of a form post | a `msg` code added to `currentNotice()`, shown by `noticeBanner()` (`web/html.js:39-66`) | a new banner | raw error text in the URL |
| A form | `.form-grid` / `.form-row` with a visible `label`; `secretField()` for secrets (`web/pages.js:58-78`) | placeholder as the only label | a saved secret echoed back into its own field |
| A table | `table` inside `.table-wrapper` (`public/styles.css:497-521`) | - | - |
| A live-watering action | a form with `data-confirm` that names what will happen (`web/pages.js:560-567`, `public/ai.js:22-27`) | - | a button that starts watering or flips Shadow mode with no confirm |
| Data in HTML | `escapeHtml()` | - | unescaped data |
| A form post | `csrfField()` | - | a signed-in post without it (the login form is the one exception, `web/routes.js:241-247`) |

At 768px and narrower `.grid-2` is one column and the forecast is two; the rest of the phone layout applies at 640px and narrower (`public/styles.css:1112-1214`). Reduced motion is honored (`:1217`). A skip link and `aria-current` on the nav are in the shell.

## States as they exist today

- **Loading:** server pages arrive complete. In-page fetches change the button text and show a sentence: "Thinking...", "Asking your yard...", "Analyzing trends...", "Looking Up...", "Loading Monthly View..." (`public/ai.js:55-56`, `:101`, `:145`, `:218`, `public/satellite.js:64-69`). Charts have no loading state.
- **Empty:** a helper sentence, for example "No runs in this time period." (`web/pages.js:818`). Sections with no data (soil moisture, forecast, meter) are left out (`web/pages.js:747`, `:508`, `:737`). A chart with no rows stays blank (`public/charts-page.js:42`).
- **Setup not done:** a warning card with a "Open Guided Setup" button (`web/pages.js:708-714`).
- **Error:** notice banner with `role="alert"` (`web/html.js:60-65`); red sentences for failed fetches, "Request failed. Check your connection." (`public/ai.js:76`); a warning card with a "Retry Monthly View" button on the satellite page (`public/satellite.js:98-100`). Server 403, 404 and 500 are bare text (`web/routes.js:250-264`). A chart load failure goes to the console only (`public/charts-page.js:295`).
- **Stale:** the weather line shows a "Stale" badge with its age (`web/pages.js:470-475`).
- **Offline:** the service worker tries the network, then serves the cached copy with no age mark; with nothing cached it shows "You are offline. Connect to your network to view the dashboard." (`public/sw.js:19-47`).

## The status page

`status-page.js` writes a separate static file with its own inline styles, light only, no shared tokens (`status-page.js:119-128`). It shows "Updated" with a time (`:133`), "No forecast data" and "No recent activity" (`:60`, `:102`). Keep changes inside its existing style. Whether it should share the web UI tokens is open.

## Decided and open

As built (in the code today, no owner sign-off on record):

- The setup form and guided setup default to Shadow mode (`web/pages.js:144`, `web/forms.js:92`, `setup.js:252`), and the dashboard says which mode is on (`web/pages.js:720`, `:755`). The runtime reads a missing `SHADOW_MODE` as Live (`env.js:102-108`).
- The dashboard labels modeled moisture as estimates (`web/pages.js:749`). The Charts page does not (`charts.js:171`, `public/charts-page.js:235`).
- Until the toggle is used, theme is taken from the device when the page loads (`public/theme.js:8-27`, `:49`).

Open (the code does not settle these; ask):

- An Auto choice in the theme toggle.
- Styling for server error pages and the status page.
- How offline pages show their age.

## Known gaps

Existing differences from `ui-standard`. They are not precedent, and fixing them is a separate, asked-for change.

- Hard-coded colors outside the tokens: moisture bar (`web/html.js:30`), the status page, chart palette including a purple (`public/charts-page.js:6-14`; an unused copy in `charts.js`), satellite legend (`web/pages.js:960-964`), forecast sunny edge and satellite placeholder (`public/styles.css:669`, `:892`), skip link text and overlay notes (`:102`, `:941-947`), metric tints (`:1000-1006`), and `#0b5fff` in `web/html.js` `theme-color` and `public/manifest.json`.
- In dark mode the white text on `primary`, `success`, `warning` and `danger` buttons is below 4.5:1 contrast (`public/styles.css:306-331`).
- The Mode select in Settings can switch to Live with no confirm (`web/pages.js:143-146`).
- `--radius-sm` is used but never defined (`:147`).
- `.notice` uses a colored side bar (`:386`), and forecast cards use emoji (`web/pages.js:500-504`); `ui-standard` bans both.
- Standard buttons, nav links and the theme toggle are 32 to 40px tall, under 44px (`public/styles.css:190-191`, `:228`, `:302`, `:493`). The inline Explain button has no minimum height and is smaller (`:830-841`).
- Some control text is under 16px: labels and `.btn` are `0.95rem`; the chart range control (a select inside its label) and `.btn-sm` are `0.875rem` (`public/styles.css:301`, `:415-425`, `:492`, `:755-765`).
