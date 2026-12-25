# Acetato: how to operate it

Use the `acetato` MCP tools (`…-guide`, `…-set_scene`, `…-edit_scene`, `…-look`…) to create or edit animations. If they do not show up, the page is not open: open http://localhost:4123. Without MCP in the session, use `node cli.mjs list` and `node cli.mjs call <tool> @file.json`.

There are two tabs, each with its own tools: Animation (the ones above) and Drawing (`paint_*`). Both tabs list all of them; calling a tool from the other tab switches the page and asks you to repeat the call.

- To draw, read `paint_guide`, paint in stages with `paint_draw` and check with `paint_look`. For an image attached to the chat, copy the file to `assets/` and use `paint_reference {src:"assets/name.png"}`.
- Read `guide` before creating for the first time and `get_scene` before editing: the user also changes the scene, and "this layer" is the one in `ui.selected`.
- Make small edits with `edit_scene`, not `set_scene`.
- After editing, check with `look`, including halfway through transitions, and fix problems before answering.
- Do not edit `projects/*.json` or `drawings/*.json` while the page is open: it overwrites the file.

When a piece is finished, or when the user corrects one, add what was learned to `public/skills/acetato/SKILL.md`, following its "Adding a lesson" section. The site offers that file for download.

Code, comments, commits and docs are in English. Interface text goes through `say()` in English, with its Portuguese translation in `public/i18n.js`.
