# Wishlet: everything to build next

One file for Claude Code. It replaces `easy-to-use-fixes.md`, `keep-wish-for.md`, `next-round.md` and `admin-insights.md`.
Written 1 January 2027, after reading both repos.

**Claude Code: do one task at a time, in the order below. Plan first, build, test, show screenshots, then stop and wait for Anurag. Never start the next task by yourself, and never merge.**

## For Anurag: how to use this

1. Unzip and put the whole `wishlet-next` folder in `docs/` of **both** repos. The screens must stay next to this file.
2. Merge what is finished: the backend branch `feat/custom-theme-fields` first, then the frontend branch `fix/make-your-own-round-2`. "Make your own" stays hidden until you turn it on in the admin.
3. Open Claude Code in the repo named in the task and send:

   > Read docs/wishlet-next/WISHLET-NEXT.md and do Task 1 only. Plan first. Do not merge.

4. Look at the result, merge it, do the "After merging" steps, then ask for the next task.

## The order

| Task | Repo | What it does |
| --- | --- | --- |
| 1 | backend | Count visits and steps |
| 2 | frontend | Send visits and steps from the site |
| 3 | frontend | Admin button, only for admin accounts, in the app and the phone menu |
| 4 | frontend | Easier to use: Back, drafts, wording, app home |
| 5 | backend | Let people choose how long a wish stays |
| 6 | frontend | The "Keep this wish for" choice |
| 7 | backend | Numbers for the new admin |
| 8 | frontend | New admin screens: computer, phone and app |
| 9 | frontend | Draw the new "Make your own" choices on the card |
| 10 | frontend | The tweaks panel |

Tasks 1 and 2 come first because wishes are deleted when they expire, so days without counting cannot be recovered. Task 1 must be live before 2, 5 before 6, and 7 before 8. Task 3 can be done at any time.

**Already built, do not build again** (on the two branches above): "Make your own", the mock API, the five fixes from round 2 (opening in the preview, joined Hindi letters, message ideas, Surprise me, step 3 scrolling), the optional look fields in the backend, and keeping wish links and names out of Google Analytics.

## Rules for every task

- Read `CLAUDE.md` first, and `AGENTS.md` in the frontend. Check the code before trusting this file: if a part is already done, say so and skip it.
- New branch from the newest `main`. If the two branches above are not merged yet, branch from them instead and say so. Never commit to `main`: it goes live.
- **The local backend's `.env` points at the production database.** Never read or print `.env`. Never run the site against the local backend. Use the mock API: `MOCK_CUSTOM=1 npm run dev:mock` (PowerShell: `$env:MOCK_CUSTOM="1"; npm run dev:mock`). Extend the mock for every new backend call.
- **Never run `prisma migrate dev`, `db push` or a seed against the real database.** `migrate dev` can offer to reset it. Create migrations on a throwaway local Postgres, setting `DATABASE_URL` for that one command. The deploy runs `prisma migrate deploy` by itself. No throwaway Postgres available: stop and tell Anurag.
- Backend tests never reach a real database.
- The Android app loads the live site, so nothing here needs a new APK. Website changes reach the app when they are live.
- The 13 existing designs and old wishes must look the same as before.
- Touch targets at least 44 px, text contrast at least 4.5 to 1, respect reduced motion, no sideways scrolling.
- Run typecheck, lint and tests once at the end. Check at 360x640, 390x844 and 1280x800, with and without the festival look, and show screenshots.

## The screens

The pictures are in `docs/wishlet-next/screens/`. **Open the PNG before building a screen.** The HTML file with the same name has the exact sizes, colours and words. Copy the layout, not the code: use our own components, fonts and colour tokens.
The numbers are samples. Leave out the yellow "Sample numbers" label in the real admin.

| Screen | File | Address | Task |
| --- | --- | --- | --- |
| Overview | `computer-1-overview`, `phone-3-overview` | `/admin` | 8 |
| Where people come from | `computer-2-sources`, `phone-4-sources` | `/admin/sources` | 8 |
| What people like | `computer-3-likes`, `phone-5-likes` | `/admin/likes` | 8 |
| Where people stop | `computer-4-stops`, `phone-6-stops` | `/admin/journey` | 8 |
| Festivals | `computer-5-festivals`, `phone-7-manage-festivals` | `/admin/festivals` | 8 |
| Wishes and people | `computer-6-wishes`, `phone-8-manage-wishes` | `/admin/wishes` | 8 |
| App home, admin | `phone-1-app-home-admin` | `/app` | 3 |
| App home, everyone else | `phone-2-app-home-everyone-else` | `/app` | 3 |
| Tweaks panel, clickable | `docs/wishlet-next/tweaks-panel-mock.html` | `/build`, step 2 | 9, 10 |

Branding has no new picture: keep today's form inside the new layout. The app home pictures show only where the Admin row goes: keep the real header, festival look, icons and wishes.

---

# Part 1: start counting

## Counting contract (tasks 1, 2 and 7)

**Two new tables. Nothing existing changes.**

- `Visit`: id (uuid from the browser), visitorId (uuid), startedAt, source, medium, campaign, landing (`home`, `wish`, `build`, `app`, `other`), via, country, region, device (`android`, `iphone`, `desktop`, `other`), isApp, wishKey (the wish they landed on).
- `Event`: id (uuid from the browser, or made by the server), visitId (optional), name, at, occasion, templateId, wishKey, props (JSON).
- Indexes: Visit(startedAt), Visit(visitorId), Event(name, at), Event(visitId), Event(wishKey).
- `wishKey` is an HMAC-SHA256 of the slug with the secret `INSIGHTS_SECRET`. It counts opens of one wish after it is deleted, without storing its link.
- No foreign keys to `Wish` or `User`: these rows must survive when a wish is deleted.

**Events**

| Name | Written by | When, and extra fields |
| --- | --- | --- |
| maker_wanted | site | `/build` is opened, signed in or not. Once per visit |
| maker_opened | site | The maker is on screen, so sign-in is done |
| design_chosen | site | They leave step 2. occasion, templateId |
| words_started | site | First typing in step 3. occasion, templateId |
| details_back | site | Back in step 3, on screen or the phone's own. occasion, templateId |
| words_done | site | Create pressed and the form is valid. occasion, templateId, suggested (a suggested message used unchanged), keep (`1`, `7`, `30`, `date`; from Task 6), changed (names of the looks they changed, never the values; from Task 10) |
| wish_shared | site | method: `native`, `whatsapp`, `copy`, `story`, `qr` |
| problem | site | kind: `photo_upload`, `mic_blocked`, `create_failed`, `opened_expired` |
| wish_created | backend | occasion, templateId, hasPhoto, hasVoice, audience |
| wish_opened | backend | occasion, templateId |
| wish_reacted | backend | occasion, templateId, reaction |

`changed` may contain: mood, palette, hue, strength, dark, heading, font, titleSize, align, closing, pattern, photoShape, sticker, stickerSize, stickerPlace, effect, amount, opening.

**Sending:** browser → `POST /api/e` on the site → `POST /api/v1/events` on the backend. The site route is needed because Vercel adds the country and state headers there, and the backend never sees them.

```json
{ "visit": { "id": "uuid", "visitorId": "uuid", "source": "instagram", "medium": "", "campaign": "newyear-reel", "landing": "home", "via": "", "isApp": false, "slug": null },
  "events": [{ "id": "uuid", "name": "maker_wanted", "at": "ISO", "props": {} }] }
```

**Source, first match wins:**

1. `utm_source` in lower case, with `utm_medium` and `utm_campaign`
2. Landed on `/w/...`: `wish`, with `via` if the link has one
3. Android app: `app`
4. Referrer or in-app browser: `google`, `instagram`, `linkedin` (also lnkd.in), `facebook`, `whatsapp`, `x`
5. Another website: its domain
6. Otherwise: `direct`

A visit ends after 30 minutes without activity. Opening a wish and then making one is the same visit, so its source stays `wish`.

**Never store** messages, names, emails, IP addresses, user ids, wish links, `?to=` values, or anything a person typed.

## Task 1 (backend): count visits and steps

1. Add `Visit` and `Event` with the indexes. The migration must only add tables.
2. `POST /api/v1/events`, accepted only with the right `X-Events-Key` (env `EVENTS_KEY`, constant-time compare). Validate strictly with Zod: known names and known props only, at most 20 events a call and 200 a visit, unknown props dropped. Occasion and template must be known ids, including `custom` and `custom-canvas`. Limit source, campaign and via to 60 characters of a-z, 0-9, dot, dash and underscore. Turn the slug into `wishKey` and never store the slug. Ignore repeated ids. Use server time if `at` is more than 10 minutes off. Answer 202.
3. Exempt this route from the global limit of 100 calls a minute per IP, after the key check: every visitor arrives through the site's own servers.
4. The backend writes `wish_created`, `wish_opened` and `wish_reacted` in the existing services. Accept an optional top-level `visitId` (uuid) in the body of create, view and react, and keep it out of `content`. Calls without it must work exactly as before: pages and apps that are open now do not send it.
5. Recording must never slow or break the real action: do not await it in the request; catch and log failures.
6. If `EVENTS_KEY` or `INSIGHTS_SECRET` is missing, the server still starts, recording is off, and it logs one warning.
7. In the hourly job, delete visits and events older than 400 days. Deleting wishes must leave them alone.
8. Update `env.ts`, `.env.example` and the docs.

Tests: wrong key, too many events, unknown names and props, repeated ids, slug never stored, a recording failure does not fail wish creation, old clients without `visitId`, expired wishes keep their events, the 400-day clean-up.

**After merging (Anurag):** add `EVENTS_KEY` and `INSIGHTS_SECRET` on Render, two different long random values. Check that making and opening a wish still works.

## Task 2 (frontend): send them

1. `src/lib/insights.ts`: visitor id in localStorage; visit id and source in sessionStorage. Work out the source once, on the first page of the visit. If storage is blocked, keep them in memory. It must never throw.
2. Send small batches with `navigator.sendBeacon` when the page is hidden, and after 5 seconds otherwise. Fall back to fetch with keepalive.
3. `src/app/api/e/route.ts`: same-origin calls only, body at most 16 KB, ignore known bots. Add country and region from `x-vercel-ip-country` and `x-vercel-ip-country-region`, and device from the user agent. Answer 204 at once, then forward with `X-Events-Key` using Next's `after()`. The backend may be asleep: allow up to 60 seconds and one retry. `EVENTS_KEY` is server-only, never `NEXT_PUBLIC_`. Read the Next 16 docs in `node_modules` for `after()` and `maxDuration`.
4. Fire the site events in the contract. `maker_wanted` fires before `AuthGate` redirects. Signing in must not start a new visit or change the source.
5. Send `visitId` in the body of create, view and react.
6. Add `?via=whatsapp`, `copy`, `story` or `qr` to shared wish links where the method is known. Keep `?to=` working. The wish page must look the same.
7. Google Analytics: wish links are already cleaned in `lib/analytics.ts`. Keep its tests passing with `?via=`, and check that the first page is not counted twice.
8. Do not count admins: when the signed-in account is an admin, set localStorage `wishlet:no-insights` and send nothing from that browser. Do not send on localhost unless a flag is set.
9. Add a short `/privacy` page, linked in the footer: what is counted, that Google Analytics is used, and that messages and names are not part of the counting. Show Anurag the wording before finishing.

Tests: each source rule, the 30-minute rule, sign-in keeps the source, blocked storage, nothing personal in any payload. Show one real payload.

**After merging (Anurag):** add `EVENTS_KEY` on Vercel, the same value as on Render, and redeploy. Open the site from a phone that is not signed in as you, and check that a row appears in `Visit`.

## Task 3 (frontend): Admin button for admins only

Today the Admin link is only in the website's desktop account menu. The phone menu and the app home have none. Screens: `phone-1-app-home-admin` and `phone-2-app-home-everyone-else`.

1. App home (`src/app/app`): when `user.isAdmin` is true, show an Admin row just above "Signed in as", linking to `/admin`. For everyone else show nothing: no gap, no disabled button.
2. Website on a phone: the same link in the signed-in part of the phone menu (`MenuAuth` in `HeaderAuth.tsx`).
3. `isAdmin` comes only from `GET /me`, so it is missing right after a fresh sign-in. Ask for `/me` straight after sign-in. While it is unknown, show nothing.
4. Never put an email or user id in the frontend. The backend decides from `ADMIN_EMAILS` and already checks it on every admin call, so typing `/admin` with another account shows "Not authorized" and no data.
5. Signing out removes the row at once. Another account must not keep the old value.
6. In the app, "Back to site" and "Back to home" in the admin go to `/app`. Add `safe-top` and `safe-bottom` spacing to the admin page.

Tests: admin, not an admin, signed out, right after sign-in, after switching accounts.

**Before testing (Anurag):** your Google address must be in `ADMIN_EMAILS` on Render. After merging, close the app fully and open it again.

---

# Part 2: easier to use, and how long a wish stays

## Task 4 (frontend): easier to use

1. **Back must not lose the wish.** The phone's Back and the browser's Back leave `/build` from any step, because steps are not in history and `NativeBackButton` calls `history.back()`. Make Back go from step 3 to 2 to 1, then leave. Keep the on-screen arrow in step with it. `NativeBackButton` must still close the app from the app home. After a wish is created, Back must not return to the filled form.
2. **Keep a draft.** Save choices and text on this device as the user types. Bring them back after a refresh or after leaving, with a small "Start again" link. Clear it when the wish is created and on sign out. Ignore drafts older than 7 days. Do not save local blob photo URLs. A link with `?occasion=` for another occasion starts fresh.
3. **Wording.** "A moment they'll open again and again" (home page and sign-in) and "remembered forever" (page descriptions in `layout.tsx` and `page.tsx`) are not true, because every wish ends. Promise nothing lasting. For a missing wish, say that it may have expired. Add no fixed limit such as "24 hours": Task 6 lets people choose.
4. **App home says "No wishes yet"** when the account has wishes, because `AppRecentWishes` reads only this phone. When signed in, use the same list as `/wishes`, newest three first, with a loading state. Show "Make another" only when there is a wish.
5. **The preview goes blank while typing.** `TemplateFrame` reloads on each change to the name, message or sender. Send those through the postMessage link that already carries the theme, for every template. Reload only when the template or photo changes.
6. **Small things.** Put the home page's occasion icons in the empty coloured squares of step 1. Make "See all" on the app home and the four preview dots on the home page at least 44 px to tap.

Tests: the back steps and the draft.

## Task 5 (backend): choose how long a wish stays

`Wish.expiresAt` exists, so there is no migration.

1. `POST /api/v1/wishes` accepts an optional top-level `keepFor`: `{ days: 1 | 7 | 30 }` or `{ until: "<ISO date-time>" }`, never both. The server works out `expiresAt` from its own clock for days. For `until`, accept from 1 hour to `MAX_WISH_DAYS` ahead, plus 24 hours of slack for time zones. Anything else is a 400 `VALIDATION_ERROR` with a clear message.
2. Without `keepFor`, keep using `WISH_TTL_HOURS` (24). Open pages must work as before.
3. Add `MAX_WISH_DAYS` to `env.ts` and `.env.example`, default 90.
4. `PATCH /api/v1/wishes/:slug/settings` also accepts `keepFor`, counted from now. Both `keepFor` and `reactionsEnabled` become optional, at least one is required. Return the values that changed, and keep the answer for `reactionsEnabled` alone exactly as it is. Same owner check as today. An expired wish answers 410 and cannot come back, because its photo may be gone.
5. `keepFor` is never stored in `content` or shown to recipients.
6. Do not change the clean-up. Test that it leaves a 30-day wish after 2 days, and deletes it with its media after 30.

Tests: each choice, none, both at once, past date, too far ahead, broken date, changing by token and by owner, a stranger gets 403, an expired wish gets 410.

## Task 6 (frontend): "Keep this wish for"

> **Keep this wish for**
> ( 1 day ) ( **7 days** ) ( 30 days ) ( Pick a date )
> *Opens until Friday 8 January, 3:20 PM. Then it is deleted, with its photo and voice message.*

1. Step 3, for every occasion: replace "Your link works for 24 hours." with these chips, 7 days already chosen. Use the same radio pattern as the other chips.
2. "Pick a date" shows the phone's own date input, from tomorrow to 90 days ahead. The wish stays until the end of that day in the user's time zone. Ask for a date before creating if it is empty.
3. Under the chips say exactly when it ends, in local time. Mention the photo and voice only when they were added.
4. Send `keepFor` in `createWish`. Afterwards always show the `expiresAt` the server returns.
5. Success page: "Opens until Fri 8 Jan, 3:20 PM" with a "Change" link. My wishes: the same on each card. Both open a small sheet with the same chips and call the settings call. Update the saved wish token and the My wishes data. Clear message on a 410.
6. `lib/expiry.ts`: from 48 hours up show days, such as "6 days left". Below that keep "23h 59m left". The amber warning stays under 3 hours.
7. `ViewerStates.tsx`: replace "Wishlet links last 24 hours." with "The sender chose how long it stayed open."
8. Search the repo for any other fixed limit. Near the main Create button say "You choose how long it stays, up to 90 days".
9. Save the choice in the draft. If a picked date has passed when a draft comes back, use 7 days.
10. Send the choice as `keep` in `words_done`, never the date. Update the mock API.

Tests: date limits, end of day in India and US time zones, labels.

---

# Part 3: the new admin

## Task 7 (backend): insights API

Admin accounts only, with the same `requireAdmin` check as today. All take `?from=YYYY-MM-DD&to=YYYY-MM-DD` in India time, at most 400 days.

| Call (`GET /api/v1/admin/insights/...`) | Returns |
| --- | --- |
| `overview` | Visitors, wishes made, share of wishes opened at least once, share of people who came from a wish and then made one. Each with the value for the same number of days before. Visitors and wishes per day |
| `sources` | Per source: visitors, started, made. The same per campaign. Visitors per Indian state, other countries together. Visitors per device |
| `likes` | Per design: chosen, made, opened, reacted. Wishes per occasion. Share with photo, voice, sent to many, suggested message unchanged. Wishes per weekday and 3-hour block |
| `journey` | Visits that reached each step: maker_wanted, maker_opened, design_chosen, words_done, wish_created, wish_shared, wish opened. For visits that stopped while writing, the last thing they did. Problems by kind, with times and people |
| `festivals` | Per festival, inside its dates: wishes, finished, reacted, busiest hour |

1. Visitors are different `visitorId`s. Steps are different visits. A step counts only if the steps before it happened in that visit.
2. Group days and hours in Asia/Kolkata. Prisma stores UTC without a zone: convert with `AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata'`.
3. Group in SQL through `$queryRaw` with bound parameters, in a new repository. Never load all rows into memory.
4. Return `countingSince`, the first visit. If the earlier period starts before it, return null for the comparison, not zero.
5. Cache each answer in memory for 5 minutes.
6. Keep `/admin/stats` until Task 8 is live.
7. `GET /admin/wishes`: add `expiresAt` and the filters made today, not opened, and blocked.

Tests: a small set of visits worked out by hand, in a throwaway Postgres, including a wish made at 1 AM in India and a period before counting began. Another account gets 403 on every call.

## Task 8 (frontend): new admin screens

Open every `computer-*` and `phone-3` to `phone-8` picture first.

1. Real pages at the addresses in the screens table, plus `/admin/branding`. One layout does the sign-in and admin check. From 900 px wide: a side menu. Below: a bar fixed to the bottom with Overview, Sources, Likes, Stops and Manage. Manage holds Festivals, Wishes and Branding.
2. Range: 7, 30, 90 days and the live festival, kept in the address and between pages. On phones it opens as a sheet.
3. Plain SVG or CSS charts, no chart library. Exact numbers on hover, tap and keyboard focus. Never two scales on one chart.
4. "Worth a look": at most three lines, worked out by rules, not AI: the step that loses most people; two sources with very different finish rates; a design often chosen but rarely finished. Only when every group in the line has at least 30 people.
5. Below 20 people show the count and "Too few to compare", not a percentage.
6. Honest empty states: "Counting started on <date>", "No visits in these days". No comparison when the earlier period was not counted.
7. Tracked link maker: name and place become `utm_campaign` and `utm_source`, with Copy. The links table fills from visits that use them, so nothing is saved.
8. Festivals: keep every control that exists today and add the results. Wishes: a table on wide screens, cards on phones. Keep the delete confirmation, and add one before blocking someone.
9. Phone: tables become lists or cards. Inputs use 16 px text so the phone does not zoom in.
10. Android app: keep content clear of the status bar and the fixed bar with `safe-top` and `safe-bottom`. Close goes to `/app` in the app and `/` on the web. Back moves between admin pages, then out. Check that Copy link, choosing a logo file, and opening a wish or a festival preview work inside the app; if one cannot, show a clear message.
11. The normal Wishlet look, without festival decoration.
12. Mock API: about 30 days of made-up visits, plus an empty set and a tiny set. Check all three, also at 768 and 1320 px wide, and with a keyboard.

---

# Part 4: the tweaks panel for "Make your own"

Open `tweaks-panel-mock.html` in a browser first and try it at 390 and 1280 px wide. It has the look, the controls, the sticker and pattern drawings, and a working colour rule. The fields and limits are in `docs/make-your-own.md`. The backend part is built and must be live before Task 9 goes live.

| Tab | Controls |
| --- | --- |
| Look | six moods, Start again |
| Colour | any colour, soft to bold, light or dark card, match my photo, eight ready sets |
| Text | heading, font, heading size, centre or left, closing line |
| Card | background pattern, photo shape |
| Stickers | 14 stickers, size, where they go |
| Motion | effect, how much, how it opens |
| Everywhere | live preview, undo, Surprise me, Play opening, tap a part of the card to edit it |

## Task 9 (frontend): draw the new choices

No panel yet: only the theme data and everything that draws a wish.

1. `theme.ts`: the same optional fields and limits as the backend. `toSafeTheme()` fills gaps so a theme without them looks exactly as today (size 3, centre, "With love", plain, square, sticker size 3, one on top, amount 3).
2. One shared `themeColours(theme)` returns background, accent, text and soft. Port `colours()` from the mock. Use it in place of every `PALETTES[...]` and `isDarkPalette()` for drawing. Accent and text must reach 4.5:1 on the plain background AND on the background mixed with the pattern and the AmbientGlow colour at full strength. Test every hue in steps of 3, all 5 strengths, light and dark, every pattern and every ready set. A ready set on a plain background keeps its current colours unless it fails.
3. Draw every choice in all of these: the wish page (`custom-canvas.tsx`, `CustomCover`, `ThemeSticker`, `EdgeEffect`), the story image, the link image and the My wishes thumbnail. Satori draws the images: patterns and stickers must be SVG images with `fill-opacity`, never `opacity`.
4. One source for each sticker and pattern drawing, used by the page and the images.
5. The chosen sticker replaces the heart on the envelope's seal, for custom wishes only.
6. Story fonts: add Yeseva One and Kalam bold, and include the closing text in `storyFontText`. Check the edge bundle limit.
7. Story video: "amount" changes the number of particles.
8. Effects stay at the outer edges and never cover words, also with text on the left.
9. The longest case must fit the story image: 40-character heading at size 5, three large stickers, arch photo, long message. Shrink the heading before cutting text.

Compare old custom wishes before and after with screenshots: they must not change.

## Task 10 (frontend): the panel

Rebuild `StepCustomise` to match the mock, with our own components.

1. Six tabs. The heading field moves into Text. If it is empty on Next, open the Text tab and show the error there.
2. Phones: the preview stays in view above the tabs and only the controls scroll. Computers: controls on the left, big preview on the right. On 360x640 at least one full row of controls shows under the tabs.
3. Every change shows at once through the existing postMessage preview, without a reload. While a slider moves, at most one message per animation frame.
4. Opening a tab scrolls the preview to the part it changes. Tapping a part of the card opens its tab: send the part's name with postMessage, checking origin and source. The frame is `aria-hidden` today, so the tabs stay the full keyboard and screen-reader route.
5. Undo: one step per choice and one per slider drag. "Start again" goes back to the look of the chosen occasion and can be undone.
6. Any colour: a hue slider, then Soft to Bold and Light or Dark. "Match my photo" is in step 3, beside the photo. Read the colour in the browser from the chosen file before upload, because CORS can block a Cloudinary image.
7. Photo shape uses a sample picture until the user adds a photo.
8. Surprise me mixes choices that suit each other and never touches the heading, closing line or occasion.
9. Play opening shows the cover full size on phones, with "Back to design".
10. Sliders are real range inputs with labels. Scrolling the page with a thumb on a slider must not change it.
11. Save the new choices in the draft from Task 4, and send their names as `changed` in `words_done`.

Show screenshots of every tab.

---

# Check on a real Android phone

These work only in the installed app, after the changes are live.

- Admin row: shows for you, not for another account
- Every admin screen: nothing hidden under the status bar or the bottom bar
- Back on each builder step, from the app home, and inside the admin
- Google sign-in, and the draft still there afterwards
- Sending on WhatsApp and posting to an Instagram story
- Recording a voice message and choosing a photo
- The keyboard must not cover the message box or the Create button
- What shows with no internet

# Later, not now

- Several photos on one wish
- Background music from a small licensed set
- "My templates": save a look and use it again. Needs a new table.
