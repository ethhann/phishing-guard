# MailShield — 社交工程郵件鑑識與連結查核台

> 結合 **郵件結構鑑識**（.eml 標頭 / DNS / RDAP / OpenPhish）與 **LLM 語意及字元偽裝審查**（Prompt Engineering）的純前端靜態資安分析工具。
> 支援 **BYOK（Bring Your Own Key）**，可直接部署至 **GitHub Pages**。

---

## 專案亮點（推甄面試重點）

| 技術面 | 說明 |
|--------|------|
| **雙模式輸入** | ① 上傳 `.eml` 原始檔：在瀏覽器本機解析 `From`、`Reply-To`、`Return-Path`、`SPF/DKIM/DMARC` 標頭，並偵測 HTML 顯示文字與實際 `<a href>` 不符的隱藏連結。 ② 純文字快速檢查：直接貼上可疑信件即可分析，報告會標註「缺少伺服器標頭驗證」。 |
| **多層次網址逐一查核** | 用 `tldts` 拆解主網域與子網域、串接 **RDAP** 查網域註冊天數、**Cloudflare DoH** 查 SPF/DMARC DNS 紀錄、比對 **OpenPhish** 釣魚黑名單，所有輸出連結皆做 **Defang 無害化**（`hxxps://...[.]...`）防止誤點。 |
| **LLM Prompt 工程** | 要求模型檢查視覺混淆（`g0v` 冒充 `gov`、`paypa1` 冒充 `paypal`），並以 `<untrusted_email>` 標示待分析內容，降低郵件指令影響模型的機會；模型結果仍可能有誤。 |
| **多模型支援與免費備援** | 預設使用 Particle-1，備援依序為 NVIDIA Nemotron 3 Ultra 550B A55B 與 OpenRouter 免費自動路由。免費模型可能限流或不可用；另支援手動選擇 OpenAI、Google Gemini 與自訂 OpenAI 相容端點。 |
| **混合風險評分** | LLM 判讀會和程式規則線索一起呈現；信件標頭中的 SPF/DMARC 結果、近期註冊網域、隱藏連結不一致與黑名單命中可提高風險分數。規則門檻尚未以大型資料集校準，結果供參考。 |
| **純前端靜態部署** | 不需自建後端，可部署到 GitHub Pages。郵件在瀏覽器解析，但內文會傳給使用者所選的 LLM；查詢網域資訊時會連線到外部查核服務。請勿輸入敏感郵件，並查看模型服務的資料政策。 |

---

## 技術棧

- **前端框架**：React 18 + Vite + TypeScript
- **樣式**：Tailwind CSS + Lucide React 圖示
- **郵件解析**：postal-mime（瀏覽器端 .eml 解析）
- **網域拆解**：tldts
- **DNS 查詢**：Cloudflare DNS-over-HTTPS（支援瀏覽器 CORS）
- **網域年齡**：RDAP 公開協議（免 API Key）
- **釣魚黑名單**：OpenPhish Community Feed（免 API Key）
- **LLM API**：OpenRouter / OpenAI / Google Gemini / 自訂端點

---

## 在自己電腦上跑起來（3 步驟）

### Step 1：安裝 Node.js

到 https://nodejs.org/ 下載並安裝 **LTS 版**（綠色按鈕那個）。

安裝完後打開 **命令提示字元（cmd）** 或 **PowerShell**，輸入以下指令確認安裝成功：

```bash
node -v
```

應該會顯示類似 `v20.x.x` 或 `v26.x.x` 的版本號。

### Step 2：安裝專案套件

用 `cd` 進入這個專案資料夾，然後執行安裝：

```bash
cd phishing-guard
npm install
```

> ⚠️ **Windows PowerShell 小提醒**：如果出現 `npm.ps1 cannot be loaded` 的錯誤，請改用 `npm.cmd install`（加 `.cmd`），或改用「命令提示字元（cmd）」而不是 PowerShell。

### Step 3：啟動網頁

```bash
npm run dev
```

終端機會顯示類似這樣的訊息：

```
VITE v6.x.x  ready in xxx ms

  ➜  Local:   http://localhost:5173/
```

用瀏覽器打開 **http://localhost:5173/** 就能看到 MailShield 鑑識分析台了！

---

## 設定 API Key（必要）

網頁打開後，點右上角的 **「API 金鑰設定」** 按鈕：

1. 選擇供應商（預設 **OpenRouter**，推薦用這個，有免費模型可用）
2. 在 API Key 欄位貼上你的金鑰
3. 按「儲存設定」

### 怎麼拿 OpenRouter 免費 API Key？

1. 到 https://openrouter.ai/ 用 Google 帳號登入
2. 點右上角頭像 → 到 https://openrouter.ai/keys
3. 按 **Create API Key**，複製 `sk-or-v1-...` 開頭的金鑰
4. 不用綁信用卡，直接用 `:free` 免費模型就能跑

> 💡 **開發小技巧**：如果不想每次開網頁都重新貼 Key，可以把 `.env.example` 複製一份改名為 `.env.local`，填入 `VITE_DEV_OPENROUTER_KEY=你的Key`。這個檔案已經被 `.gitignore` 排除，**不會被上傳到 GitHub**，僅在 `npm run dev` 開發模式時自動預填。

---

## 內建 5 組 Demo 測試樣本

網頁上方有 5 個一鍵載入的測試按鈕，不用自己找信就能立刻展示：

| # | 名稱 | 測試重點 |
|---|------|----------|
| 1 | g0v 冒充 gov 退稅釣魚 | 數字 `0` 替代字母 `o` 的字元偽裝 + 24 小時急迫話術 |
| 2 | 電商停權 + 子網域障眼法 | `shopee.tw.xxx.xyz` 假子網域 + LINE ID 誘導 |
| 3 | 假網銀 .eml（隱藏連結 + SPF 失敗） | 完整 `.eml` 鑑識：畫面顯示官網、href 指向惡意站、Reply-To 不一致 |
| 4 | Prompt Injection 示範 | 展示提示詞要求模型把信件內指令當成待分析資料 |
| 5 | 真 g0v.tw 零時政府通知（正常信） | 展示需結合網域與語境判讀；不是準確率驗證 |

---

## 部署到 GitHub Pages（讓別人也能用）

1. 在 GitHub 建一個新的 Repository（例如 `mailshield`）
2. 把整個專案資料夾推上去（⚠️ 確認 `.env.local` **沒有**被提交！）：
   ```bash
   git init
   git add .
   git commit -m "init: MailShield phishing forensics tool"
   git branch -M main
   git remote add origin https://github.com/你的帳號/mailshield.git
   git push -u origin main
   ```
3. 到 GitHub Repository 的 **Settings → Pages → Build and deployment → Source**，選擇 **GitHub Actions**
4. 專案已內建 `.github/workflows/deploy.yml`，推送後會**自動建置並發布**
5. 等 1～2 分鐘後，到 **Settings → Pages** 就能看到公開網址（格式為 `https://你的帳號.github.io/mailshield/`）
6. 訪客打開網頁後自己輸入 API Key 就能使用（金鑰只存在訪客自己的瀏覽器，你不會看到）

> ⚠️ 如果 GitHub Pages 的子路徑載入空白，請打開 `vite.config.ts`，把 `base: './'` 改成 `base: '/mailshield/'`（替換成你的 Repository 名稱），重新推送即可。

---

## 專案結構說明

```
phishing-guard/
├── .github/workflows/deploy.yml  ← GitHub Pages 自動部署
├── src/
│   ├── components/               ← React UI 元件（資安儀表板風格）
│   │   ├── TopBar.tsx            ← 頂部標題列 + API 設定入口
│   │   ├── DemoBar.tsx           ← 5 組 Demo 一鍵載入面板
│   │   ├── InputPanel.tsx        ← 雙模式切換（貼文字 / 上傳 .eml）+ 分析按鈕
│   │   ├── SettingsDrawer.tsx    ← API Key 與模型設定側面板（BYOK）
│   │   └── RiskReport.tsx        ← 完整可視化分析報告（風險儀表板、URL 查核表、JSON 檢視）
│   ├── lib/                      ← 核心鑑識邏輯（不依賴後端伺服器）
│   │   ├── emlParser.ts          ← .eml 標頭解析、HTML 隱藏連結偵測、Regex URL 擷取
│   │   ├── urlChecker.ts         ← RDAP 網域年齡、Cloudflare DoH DNS、OpenPhish、Defang
│   │   ├── llmClient.ts          ← OpenRouter 免費模型備援 + 多供應商 LLM 呼叫 + JSON 容錯
│   │   ├── prompts.ts            ← System Prompt（字元偽裝審查 + Prompt Injection 防護）
│   │   ├── analyzer.ts           ← 分析管線主控（Parse → LLM → Verify → Score）
│   │   ├── demos.ts              ← 5 封 Demo 測試信件內容
│   │   └── settings.ts           ← API 設定讀寫（sessionStorage / localStorage）
│   ├── types/analysis.ts         ← 完整 TypeScript 型別定義
│   ├── App.tsx                   ← 主應用程式（狀態管理與元件組裝）
│   ├── main.tsx                  ← React 入口
│   └── index.css                 ← Tailwind CSS 基礎樣式
├── .env.example                  ← 環境變數範本（告訴使用者可以設定什麼）
├── .env.local                    ← 你的本機開發用 Key（已被 .gitignore 排除）
├── .gitignore                    ← 排除 node_modules、dist、.env.local 等
├── index.html                    ← Vite 入口 HTML
├── package.json                  ← 套件清單與指令
├── tailwind.config.js            ← Tailwind 設定
├── vite.config.ts                ← Vite 建置設定
└── README.md                     ← 本說明文件
```

---

## 授權

本專案為學術推甄用途之 Side Project，使用的外部免費情資來源（OpenPhish Community Feed、RDAP）僅限非商業研究與測試使用。
