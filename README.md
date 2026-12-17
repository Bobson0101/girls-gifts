# 禮包批次兌換系統｜整合官方兌換頁

This tool integrates Qookka’s official gift code redemption page using Cloudflare Workers, D1 and Playwright.

本工具整合 Qookka 官方禮包兌換頁。使用者可透過手機或電腦管理多個角色，只需輸入一次公開兌換碼，系統就會依登記順序逐一提交，並顯示每個角色的兌換結果。

## 使用方式

1. 取得角色本人同意後，登記遊戲內名稱和角色編號。
2. 核對全組名單，輸入公開兌換碼，按「全組兌換」。送出後即排隊，成功無法撤回。
3. 在「兌換紀錄」查看最近 20 組進度。頁面每 30 秒更新，也可按「立即更新」。

**網站免登入。** 任何取得網址的人都能查看、編輯、移除名單及發起全組兌換。請在可信任的群組內分享，勿輸入帳號密碼或個人專屬碼。角色名稱、編號及兌換碼會經 Cloudflare 傳送至 Qookka。此為玩家自建工具，請遵守遊戲活動規則。

## 執行流程

Cloudflare Workers 接收表單，D1 保存名單與佇列。排程每分鐘最多取出一筆，由 Browser Run 與 Playwright 操作官方兌換頁。

| 官方回覆或狀況 | 處理方式 |
| --- | --- |
| 成功、已領取、角色錯誤或條件不符 | 保存結果，繼續下一位 |
| 明確過期 | 略過同批剩餘角色 |
| 回覆不明或執行中斷 | 標記待核對，請查看遊戲信箱，避免重複送出 |

程式以每日累計執行時間 540 秒作為暫停門檻，台灣時間上午 8 點重算。此數值為程式估算，實際用量以 Cloudflare 為準。

## 本機測試

使用 Node.js 24 或 26，在專案根目錄執行以下指令。離線測試使用記憶體內的 SQLite 和模擬回覆，不會向官方送出兌換。

```sh
npm install
npm test
```

## Cloudflare 部署

1. 準備 D1 資料庫及 Browser Run，使用 Wrangler 登入自己的 Cloudflare 帳號。
2. 複製 `wrangler.example.jsonc` 為 `wrangler.jsonc`，填入實際的 `database_id`。核對 Worker 名稱及資料庫名稱，以免覆蓋其他服務。已有本機設定時可沿用原檔。
3. Windows 使用者先雙擊 `SETUP.cmd` 進行打包檢查，再雙擊 `DEPLOY.cmd` 發布。部署後先用一個已授權的角色確認結果。
4. 本機設定檔、產生的 `assets.js`、資料庫和依賴套件均不納入版本控制。

## 程式結構

| 檔案 | 用途 |
| --- | --- |
| index.html、style.css、script.js | 網頁介面與狀態更新 |
| index.js、core.js | Worker 入口、D1 操作與排程 |
| run.js | 官方表單操作與回覆辨識 |
| build.js、test.js | 前端打包與離線測試 |
