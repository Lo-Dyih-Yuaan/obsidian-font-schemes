# Font Schemes

从 vault 的文件夹里加载字体，并给 Obsidian 的每个位置配置一条**有序字体栈**。浏览器按字形逐个回退，因此“拉丁字体在前、一个或多个中文字体在后”的组合可以按预期工作。

> 贡献者：Lo-Dyih-Yuaan、DeepSeek。

[English README](README.md)

## 功能

- **字体按文件夹提供。** 配置一个或多个 vault 相对路径，递归扫描子文件夹，隐藏目录（例如 `.obsidian/fonts`）也支持；默认文件夹就是 `.obsidian/fonts`。
- **四个位置各自一套方案。** Interface、Text、Monospace、Headings 各自维护一条有序字体栈。桌面端拖拽排序，移动端用上下箭头。
- **不生成 base64 CSS。** 每个字体文件只生成一条很小的 `@font-face`，`src` 指向 Obsidian resource URL；浏览器只在实际显示文本时获取需要的字体。
- **按文件名识别字重。** `CharisSIL-Regular.woff2`、`SourceHanSans-BoldItalic.otf`、`Inter-700.woff2` 会解析成正确的 family、字重和样式；同 family 的多个文件自动合并，粗体/斜体正常匹配。
- **可选 emoji 回退。** 在每条已分配的字体栈末尾追加系统彩色 emoji 字体。
- **可选强制覆盖。** 对直接写死 `font-family` 的主题，额外写入带 `!important` 的规则。
- **中英双语界面。** 设置页跟随 Obsidian 的界面语言：简体中文和英文，其他语言回退英文。
- **兼容弹出窗口。** 生成的样式会应用到主窗口、设置窗口和 popout 窗口，并跟随设置更新。

## 安装

### 从社区目录安装

插件上架后，打开 **设置 → 第三方插件 → 浏览**，搜索 **Font Schemes**，安装并启用。

### 手动安装

1. 从最新 GitHub Release 下载 `main.js`、`manifest.json`、`styles.css`。
2. 放到：

   ```
   <vault>/.obsidian/plugins/font-schemes/
   ```

3. 重载 Obsidian，在第三方插件里启用 **Font Schemes**。

需要 Obsidian **1.5.7+**。

## 使用

打开 **设置 → Font Schemes**。

### 字体文件夹

默认只扫描 `.obsidian/fonts`。点 **添加文件夹** 可以加入更多 vault 相对路径，每个文件夹都会递归扫描 `.ttf`、`.otf`、`.woff`、`.woff2`。如果使用 Obsidian Sync，建议把字体放到 vault 根部可见的 `fonts` 文件夹，因为隐藏文件夹通常不会同步。

### 字体方案

每个位置（界面、正文、等宽、标题）都有自己的字体栈：

1. 在 **添加字体** 里选择一个 family。
2. 拖动或上下移动调整优先级。
3. 留空则保持主题或 Obsidian 默认。

栈里第一个包含某个字形的字体会负责该字符。比如把拉丁字体放在前面、中文字体放在后面，拉丁字符用第一个，汉字自动落到后面的中文字体。

### 字体命名

插件从文件名读取 family、字重和样式：

- 字重 token：`Thin`、`ExtraLight`、`Light`、`Regular`、`Medium`、`SemiBold`、`Bold`、`ExtraBold`、`Black`，或数字 `100`–`900`。
- `Italic`、`Oblique` 后缀标记斜体。
- 其余部分组成 family 名。`CharisSIL-Regular.woff2` 会归入 `CharisSIL` family。

支持中文文件名；无法生成 ASCII slug 时会使用稳定哈希。

## 工作原理

1. 插件用 Obsidian vault adapter 的 `adapter.list` 递归遍历配置的文件夹。之所以用 adapter，是因为 vault 索引看不到点开头的隐藏目录。
2. 每个字体文件生成一条 `@font-face`，`font-family` 使用内部别名（如 `lf-charissil`），`src` 指向 `adapter.getResourcePath(path)`。
3. 如果 adapter 无法提供文件，回退为读取二进制并创建 Blob URL。
4. 角色 CSS 写到 `html body`：`--font-interface-override`、`--font-text-override`、`--font-monospace-override`、`--h1-font`…`--h6-font`，同时写 `-theme` tier。
5. 所有扫描到的字都会注册，但浏览器只在实际用到某个 family 时才下载对应字体。

## 性能与隐私

- 没有 base64 字体、没有几十 MB 的 CSS；启动时只遍历文件夹并重建几 KB 样式。
- 40MB 的中文字体只有在字体栈用到它、且文本需要其中字形时才会被解码。测试 vault 里普通中文只加载 00 平面，02 平面保持未加载。
- 设置页对超过 8MB 的 family 跳过预览，避免为了显示 “Aa 汉字” 解码整个大字体。
- 没有网络请求，没有遥测，字体文件只留在本机。
- 不会读取或导入其他插件的设置。

## 兼容性与限制

- 需要 Obsidian **1.5.7+**，支持桌面和移动端。插件只使用 Web API 和 Obsidian adapter；移动端尚未纳入自动化测试，遇到问题请反馈。
- 字重和样式从文件名读取，不解析字体内部的 `name` / `OS/2` / `fvar` 表；变量字体按单一字重注册。
- 同一字重和样式的多个格式只保留一个，优先级 `woff2` > `woff` > `otf` > `ttf`。
- emoji 字体只是追加到字体栈末尾，没有使用 `unicode-range`。
- 字体由用户自行提供；请确认所安装字体的许可。

## 开发

插件是单个无依赖的 CommonJS 文件 `main.js`，加上 `manifest.json` 和 `styles.css`。修改 `main.js` 后重载插件即可，没有构建步骤。

## 许可与致谢

MIT，见 [LICENSE](LICENSE)。

贡献者：Lo-Dyih-Yuaan、DeepSeek。

文件夹扫描和 resource URL 加载方式参考了 [Local Fonts](https://github.com/flowing-abyss/obsidian-local-fonts)（MIT）；多字体有序栈的需求来自 [Custom Font Loader](https://github.com/pourmand1376/obsidian-custom-font) 的使用场景。本项目是独立实现。
