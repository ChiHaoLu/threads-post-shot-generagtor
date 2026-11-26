# Threads 貼文截圖產生器

貼上 Threads 貼文（或留言）的網址，產生一張像 Threads App 的貼文截圖（JPG），並附上可複製的資料來源連結：

```
資料來源 [threads @username](https://www.threads.com/@username/post/XXXXXXXXXXX)
```

為什麼不直接用 Threads 官方嵌入？貼文被刪除或下架後，嵌入就失效了。截圖存在你手上就不會消失。

## 功能

- 一般貼文：頭像、帳號、認證標章、內文、圖片／影片（取一幀並加上播放鍵）、互動數
- 留言網址：自動帶出原貼文，用串連線接到留言（可關閉「顯示原貼文」）
- 下載 JPG（3 倍解析度）或直接複製圖片到剪貼簿
- 時間顯示：相對時間（4d）、日期、日期＋時間、不顯示
- 樣式：灰底、白底、深色
- 資料來源格式可自訂，支援 `{user}`、`{url}`、`{date}`，設定存在瀏覽器
- 支援分享連結 `https://www.threads.com/share/XXXXXXXX`（會自動轉成原貼文網址）
- 支援 `?url=` 直接帶入，例如 `/?url=https://www.threads.com/@zuck/post/...`

## 運作方式

Threads 不允許瀏覽器跨網域讀取，所以有兩支很小的 API 代理：

- `GET /api/embed?url=…`：抓 Threads 官方 embed 頁面（`/@user/post/CODE/embed`）的 HTML，只接受 threads.com／threads.net 貼文網址或 `/share/` 分享連結（會先跟隨轉址找到原貼文）
- `GET /api/media?url=…`：轉送頭像、圖片、影片，只接受 `cdninstagram.com`／`fbcdn.net`

前端用 `DOMParser` 解析 embed HTML，自己畫出卡片，再用 [html-to-image](https://github.com/bubkoo/html-to-image) 輸出成 JPG。

> embed 頁面的時間是美西時間，程式會換算成你所在時區。

## 開發

```bash
npm install
npm run dev
```

打開 http://localhost:5173。

## 部署

`api/` 資料夾是 Vercel Functions，可直接匯入 Vercel 部署（Framework 選 Vite）。
自己架的話，`npm run build && npm run preview` 也會帶著同樣的 API。

## 限制

- 依賴 Threads embed 頁面的 HTML 結構，Threads 改版時可能需要更新 `src/parse.js`
- 私人帳號、已刪除的貼文抓不到（所以要趁還在的時候截）
- 引用貼文、連結預覽卡片目前不會顯示
