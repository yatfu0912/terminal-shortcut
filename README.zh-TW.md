# terminal-shortcut

[English](./README.md) | 繁體中文

`terminal-shortcut` 是一個輕量的 terminal command picker。
你先把常用命令存起來，之後輸入 `st`，用鍵盤搜尋並選擇，再把選中的命令放回 shell prompt，讓你修改後再執行。

## 為什麼要做這個工具

shell history 很吵，alias 太死，專案指令又常散落在不同地方。
`terminal-shortcut` 把常用操作集中成一個可搜尋的 terminal 指令面板，並加入專案感知與可重用模板。

## 功能

- 用互動式 TTY picker 搜尋並選擇已保存命令
- 把選中的命令插回 `zsh` prompt，而不是立刻執行
- 同時支援全域命令庫與專案本地 `.st.json` command pack
- 依照專案類型、目前目錄、最近使用時間與使用次數進行 context-aware ranking
- 支援模板命令，例如 `{{branch}}` 或 `{{service=api}}`
- 可從 `zsh` 或 `bash` history 學習高頻命令，減少手動建立資料庫的成本
- 可把命令庫匯出或匯入為可攜式 JSON 備份
- 儲存並快速導航到常用目錄，使用 `st --cd`
- 用 `st --tree [深度]` 視覺化目錄結構
- 用 Space 鍵多選項目，用 Delete 鍵批次刪除
- 直接在 picker 介面中刪除已保存的項目

## 環境需求

- Node.js 與 npm
- 如果你要把命令插回 prompt，需要 `zsh`

若沒有做 shell integration，`st --pick` 仍可使用，但它會把選到的命令印到 stdout，而不是插回 prompt。

## 安裝

在專案目錄執行：

```bash
npm link
```

把 shell integration 加進 `~/.zshrc`：

```bash
echo 'eval "$(st --init zsh)"' >> ~/.zshrc
source ~/.zshrc
```

## 快速開始

```bash
st --add "git status"
st --add "npm test"
st --project --add "npm run dev"
st
```

## 使用方式

### 基本命令

```bash
st --add "git status"
st --del "git status"
st --list
st --project --list
st --export
st --import backup.json
st --pick
st --help
```

### 互動式 Picker

1. 執行 `st`
2. 直接輸入文字篩選命令
3. 用上下方向鍵切換
4. 按 `Space` 標記/取消標記項目以進行批次操作
5. 按 `Enter` 選擇（如果有標記項目則執行批次刪除）
6. 按 `Delete` 或 `Fn+Backspace` 刪除已標記的項目
7. 選中的命令會回到 `zsh` prompt

按 `Esc` 或 `Ctrl+C` 可取消。

額外操作：

- `Ctrl+N` / `Ctrl+P` 也可切換選項
- `Home` / `End` 可跳到第一筆或最後一筆
- `PageUp` / `PageDown` 可整頁跳動
- `Ctrl+U` 可清空目前查詢
- `Space` 切換選取狀態以進行批次操作
- `Delete` 或 `Fn+Backspace` 刪除所有已標記的項目

### 全域與專案命令庫

全域命令預設存放於：

```text
~/.config/st/commands.json
```

專案命令預設存放於：

```text
<project-root>/.st.json
```

專案根目錄會往上尋找最近一層符合下列任一標記的目錄：

- `.st.json`
- `.git`
- `package.json`
- `pyproject.toml`
- `requirements.txt`
- `go.mod`
- `Cargo.toml`
- `Makefile`
- `justfile`
- `docker-compose.yml`
- `docker-compose.yaml`
- `compose.yml`
- `compose.yaml`

目錄資料全域儲存於：

```text
~/.config/st/directories.json
```

目錄儲存會追蹤使用統計（使用次數、最後使用時間），優先顯示常用目錄。

範例：

```bash
st --add "git status"
st --project --add "docker compose up -d"
st --global --list
st --project --list
```

當你開啟 picker 時，`st` 會自動合併全域與專案命令，並優先顯示與目前專案更相關的結果。

### 備份與還原

把命令匯出成 JSON：

```bash
st --export
st --global --export global-backup.json
st --project --export project-commands.json
```

把命令匯回指定命令庫：

```bash
st --import global-backup.json
cat project-commands.json | st --project --import -
```

行為說明：

- `--export` 預設匯出合併後的結果，可搭配 `--global` 或 `--project`
- `--import` 會依照 command text 合併，不會重複新增相同命令
- 若資料中有使用次數與時間戳記，會一併保留

### Template Variables

你可以保存帶有變數的可重用命令：

```bash
st --add "git checkout {{branch=main}}"
st --project --add "docker logs {{service=api}} --tail {{lines=100}}"
```

選中模板命令後，`st` 會逐一詢問每個變數的值，再把完成替換的命令送回 shell。

規則：

- 語法為 `{{name}}` 或 `{{name=default}}`
- 變數名稱必須以英文字母開頭
- 同一變數重複出現時只會詢問一次

### 目錄管理

儲存常用目錄並快速導航：

```bash
st --add -d
st --add -d ~/projects/my-app
st --cd
```

`st --cd` picker 會顯示已儲存的目錄及使用統計，讓你選擇要導航到哪個目錄。

要整合目錄導航到 shell，可將 `st-cd` 函式加入 `~/.zshrc`：

```bash
st-cd() {
  local dir=$(st --cd --pick)
  if [ -n "$dir" ]; then
    cd "$dir"
  fi
}
```

然後使用 `st-cd` 開啟 picker 並切換到選定的目錄。

你也可以用 tree 命令視覺化目錄結構：

```bash
st --tree
st --tree 3
st --tree ~/projects/my-app 2
```

tree 命令會顯示目錄結構，深度可自訂（預設：2）。

## UI 主題

terminal-shortcut 採用賽博龐克風格介面：

- **柔和霓虹色** - 降低飽和度的青色、紫色和琥珀色，舒適觀看
- **ASCII 藝術邊框** - 裝飾性標題和分隔線
- **命令色彩編碼** - 依命令類型視覺化階層：
  - 青色：專案範圍命令
  - 紫色：帶變數的模板命令
  - 琥珀色：從歷史學習的命令
  - 白色：標準命令
- **樣式化回饋** - 帶符號的彩色成功/錯誤訊息

主題使用 256 色 ANSI 代碼以相容終端機。

### 從 History 學習

從 shell history 匯入高頻命令：

```bash
st --learn
st --learn zsh
st --learn bash
st --learn zsh --history-file ~/.zsh_history
st --project --learn
```

行為說明：

- 若 `SHELL` 不是 `zsh` 或 `bash`，預設仍使用 `zsh`
- 只會匯入至少出現兩次的命令
- 學習時會跳過 `st` 自己的命令
- 匯入後的命令會標記為 `history` 來源，並保留使用統計

## 截圖

picker 介面特色：
- ASCII 藝術標題與工具品牌
- 色彩編碼的命令列表，具視覺階層
- 頁尾的樣式化鍵盤快捷鍵
- 反白選取高亮

執行 `st --pick` 或直接 `st` 即可看到介面。

## 排序方式

`terminal-shortcut` 不只靠字串匹配排序，還會考慮：

- 命令是否屬於目前作用中的專案命令庫
- 目前專案是否像是 Node、Python、Go、Rust、Docker、Make 或 Just 專案
- 命令 token 是否命中目前專案名稱或子目錄
- 命令被使用的頻率
- 命令最近一次使用的時間

因此在對的專案裡，像 `npm`、`docker`、`pytest` 這類命令通常會自然浮到前面，不需要輸入很完整的查詢字串。

## 環境變數

- `ST_STORAGE_DIR`
- `ST_STORAGE_FILE`

這兩個變數可用來覆蓋全域儲存位置。

## 目前限制

- 只有 `zsh` 實作了 prompt insertion
- 互動式 picker 需要 TTY
- history learning 目前只支援 `zsh` 與 `bash`

## 開發

執行測試：

```bash
npm test
```

## License

MIT
