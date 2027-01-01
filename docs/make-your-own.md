# Make your own wish: build brief

Version 2, 30 December 2026. Based on frontend commit `c7c2c96` (with the New Year look) and backend commit `1f46f6b`.

Save this file as `docs/make-your-own.md` in **both** repos, frontend and backend. The prompts at the end tell Claude Code to read it.

## Goal

A user can create a wish for any occasion with their own heading and look. The builder stays at 3 steps. No free drag and drop.

## Rules for every step

- Never commit to `main`: a push to `main` goes live. Use a branch and a pull request. Anurag merges.
- Never run against the local backend: it writes to the production database. Use the mock API.
- Follow `CLAUDE.md` and, in the frontend, `AGENTS.md`. For frontend work, read the Next.js guide in `node_modules/next/dist/docs/` before using a Next.js API.
- Reuse existing parts. Do not change how the 13 current designs look.
- Respect reduced motion. Text needs a contrast of at least 4.5 to 1.
- Do not add `custom` to `OCCASIONS` in `src/features/builder/lib/occasions.ts`. That list is also the fallback when the backend is slow, so the card would appear before release. The card shows only when the site config from the API includes an occasion with id `custom`.
- The builder must work with and without a festival look. Use the shared colour classes (`bg-brand`, `bg-ground`) and `SceneCap`, not fixed colours.

## Data

A custom wish uses `occasion: "custom"` and `templateId: "custom-canvas"`. Its choices are saved in `content.theme`:

```json
{
  "occasionName": "Farewell",
  "title": "We will miss you",
  "palette": "sunset",
  "effect": "petals",
  "font": "handwritten",
  "opening": "envelope",
  "sticker": "flower"
}
```

| Field | Allowed values | Default |
| --- | --- | --- |
| occasionName | Text, 1 to 30 characters | Special day |
| title | Text, 1 to 40 characters | A special wish |
| palette | sunset, rose, midnight, forest, sky, lavender, gold, stone, own | sunset |
| effect | confetti, petals, hearts, sparkles, snow, none | petals |
| font | classic, handwritten, modern, fancy, bold, friendly | handwritten |
| opening | envelope, tap, direct | envelope |
| sticker | flower, heart, balloon, star, rings, trophy, cake, gift, cap, bottle, house, diya, plane, paw | flower |

Optional fields. The backend writes no default for them, so wishes made before them have none. The
frontend fills the gap when it draws; the last column is what it should use.

| Field | Allowed values | When missing |
| --- | --- | --- |
| hue | Whole number, 0 to 359. Required when palette is `own` | - |
| strength | Whole number, 1 to 5 | 4 |
| dark | `true` or `false` | light |
| titleSize | Whole number, 1 to 5 | 3 |
| align | center, left | center |
| closing | with-love, best-wishes, good-luck, yours-truly, none, own | with-love |
| closingText | Text, 1 to 24 characters. Required when closing is `own`, otherwise removed without an error | - |
| pattern | plain, dots, stripes, floral, stars, rangoli | plain |
| photoShape | square, circle, polaroid, arch | square |
| stickerSize | Whole number, 1 to 5 | 3 |
| stickerPlace | one, three, corners | one |
| amount | Whole number, 1 to 5 (how much of the effect) | 3 |

Numbers sent as text are refused, and unknown fields are removed.

The title must not contain the recipient's name. The name is shown under it, and group links replace it with `?to=Name`.

### Palettes

| Palette | Background | Accent | Text | Soft |
| --- | --- | --- | --- | --- |
| sunset | #FFF1E6 | #C2410C | #4A1D0B | #F59E6C |
| rose | #FFF0F3 | #BE123C | #4C0519 | #FB8CA0 |
| midnight | #1B1B3A | #F2C75C | #FFFFFF | #8E8BE0 |
| forest | #EAF5EC | #166534 | #12301C | #7DB98B |
| sky | #E8F3FE | #1D4ED8 | #10233F | #7FB2F0 |
| lavender | #F3EEFF | #6D28D9 | #2E1065 | #B79CF2 |
| gold | #14110B | #E9C46A | #FFF7E0 | #A98B45 |
| stone | #F1F3F6 | #475569 | #1E293B | #A3AEBD |

Soft is for decoration only, never for text.

### Moods (each sets all choices at once)

| Mood | Palette | Effect | Font | Opening | Sticker |
| --- | --- | --- | --- | --- | --- |
| Romantic | rose | petals | fancy | envelope | heart |
| Party | sky | confetti | modern | tap | balloon |
| Elegant | gold | sparkles | classic | envelope | star |
| Cute | lavender | hearts | handwritten | tap | heart |
| Calm | sunset | petals | handwritten | envelope | flower |
| Festive | midnight | confetti | modern | tap | star |

Fonts from `kit/fonts.ts`: classic = Playfair Display, handwritten = Caveat, modern = Bricolage Grotesque, fancy = Great Vibes. These have no Hindi letters. Check a Hindi heading on the card and in the story image, and use a font that supports it.

## Screens

1. **Occasion (step 1).** A "Make your own" card at the top of the current list. The saved admin order puts new occasions last, so the frontend must move `custom` to the top, or just under a live festival. When selected it opens in place: a "What are you celebrating?" field and quick choices (Farewell, Wedding, Baby shower, Holi, Housewarming, Just because). Button: "Next: design your wish".
2. **Design (step 2, new `StepCustomise`).** From top to bottom: live preview, "Heading on the card" field, five tabs (Mood, Colours, Effect, Font, Extras), then the choices for that tab. Extras holds "How it opens" and "Sticker". "Surprise me" is at the top right and picks a matching set. On a computer the controls are on the left and the phone preview on the right, as now.
3. **Details (step 3).** Unchanged.
4. **Success.** Unchanged for the first version. "Save to My templates" comes later.
5. **Recipient, before opening.** Coloured background, envelope, "A farewell wish for you" (from occasionName), "Tap the seal to open". For `tap`, a simple cover. For `direct`, no cover.
6. **Recipient, opened.** Sticker, title, name, photo if there is one, message, sender. The effect stays near the edges so it does not cover text.

## Where the code needs care

### Backend

- `src/config/catalog.ts`: add the `custom-canvas` template and the `custom` occasion, label "Make your own", kind `core`. Do not use `festival`: it would default wishes to "Many people" and add dates.
- **It must start hidden.** In `site-config.service.ts`, `defaultCatalog()` switches on every `core` occasion, and `withMissingDefaults()` adds new ones to the saved settings. Without a change, `custom` goes live as soon as the backend deploys. Add a `defaultEnabled` setting and make it false for `custom`.
- `src/schemas/wish.schema.ts`: `content` accepts anything today. For `custom-canvas`, require a valid `content.theme` and `occasion: "custom"`. Refuse `custom` with any other template. Remove `theme` from other wishes. Return a 400 error for bad values.
- `creation-guard.service.ts` already refuses a hidden occasion once it is in the catalog. Add a test for `custom`.
- `me.service.ts`: My wishes gets a short summary without the theme. Add `theme` for custom wishes.
- `wish.service.ts`: the link starts with the occasion id. For custom wishes use `occasionName`, such as `farewell-1a2b3c4d`, at most 20 letters. Fall back to `custom` when no Latin letters are left.
- No database change is needed: `content` is JSON. The build command runs database migrations on deploy, so do not add one.
- There is no automatic check of wish text. The admin panel can delete a wish or block a user, and that also works for custom wishes.

### Frontend

- `BuilderShell.tsx`: `/build?occasion=custom` would jump to step 2 with no occasion name. Send it to step 1 with "Make your own" open.
- `lib/message-suggestions.ts`: no ideas exist for `custom`. Add four general ones.
- `TemplateFrame.tsx` and `PreviewClient.tsx`: the preview is an iframe that gets its data from the URL. `PreviewClient` passes an empty `content`, so the theme must be added to both.
- `Envelope.tsx` in `birthday-minimal-parts`: colours are fixed and the label says "Open your birthday wish". Make both options, keeping today's values as defaults.
- `FloatingParticles.tsx`: supports circle, heart and star only.
- `src/app/w/[slug]/story/route.tsx`: pass the theme to the story card, choose fonts by theme, and add the title to `storyFontText` so its characters are loaded.
- `story-video`: `kindForOccasion` picks the effect from the occasion, sent in the `x-wishlet-occasion` header. Send the chosen effect as well. There is no hearts effect in the video yet.
- `opengraph-image.tsx`: uses the occasion only, so a custom wish would say "A Special Wish" in grey.
- `createWish` in `src/lib/api.ts`: lists each field it sends, so `theme` must be added.
- My wishes (`WishCard`, `WishThumb`, `OccasionChips`), `saveWishToken` and the admin list use the occasion id. `occasionLabel("custom")` is empty. Show the occasion name, and draw the thumbnail with the theme.
- `landing/lib/occasion-icons.tsx`: the home page hides any occasion without an icon here. Add one for `custom`. Its card should say "Your own look", not "1 design". Put it last in the home page grid. Beside a live festival, the five normal occasions plus this one fill the grid evenly (3 by 2 on a computer, 2 by 3 on a phone).
- `lib/analytics.ts`: send which quick choice was used (or "other"), palette, effect and font. Never send text the user typed.
- During a festival a banner takes about 60 px at the top. In `StepCustomise` keep the preview to about a third of the screen height and let only the choices scroll.
- In story art use `fill-opacity`, never `opacity`: it slows the image from about 2 to 20 seconds.
- The Android app loads the live website, so this feature needs no new APK.

## Prompts

Paste one at a time, in a new Claude Code session opened in the named folder. Prompt 1 can run at the same time as prompts 0 and 2. For the others, merge each pull request before the next prompt.

### 0. Prepare the frontend (frontend folder)

```text
Read CLAUDE.md, AGENTS.md and docs/make-your-own.md. Work on a new branch.
Prepare this repo, without building the feature yet:
0. Include docs/make-your-own.md in this pull request, so later sessions and
   agents can read it.
1. Add a mock API and an npm script that starts it. Cover every endpoint used in
   src/lib and the site config, with the exact response shapes the code expects
   (for example GET /me returns { user, isAdmin }). Include a "custom" occasion
   that can be switched on and off, and an active festival that can be switched.
   It must never call the real backend.
2. Add a small unit test setup.
3. Add a GitHub workflow for pull requests: typecheck, lint and tests.
4. Add a skill at .claude/skills/new-template/SKILL.md covering the card,
   registry, story card, story fonts and preview. If I already have a
   new-template skill or command on this computer, start from that one.
5. Add a read-only agent at .claude/agents/wishlet-reviewer.md that checks a
   change against the "Rules for every step" in docs/make-your-own.md.
Show me the plan first. After I approve it, build it, run all checks and open
a pull request. Do not merge.
```

### 1. Backend (backend folder)

```text
Read CLAUDE.md and docs/make-your-own.md. On a new branch, do everything in
"Where the code needs care", Backend section, using the values in "Data".
Include docs/make-your-own.md in the pull request.
Write tests first, in the style of src/__tests__, with mocked repositories:
- "custom" is hidden by default, with no saved settings and with old saved ones
- a custom wish is refused while hidden and accepted when switched on
- each bad, missing or too-long theme value gives a 400 error
- existing wishes and all existing tests still work
Do not start the server, run a migration or run "npm run build": they can reach
the production database. Use npm test, typecheck and lint only. Also add a GitHub
workflow that runs those three on pull requests. Show me the plan first. Then run
/security-review and open a pull request. Do not merge or deploy.
```

### 2. Theme file (frontend folder)

```text
Read CLAUDE.md and docs/make-your-own.md. Use the Explore agent to find every
place that assumes a fixed occasion or template id, and compare it with "Where
the code needs care", Frontend section. Tell me about anything missing. Then, on
a new branch, build only src/features/templates/custom/theme.ts: types,
palettes, moods, and a function that turns any unknown value into a safe theme.
Add tests for missing, wrong and too-long values and for text contrast. Change
no screens. Show me the plan first. Then run all checks and open a pull request.
Do not merge.
```

### 3. Card and share images, together (frontend folder)

```text
Read CLAUDE.md and docs/make-your-own.md. Start two general-purpose agents at
the same time, each in its own worktree and branch, both from the latest main.
Tell both to read docs/make-your-own.md, use
src/features/templates/custom/theme.ts without changing it, and use only the
mock API, each on its own port.
Agent A: build the custom-canvas template, register it, and pass the theme
through TemplateFrame and PreviewClient.
Agent B: build the matching story card, story fonts, WhatsApp preview image and
story video effect. Do not edit Agent A's files.
When both finish, use the wishlet-reviewer agent on each branch, fix what it
finds, run all checks and open one pull request for each. Do not merge.
```

### 4. Builder screens (frontend folder)

```text
Read CLAUDE.md and docs/make-your-own.md. On a new branch, build the builder
screens 1 and 2 from the Screens section and connect them to the custom-canvas
template. Send the theme in createWish. Handle /build?occasion=custom and add
the general message ideas. Keep the current occasions working exactly as before.
Show me the plan first. Test the full flow at 390x844 and 1280x800 with the mock
API, once with the New Year look and once without a festival, and show me
screenshots. Use the wishlet-reviewer agent, run all checks and open a pull
request. Do not merge.
```

### 5. My wishes, home page and admin (frontend folder)

```text
Read CLAUDE.md and docs/make-your-own.md. On a new branch, show custom wishes
correctly in My wishes, the app home and the admin panel, add the "Make your
own" card to the home page, and add the analytics fields. The home page card must
show only when the site config includes "custom". Show me the plan first. Show me
screenshots with "custom" on and off, using the mock API. Use the
wishlet-reviewer agent, run all checks and open a pull request. Do not merge.
```

### Before each merge

```text
Run /code-review on this branch and fix real bugs. Then, if this is the frontend,
start the app with the mock API and show me phone screenshots of every changed
screen, including one existing design to prove it did not change.
```

### 6. Release (you)

1. Merge and deploy the backend. Check that wishlet.co.in shows no "Make your own" card.
2. Merge the frontend pull requests. Check again that the card is hidden and that current designs work.
3. In the admin panel, find "Make your own" under Core occasions and turn off **Hide**. It can take about two minutes to appear.
4. Make one real wish. Open it on an Android phone and an iPhone. Check the WhatsApp preview, story image and video.
5. If something is wrong, turn **Hide** back on. New custom wishes stop at once or within a minute, and existing links still open.

**Do not undo the backend deploy after saving the admin panel.** The old backend does not know `custom`, so it would ignore all saved occasion settings and use its defaults, which turns festivals off. Use **Hide** instead.
