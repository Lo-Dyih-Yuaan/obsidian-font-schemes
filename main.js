// Font Schemes — load fonts from vault folders and assign an ordered font stack
// to each text surface (interface, text, monospace, headings).
//
// The folder-scanning and resource-URL delivery approach follows Local Fonts by
// flowing-abyss (MIT): fonts are discovered with the vault adapter (so hidden
// folders work) and delivered through `adapter.getResourcePath` instead of
// base64-embedded CSS. Unlike that plugin, each role keeps an ordered list of
// families, so the browser can fall back glyph by glyph.

const {
  Plugin,
  PluginSettingTab,
  Setting,
  Notice,
  Platform,
  getLanguage,
  normalizePath,
} = require("obsidian");

const FONT_EXTENSIONS = new Set(["ttf", "otf", "woff", "woff2"]);
const FONT_FORMATS = {
  ttf: "truetype",
  otf: "opentype",
  woff: "woff",
  woff2: "woff2",
};
const FORMAT_RANK = { woff2: 0, woff: 1, otf: 2, ttf: 3 };
const MAX_SCAN_DEPTH = 12;
const STYLE_ELEMENT_ID = "font-schemes-style";
// Showing a preview decodes the whole face. Loading a 40MB CJK font just to
// display "Aa 汉字" in the settings page defeats lazy loading, so only small
// families get an inline preview.
const PREVIEW_MAX_BYTES = 8 * 1024 * 1024;

const WEIGHT_TOKENS = new Map([
  ["thin", 100],
  ["hairline", 100],
  ["extralight", 200],
  ["ultralight", 200],
  ["light", 300],
  ["regular", 400],
  ["normal", 400],
  ["book", 400],
  ["medium", 500],
  ["semibold", 600],
  ["demibold", 600],
  ["bold", 700],
  ["extrabold", 800],
  ["ultrabold", 800],
  ["black", 900],
  ["heavy", 900],
]);

const EMOJI_STACK =
  '"Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"';

// UI strings follow Obsidian's own interface language. Only English and
// Simplified Chinese ship today; any other language falls back to English.
const I18N = {
  en: {
    role_interface: "Interface",
    role_interface_desc: "Window chrome, sidebar, settings, menus, modals.",
    role_text: "Text",
    role_text_desc: "Reading view and editor content.",
    role_monospace: "Monospace",
    role_monospace_desc: "Code blocks, inline code, and other monospaced surfaces.",
    role_headings: "Headings",
    role_headings_desc: "H1–H6 and the inline note title.",
    hint:
      "Fonts are scanned recursively from the folders below. Each place can use its own ordered stack; reorder a stack to change which font supplies a glyph first.",
    folders_heading: "Font folders",
    folders_desc:
      "Vault-relative folders scanned recursively for .ttf, .otf, .woff, and .woff2 files. A visible folder such as fonts is safer for Obsidian Sync.",
    folder_scanned: "Scanned recursively.",
    folder_missing_desc: "Not found — this folder is skipped.",
    remove_folder: "Remove folder",
    add_folder: "Add folder",
    add_folder_desc: "For example fonts, assets/fonts, or .obsidian/fonts.",
    add: "Add",
    folder_exists: "That folder is already in the list.",
    folder_invalid: "Use a vault-relative folder inside the vault.",
    empty_folder: "(empty)",
    status_summary: (vars) =>
      `${vars.files} font file${vars.files === 1 ? "" : "s"} in ${vars.families} famil${vars.families === 1 ? "y" : "ies"}`,
    missing_folders: (vars) => `Not found: ${vars.list}`,
    rescan: "Rescan",
    rescan_desc: "Re-read the folders after adding, removing, or replacing font files.",
    rescan_button: "Rescan",
    theme_default: "Theme default — this place is not overridden.",
    face_summary: (vars) =>
      `${vars.faces} face${vars.faces === 1 ? "" : "s"} · ${vars.weights}`,
    preview_skipped: "preview skipped for large font",
    missing_family: (vars) => `${vars.key} (missing)`,
    missing_family_desc: "No longer found in the scanned folders; skipped when applying.",
    italic: "Italic",
    add_font: "Add font",
    add_font_desc: "Fonts are tried in order; the first with a glyph for a character wins.",
    choose_font: "Choose a font…",
    add_font_option: (vars) =>
      `${vars.name} (${vars.faces} face${vars.faces === 1 ? "" : "s"})`,
    no_fonts:
      "No font files found. Add a folder above or put fonts in one of the configured folders.",
    aria_move_up: "Move up",
    aria_move_down: "Move down",
    aria_drag: "Drag to reorder",
    aria_remove: "Remove font",
    advanced: "Advanced",
    emoji_fallback: "Emoji fallback",
    emoji_desc: "Append the system color-emoji fonts to every assigned stack.",
    hard_override: "Hard override",
    hard_desc:
      "Also write font-family rules with !important on the standard surfaces, for themes that hardcode font stacks.",
    docs_title: "How this plugin loads fonts",
    docs_items: [
      "Fonts are discovered by walking the configured folders with Obsidian's vault adapter, so hidden folders work and subfolders are included.",
      "Files are delivered through resource URLs. Nothing is base64-encoded, and the browser only fetches the faces it needs for text that is actually shown.",
      "Family, weight, and style come from the file name. Include the weight token (Thin, Light, Regular, Medium, Bold, Black) and Italic where relevant; files sharing a family name are grouped so bold and italic resolve automatically.",
      "Each place keeps its own ordered stack. The browser falls back character by character, so a Latin-first font followed by one or more CJK fonts works as expected.",
      "Obsidian Sync skips hidden folders. Use a visible fonts folder if the files must reach other devices.",
    ],
  },
  zh: {
    role_interface: "界面",
    role_interface_desc: "窗口框架、侧边栏、设置、菜单和弹窗。",
    role_text: "正文",
    role_text_desc: "阅读视图和编辑器内容。",
    role_monospace: "等宽",
    role_monospace_desc: "代码块、行内代码和其他等宽场景。",
    role_headings: "标题",
    role_headings_desc: "H1–H6 和笔记内联标题。",
    hint:
      "字体从下面的文件夹递归扫描。每个位置都可以使用自己的有序字体栈；拖动排序即可调整哪个字体优先提供字形。",
    folders_heading: "字体文件夹",
    folders_desc:
      "按 vault 相对路径递归扫描 .ttf、.otf、.woff、.woff2。使用 fonts 这样的可见文件夹更便于 Obsidian Sync 同步。",
    folder_scanned: "已递归扫描。",
    folder_missing_desc: "未找到 —— 已跳过该文件夹。",
    remove_folder: "移除文件夹",
    add_folder: "添加文件夹",
    add_folder_desc: "例如 fonts、assets/fonts 或 .obsidian/fonts。",
    add: "添加",
    folder_exists: "该文件夹已在列表中。",
    folder_invalid: "请使用 vault 内的相对路径。",
    empty_folder: "（空）",
    status_summary: (vars) => `${vars.files} 个字体文件 · ${vars.families} 个字体族`,
    missing_folders: (vars) => `未找到：${vars.list}`,
    rescan: "重新扫描",
    rescan_desc: "添加、删除或替换字体文件后重新读取文件夹。",
    rescan_button: "重新扫描",
    theme_default: "跟随主题默认 —— 此位置未覆盖。",
    face_summary: (vars) => `${vars.faces} 个文件 · 字重 ${vars.weights}`,
    preview_skipped: "大字体已跳过预览",
    missing_family: (vars) => `${vars.key}（缺失）`,
    missing_family_desc: "扫描文件夹中已找不到该字体；应用时会跳过。",
    italic: "斜体",
    add_font: "添加字体",
    add_font_desc: "字体按顺序尝试，第一个包含该字形的字体生效。",
    choose_font: "选择字体…",
    add_font_option: (vars) => `${vars.name}（${vars.faces} 个文件）`,
    no_fonts: "没有找到字体文件。请在上方添加文件夹，或把字体放进已配置的文件夹。",
    aria_move_up: "上移",
    aria_move_down: "下移",
    aria_drag: "拖动排序",
    aria_remove: "移除字体",
    advanced: "高级",
    emoji_fallback: "Emoji 回退",
    emoji_desc: "在每条已分配的字体栈末尾追加系统彩色 emoji 字体。",
    hard_override: "强制覆盖",
    hard_desc:
      "同时对标准界面写入带 !important 的 font-family 规则，用于直接写死字体栈的主题。",
    docs_title: "字体如何加载",
    docs_items: [
      "插件用 Obsidian 的 vault adapter 递归遍历配置的文件夹，因此隐藏文件夹也能识别，子文件夹也会包含。",
      "字体通过 resource URL 交给浏览器；不进行 base64 编码，只有实际显示文本时才会获取对应的字体文件。",
      "family、字重和样式从文件名推导。建议在文件名中带上 Thin、Light、Regular、Medium、Bold、Black 以及 Italic；同一 family 的多个文件会自动合并且粗体/斜体正常匹配。",
      "每个位置维护自己的有序字体栈。浏览器会逐字回退，因此“拉丁字体在前、一个或多个中文字体在后”的组合可以按预期工作。",
      "Obsidian Sync 会跳过隐藏文件夹。如果字体需要同步到其他设备，请使用可见的 fonts 文件夹。",
    ],
  },
};

const ROLES = [
  { id: "interface", name_key: "role_interface", desc_key: "role_interface_desc" },
  { id: "text", name_key: "role_text", desc_key: "role_text_desc" },
  { id: "monospace", name_key: "role_monospace", desc_key: "role_monospace_desc" },
  { id: "headings", name_key: "role_headings", desc_key: "role_headings_desc" },
];
const ROLE_ORDER = ROLES.map((role) => role.id);

const ROLE_VARIABLES = {
  interface: ["--font-interface-override", "--font-interface-theme"],
  text: [
    "--font-text-override",
    "--font-text-theme",
    "--font-family-editor",
    "--font-family-preview",
  ],
  monospace: ["--font-monospace-override", "--font-monospace-theme"],
  headings: [
    "--h1-font",
    "--h2-font",
    "--h3-font",
    "--h4-font",
    "--h5-font",
    "--h6-font",
    "--inline-title-font",
  ],
};

// Only used by the optional hard override, for themes that set font-family
// directly on these surfaces instead of consuming Obsidian's font variables.
const HARD_SELECTORS = {
  text: [".markdown-preview-view", ".markdown-source-view"],
  interface: [
    "html body",
    "html body > *",
    ".workspace-ribbon",
    ".workspace-tab-header",
    ".view-header",
    ".nav-files-container",
    ".modal",
    ".suggestion-container",
    ".suggestion-item",
    ".setting-item-name",
    ".setting-item-description",
  ],
  monospace: ["code", "pre", ".cm-inline-code", ".cm-line.HyperMD-codeblock"],
  headings: [
    ...["1", "2", "3", "4", "5", "6"].flatMap((level) => [
      `.markdown-preview-view h${level}`,
      `.markdown-source-view .HyperMD-header-${level}`,
      `.markdown-source-view .HyperMD-list-line .cm-header-${level}:not(.cm-inline-code)`,
    ]),
    '.workspace-leaf-content[data-type="markdown"] .inline-title',
  ],
};

function basename(path) {
  const parts = String(path).split("/");
  return parts[parts.length - 1];
}

function normalize_folder(value) {
  const raw = String(value || "").trim().replace(/\\/g, "/");
  if (!raw || raw.startsWith("~") || /^[A-Za-z]:/.test(raw)) return "";
  const normalized =
    typeof normalizePath === "function"
      ? normalizePath(raw)
      : raw.replace(/\/{2,}/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
  if (!normalized || normalized === "." || normalized === "/") return "";
  if (normalized.split("/").some((segment) => segment === "..")) return "";
  return normalized.replace(/^\/+/, "").replace(/\/+$/, "");
}

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function short_hash(value) {
  let hash = 0;
  for (let index = 0; index < value.length; index++) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash.toString(36).slice(0, 6) || "0";
}

function error_text(error) {
  if (!error) return "unknown error";
  return String(error.message || error);
}

function detect_locale() {
  let language = "";
  try {
    if (typeof getLanguage === "function") language = getLanguage();
  } catch (error) {
    language = "";
  }
  if (
    !language &&
    typeof window !== "undefined" &&
    window.moment &&
    typeof window.moment.locale === "function"
  ) {
    language = window.moment.locale();
  }
  if (!language && typeof navigator !== "undefined") {
    language = navigator.language || "";
  }
  return String(language || "").toLowerCase().startsWith("zh") ? "zh" : "en";
}

function translate(locale, key, vars) {
  const table = I18N[locale] || I18N.en;
  let value = table[key];
  if (value === undefined) value = I18N.en[key];
  if (value === undefined) return key;
  if (typeof value === "function") return value(vars || {});
  return value;
}

async function stat_size(adapter, path) {
  try {
    const stat = await adapter.stat(path);
    return stat && typeof stat.size === "number" && stat.size > 0 ? stat.size : 0;
  } catch (error) {
    return 0;
  }
}

function find_document(args) {
  for (const arg of args) {
    if (!arg) continue;
    const candidates = [
      arg.document,
      arg.doc,
      arg.win && arg.win.document,
      arg.window && arg.window.document,
      arg,
    ];
    for (const candidate of candidates) {
      if (candidate && candidate.head && typeof candidate.createElement === "function") {
        return candidate;
      }
    }
  }
  return null;
}

function is_font_file(path) {
  const name = basename(path);
  if (name.startsWith(".")) return false;
  const dot = name.lastIndexOf(".");
  if (dot < 0) return false;
  return FONT_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
}

/**
 * Derive a stable family key, weight, and style from the file name. Font files
 * in this vault are named with the conventional weight/style tokens; when a
 * token is absent the face is treated as regular 400.
 */
function parse_font_name(path) {
  const name = basename(path);
  const dot = name.lastIndexOf(".");
  if (dot < 0) return null;
  const extension = name.slice(dot + 1).toLowerCase();
  if (!FONT_EXTENSIONS.has(extension)) return null;

  const stem = name.slice(0, dot);
  const tokens = stem.split(/[-_ ]+/).filter(Boolean);
  const family_tokens = [];
  let weight = 400;
  let italic = false;

  for (const raw of tokens) {
    let token = raw.toLowerCase();
    let italic_token = false;
    if (token.endsWith("italic")) {
      italic_token = true;
      token = token.slice(0, -"italic".length);
    } else if (token.endsWith("oblique")) {
      italic_token = true;
      token = token.slice(0, -"oblique".length);
    }
    if (italic_token) italic = true;
    if (token === "") continue;

    const weight_token = WEIGHT_TOKENS.get(token);
    if (weight_token !== undefined) {
      weight = weight_token;
      continue;
    }
    if (/^\d{3}$/.test(token)) {
      const numeric = Number(token);
      if (numeric >= 100 && numeric <= 900) {
        weight = numeric;
        continue;
      }
    }
    family_tokens.push(raw);
  }

  const family = family_tokens.join(" ") || stem;
  let key = slugify(family);
  if (!key) key = `font-${short_hash(family)}`;

  return {
    path,
    family,
    key,
    weight,
    italic,
    format: FONT_FORMATS[extension],
  };
}

function describe_faces(family, locale) {
  const labels = [];
  for (const face of family.faces) {
    const label = `${face.weight}${face.italic ? ` ${translate(locale, "italic")}` : ""}`;
    if (!labels.includes(label)) labels.push(label);
  }
  return labels.join(", ");
}

/** Keep one file per (weight, style), preferring the most modern format. */
function select_faces(faces) {
  const chosen = new Map();
  for (const face of faces) {
    const id = `${face.weight}|${face.italic ? "italic" : "normal"}`;
    const current = chosen.get(id);
    if (!current) {
      chosen.set(id, face);
      continue;
    }
    const current_rank = FORMAT_RANK[current.format] ?? 99;
    const face_rank = FORMAT_RANK[face.format] ?? 99;
    if (face_rank < current_rank) chosen.set(id, face);
  }
  return [...chosen.values()].sort(
    (left, right) =>
      left.weight - right.weight ||
      Number(left.italic) - Number(right.italic) ||
      left.path.localeCompare(right.path),
  );
}

function quote_css(value) {
  return `'${String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

function escape_url(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/'/g, "%27");
}

function default_folders(config_dir) {
  return [`${config_dir}/fonts`];
}

function merge_settings(data, config_dir) {
  const settings = {
    folders: [],
    roles: { interface: [], text: [], monospace: [], headings: [] },
    emoji_fallback: true,
    hard_override: false,
  };

  if (!data || typeof data !== "object") {
    settings.folders = default_folders(config_dir);
    return settings;
  }

  const folders = [];
  if (Array.isArray(data.folders)) {
    for (const value of data.folders) {
      if (typeof value === "string") folders.push(value);
    }
  }
  // Accept the single-folder shape used by Local Fonts, so its settings can be
  // pasted into this plugin without an edit.
  if (typeof data.folder === "string") folders.push(data.folder);
  for (const folder of folders) {
    const normalized = normalize_folder(folder);
    if (normalized && !settings.folders.includes(normalized)) {
      settings.folders.push(normalized);
    }
  }
  if (settings.folders.length === 0) settings.folders = default_folders(config_dir);

  if (data.roles && typeof data.roles === "object") {
    for (const role of ROLE_ORDER) {
      const values = data.roles[role];
      if (!Array.isArray(values)) continue;
      for (const value of values) {
        if (
          typeof value === "string" &&
          value.length > 0 &&
          !settings.roles[role].includes(value)
        ) {
          settings.roles[role].push(value);
        }
      }
    }
  }

  settings.emoji_fallback = data.emoji_fallback !== false;
  settings.hard_override = data.hard_override === true;
  return settings;
}

class FontSchemesPlugin extends Plugin {
  constructor(app, manifest) {
    super(app, manifest);
    this.settings = null;
    this.locale = detect_locale();
    this.families = new Map();
    this.files = [];
    this.scan_info = { file_count: 0, family_count: 0, missing: [], errors: [] };
    this.blob_urls = [];
    this.css = "";
    this.doc_styles = new Map();
  }

  async onload() {
    await this.loadSettings();
    await this.scan_fonts();
    await this.apply_fonts();
    this.addSettingTab(new FontSchemesSettingTab(this.app, this));

    // Pop-out windows get their own document. Obsidian usually clones the
    // plugin's styles into them, but a cloned <style> does not follow later
    // updates, so keep a reference and write the current CSS to each document.
    try {
      this.registerEvent(
        this.app.workspace.on("window-open", (...args) => {
          const doc = find_document(args);
          if (doc) this.ensure_doc_style(doc);
        }),
      );
      this.registerEvent(
        this.app.workspace.on("window-close", (...args) => {
          const doc = find_document(args);
          if (doc) this.doc_styles.delete(doc);
        }),
      );
    } catch (error) {
      console.warn("[font-schemes] window events unavailable:", error);
    }
  }

  onunload() {
    for (const element of this.doc_styles.values()) {
      if (element.isConnected) element.remove();
    }
    this.doc_styles.clear();
    for (const url of this.blob_urls) URL.revokeObjectURL(url);
    this.blob_urls = [];
  }

  async loadSettings() {
    const data = await this.loadData();
    this.settings = merge_settings(data, this.app.vault.configDir);
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  t(key, vars) {
    return translate(this.locale, key, vars);
  }

  /**
   * Walk the configured folders with the vault adapter. The vault index cannot
   * see dot-folders, and `adapter.list` is what makes hidden font folders work.
   */
  async scan_fonts() {
    const adapter = this.app.vault.adapter;
    const families = new Map();
    const files = [];
    const seen_files = new Set();
    const visited_folders = new Set();
    const missing = [];
    const errors = [];
    const found_paths = new Set();

    const add_file = (path) => {
      if (seen_files.has(path)) return;
      seen_files.add(path);
      found_paths.add(path);
    };

    const visit = async (folder, depth) => {
      if (depth > MAX_SCAN_DEPTH || visited_folders.has(folder)) return;
      visited_folders.add(folder);
      let listing;
      try {
        listing = await adapter.list(folder);
      } catch (error) {
        errors.push({ path: folder, message: error_text(error) });
        return;
      }
      for (const file of listing.files || []) {
        if (is_font_file(file)) add_file(file);
      }
      for (const subfolder of listing.folders || []) {
        await visit(subfolder, depth + 1);
      }
    };

    for (const raw_folder of this.settings.folders) {
      const folder = normalize_folder(raw_folder);
      if (!folder) continue;
      let exists = false;
      try {
        exists = await adapter.exists(folder);
      } catch (error) {
        errors.push({ path: folder, message: error_text(error) });
        continue;
      }
      if (!exists) {
        missing.push(raw_folder);
        continue;
      }
      await visit(folder, 0);
    }

    for (const path of found_paths) {
      const face = parse_font_name(path);
      if (face) files.push(face);
    }
    await Promise.all(
      files.map(async (face) => {
        face.size = await stat_size(adapter, face.path);
      }),
    );

    for (const face of files) {
      let family = families.get(face.key);
      if (!family) {
        family = { key: face.key, name: face.family, faces: [] };
        families.set(face.key, family);
      }
      family.faces.push(face);
    }

    for (const family of families.values()) {
      family.faces = select_faces(family.faces);
      if (family.faces.length > 0) family.name = family.faces[0].family;
    }

    this.families = families;
    this.files = files;
    this.scan_info = {
      file_count: files.length,
      family_count: families.size,
      missing,
      errors,
    };
  }

  sorted_families() {
    return [...this.families.values()].sort(
      (left, right) =>
        left.name.localeCompare(right.name, undefined, { sensitivity: "base" }) ||
        left.key.localeCompare(right.key),
    );
  }

  css_family(key) {
    return `lf-${key}`;
  }

  /** The ordered family stack for one role, or null when the role is unset. */
  role_stack(role) {
    const keys = this.settings.roles[role] || [];
    const seen = new Set();
    const parts = [];
    for (const key of keys) {
      if (seen.has(key)) continue;
      if (!this.families.has(key)) continue;
      seen.add(key);
      parts.push(quote_css(this.css_family(key)));
    }
    if (parts.length === 0) return null;
    if (this.settings.emoji_fallback) parts.push(EMOJI_STACK);
    if (role === "monospace") parts.push("monospace");
    else if (role !== "headings") parts.push("sans-serif");
    return parts.join(", ");
  }

  build_css(urls) {
    const blocks = [];

    // Register every scanned face. Files are only fetched by the browser when
    // a declared family is actually used, so unused entries cost only CSS text.
    for (const family of this.sorted_families()) {
      for (const face of family.faces) {
        const url = urls.get(face.path);
        if (!url) continue;
        blocks.push(
          [
            "@font-face {",
            `  font-family: ${quote_css(this.css_family(family.key))};`,
            `  font-style: ${face.italic ? "italic" : "normal"};`,
            `  font-weight: ${face.weight};`,
            "  font-display: swap;",
            `  src: url('${escape_url(url)}') format('${face.format}');`,
            "}",
          ].join("\n"),
        );
      }
    }

    const declarations = [];
    for (const role of ROLE_ORDER) {
      const stack = this.role_stack(role);
      if (stack === null) continue;
      const suffix = this.settings.hard_override ? " !important" : "";
      for (const variable of ROLE_VARIABLES[role]) {
        declarations.push(`  ${variable}: ${stack}${suffix};`);
      }
    }
    if (declarations.length > 0) {
      blocks.push(`html body {\n${declarations.join("\n")}\n}`);
    }

    if (this.settings.hard_override) {
      for (const role of ROLE_ORDER) {
        const stack = this.role_stack(role);
        if (stack === null) continue;
        blocks.push(
          `${HARD_SELECTORS[role].join(",\n")} {\n  font-family: ${stack} !important;\n}`,
        );
      }
    }

    return blocks.join("\n\n") + (blocks.length > 0 ? "\n" : "");
  }

  async apply_fonts() {
    try {
      const { urls, blobs } = await this.resolve_font_urls();
      const previous = this.blob_urls;
      this.blob_urls = blobs;
      this.apply_css(this.build_css(urls));
      for (const url of previous) URL.revokeObjectURL(url);
    } catch (error) {
      console.error("[font-schemes] failed to apply fonts:", error);
      new Notice(`Font Schemes: ${error_text(error)}`);
    }
  }

  async resolve_font_urls() {
    const adapter = this.app.vault.adapter;
    const urls = new Map();
    const blobs = [];
    for (const face of this.files) {
      let url = "";
      try {
        url = adapter.getResourcePath(face.path) || "";
      } catch (error) {
        url = "";
      }
      if (!url) {
        // Resource paths are the fast path; this fallback keeps fonts usable if
        // an adapter cannot serve the file (for example outside the vault root).
        try {
          const buffer = await adapter.readBinary(face.path);
          url = URL.createObjectURL(new Blob([buffer]));
          blobs.push(url);
        } catch (error) {
          console.warn(`[font-schemes] could not read font ${face.path}:`, error);
          continue;
        }
      }
      urls.set(face.path, url);
    }
    return { urls, blobs };
  }

  /** Whether the settings page may render a sample in this family. */
  can_preview(family) {
    let total = 0;
    for (const face of family.faces) {
      if (!face.size || face.size <= 0) return false;
      total += face.size;
    }
    return total <= PREVIEW_MAX_BYTES;
  }

  style_element_for(doc) {
    let element = this.doc_styles.get(doc);
    if (element && element.isConnected && element.ownerDocument === doc) {
      return element;
    }
    element = doc.getElementById(STYLE_ELEMENT_ID);
    if (!element) {
      element = doc.createElement("style");
      element.id = STYLE_ELEMENT_ID;
      (doc.head || doc.documentElement).appendChild(element);
    }
    this.doc_styles.set(doc, element);
    return element;
  }

  /** Write the current stylesheet into one document (main or pop-out). */
  ensure_doc_style(doc) {
    if (!doc || !doc.head) return;
    const element = this.style_element_for(doc);
    if (element.textContent !== this.css) element.textContent = this.css;
  }

  apply_css(css) {
    this.css = css;
    this.ensure_doc_style(document);
    for (const doc of [...this.doc_styles.keys()]) {
      if (doc === document) continue;
      if (!doc.defaultView || doc.defaultView.closed) {
        this.doc_styles.delete(doc);
        continue;
      }
      this.ensure_doc_style(doc);
    }
  }
}

class FontSchemesSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    void this.render_settings();
  }

  async render_settings() {
    const { containerEl } = this;
    containerEl.empty();

    await this.plugin.scan_fonts();
    await this.plugin.apply_fonts();
    // The settings page may live in a pop-out modal with its own document;
    // make sure the generated @font-face/CSS is present there too.
    this.plugin.ensure_doc_style(containerEl.ownerDocument);

    containerEl.createDiv({
      cls: "font-schemes-hint",
      text: this.plugin.t("hint"),
    });

    this.render_folders(containerEl);
    this.render_scan_status(containerEl);
    for (const role of ROLES) this.render_role(containerEl, role);
    this.render_advanced(containerEl);
    this.render_docs(containerEl);
  }

  async commit(rescan = false) {
    await this.plugin.saveSettings();
    if (rescan) await this.plugin.scan_fonts();
    await this.plugin.apply_fonts();
    this.display();
  }

  render_folders(containerEl) {
    new Setting(containerEl)
      .setName(this.plugin.t("folders_heading"))
      .setDesc(this.plugin.t("folders_desc"))
      .setHeading();

    for (const folder of [...this.plugin.settings.folders]) {
      const missing = (this.plugin.scan_info.missing || []).some(
        (value) => normalize_folder(value) === folder,
      );
      const row = new Setting(containerEl).setName(
        folder || this.plugin.t("empty_folder"),
      );
      row.setDesc(
        missing ? this.plugin.t("folder_missing_desc") : this.plugin.t("folder_scanned"),
      );
      row.addExtraButton((button) => {
        button.setIcon("x").onClick(async () => {
          this.plugin.settings.folders = this.plugin.settings.folders.filter(
            (value) => value !== folder,
          );
          await this.commit(true);
        });
        button.extraSettingsEl.setAttribute("aria-label", this.plugin.t("remove_folder"));
      });
    }

    let draft = "";
    new Setting(containerEl)
      .setName(this.plugin.t("add_folder"))
      .setDesc(this.plugin.t("add_folder_desc"))
      .addText((text) => {
        text.setPlaceholder("fonts").onChange((value) => {
          draft = value;
        });
      })
      .addButton((button) => {
        button.setButtonText(this.plugin.t("add"));
        button.onClick(async () => {
          const folder = normalize_folder(draft);
          if (!folder) {
            if (String(draft || "").trim()) {
              new Notice(this.plugin.t("folder_invalid"));
            }
            return;
          }
          if (this.plugin.settings.folders.includes(folder)) {
            new Notice(this.plugin.t("folder_exists"));
            return;
          }
          this.plugin.settings.folders.push(folder);
          draft = "";
          await this.commit(true);
        });
      });
  }

  render_scan_status(containerEl) {
    const info = this.plugin.scan_info;
    const card = containerEl.createDiv({ cls: "font-schemes-status" });
    card.createDiv({
      cls: "font-schemes-status-title",
      text: this.plugin.t("status_summary", {
        files: info.file_count,
        families: info.family_count,
      }),
    });
    if (info.missing.length > 0) {
      card.createDiv({
        cls: "font-schemes-status-line",
        text: this.plugin.t("missing_folders", { list: info.missing.join(", ") }),
      });
    }
    for (const error of info.errors) {
      card.createDiv({
        cls: "font-schemes-status-line",
        text: `${error.path}: ${error.message}`,
      });
    }

    new Setting(containerEl)
      .setName(this.plugin.t("rescan"))
      .setDesc(this.plugin.t("rescan_desc"))
      .addButton((button) => {
        button.setButtonText(this.plugin.t("rescan_button"));
        button.onClick(async () => {
          await this.plugin.scan_fonts();
          await this.plugin.apply_fonts();
          this.display();
        });
      });
  }

  render_role(containerEl, role) {
    const keys = this.plugin.settings.roles[role.id];
    new Setting(containerEl)
      .setName(this.plugin.t(role.name_key))
      .setDesc(this.plugin.t(role.desc_key))
      .setHeading();

    if (keys.length === 0) {
      containerEl.createDiv({
        cls: "font-schemes-empty",
        text: this.plugin.t("theme_default"),
      });
    }

    let drag_from = null;
    const move = (from, to) => {
      if (to < 0 || to >= keys.length) return;
      const next = [...keys];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      this.plugin.settings.roles[role.id] = next;
      void this.commit();
    };

    keys.forEach((key, index) => {
      const family = this.plugin.families.get(key);
      const row = new Setting(containerEl).setName(
        `${index + 1}. ${family ? family.name : this.plugin.t("missing_family", { key })}`,
      );
      if (family) {
        const previewable = this.plugin.can_preview(family);
        row.setDesc(
          this.plugin.t("face_summary", {
            faces: family.faces.length,
            weights: describe_faces(family, this.plugin.locale),
          }) + (previewable ? "" : ` · ${this.plugin.t("preview_skipped")}`),
        );
        if (previewable) {
          const preview = row.nameEl.createSpan({
            cls: "font-schemes-preview",
            text: "Aa 汉字",
          });
          preview.style.fontFamily = `'${this.plugin.css_family(key)}'`;
        }
      } else {
        row.setDesc(this.plugin.t("missing_family_desc"));
      }

      const el = row.settingEl;
      el.addClass("font-schemes-role-item");

      if (Platform.isMobile) {
        if (index > 0) {
          row.addExtraButton((button) => {
            button.setIcon("arrow-up").onClick(() => move(index, index - 1));
            button.extraSettingsEl.setAttribute("aria-label", this.plugin.t("aria_move_up"));
          });
        }
        if (index < keys.length - 1) {
          row.addExtraButton((button) => {
            button.setIcon("arrow-down").onClick(() => move(index, index + 1));
            button.extraSettingsEl.setAttribute("aria-label", this.plugin.t("aria_move_down"));
          });
        }
      } else {
        row.addExtraButton((button) => {
          button.setIcon("lucide-menu");
          button.extraSettingsEl.addClass("font-schemes-drag-handle");
          button.extraSettingsEl.setAttribute("aria-label", this.plugin.t("aria_drag"));
          button.extraSettingsEl.addEventListener("mousedown", () => {
            el.draggable = true;
          });
        });
      }

      row.addExtraButton((button) => {
        button.setIcon("x").onClick(async () => {
          this.plugin.settings.roles[role.id] = keys.filter((value) => value !== key);
          await this.commit();
        });
        button.extraSettingsEl.setAttribute("aria-label", this.plugin.t("aria_remove"));
      });

      if (Platform.isMobile) return;

      el.addEventListener("dragstart", (event) => {
        drag_from = index;
        el.addClass("font-schemes-dragging");
        event.dataTransfer?.setData("text/plain", String(index));
      });
      el.addEventListener("dragend", () => {
        el.draggable = false;
        el.removeClass("font-schemes-dragging");
      });
      el.addEventListener("dragover", (event) => {
        event.preventDefault();
        el.addClass("font-schemes-dragover");
      });
      el.addEventListener("dragleave", () => {
        el.removeClass("font-schemes-dragover");
      });
      el.addEventListener("drop", (event) => {
        event.preventDefault();
        el.removeClass("font-schemes-dragover");
        if (drag_from === null || drag_from === index) return;
        const next = [...keys];
        const [moved] = next.splice(drag_from, 1);
        next.splice(index, 0, moved);
        drag_from = null;
        this.plugin.settings.roles[role.id] = next;
        void this.commit();
      });
    });

    const available = this.plugin
      .sorted_families()
      .filter((family) => !keys.includes(family.key));

    if (available.length > 0) {
      new Setting(containerEl)
        .setName(this.plugin.t("add_font"))
        .setDesc(this.plugin.t("add_font_desc"))
        .addDropdown((dropdown) => {
          dropdown.addOption("", this.plugin.t("choose_font"));
          for (const family of available) {
            dropdown.addOption(
              family.key,
              this.plugin.t("add_font_option", {
                name: family.name,
                faces: family.faces.length,
              }),
            );
          }
          dropdown.setValue("").onChange(async (value) => {
            if (!value) return;
            this.plugin.settings.roles[role.id].push(value);
            await this.commit();
          });
        });
    } else if (this.plugin.families.size === 0) {
      containerEl.createDiv({
        cls: "font-schemes-empty",
        text: this.plugin.t("no_fonts"),
      });
    }
  }

  render_advanced(containerEl) {
    new Setting(containerEl).setName(this.plugin.t("advanced")).setHeading();

    new Setting(containerEl)
      .setName(this.plugin.t("emoji_fallback"))
      .setDesc(this.plugin.t("emoji_desc"))
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.emoji_fallback);
        toggle.onChange(async (value) => {
          this.plugin.settings.emoji_fallback = value;
          await this.commit();
        });
      });

    new Setting(containerEl)
      .setName(this.plugin.t("hard_override"))
      .setDesc(this.plugin.t("hard_desc"))
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.hard_override);
        toggle.onChange(async (value) => {
          this.plugin.settings.hard_override = value;
          await this.commit();
        });
      });
  }

  render_docs(containerEl) {
    const card = containerEl.createDiv({ cls: "font-schemes-info" });
    card.createDiv({
      cls: "font-schemes-info-title",
      text: this.plugin.t("docs_title"),
    });
    const list = card.createEl("ul");
    for (const item of this.plugin.t("docs_items")) {
      list.createEl("li", { text: item });
    }
  }
}

FontSchemesPlugin.__test = {
  parse_font_name,
  merge_settings,
  normalize_folder,
  slugify,
  select_faces,
  FontSchemesSettingTab,
};

module.exports = FontSchemesPlugin;
