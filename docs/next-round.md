# Make your own: next round

Paste one prompt at a time into Claude Code, on top of the `feat/make-your-own` branches.
Test with `npm run dev:mock` (set `MOCK_CUSTOM=1`), never with the local backend: it writes to the production database.

## Prompt 1: fixes (frontend only)

```
Read docs/make-your-own.md and CLAUDE.md first. Work on a new branch from feat/make-your-own. Use npm run dev:mock with MOCK_CUSTOM=1, never the real backend. Plan first, then fix these five things:

1. "How it opens" has no visible effect: the builder preview always shows the opened card (PreviewClient passes autoOpen: true). When the user picks Envelope or Simple cover, show that cover in the preview, let it open by itself after about 1.5 seconds, then stay on the card. Add a small "Play opening" button to replay it. Other choices (colours, font, effect, sticker) must not replay the cover. Respect reduced motion.

2. Hindi joined letters are wrong on the story image and the link image: "प्रिया" is drawn as separate letters with a visible halant, though the wish page is right. Satori does not shape Devanagari, and forSatori() only moves the short-i sign. Find a way to draw correctly shaped Hindi in both images (for example, turn the text into SVG paths with a shaping library). Check the edge bundle size limit before choosing, and tell me the trade-off. Only load it when the text has Devanagari. Test: प्रिया, शुभकामनाएँ, नई शुरुआत, मित्र, क्षमा, श्री, and mixed Hindi and English.

3. The message ideas are the same for every custom occasion. Give each quick choice (Farewell, Wedding, Baby shower, Holi, Housewarming, Just because) its own three or four ideas, and keep the current ones for typed occasions.

4. "Surprise me" only cycles through the six moods. Make it mix palette, effect, font, opening and sticker from combinations that suit each other, never the same look twice in a row. Keep the user's heading and occasion name.

5. Step 3 of the builder can scroll past the page into an empty area, for every occasion, on phone and computer. The hidden file input in PhotoField.tsx (className="sr-only") is positioned absolutely with no positioned parent, so it stretches the page. Add `relative` to its parent label, and check that document.documentElement.scrollHeight equals clientHeight on step 3.

Also: with a Hindi occasion name the cover reads "A विदाई wish for you". Use the "name: a wish for you" form, or a full Hindi line, when the name is not in Latin letters.

Add tests for the logic, then check the builder at 360x640, 390x844 and 1280x800, with and without the New Year look. Run typecheck, lint and tests once at the end. Show me screenshots. Do not merge.
```

## The tweaks panel (prompts 2 to 4)

Before Prompt 2, copy `tweaks-panel-mock.html` into `docs/` of both repos. It is the clickable mock: the look, the controls, the sticker and pattern drawings, and a working version of the colour rule. Run the prompts in order, after Prompt 1 is merged into `feat/make-your-own`.

| Tab | Controls | Backend change? |
| --- | --- | --- |
| Look | six moods, Start again | No for the moods. The extra choices they set need it |
| Colour | any colour (slider), soft to bold, light or dark card, match my photo, eight ready sets | Yes, except the ready sets |
| Text | heading, font, heading size, centre or left, closing line | Yes, except the heading and the four fonts you have |
| Card | background pattern, photo shape | Yes |
| Stickers | 14 stickers, size, where they go | Yes, except the six stickers you have |
| Motion | effect, how much, how it opens | Only "how much" |
| Everywhere | live preview, undo, Surprise me, Play opening, tap a part of the card to edit it | No |

No new database table or migration is needed: everything is stored inside `content.theme`.

**Deploy order: backend first, then frontend.** Today's backend rejects new sticker, font and palette names, and silently removes fields it does not know.

## Prompt 2: backend fields

```
Read docs/make-your-own.md, docs/tweaks-panel-mock.html and CLAUDE.md first. Work on a new branch from feat/make-your-own in the backend. Plan first.

Extend CustomThemeSchema. Every new field is OPTIONAL with no default written to the database: wishes already made do not have them, and My wishes drops a theme that fails this schema.

- palette: add "own" to the list
- hue: integer 0 to 359; strength: integer 1 to 5; dark: boolean. When palette is "own", hue is required.
- font: add "bold", "friendly"
- titleSize: integer 1 to 5; align: "center" | "left"
- closing: "with-love" | "best-wishes" | "good-luck" | "yours-truly" | "none" | "own"; closingText: trimmed text, 1 to 24 characters, required only when closing is "own", removed otherwise
- pattern: "plain" | "dots" | "stripes" | "floral" | "stars" | "rangoli"
- photoShape: "square" | "circle" | "polaroid" | "arch"
- sticker: add "cake", "gift", "cap", "bottle", "house", "diya", "plane", "paw"
- stickerSize: integer 1 to 5; stickerPlace: "one" | "three" | "corners"
- amount: integer 1 to 5

Tests: an old theme with none of these still passes and comes back unchanged, also through /me/wishes; every allowed value passes; each bad value is a 400; unknown fields are still removed. Tests must not reach a real database. Update docs/make-your-own.md. Do not merge.
```

## Prompt 3: draw the new choices on the card

```
Read docs/make-your-own.md, docs/tweaks-panel-mock.html and CLAUDE.md first. Work in the frontend on a new branch from feat/make-your-own. Plan first. No panel changes yet: only the theme data and everything that draws a wish.

1. theme.ts: add the same optional fields and limits as the backend. toSafeTheme() fills the gaps so that a theme without them looks exactly as it does today (size 3, centre, "With love", plain, square, sticker size 3, one on top, amount 3).
2. One shared function, themeColours(theme), returns background, accent, text and soft. Port colours() from the mock. Replace every direct use of PALETTES[...] and isDarkPalette() for drawing with it. It must move accent and text until both reach 4.5:1 on the plain background AND on the background mixed with the pattern and the AmbientGlow colour at full strength. Test every hue in steps of 3, all 5 strengths, light and dark, with every pattern and every ready set. A ready set with the plain background must keep its current colours unless it fails the check.
3. Draw every choice in all of these places: the wish page (custom-canvas.tsx, CustomCover, ThemeSticker, EdgeEffect), the story image, the link image, and the My wishes thumbnail. Story and link images are drawn by Satori: patterns and stickers must be SVG images, and use fill-opacity rather than opacity.
4. Keep one source for each sticker and pattern drawing, used by both the page and the images. Take the shapes from the mock.
5. The chosen sticker replaces the heart on the envelope's seal, for custom wishes only. Birthday keeps its heart.
6. Story fonts: add Yeseva One and Kalam bold for the new fonts, and include the closing text in storyFontText. Check that the edge bundle stays within its limit.
7. Story video: "amount" changes the number of particles.
8. Effects stay in the outer edges so they never cover words, also when the text is lined up left. Keep reduced motion as it is.
9. Longest case must fit in the story image: 40-character heading at size 5, three large stickers, arch photo, long message. Shrink the heading before cutting text.

Update the mock API and tests. Compare old custom wishes before and after with screenshots: they must not change. Do not merge.
```

## Prompt 4: the tweaks panel

```
Read docs/make-your-own.md, docs/tweaks-panel-mock.html and CLAUDE.md first. Open the mock in a browser and try it at 390 px and 1280 px wide. Work in the frontend, on top of the Prompt 3 branch. Plan first.

Rebuild StepCustomise to match the mock, using our own components, fonts and colour tokens:

- Six tabs: Look, Colour, Text, Card, Stickers, Motion. The heading field moves into Text. If the heading is empty on Next, open the Text tab and show the error there.
- On phones the preview stays in view above the tabs, and only the controls scroll. On computers the controls are on the left and the big preview is on the right.
- Every change shows at once through the existing postMessage preview, without reloading the frame. While a slider is dragged, send at most one message per animation frame.
- Opening a tab scrolls the preview to the part it changes. Tapping a part of the card opens its tab: send the tapped part's name from the preview frame to the builder with postMessage, checking origin and source like the existing messages. The frame is aria-hidden and not clickable today, so keep the tabs as the full keyboard and screen-reader route.
- Undo: one step per choice, and one step per slider drag. "Start again" goes back to the look of the chosen occasion and can be undone.
- Pick any colour: a hue slider, then Soft to Bold and Light or Dark. "Match my photo" is in step 3, beside the photo, because that is where the photo is added. Read the colour in the browser from the chosen file, before upload; a drawing of a Cloudinary image can be blocked by CORS.
- Photo shape uses a sample picture in the preview until the user adds a photo.
- Surprise me mixes choices that suit each other and never touches the heading, closing line or occasion.
- Play opening shows the cover full size on phones, with a "Back to design" button.
- Sliders are real range inputs with labels and at least a 44 px touch area; scrolling the page with a thumb on a slider must not change it.
- Analytics: record only which choices were made, never typed text or the exact hue.

Check at 360x640, 390x844 and 1280x800, with and without the New Year look and the announcement banner. On 360x640 at least one full row of controls must be visible under the tabs. Run typecheck, lint and tests once at the end. Show me screenshots of every tab. Do not merge.
```

## Later

- Several photos (the builder and card use one today).
- Background music from a small licensed set. Voice messages already exist.
- "My templates": save a look and use it again. This needs a new database table.
