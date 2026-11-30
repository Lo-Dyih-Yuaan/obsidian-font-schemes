# Font Schemes

Load fonts from a folder in your vault and give each part of Obsidian its own **ordered font stack**. The browser falls back glyph by glyph, so a Latin font followed by one or more CJK fonts works the way you expect.

> Contributors: Lo-Dyih-Yuaan, DeepSeek.

[中文说明](README.zh.md)

## Features

- **Fonts come from folders.** Point the plugin at one or more vault-relative folders; subfolders and hidden folders such as `.obsidian/fonts` are included. The default folder is `.obsidian/fonts`.
- **Four independent places.** Interface, Text, Monospace, and Headings each keep their own ordered stack. Drag to reorder on desktop, or use the arrow buttons on mobile.
- **No base64 CSS.** Each font file becomes a tiny `@font-face` rule that points at an Obsidian resource URL. The browser only fetches the faces it needs for text that is actually displayed.
- **Filename-aware weights.** `CharisSIL-Regular.woff2`, `SourceHanSans-BoldItalic.otf`, and `Inter-700.woff2` resolve to the right family, weight, and style. Files that share a family name are grouped, so bold and italic match automatically.
- **Optional emoji fallback.** Append the system color-emoji fonts to every assigned stack.
- **Optional hard override.** Also write `font-family` rules with `!important` for themes that hardcode font stacks.
- **Bilingual UI.** The settings page follows Obsidian's interface language: English and Simplified Chinese today, English for other languages.
- **Pop-out friendly.** The generated stylesheet is applied to the main window, the settings window, and pop-out windows.

## Install

### From the community directory

Once the plugin is listed, open **Settings → Community plugins → Browse**, search for **Font Schemes**, install, and enable it.

### Manual install

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest GitHub release.
2. Put them in:

   ```
   <vault>/.obsidian/plugins/font-schemes/
   ```

3. Reload Obsidian, then enable **Font Schemes** under Community plugins.

Requires Obsidian **1.5.7+**.

## Usage

Open **Settings → Font Schemes**.

### Font folders

The default folder is `.obsidian/fonts`, relative to the vault. Add more folders with **Add folder**; each is scanned recursively for `.ttf`, `.otf`, `.woff`, and `.woff2` files. A visible folder such as `fonts` is safer if you sync the vault with Obsidian Sync, because hidden folders are usually skipped.

### Font schemes

Each place (Interface, Text, Monospace, Headings) has its own stack:

1. Pick a family from **Add font**.
2. Reorder entries to change priority.
3. Leave a stack empty to keep the theme or Obsidian default.

The first family in the stack that contains a glyph supplies that glyph. For example, put a Latin font first and a CJK font after it, and Latin text will use the first while Chinese characters fall through to the second.

### Font naming

The plugin reads family, weight, and style from the file name:

- Weight tokens: `Thin`, `ExtraLight`, `Light`, `Regular`, `Medium`, `SemiBold`, `Bold`, `ExtraBold`, `Black`, or a numeric `100`–`900`.
- `Italic` and `Oblique` suffixes mark the face as italic.
- Everything else becomes the family name. `CharisSIL-Regular.woff2` therefore joins the `CharisSIL` family.

Non-Latin file names are supported; when no ASCII slug can be produced, a stable hash is used.

## How it works

1. The plugin walks the configured folders with Obsidian's vault adapter (`adapter.list`), which is necessary because the vault index cannot see dot-folders.
2. Every discovered file becomes an `@font-face` rule with an internal family alias such as `lf-charissil`, and `src` pointing at `adapter.getResourcePath(path)`.
3. If an adapter cannot serve a file, the plugin falls back to reading the binary and creating a Blob URL.
4. Role CSS is written to `html body`: `--font-interface-override`, `--font-text-override`, `--font-monospace-override`, and `--h1-font`…`--h6-font`, together with their `-theme` tiers.
5. All scanned fonts are registered, but the browser only downloads a face when a rule actually uses that family.

## Performance and privacy

- No base64 font data, no multi-megabyte stylesheet. Startup only walks folders and rebuilds a few kilobytes of CSS.
- A 40 MB CJK font is decoded only when a stack uses it and the rendered text needs a glyph from it. In the bundled test vault, ordinary Chinese text loads the 00-plane font while the 02-plane font stays unloaded.
- Settings previews are skipped for families larger than 8 MB, so opening the settings page does not decode a huge font just to show a sample.
- No network requests and no telemetry. Font files stay on your device.
- The plugin does not import settings from other plugins.

## Compatibility and limitations

- Obsidian **1.5.7+**, desktop and mobile. The plugin uses only web APIs and Obsidian's adapter; mobile has not been part of an automated test run, so please report anything unusual.
- Weight and style come from the file name, not from the font's internal `name` / `OS/2` / `fvar` tables. Variable fonts are registered at a single weight.
- When several files exist for the same weight and style, one is kept, preferring `woff2` > `woff` > `otf` > `ttf`.
- Emoji fonts are appended to the stack; `unicode-range` is not used for them.
- Fonts are supplied by the user. Check the license of every font you install.

## Development

The plugin is a single dependency-free CommonJS file, `main.js`, plus `manifest.json` and `styles.css`. Edit `main.js` and reload the plugin; there is no build step.

## License and credits

MIT. See [LICENSE](LICENSE).

Contributors: Lo-Dyih-Yuaan, DeepSeek.

The folder-scanning and resource-URL loading approach is inspired by [Local Fonts](https://github.com/flowing-abyss/obsidian-local-fonts) (MIT). The multi-font, ordered-stack use case comes from [Custom Font Loader](https://github.com/pourmand1376/obsidian-custom-font) users. This is an independent implementation.
