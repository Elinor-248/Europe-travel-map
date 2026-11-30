# 漢堡出發旅遊地圖

一張以德國漢堡為起點的 3D 歐洲旅遊地圖：點一個國家，該國升起成立體板塊，地圖畫出從漢堡到那裡的路線和交通方式，右側面板顯示費用、景點與資料來源。

**網站：** https://elinor-248.github.io/Europe-travel-map/

分享某個目的地，可以在網址後面加 `#country=國家代碼`，例如捷克：
https://elinor-248.github.io/Europe-travel-map/#country=CZE

## 檔案

| 檔案 | 內容 |
| --- | --- |
| `index.html` | 整個網站（程式、樣式、行程資料、國界資料都在這一個檔案裡），直接用瀏覽器打開就能用 |
| `SPEC.md` | 規格書：功能、資料格式、視覺風格、決定紀錄 |
| `CLAUDE.md` | 給 AI 的開發說明：範圍、技術選型、檢核流程 |

## 原始碼

完整原始碼、測試、資料檢查程式在 [`source` 分支](https://github.com/Elinor-248/Europe-travel-map/tree/source)。`index.html` 是在 `source` 分支執行 `npm run build:single` 產生的，要修改請到 `source` 分支改完再重新產生。

## 使用的資料

- 國界：[Natural Earth](https://www.naturalearthdata.com/)（公有領域）
- 行程與票價：各段交通的來源連結列在網站面板的「資料來源與查價日期」
