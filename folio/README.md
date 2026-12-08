# Folio

Folio is for documents and notes built from blocks. Open it solo to write private pages that stay in your own account, or in a voice channel to also write shared pages with everyone there, several people typing on the same page at once. Everything is stored on your Stellarr server, and the activity is plain browser code with no dependencies.

## Pages built from blocks

Every line is a block that can become something else: text, three heading sizes, bulleted, numbered and to-do lists, toggles, quotes, coloured callouts, code with a language label, dividers, images, files and links to sub-pages.

- **Type `/`** to pick a block by name, in English or Polish (`/image` or `/obraz`).
- **Markdown as you type:**
  - at the start of a line: `#`, `##`, `###`, `-`, `1.`, `[]`, `>`, `!` (callout), `|>` (toggle), ```` ``` ```` and `---`;
  - around words: `**bold**`, `*italic*`, `~~strike~~` and `` `code` ``.
- **Drag the grip** beside a block to move it. Click the grip to turn the block into another kind, duplicate it, move it or delete it.
- **Nest blocks** with `Tab` and `Shift+Tab`. A toggle hides the blocks nested under it.
- **Drag across blocks to select several.** You can then copy, cut, delete, indent or move them together.
- **Paste** from web pages and documents and Folio keeps headings, lists, quotes, code, bold, italic and links. Plain Markdown text becomes blocks too.
- **Format** with `Ctrl/Cmd` plus a key: `B` bold, `I` italic, `U` underline, `E` code, `Shift+S` strikethrough, `K` link.
- **Undo** with `Ctrl/Cmd+Z`. It takes back your own edits and keeps what others wrote in the meantime.

## Private and shared pages

Pages under **Private** are stored in your own account. Nobody else sees them. They are there when you open Folio as a solo activity and in every channel.

In a voice channel Folio adds **Shared** pages, which belong to that channel. Everyone in the channel can open and edit them, and they are still there the next time the channel opens Folio. When two people type in the same paragraph, Folio keeps both edits. Avatars in the top bar, and beside the block someone is editing, show who is on a page and where. The switch above the templates on the home page picks where a new page goes.

To put a copy of a page in the other section, images and files included, use **Copy to private** or **Copy to shared** in the page's menu.

## Finding and organising pages

- **Search** page titles and text in both sections with `Ctrl/Cmd+K`. While typing in a page, use `Ctrl/Cmd+P` instead.
- **Arrange the sidebar** by dragging pages to reorder them or to put one inside another.
- **Style a page** with one of 25 drawn icons in six colours, or set it to full width.
- **Start from a template:** meeting notes, a project plan or a to-do list.
- **Trash:** deleted pages wait there until someone restores them or deletes them for good.
- **Markdown:** download any page as a Markdown file or copy it as Markdown.

Folio follows Stellarr's light or dark theme and its language (English or Polish). On narrow screens the sidebar slides in from the menu button.

## Limits

- A page holds about 64 KB of text and formatting. Folio warns when a page is nearly full. When it does, move part of the page to a sub-page.
- Images and files can be up to 16 MB each.
- A channel holds up to about 1,000 shared pages.
- Links can't open from inside the activity. Clicking one shows its address so you can copy it.
- Deleting a page leaves its images and files on the server. To remove them, open **Trash** and use **Look for unused files**. It removes the files you uploaded that no page shows anymore.

## Run locally

Folio is in this repository but not yet in `catalog.json`. It needs no build and no packages.

It does need `@stellarr/sdk` 0.6.2 or newer, for private pages and live change notices. From the repository root, with that SDK:

```bash
stellarr dev --dir folio --mode voice
node --test folio/test/*.test.mjs
```

Two Playwright scripts cover the browser side, and both save screenshots to `folio/reports/`:

- `folio/scripts/e2e.mjs` puts two people in one voice channel and checks that their work stays in sync;
- `folio/scripts/tour.mjs` takes screenshots of each view.

Before running them, set `STELLARR_SDK` to the SDK folder and `PLAYWRIGHT` to the `@playwright/test` entry file.

[All activities](../README.md) · [Changelog](CHANGELOG.md)
