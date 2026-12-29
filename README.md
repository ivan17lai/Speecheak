# Speecheak

**在瀏覽器裡練習英文朗讀，找出值得再聽一次的單字。**

[線上自由練習](https://speecheak.yeee.app/#free) · [本機執行](#本機執行) · [加入自己的例句](#加入自己的例句) · [自行部署](#自行部署)

Speecheak 會比對英文原文和你的朗讀錄音。讀完一句，點選標色的單字，就能交替聽示範和自己的錄音，對照參考音標與模型辨識的發音。錄音與評分都在使用者的瀏覽器內完成，無需語音 API 金鑰或 GPU 伺服器。

## 可以怎麼用

1. **貼上自己的英文。** GitHub 和原始碼包不附例句或示範錄音。預設開啟自由練習，可以貼一句話，也可以貼整篇文章。想固定每週練習內容時，再[加入自己的例句](#加入自己的例句)。
2. **聽示範，再自己讀。** 畫面顯示「模型載入中…」時仍可看原文、聽示範。按鈕變成「開始錄音」後即可跟讀，也能匯入現有音檔。
3. **找出需要練習的地方。** 黃色建議回聽，紅色建議再練，灰色虛線表示疑似漏讀。展開「查看判定依據」可以逐音比較。
4. **查看結果。** 預設為**寬鬆模式，每句 80 分**。自由練習可複製本次結果。加入每週教材後，才會顯示週次選單、五句最高分和成績單。每句各自達標才算完成。

| 模式 | 適合的練習目標 |
| --- | --- |
| 寬鬆（預設） | 先把意思讀清楚。判定時會考慮連讀、弱讀和部分相近音。 |
| 標準 | 練習容易混淆的音，區分細微差異與明顯錯音。 |
| 嚴格 | 查看模型原始分數，逐一檢查換音、漏音與多出的音。 |

每次有效錄音都會計算三種模式的分數。寬鬆與標準是依單字相似度調整的練習分。模型可能受口音、背景噪音或斷句影響，請配合回放判斷。詳見[評分規則](web/src/feedback.js)。

## 本機執行

需要 **Python 3.10 以上**與支援 WebAssembly 的新版瀏覽器，建議使用 Chrome 或 Edge。取得原始碼後，在含有本 README 的專案根目錄執行以下指令。若系統使用 `python3`，請替換指令中的 `python`。

```sh
python scripts/fetch_model.py
python serve.py
```

第一行從 [OpenPronounce 官方模型庫](https://huggingface.co/OpenPronounce/wav2vec2-base-phones-en) 下載約 123 MB 的固定版本模型，並驗證檔案大小和 SHA-256。已經有正確檔案時只會驗證。兩支腳本都只使用 Python 標準函式庫。

第二行啟動 [本機網站](http://127.0.0.1:8861/)。Windows 使用者備妥模型後也可以雙擊 `Start.cmd`。按 `Ctrl+C` 停止服務。直接用瀏覽器開啟 `index.html` 無法載入評分引擎。

**快速驗證**　在[自由練習](http://127.0.0.1:8861/#free)貼上英文，等按鈕顯示「開始錄音」後朗讀並停止。出現分數後，點選任一單字測試示範和回放。沒有示範音檔時，請先在裝置安裝英文語音包。

## 加入自己的例句

只想臨時練習，直接貼上文字即可。若希望每次開啟都有相同的週次和進度，請在部署前依下列步驟建立教材。

1. 開啟 `web/data/lessons.json`。`python scripts/fetch_model.py` 會在檔案不存在時建立空白檔，重跑也不會覆蓋已填寫的教材。也可以自行建立此檔。
2. 第一次設定時，將下方格式貼入檔案。把 `topic` 改成自己的主題，**在五組空引號內各填一句英文**。使用 UTF-8 儲存，最後一項不要加逗號。
3. 重新整理[本機首頁](http://127.0.0.1:8861/)，點左上角的週次選單即可練習。也能用 [第 1 週第 1 句](http://127.0.0.1:8861/#week-1-1) 直接開啟。若網址以 `#free` 結尾，仍會進入自由練習。

```json
{
  "units": {
    "1": {
      "id": "week-01-v1",
      "topic": "自訂主題",
      "sentences": [
        "",
        "",
        "",
        "",
        ""
      ]
    }
  }
}
```

- **增加週次**　在 `units` 內複製整個 `"1": { ... }` 區塊，與上一週用逗號分隔。週次改成 `"2"`，`id` 改成 `"week-02-v1"`，再填入新主題與五句英文。週次使用正整數。換掉一整組教材時也要換新 `id`，避免沿用舊成績。
- **附上來源**　可在該週的 `topic` 下一行加上 `"link": "https://example.org/",`，替換成實際教材網址。省略就不會顯示「課程原文」。
- **檢查格式**　若有 Node.js 22.18 以上，備妥模型後可執行 `node --test` 檢查每週句數、重複 ID 和音檔。空白句或不完整的單元會讓網站回到自由練習。要清空所有週次，將內容改成 `{"units": {}}`。

### 選用自己的示範音檔

只有文字就能練習。若想指定朗讀聲音，請使用自己錄製或有權散布的 WAV 音檔。

| 示範類型 | 音檔位置 | 設定方式 |
| --- | --- | --- |
| 整句 | 建立 `web/data/quotes/`，第 1 週依序放入 `1-1.wav` 到 `1-5.wav` | 在該週的 `topic` 下一行加上 `"audio": true,`。每週獨立設定。 |
| 單字 | 建立 `web/data/words/`，檔名是小寫單字加上 `.wav` | 在最外層的 `"units"` 前面加上 `"recordedWords": ["word"],`，將 `word` 換成實際檔名，不含副檔名。 |

**教材與發布範圍**　Git 預設忽略 `lessons.json`、`quotes/` 和 `words/`。在另一台電腦或 CI 部署時，需自行放入教材。直接從有教材的目錄部署時，`web/` 內的教材及音檔會一起上傳，訪客可以下載。只想發布空白版時，請從乾淨的 Git 副本執行部署。

## 自行部署

### Cloudflare Workers 與 R2

這是[線上示範站](https://speecheak.yeee.app/#free)使用的架構。Workers Static Assets 提供網頁、字典和自行加入的教材。[Worker](worker.mjs) 只讀取 R2 中指定的模型，透過同一網域回傳給瀏覽器。儲存桶可以保持私人，但網站訪客能下載該模型。

先完成本機執行的模型下載，再準備已啟用 R2 的 Cloudflare 帳戶、Node.js 22.18 以上與 npm。下列命令使用 Wrangler 4。

**1. 建立自己的設定檔**

將 [wrangler.example.jsonc](wrangler.example.jsonc) 複製一份，在同一目錄命名為 `wrangler.jsonc`。若已有設定檔，請直接檢查原檔。確認 `name` 和 `bucket_name` 不會與帳戶中的既有服務重名。變更桶名時，同步更改下一步指令中的 `speecheak-models`，程式綁定名稱保持 `MODELS`。

**2. 登入並上傳模型**

```sh
npx wrangler@4 login
npx wrangler@4 r2 bucket create speecheak-models
npx wrangler@4 r2 object put speecheak-models/model-52103da71501.onnx --remote --file web/data/model_int8.onnx --content-type application/octet-stream
```

同一版本的模型只需上傳一次。請保留物件名稱 `model-52103da71501.onnx`，它必須與 [worker.mjs](worker.mjs) 一致。

**3. 檢查並發布**

```sh
node --test
npx wrangler@4 deploy --dry-run
npx wrangler@4 deploy
```

最後一行會發布網站。使用 Wrangler 回傳的 HTTPS 網址開啟，首次使用可依提示設定 `workers.dev` 子網域。如要改用自己的網域，請參考 [Cloudflare 自訂網域](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)。日後只改網頁時，重做第 3 步即可。

### 其他靜態主機

完成模型下載後，將 **`web/` 內的檔案**部署到支援 HTTPS 和大型單檔的主機，保留目錄結構。模型必須能從 `data/model_int8.onnx` 取得。請確認上傳工具沒有套用排除 ONNX 的 [Cloudflare 忽略規則](web/.assetsignore)。

主機需以 `application/wasm` 提供 `.wasm`，並以 JavaScript 類型提供 `.js` 和 `.mjs`。若要使用多執行緒，請將 [web/_headers](web/_headers) 的跨來源隔離設定套用到主頁與 Worker 腳本。無法啟用時，評分引擎會改用單執行緒。手機錄音請使用 HTTPS。

## 隱私與限制

- 錄音與逐詞結果只保留在目前頁面。換週、重新整理或關閉分頁前，請按「儲存錄音」下載要保留的音檔。
- 最高分、週次、模式與門檻保存在瀏覽器的 `localStorage`。不同裝置和網站來源各自保存，沒有跨裝置同步或自動繳交功能。
- 評分程式不會上傳錄音。線上示範站有 Cloudflare 網頁效能統計。自訂文字的示範朗讀使用瀏覽器提供的語音合成，是否連網取決於所選語音。
- 模型較大，建議使用 Wi-Fi。瀏覽器可能不保留快取，重新整理時仍可能再次下載。長錄音會分段處理，實際長度受裝置記憶體限制。

## 程式結構

| 檔案 | 用途 |
| --- | --- |
| [web/src/lessons.js](web/src/lessons.js) | 讀取並驗證可選的每週教材和音檔設定。 |
| [web/engine.js](web/engine.js) | 載入模型並在 Web Worker 執行推論。 |
| [web/src/](web/src/) | 錄音介面、逐詞判定、長音訊分段與成績保存。 |
| [tests/](tests/) | 備妥模型後在專案根目錄執行 `node --test`，無需安裝測試套件。 |

## 授權與致謝

程式採用 [GNU AGPL v3](LICENSE)。發音評分以 [OpenPronounce](https://github.com/OpenPronounce/OpenPronounce) 為基礎，透過 [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) 在瀏覽器執行。詳見[元件與素材來源](web/credits.txt)、[模型說明](web/licenses/model.md)及[第三方授權](web/licenses/)。

各站自行加入的教材與錄音不包含在本專案的開源授權內。公開分享前，請確認自己有權散布這些內容。

