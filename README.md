# Acetato

A motion graphics and drawing studio you operate by chatting. Your AI agent creates and edits through the tools the page itself offers (WebMCP); you see the result right away and adjust it with the mouse. The selector at the top switches between **Animation** and **Drawing**. On the first visit an intro (`public/welcome.json`) plays by itself, and the browser remembers it has been seen.

**Use it online:** https://jbqneto.github.io/acetato/ (click **Connect agent**).

## Run it locally

1. Run `node server.mjs` and open http://localhost:4123. The page connects by itself, with no token to paste.
2. Connect your agent: the **Connect agent** button at the top shows the steps for each kind (see below). If you open Claude Code in this folder, `.mcp.json` already does it.

You need Node 22+ and, for exporting, ffmpeg. There is no `npm install`. Fonts come from Google Fonts (internet connection required).

Shortcuts: Space plays, `,` and `.` step one frame, Ctrl+Z undoes, Ctrl+D duplicates, Delete deletes, arrow keys move (Shift = 10 px). The diamond next to a field adds a keyframe at the playhead.

## Connecting an agent

**Connect agent** opens a panel with two ways. The page offers the same tools in both, and both can be used at the same time.

- **Browser agent**: the assistant built into the browser, through the [W3C WebMCP draft](https://github.com/webmachinelearning/webmcp). Nothing to install: open the page there and ask. As of December 2026 it works in Opera (One, GX, Air and Neon) and in the built-in browser of the ChatGPT desktop app; the assistants in Chrome and Edge do not use page tools yet ([current list](https://github.com/webmachinelearning/webmcp/blob/main/implementation-status.md)). These agents receive text only, so they check the result by looking at the page.
- **MCP agent**: Claude Code, Claude Desktop, Cursor and other MCP clients on your computer, through the [WebMCP bridge](https://github.com/jasonjmcghee/WebMCP). It needs Node, and the agent also receives images of the result.

To try the first one in Chrome 155 or newer, set **WebMCP for testing** to Enabled in `chrome://flags/#enable-webmcp-testing`, restart, and use Google's [Model Context Tool Inspector](https://chromewebstore.google.com/detail/model-context-tool-inspec/gbpdfapgefenggkahomfgkhfehlcenpd) extension, which needs a Gemini API key. Without a key, the extension still lists the tools and runs them by hand.

## Effects

The **Guide** link at the top opens a page with a live example of each effect, the request to copy, the sound effects and every tool the agent receives. Ask for them by name: fade in, fade out, slide, pop, blur, mask, stagger, typewriter, wave, bounce, squash & stretch, anticipation, overshoot, follow through, easing, float, wiggle, morph, trim path and parallax. The intro shows them all (project menu, **Watch the intro**), and the recipes are in the agent's manual (`guide`).

In the layer panel, **Squash** stretches and squashes a layer according to its speed. On a layer attached to another one (`parent`), **Lag** adds inertia and **Parallax** adds depth.

## 3D

The **3D** button adds a box, sphere, cylinder, cone, ring, text or SVG drawing with volume, built with [three.js](https://threejs.org). **File** accepts `.glb` models, including their animation. Drag the globe in the middle of the object to rotate it; **Rotate**, **Tilt**, depth, material, light and shadow are in the panel and accept keyframes.

The object is a layer like any other: entrances, exits, masks, blur, repetition and export all work. The agent can also build objects out of several parts and take them apart. Example request: "show a phone spinning, then opening up part by part, with the name of each one".

It requires WebGL. Models compressed with Draco, Meshopt or KTX2 do not open; export the `.glb` without compression. Fonts for 3D text come from Fontsource (internet connection required).

## Skill

The [guide page](https://jbqneto.github.io/acetato/docs.html#skill) offers a skill for your agent: the order of work and the lessons learned from finished videos. Download the ZIP for Claude on the web or desktop, or copy the request that installs it in Claude Code and other agents. The source is `public/skills/acetato/SKILL.md`; new lessons go there, and `.claude/skills/acetato` points to it, so whoever works in this repository already uses it.

## Library

The **Library** button searches ready-made icons, emojis, country flags, logos and 3D models; a click adds the item at the playhead. The agent does the same with the `library` tool, so "put a rocket next to the title" brings a finished drawing. Search in English or Portuguese, by name or by related words: "dinheiro" finds money, coins and bank.

A map of the whole library comes with the page (`public/library-map.js`), so the agent does not need to guess names: `library` with no parameters lists 32 themes, `theme` returns a selection for a video on that subject, and `kit:ID` lists 3D models made in the same style.

One-color icons and logos become editable paths: color, stroke, trim path, and, for filled ones, 3D with volume. Emojis, flags and color logos come in as images, and 3D models as `.glb`. The library needs internet; the chosen item is saved with your project.

| Kind | Source | License |
|---|---|---|
| Icons | [Font Awesome Free](https://fontawesome.com), [Lucide](https://lucide.dev), [Tabler](https://tabler.io/icons) | CC BY 4.0, ISC, MIT |
| Emojis and flags | [Fluent Emoji](https://github.com/microsoft/fluentui-emoji), [circle-flags](https://github.com/HatScripts/circle-flags) | MIT |
| Logos | [SVG Logos](https://github.com/gilbarbara/logos), [Simple Icons](https://simpleicons.org) | CC0 1.0; the brands keep their trademarks |
| 3D models | [Polyfork](https://polyfork.dev), free low-poly models only | CC BY 4.0 or the [Polyfork license](https://polyfork.dev/licensing) |

Each layer keeps its source in `credit`, and **Copy credits**, in the library window, copies the list for the description of your video. Icons, emojis and logos come from the collections packaged by [Iconify](https://iconify.design), downloaded from jsDelivr the first time each kind is opened (0.6 MB for icons, 0.9 MB for emojis, 4.6 MB for logos) and kept by the browser, so searching them happens on the page itself. No item is stored in this repository.

## Drawing

A canvas with layers, 8 brushes, selection, paint bucket, gradient, text, adjustments and pixel art. The agent paints on the same canvas, stroke by stroke, sharing your undo history. Example request: "recreate the Mona Lisa pixel by pixel, in a gothic style".

To provide a base image, drop the file on the **Reference** panel. In local mode the agent can also copy the file to `assets/`. An image attached only to the chat does not reach the page by itself.

Shortcuts: B brush, E eraser, V move, M selection, L lasso, G paint bucket, I eyedropper, U shapes, T text; `[` and `]` change the size, X swaps the colors, Ctrl+wheel zooms, Ctrl+V pastes an image.

## Sound

Use the **Sound** button (12 synthesized effects, no files) or **File** (mp3, wav, ogg, m4a, flac). The preview plays the same audio that goes into the video.

## Narration

The **Narration** button turns text into speech, with three voices in Portuguese and seven in English; **Sample** plays each one. The agent does the same with `narrate` and learns when each sentence starts, so it can time the animation to the voice. Example request: "explain how rain forms in 30 seconds, with narration". It also learns when each word is said: **Add captions**, on the narration layer, creates a text layer that shows the words as they are spoken and highlights the current one. The narration is a sound layer: move it, change the volume and export as usual; **Edit narration** remakes it with another text or voice.

It is free and needs no account or key. [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) runs in the browser itself, and so does [Piper](https://huggingface.co/rhasspy/piper-voices), which makes the Faber voice: the first use downloads about 100 MB from jsDelivr and Hugging Face (Faber is a separate download, about 70 MB), and the text never leaves the computer. Expect the voice to take longer to create than to play, especially on older computers and phones. When you publish a video, say that the narration was made by AI if the platform requires it.

## Languages

The page, its messages, the agent's tools and the intro are available in English and Brazilian Portuguese. The first visit follows the browser language; **EN | PT**, at the top, switches and remembers the choice. Add `?lang=en` or `?lang=pt` to a link to force a language. Names and text you wrote are never translated.

## Hosting

Every push to `main` runs the tests and publishes the `public/` folder to GitHub Pages (`.github/workflows/pages.yml`). The folder works on any static host with HTTPS, including under a subpath. Without `server.mjs`, the page switches to hosted mode by itself:

- projects and files stay in each visitor's browser; nothing is sent to a server of yours;
- visitors connect their own agent with the **Connect agent** button: a browser agent needs no setup; for an MCP agent they run `npx @jason.today/webmcp` on their computer and paste a token;
- export records in real time in the browser, with the tab visible. The audio codec in the MP4 depends on the browser (AAC or Opus).

The npm package listens on port 4797 on every network interface (protected by a token); the copy in `vendor/`, used in local mode, only on 127.0.0.1.

## Project layout

- `public/engine.js`: the engine. `render(ctx, scene, t)` is the same in the preview, in `look` and in the export.
- `public/scene3d.js`: 3D layers. `public/three.js`: three.js and opentype.js in a single file, downloaded only when the scene has 3D. To rebuild it, in an empty folder: `npm i three@0.188.0 opentype.js@1.3.4 esbuild`, copy `vendor/three/entry.js` there and run `npx esbuild entry.js --bundle --minify --format=esm --legal-comments=none --outfile=three.js`.
- `public/app.js`: interface, history, projects.
- `public/library.js`: the library: search, and conversion of each item into a layer. `public/library-map.js`: its map of words, themes and kits, downloaded on the first search. The words and themes chosen by hand are in `vendor/library/words.mjs`; after changing them, run `node vendor/library/build-map.mjs` (needs internet).
- `public/i18n.js`: languages. The English sentence is the dictionary key.
- `public/sounds.js`: sound effects and mixing. `public/voice.js`: narration; `public/voice-worker.js` runs the voice outside the page. `public/store.js`: local folder or browser storage. `public/connect.js`: link to the agent.
- `public/tools.js`: the agent's tools and the scene format manual (`guide`).
- `public/drawing.html`, `public/draw.js`: the Drawing tab. `public/paint.js`: painting engine. `public/paint-tools.js`: the `paint_*` tools and their manual (`paint_guide`).
- `public/docs.html`, `public/docs.js`: the guide page, built from the code itself. `public/effects.js`: its examples. `public/zip.js`: packs the skill for download.
- `public/voices/`: a sample of each voice and the lines of the intro, ready made in both languages with Dora and Heart. The lines are in `welcome.json` (`speech`); if you change one, redo its two files.
- `server.mjs`: files, ffmpeg export and WebMCP bridge. It only answers the machine it runs on.
- `mcp.mjs`: MCP entry point; starts the server if needed. `cli.mjs`: the same tools from the terminal.
- Your content, kept out of git: `projects/` (scenes as JSON), `drawings/`, `assets/` (images, audio and models) and `exports/` (videos).

## Development

Run the tests with `node --test`. There is no build step: edit the files in `public/` and reload the page.

New interface text is written in English, either in the HTML or through `say()`, and its Portuguese translation goes in `public/i18n.js`. The tests report any missing one.

## License

[MIT](LICENSE). The bundled third-party code keeps its own licenses: [three.js and opentype.js](public/three.LICENSE.txt), [WebMCP](public/webmcp.LICENSE.txt) and the [words of the library map](public/library-map.LICENSE.txt). The microphone icon is from [Font Awesome Free](https://fontawesome.com/license/free) (CC BY 4.0).

Narration downloads these at run time, and none of them is in this repository: the Kokoro model and kokoro-js (Apache-2.0), the [Faber voice](https://huggingface.co/rhasspy/piper-voices/blob/main/pt/pt_BR/faber/medium/MODEL_CARD) and ONNX Runtime (MIT) and, for Portuguese, a build of [espeak-ng](https://github.com/espeak-ng/espeak-ng) (GPL-3.0). The browser only runs these libraries if their SHA-256 matches the list in `voice-worker.js`. If you bundle or redistribute espeak-ng with your own copy, its license applies.
