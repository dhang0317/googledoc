# Tasks (Google Tasks 極簡純黑網頁版)

透過 Google Apps Script 橋接讀取與操作 Google Tasks 的單頁網頁應用。

## 後端設定（Google Apps Script）

1. 前往 [script.google.com](https://script.google.com/) 建立「新專案」，貼上 `Code.gs` 內容。
2. 左側「服務」點 `+` → 選擇 **Tasks API** → 點「新增」。
3. 右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」：
   - **執行身分**：我
   - **誰可以存取**：所有人
4. 完成授權並複製產生的 `/exec` 網址。

## 使用方式

開啟部署後的網頁，點擊右上角「API 設定」貼上 `/exec` 網址並儲存即可。
