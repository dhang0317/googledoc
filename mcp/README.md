# Docs Hub MCP Server

讓 AI（Claude Desktop、Cursor、Antigravity 等支援 MCP 的工具）可以直接幫你 **一次批次匯入多個 Google Document 連結** 到 Docs Hub（Firebase Firestore `inventory-a86f7` / `docs`）。

## 內建工具（Tools）

- `get_import_format`：取得必填／選填欄位與範例格式，並列出目前現有分類分頁（AI 會用來提醒你需要填什麼內容）。
- `bulk_import_docs`：一次批次匯入多筆文件連結（自動略過重複網址、保留排序）。
- `list_docs`：列出目前所有已儲存的文件與分類。
- `delete_doc`：依 ID 刪除單筆文件。

## 安裝步驟

```bash
cd mcp
npm install
```

## MCP 設定範例

將以下設定加入你的 AI 工具的 MCP 設定檔（例如 `mcp_config.json` 或 `claude_desktop_config.json`），並把路徑換成你本機的實際路徑：

```json
{
  "mcpServers": {
    "docs-hub": {
      "command": "node",
      "args": ["/你的路徑/list/mcp/index.js"]
    }
  }
}
```

## 使用方式

連上後直接跟 AI 說：「**我要匯入文件連結**」，AI 就會先提醒你需要填入：
- **必填**：`文件名稱 (name)`、`網址 (url)`
- **選填**：`分類 (category)`、`備註 (note)`

把清單一次貼給 AI，它就會自動呼叫 `bulk_import_docs` 寫入 Firebase，你的網頁 https://dhang0317.github.io/list/ 會即時同步出現！
