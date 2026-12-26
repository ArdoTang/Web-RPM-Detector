# Project: Web-RPM-Detector

## Project Structure
```text
Web-RPM-Detector/
├── .github/
│   └── workflows/
│       └── deploy.yml
├── docs/
│   ├── .gitkeep
│   └── calibration.md
├── public/
│   └── icons/
│       └── .gitkeep
├── src/
│   ├── audio/
│   │   ├── .gitkeep
│   │   ├── capture.ts
│   │   └── pcm-worklet.js
│   ├── config/
│   │   ├── .gitkeep
│   │   ├── defaults.ts
│   │   └── engine-presets.ts
│   ├── dsp/
│   │   ├── .gitkeep
│   │   ├── fft.ts
│   │   ├── spectrum.ts
│   │   └── window.ts
│   ├── rpm/
│   │   ├── .gitkeep
│   │   ├── estimator.ts
│   │   ├── harmonic-score.ts
│   │   └── tracker.ts
│   ├── ui/
│   │   ├── .gitkeep
│   │   ├── controls.ts
│   │   ├── rpm-display.ts
│   │   └── spectrum-canvas.ts
│   ├── workers/
│   │   ├── .gitkeep
│   │   ├── analysis.worker.ts
│   │   └── protocol.ts
│   └── main.ts
├── tests/
│   ├── dsp/
│   │   ├── .gitkeep
│   │   ├── fft.test.ts
│   │   └── spectrum.test.ts
│   ├── fixtures/
│   │   ├── .gitkeep
│   │   └── synth.ts
│   └── rpm/
│       ├── .gitkeep
│       ├── estimator.test.ts
│       └── tracker.test.ts
├── .gitignore
├── index.html
├── package.json
├── README.md
├── tsconfig.json
└── vite.config.ts
```

## File Contents

### `.github/workflows/deploy.yml`
```yaml
name: Deploy PWA to GitHub Pages

on:
  push:
    branches: ["main"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v6

      - name: Setup Node
        uses: actions/setup-node@v6
        with:
          node-version: "24"
          cache: "npm"

      - name: Install dependencies
        run: npm install

      - name: Run tests
        run: npm test

      - name: Build PWA
        run: npm run build

      - name: Setup Pages
        uses: actions/configure-pages@v5

      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: "./dist"

  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4

```

### `.gitignore`
```text
node_modules/
dist/
.vite/
coverage/
*.local
.DS_Store

```

### `README.md`
````markdown
# Web RPM Detector（機車轉速計 PWA）

透過手機或電腦麥克風收音，即時將引擎聲從時域轉換為頻譜，並利用諧波梳狀評分估算四行程引擎轉速（RPM）的**離線跨平台 PWA 工具**。

- **純前端、無後端伺服器**：首次在 HTTPS 網址開啟並安裝為 PWA 後，即可**完全斷網離線使用**（支援 Android、iOS、Windows、macOS）。
- **核心技術**：Vite + TypeScript + Web Audio API (`AudioWorklet`) + 自製 Radix-2 FFT (`Web Worker`) + Canvas 2D。

---

## 1. 快速開始與部署

### 本機開發與測試
```bash
npm install
npm run dev      # 啟動開發伺服器（http://localhost:5173）
npm test         # 執行合成訊號單元測試（Vitest）
npm run build    # 建置 PWA 靜態檔案至 dist/
```

### 部署與安裝為離線 App（無需架設後端）
麥克風（`getUserMedia`）受限於瀏覽器安全政策（Secure Context），**不可直接雙擊本機 `file://` 開啟**，必須透過 `https://` 或 `http://localhost` 載入：

1. **免費靜態託管（推薦）**：
   - 執行 `npm run build` 後，將 `dist/` 資料夾上傳至 **GitHub Pages**、**Cloudflare Pages** 或 **Netlify Drop**（全免費、自動提供 HTTPS）。
2. **安裝至手機 / 電腦（啟用完全離線模式）**：
   - **Android (Chrome)**：開啟部署網址 → 點擊右上角選單 `⋮` → 選擇「**安裝應用程式**」或「**加到主畫面**」。
   - **iOS (Safari)**：開啟部署網址 → 點擊底部分享按鈕 → 選擇「**加入主畫面**」。
   - **Windows / macOS (Chrome / Edge)**：開啟部署網址 → 點擊網址列右側的「**安裝圖示**」。
   - 安裝完成後，Service Worker 會自動快取所有程式與運算模組，**後續開啟飛航模式或處於無網路山區皆可正常離線使用**。

---

## 2. 系統架構與訊號管線

```text
麥克風 (getUserMedia, 關閉 AGC/降噪/回音消除)
  └─▶ AudioWorklet (pcm-worklet.js)
        └─ 擷取單聲道 PCM，依重疊率切割 Frame（預設 N=8192, Hop=2048）
              └─▶ Web Worker (analysis.worker.ts)
                    ├─ Hann Window + Radix-2 FFT → 線性振幅頻譜
                    ├─ 局部中位數白化 (Spectral Whitening) 抑制寬頻噪音
                    ├─ 諧波梳狀評分 (Harmonic Comb) + 八度倍頻/半頻排除
                    ├─ 次 Bin 拋物線內插精細化 (Sub-bin Refinement)
                    └─ 中位數濾波 + EMA + 加速度限制追蹤器 (RpmTracker)
                          └─▶ 主執行緒 UI
                                ├─ Canvas 2D 即時 dB 頻譜繪製
                                └─ 校正公式套用（顯示 RPM = 原始 × scale + offset）
```

### 專案目錄結構
```text
Web-RPM-Detector/
├── docs/
│   └── calibration.md        # 實車轉速表比對與校正步驟
├── public/
│   └── icons/                # PWA 圖示（icon-192.png, icon-512.png）
├── src/
│   ├── audio/                # 麥克風權限管理、AudioContext 與 AudioWorklet
│   ├── config/               # 引擎預設（2018 Versys 650 / 四行程單缸）與預設參數
│   ├── dsp/                  # Hann Window、Radix-2 FFT、dB 頻譜轉換
│   ├── rpm/                  # 諧波評分、倍頻抑制、次 Bin 修正與時間平滑追蹤
│   ├── ui/                   # Canvas 頻譜圖、RPM 儀表與 localStorage 控制項
│   ├── workers/              # 背景執行緒 DSP 與訊息協定
│   └── main.ts               # 應用程式生命週期、Wake Lock 與狀態協調
└── tests/                    # FFT 正確性與合成引擎訊號回歸測試
```

---

## 3. 演算法與參數說明

### 四行程點火頻率換算
令 \(f_{\text{fire}}\) 為點火／排氣脈衝基頻（Hz）、C 為汽缸數：
\[f_{\text{fire}} = \frac{\text{RPM} \times C}{120} \quad \Longleftrightarrow \quad \text{RPM} = \frac{120 \times f_{\text{fire}}}{C}\]

- **2018 Versys 650（預設）**：四行程雙缸（C = 2），\(f_{\text{fire}} = \text{RPM} / 60\)（例如 1,300 RPM 怠速對應約 21.7 Hz）。
- **四行程單缸**：C = 1，\(f_{\text{fire}} = \text{RPM} / 120\)。

### FFT 視窗選擇（以 48 kHz 取樣率為例）

| FFT 點數 `N` | 時間窗長 | 頻率解析度 `Δf` | 適用情境 |
| ---: | ---: | ---: | --- |
| **8,192**（預設） | 170.7 ms | 5.86 Hz/bin | 一般騎乘與油門反應測試，更新率約 23.4 Hz |
| **16,384** | 341.3 ms | 2.93 Hz/bin | 低轉速怠速（1,000–1,500 RPM）讀數跳動較大時使用 |

---

## 4. 實車校正指南

不同手機麥克風在 20–100 Hz 的低頻衰減與排氣管共振特性不同，建議初次使用時與車上轉速表進行比對（詳細步驟見 `docs/calibration.md`）：

1. 點擊「**進階：校正與 RPM 範圍**」（設定會自動儲存於瀏覽器本機）。
2. 先保持 `scale = 1.00`、`offset = 0`，於怠速與 3,000 / 5,000 RPM 穩態下觀察讀數：
   - **固定偏差**（各轉速皆差約固定數值）：調整 **RPM 補償 `offset`**（例：車錶 1,300 顯示 1,220，則設 `+80`）。
   - **比例偏差**（轉速越高誤差越大）：調整 **RPM 倍率 `scale`**（例：車錶 3,000 顯示 3,150，則設 `3000 / 3150 ≈ 0.95`）。
3. 目標精度為穩態下 **±100 RPM**。

---

## 5. 安全與使用注意事項

- **靜止診斷專用**：本工具僅供車輛靜止、中柱架起並於通風良好處進行診斷或調校。
- **遠離高溫與旋轉件**：收音時請將手機固定於安全位置，**切勿在騎乘中操作，或於引擎運轉時手持手機靠近風扇、鏈條與高溫排氣管**。
- **保持螢幕前景**：手機鎖屏或切換至背景時，作業系統會強制暫停麥克風收音；程式已內建 Screen Wake Lock 防止休眠，若裝置不支援請手動延長螢幕休眠時間。

````

### `docs/.gitkeep`
```text

```

### `docs/calibration.md`
```markdown
# RPM 校正說明

本工具預設輸出未校正的估算轉速：`顯示 RPM = 原始估算 × scale + offset`。

- `scale`（RPM 倍率，預設 `1.00`，範圍 0.50–1.50）：修正整體比例偏差（例如諧波估計系統性偏高／偏低）。
- `offset`（RPM 補償，預設 `0`，範圍 -1000–1000）：修正固定偏移（例如怠速基準差）。

## 建議步驟

1. 車輛以中柱架起、於通風處暖車，保持頁面在前景。
2. 先以 `scale = 1.00`、`offset = 0` 觀察數個穩態轉速（例如怠速、3000、5000、7000 RPM）的顯示值與車上轉速表差值。
3. 若各轉速誤差大致固定 → 優先調整 `offset`；若誤差隨轉速放大 → 調整 `scale`。
   - 例：車上 3000 RPM 顯示 3150 → `scale = 3000 / 3150 ≈ 0.95`。
   - 例：怠速車上 1300 顯示 1200，其餘轉速誤差小 → `offset = +100`。
4. 目標誤差 ±100 RPM；若低轉速跳動大，改用 16384 FFT 並確認 RPM 範圍涵蓋實際轉速。

## 已知限制

- 麥克風低頻衰減、風噪、排氣與機械噪音、CVT／風扇共振都會影響估算。
- 僅支援四行程引擎；預設為 2018 Versys 650 四行程雙缸（C=2，`f_fire = RPM × C / 120`）。
- 實際誤差仍需以實車轉速表比對驗證；本檔案僅說明操作方式，未包含實測數據。

```

### `index.html`
```html
<!doctype html>
<html lang="zh-Hant">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#070b14" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="RPM 轉速計" />
    <link rel="apple-touch-icon" href="icons/icon-192.png" />
    <title>Web RPM Detector — 機車轉速計</title>
    <style>
      :root {
        --bg: #070b14;
        --bg-card: #0f172a;
        --bg-canvas: #070b14;
        --border: #1e293b;
        --text: #f1f5f9;
        --text-muted: #94a3b8;
        --accent: #38bdf8;
        --accent-strong: #0ea5e9;
        --ok: #22c55e;
        --warn: #f59e0b;
        --danger: #ef4444;
        --grid: rgba(148, 163, 184, 0.16);
        --spec-top: rgba(56, 189, 248, 0.45);
        --spec-bottom: rgba(56, 189, 248, 0.03);
      }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; background: var(--bg); color: var(--text); }
      body {
        font-family: system-ui, -apple-system, 'Segoe UI', 'Noto Sans TC', sans-serif;
        min-height: 100dvh;
        -webkit-text-size-adjust: 100%;
        -webkit-tap-highlight-color: transparent;
      }
      #app {
        max-width: 560px;
        margin: 0 auto;
        padding: env(safe-area-inset-top, 0) 12px calc(16px + env(safe-area-inset-bottom, 0));
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .topbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 10px; }
      .topbar h1 { font-size: 16px; letter-spacing: 0.04em; margin: 0; font-weight: 700; }
      .pill {
        font-size: 12px; padding: 5px 10px; border-radius: 999px;
        border: 1px solid var(--border); background: var(--bg-card); color: var(--text-muted);
        white-space: nowrap; max-width: 65%; overflow: hidden; text-overflow: ellipsis;
      }
      .pill[data-state='recording'] { color: #bbf7d0; border-color: rgba(34,197,94,0.55); background: rgba(34,197,94,0.12); }
      .pill[data-state='error'] { color: #fecaca; border-color: rgba(239,68,68,0.55); background: rgba(239,68,68,0.12); }
      .banner {
        border-radius: 10px; padding: 10px 12px; font-size: 13px; line-height: 1.45;
        border: 1px solid var(--border); white-space: pre-line;
      }
      .banner.error { background: rgba(239,68,68,0.14); border-color: rgba(239,68,68,0.55); color: #fecaca; }
      .banner.warn { background: rgba(245,158,11,0.13); border-color: rgba(245,158,11,0.5); color: #fde68a; }
      .rpm-display {
        background: var(--bg-card); border: 1px solid var(--border); border-radius: 16px;
        padding: 14px 16px 12px; text-align: center;
      }
      .rpm-row { display: flex; align-items: baseline; justify-content: center; gap: 10px; line-height: 1; }
      .rpm-value {
        font-size: clamp(72px, 24vw, 148px); font-weight: 800; letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums; transition: color 0.15s, opacity 0.15s;
      }
      .rpm-unit { font-size: 20px; font-weight: 700; color: var(--text-muted); letter-spacing: 0.08em; }
      .rpm-display[data-state='idle'] .rpm-value,
      .rpm-display[data-state='listening'] .rpm-value,
      .rpm-display[data-state='no-lock'] .rpm-value { opacity: 0.35; }
      .rpm-value.low-confidence { opacity: 0.45; color: var(--warn); }
      .rpm-display[data-state='locked'] .rpm-value { color: var(--accent); }
      .rpm-meta { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 6px; flex-wrap: wrap; }
      .badge {
        font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 999px;
        border: 1px solid var(--border); color: var(--text-muted);
      }
      .badge[data-state='locked'] { color: #bbf7d0; border-color: rgba(34,197,94,0.6); background: rgba(34,197,94,0.14); }
      .badge[data-state='low-confidence'] { color: #fde68a; border-color: rgba(245,158,11,0.6); background: rgba(245,158,11,0.14); }
      .badge[data-state='no-lock'] { color: #fca5a5; border-color: rgba(239,68,68,0.45); }
      .conf { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-muted); }
      .conf-track { width: 84px; height: 8px; border-radius: 999px; background: #1e293b; overflow: hidden; }
      .conf-fill { height: 100%; width: 0%; background: var(--accent); border-radius: 999px; transition: width 0.12s linear; }
      .rpm-detail { margin-top: 8px; font-size: 12px; color: var(--text-muted); min-height: 16px; }
      .btn-primary {
        width: 100%; min-height: 62px; border-radius: 14px; border: none;
        background: var(--accent-strong); color: #04111c; font-size: 21px; font-weight: 800;
        letter-spacing: 0.03em; cursor: pointer; touch-action: manipulation;
      }
      .btn-primary:active { transform: scale(0.99); }
      .btn-primary:disabled { opacity: 0.55; }
      .btn-primary.running { background: var(--danger); color: #fff; }
      .spectrum-card {
        background: var(--bg-card); border: 1px solid var(--border); border-radius: 14px;
        padding: 8px 10px 6px;
      }
      .spectrum-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
      .spectrum-head > span:first-child { font-size: 13px; font-weight: 600; }
      .small { font-size: 11.5px; color: var(--text-muted); line-height: 1.45; }
      #spectrum { display: block; width: 100%; height: clamp(170px, 30vh, 250px); border-radius: 8px; }
      .controls {
        background: var(--bg-card); border: 1px solid var(--border); border-radius: 14px;
        padding: 12px; display: flex; flex-direction: column; gap: 10px;
      }
      .controls label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--text-muted); flex: 1 1 140px; }
      .controls select, .controls input {
        width: 100%; min-height: 44px; border-radius: 10px; border: 1px solid var(--border);
        background: #0b1324; color: var(--text); font-size: 15px; padding: 8px 10px;
      }
      .controls select:disabled { opacity: 0.55; }
      .row { display: flex; gap: 10px; flex-wrap: wrap; }
      .advanced summary { cursor: pointer; font-size: 13px; color: var(--accent); padding: 6px 0; min-height: 32px; }
      .advanced[open] summary { margin-bottom: 8px; }
      .advanced .row { margin-bottom: 8px; }
      .safety { text-align: center; padding: 2px 6px 8px; }
    </style>
  </head>
  <body>
    <div id="app">
      <header class="topbar">
        <h1>Web RPM Detector</h1>
        <span id="mic-state" class="pill" data-state="idle">麥克風：未啟動</span>
      </header>
      <div id="banner-error" class="banner error" hidden role="alert"></div>
      <div id="banner-warn" class="banner warn" hidden role="status"></div>

      <section id="rpm-display" class="rpm-display" data-state="idle" aria-live="polite">
        <div class="rpm-row">
          <span data-role="rpm-value" class="rpm-value">—</span>
          <span class="rpm-unit">RPM</span>
        </div>
        <div class="rpm-meta">
          <span data-role="rpm-state" class="badge" data-state="idle">待機</span>
          <div class="conf">
            <div class="conf-track"><div data-role="confidence-fill" class="conf-fill"></div></div>
            <span data-role="confidence-label">信心 0%</span>
          </div>
        </div>
        <div data-role="rpm-detail" class="rpm-detail"></div>
      </section>

      <button id="btn-start" class="btn-primary" type="button" aria-pressed="false">開始收音</button>

      <section class="spectrum-card">
        <div class="spectrum-head">
          <span>即時頻譜（Hann · dB）</span>
          <span id="resolution-info" class="small"></span>
        </div>
        <canvas id="spectrum" aria-label="即時頻譜"></canvas>
      </section>

      <section class="controls">
        <label>引擎預設 <select id="preset-select"></select></label>
        <div class="row">
          <label>FFT 大小 <select id="fft-select"></select></label>
          <label>顯示頻率範圍 <select id="freq-select"></select></label>
        </div>
        <div id="running-note" class="small"></div>
        <details class="advanced">
          <summary>進階：校正與 RPM 範圍</summary>
          <div class="row">
            <label>RPM 補償 offset <input id="rpm-offset" type="number" inputmode="numeric" step="10" value="0" /></label>
            <label>RPM 倍率 scale <input id="rpm-scale" type="number" inputmode="decimal" step="0.01" value="1.00" /></label>
          </div>
          <div class="row">
            <label>RPM 下限 <input id="rpm-min" type="number" inputmode="numeric" step="50" value="800" /></label>
            <label>RPM 上限 <input id="rpm-max" type="number" inputmode="numeric" step="100" value="12000" /></label>
          </div>
          <p class="small">
            校正公式：顯示 RPM = 原始估算 × scale + offset（預設 1.00 / 0）。
            以車上轉速表為參考微調；目標誤差 ±100 RPM。
          </p>
        </details>
      </section>

      <footer class="small safety">
        僅供車輛靜止時診斷：請在通風處架車，遠離風扇、傳動與高溫排氣管，切勿在騎乘中或引擎運轉時手持手機靠近引擎。
        使用時請保持本頁面在前景。
      </footer>
    </div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>

```

### `package.json`
```json
{
  "name": "web-rpm-detector",
  "version": "0.2.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "test": "vitest run"
  },
  "devDependencies": {
    "typescript": "^5.8.3",
    "vite": "^6.4.1",
    "vite-plugin-pwa": "^0.21.1",
    "vitest": "^3.2.7"
  }
}

```

### `public/icons/.gitkeep`
```text

```

### `src/audio/.gitkeep`
```text

```

### `src/audio/capture.ts`
```typescript
import workletSource from './pcm-worklet.js?raw';

export type CaptureErrorCode =
  | 'insecure-context'
  | 'unsupported'
  | 'permission-denied'
  | 'no-microphone'
  | 'mic-busy'
  | 'context-suspended'
  | 'worklet-failed'
  | 'unknown';

export class CaptureError extends Error {
  readonly code: CaptureErrorCode;
  constructor(code: CaptureErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'CaptureError';
    this.code = code;
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

export interface CaptureStartOptions {
  fftSize: number;
  hopSize: number;
}

export interface CaptureCallbacks {
  onFrame: (pcm: Float32Array) => void;
  /** Called when the mic stream ends unexpectedly (device removed / permission revoked). */
  onEnded?: () => void;
}

const WORKLET_NAME = 'pcm-capture-processor';

function mapGetUserMediaError(err: unknown): CaptureError {
  const e = err as { name?: string; message?: string } | undefined;
  const name = e?.name ?? '';
  const message = e?.message || String(err);
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return new CaptureError(
        'permission-denied',
        '麥克風權限被拒絕。請在瀏覽器網址列的網站設定中允許麥克風後再試。',
        err,
      );
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return new CaptureError('no-microphone', '找不到可用的麥克風輸入裝置。', err);
    case 'NotReadableError':
    case 'TrackStartError':
      return new CaptureError('mic-busy', '麥克風目前被其他應用程式占用或無法讀取。', err);
    default:
      return new CaptureError('unknown', `無法啟動麥克風：${message}`, err);
  }
}

export class MicCapture {
  private callbacks: CaptureCallbacks;
  private audioContext: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private sink: GainNode | null = null;
  private workletBlobUrl: string | null = null;
  private fftSize: number;
  private hopSize: number;
  private active = false;
  private starting = false;

  constructor(callbacks: CaptureCallbacks) {
    this.callbacks = callbacks;
    this.fftSize = 8192;
    this.hopSize = 2048;
  }

  get running(): boolean {
    return this.active;
  }

  get sampleRate(): number {
    return this.audioContext?.sampleRate ?? 0;
  }

  async start(options: CaptureStartOptions): Promise<number> {
    if (this.active || this.starting) {
      return this.sampleRate;
    }
    this.starting = true;
    this.fftSize = options.fftSize;
    this.hopSize = options.hopSize;

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      this.starting = false;
      throw new CaptureError(
        'insecure-context',
        '麥克風需要安全連線（HTTPS 或 localhost）。請改用 https:// 開啟本頁面。',
      );
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.starting = false;
      throw new CaptureError('unsupported', '此瀏覽器不支援麥克風收音（getUserMedia）。');
    }
    const AudioCtor: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) {
      this.starting = false;
      throw new CaptureError('unsupported', '此瀏覽器不支援 Web Audio API。');
    }

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 1 },
    };

    try {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false,
        });
      } catch (err) {
        // Some devices reject strict constraints with OverconstrainedError; retry with plain audio.
        if ((err as { name?: string })?.name === 'OverconstrainedError') {
          this.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        } else {
          throw err;
        }
      }

      this.audioContext = new AudioCtor({ latencyHint: 'interactive' });
      if (this.audioContext.state === 'suspended') {
        try {
          await this.audioContext.resume();
        } catch {
          throw new CaptureError('context-suspended', 'AudioContext 無法恢復（請再點一次開始）。');
        }
      }

      if (!this.audioContext.audioWorklet) {
        throw new CaptureError('worklet-failed', '此瀏覽器不支援 AudioWorklet。');
      }

      this.workletBlobUrl = URL.createObjectURL(
        new Blob([workletSource], { type: 'application/javascript' }),
      );
      try {
        await this.audioContext.audioWorklet.addModule(this.workletBlobUrl);
      } catch (err) {
        throw new CaptureError('worklet-failed', 'AudioWorklet 模組載入失敗。', err);
      }

      this.source = this.audioContext.createMediaStreamSource(this.stream);
      this.workletNode = new AudioWorkletNode(this.audioContext, WORKLET_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: 'explicit',
        processorOptions: { fftSize: this.fftSize, hopSize: this.hopSize },
      });
      this.sink = this.audioContext.createGain();
      this.sink.gain.value = 0; // silent sink keeps the worklet node pulled without feedback

      const sr = this.audioContext.sampleRate;
      this.workletNode.port.onmessage = (ev: MessageEvent) => {
        const data = ev.data as { type?: string; pcm?: Float32Array } | undefined;
        if (data && data.type === 'frame' && data.pcm instanceof Float32Array) {
          this.callbacks.onFrame(data.pcm);
        }
      };

      this.source.connect(this.workletNode);
      this.workletNode.connect(this.sink);
      this.sink.connect(this.audioContext.destination);

      const stream = this.stream;
      stream.getAudioTracks().forEach((track) => {
        track.onended = () => {
          if (this.active && this.callbacks.onEnded) this.callbacks.onEnded();
        };
      });
      this.audioContext.onstatechange = () => {
        if (this.active && this.audioContext && this.audioContext.state === 'suspended') {
          void this.audioContext.resume().catch(() => undefined);
        }
      };

      this.active = true;
      this.starting = false;
      return sr;
    } catch (err) {
      this.starting = false;
      this.cleanup();
      if (err instanceof CaptureError) throw err;
      throw mapGetUserMediaError(err);
    }
  }

  /** Change worklet framing while running. */
  setFftSize(fftSize: number, hopSize: number): void {
    this.fftSize = fftSize;
    this.hopSize = hopSize;
    this.workletNode?.port.postMessage({ type: 'config', fftSize, hopSize });
  }

  async resumeContext(): Promise<void> {
    if (this.audioContext && this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }
  }

  stop(): void {
    this.active = false;
    this.cleanup();
  }

  private cleanup(): void {
    try {
      this.workletNode?.port.close();
    } catch {
      /* ignore */
    }
    try {
      this.workletNode?.disconnect();
      this.source?.disconnect();
      this.sink?.disconnect();
    } catch {
      /* ignore */
    }
    this.workletNode = null;
    this.source = null;
    this.sink = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.stream = null;
    }
    if (this.audioContext) {
      this.audioContext.onstatechange = null;
      void this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }
    if (this.workletBlobUrl) {
      URL.revokeObjectURL(this.workletBlobUrl);
      this.workletBlobUrl = null;
    }
  }
}

```

### `src/audio/pcm-worklet.js`
```javascript
// AudioWorkletProcessor: captures mono PCM and emits overlapping frames (N, hop N/4).
// Pure ES JavaScript (no TypeScript annotations) — loaded via `?raw` + Blob URL.

class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.frameSize = opts.fftSize || 8192;
    this.hopSize = opts.hopSize || Math.floor(this.frameSize / 4);
    this.buffer = new Float32Array(this.frameSize);
    this.writeIndex = 0;
    this.port.onmessage = (event) => {
      const data = event.data;
      if (data && data.type === 'config') {
        if (typeof data.fftSize === 'number' && data.fftSize > 0) {
          this.frameSize = data.fftSize;
          this.hopSize = data.hopSize || Math.floor(this.frameSize / 4);
          this.buffer = new Float32Array(this.frameSize);
          this.writeIndex = 0;
        }
      }
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel || channel.length === 0) return true;

    const frameSize = this.frameSize;
    const hopSize = this.hopSize;
    const buf = this.buffer;
    let w = this.writeIndex;

    for (let i = 0; i < channel.length; i++) {
      buf[w++] = channel[i];
      if (w >= frameSize) {
        const frame = new Float32Array(buf);
        this.port.postMessage({ type: 'frame', pcm: frame }, [frame.buffer]);
        buf.copyWithin(0, hopSize);
        buf.fill(0, frameSize - hopSize);
        w = frameSize - hopSize;
      }
    }
    this.writeIndex = w;
    return true;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);

```

### `src/config/.gitkeep`
```text

```

### `src/config/defaults.ts`
```typescript
export type FftSize = 8192 | 16384;
export type DisplayMaxHz = 500 | 1000;

export const FFT_SIZE_OPTIONS: readonly FftSize[] = [8192, 16384] as const;
export const DISPLAY_MAX_HZ_OPTIONS: readonly DisplayMaxHz[] = [500, 1000] as const;

export interface EstimatorConfig {
  readonly maxHarmonics: number;
  readonly maxHarmonicHz: number;
  readonly coarseStepHz: number;
  readonly snrThreshold: number;
  readonly minHarmonicHits: number;
  readonly silenceRmsThreshold: number;
  readonly localFloorHalfWidthHz: number;
}

export interface TrackerConfig {
  readonly medianWindow: number;
  readonly emaAlpha: number;
  readonly maxAccelRpmPerSec: number;
  readonly minFrameConfidence: number;
  readonly lockDisplayThreshold: number;
  readonly lockFrames: number;
  readonly unlockFrames: number;
  readonly outlierDeltaRatio: number;
  readonly outlierMinDeltaRpm: number;
  readonly outlierConfirmFrames: number;
}

export const DEFAULTS = {
  presetId: 'versys-650',
  fftSize: 8192 as FftSize,
  overlapDivisor: 4, // hop = N / 4 => 75% overlap
  displayMaxHz: 500 as DisplayMaxHz,
  rpmOffset: 0,
  rpmScale: 1.0,
  spectrumMinDb: -95,
  spectrumMaxDb: -5,
  spectrumDisplaySmoothing: 0.35,
  estimator: {
    maxHarmonics: 12,
    maxHarmonicHz: 1100,
    coarseStepHz: 0.5,
    snrThreshold: 2.2,
    minHarmonicHits: 2,
    silenceRmsThreshold: 1e-4,
    localFloorHalfWidthHz: 18,
  } satisfies EstimatorConfig,
  tracker: {
    medianWindow: 5,
    emaAlpha: 0.35,
    maxAccelRpmPerSec: 6500,
    minFrameConfidence: 0.25,
    lockDisplayThreshold: 0.32,
    lockFrames: 2,
    unlockFrames: 5,
    outlierDeltaRatio: 0.28,
    outlierMinDeltaRpm: 350,
    outlierConfirmFrames: 3,
  } satisfies TrackerConfig,
} as const;

```

### `src/config/engine-presets.ts`
```typescript
export interface EnginePreset {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly strokes: 4;
  readonly cylinders: number;
  readonly rpmMin: number;
  readonly rpmMax: number;
  readonly idleRpm: number;
}

export const ENGINE_PRESETS: readonly EnginePreset[] = [
  {
    id: 'versys-650',
    name: '2018 Versys 650（四行程雙缸）',
    description: '4-stroke twin-cylinder (C=2), 180°/360° firing',
    strokes: 4,
    cylinders: 2,
    rpmMin: 800,
    rpmMax: 12000,
    idleRpm: 1300,
  },
  {
    id: 'four-stroke-single',
    name: '四行程單缸（4-Stroke Single）',
    description: '4-stroke single-cylinder (C=1)',
    strokes: 4,
    cylinders: 1,
    rpmMin: 800,
    rpmMax: 12000,
    idleRpm: 1400,
  },
] as const;

export const DEFAULT_ENGINE_PRESET: EnginePreset = ENGINE_PRESETS[0];

export function getEnginePresetById(id: string): EnginePreset {
  return ENGINE_PRESETS.find((p) => p.id === id) ?? DEFAULT_ENGINE_PRESET;
}

/**
 * Four-stroke firing frequency:
 * f_fire = RPM * C / 120
 */
export function rpmToFireFrequency(rpm: number, cylinders: number): number {
  return (rpm * cylinders) / 120;
}

/**
 * Inverse four-stroke firing frequency:
 * RPM = 120 * f_fire / C
 */
export function fireFrequencyToRpm(freqHz: number, cylinders: number): number {
  return (120 * freqHz) / cylinders;
}

```

### `src/dsp/.gitkeep`
```text

```

### `src/dsp/fft.ts`
```typescript
/**
 * Custom iterative radix-2 Cooley-Tukey FFT.
 * Operates in-place on separate real/imag Float32Array buffers.
 */

export interface ComplexBuffer {
  real: Float32Array;
  imag: Float32Array;
}

function assertPowerOfTwo(n: number): void {
  if (n <= 0 || (n & (n - 1)) !== 0) {
    throw new Error(`FFT size must be a power of two, got ${n}`);
  }
}

/**
 * In-place radix-2 FFT. Length of real and imag must be equal and power of two.
 * Forward transform uses e^{-i 2π k n / N}.
 */
export function fftInPlace(real: Float32Array, imag: Float32Array): void {
  const n = real.length;
  if (imag.length !== n) throw new Error('real and imag buffers must have equal length');
  assertPowerOfTwo(n);
  if (n === 1) return;

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
  }

  // Butterflies
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = real[i + j];
        const uIm = imag[i + j];
        const vRe = real[i + j + half] * wRe - imag[i + j + half] * wIm;
        const vIm = real[i + j + half] * wIm + imag[i + j + half] * wRe;
        real[i + j] = uRe + vRe;
        imag[i + j] = uIm + vIm;
        real[i + j + half] = uRe - vRe;
        imag[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextWRe;
      }
    }
  }
}

/**
 * Convenience function: returns linear magnitude spectrum (bins 0..N/2 inclusive).
 * Input is real time-domain samples; applies zero-padding if not power-of-two length.
 * Does NOT apply a window; caller applies window beforehand.
 */
export function magnitudeSpectrum(samples: Float32Array): Float32Array {
  const n = samples.length;
  const real = new Float32Array(n);
  real.set(samples);
  const imag = new Float32Array(n);
  fftInPlace(real, imag);
  const bins = (n >> 1) + 1;
  const mag = new Float32Array(bins);
  for (let k = 0; k < bins; k++) {
    mag[k] = Math.hypot(real[k], imag[k]);
  }
  return mag;
}

```

### `src/dsp/spectrum.ts`
```typescript
import { fftInPlace } from './fft';

export const EPSILON = 1e-12;

/**
 * Compute one-sided linear magnitude spectrum from real samples using a supplied window.
 * Amplitude is calibrated: a pure sine of amplitude A at an exact bin yields peak ≈ A.
 * coherentGain = mean(window) (≈0.5 for Hann). Pass 1 for rectangular.
 */
export function computeMagnitudeSpectrum(
  samples: Float32Array,
  window: Float32Array | null,
  coherentGain = 1,
): Float32Array {
  const n = samples.length;
  const real = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    real[i] = window ? samples[i] * window[i] : samples[i];
  }
  const imag = new Float32Array(n);
  fftInPlace(real, imag);

  const bins = (n >> 1) + 1;
  const scale = 2 / (n * Math.max(coherentGain, EPSILON));
  const mag = new Float32Array(bins);
  for (let k = 0; k < bins; k++) {
    const m = Math.hypot(real[k], imag[k]);
    mag[k] = k === 0 || k === bins - 1 ? m * (scale / 2) : m * scale;
  }
  return mag;
}

/** Convert linear magnitude to dB: 20*log10(m + eps). */
export function magnitudeToDb(mag: Float32Array, out?: Float32Array): Float32Array {
  const target = out && out.length === mag.length ? out : new Float32Array(mag.length);
  for (let i = 0; i < mag.length; i++) {
    target[i] = 20 * Math.log10(mag[i] + EPSILON);
  }
  return target;
}

/** Root-mean-square of a PCM frame. */
export function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

/** Frequency axis in Hz for bins 0..N/2. */
export function frequencyAxis(n: number, sampleRate: number): Float32Array {
  const bins = (n >> 1) + 1;
  const axis = new Float32Array(bins);
  const df = sampleRate / n;
  for (let k = 0; k < bins; k++) axis[k] = k * df;
  return axis;
}

```

### `src/dsp/window.ts`
```typescript
/**
 * Hann window: w[n] = 0.5 * (1 - cos(2π n / (N - 1)))
 * Returns a new Float32Array of length N.
 */
export function hannWindow(n: number): Float32Array {
  const w = new Float32Array(n);
  if (n <= 1) {
    if (n === 1) w[0] = 1;
    return w;
  }
  const denom = n - 1;
  for (let i = 0; i < n; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / denom));
  }
  return w;
}

/**
 * Coherent gain of Hann window = mean(w) ≈ 0.5. Used to normalize amplitude.
 */
export function windowCoherentGain(window: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < window.length; i++) sum += window[i];
  return window.length > 0 ? sum / window.length : 1;
}

/** Apply window in-place or into out buffer. */
export function applyWindow(
  input: Float32Array,
  window: Float32Array,
  out?: Float32Array,
): Float32Array {
  const len = Math.min(input.length, window.length);
  const target = out && out.length >= len ? out : new Float32Array(len);
  for (let i = 0; i < len; i++) {
    target[i] = input[i] * window[i];
  }
  return target;
}

```

### `src/main.ts`
```typescript
// 將原本的第一行：
// import AnalysisWorker from './workers/analysis.worker?worker&inline';
// 改為標準 Worker 匯入（由 Vite 打包為獨立檔案並交給 PWA Service Worker 離線快取）：
import AnalysisWorker from './workers/analysis.worker?worker';
import { MicCapture, CaptureError } from './audio/capture';
import { DEFAULTS, type FftSize } from './config/defaults';
import { SpectrumCanvas } from './ui/spectrum-canvas';
import { RpmDisplay } from './ui/rpm-display';
import { Controls } from './ui/controls';
import type {
  MainToWorkerMessage,
  WorkerConfig,
  WorkerOutMessage,
  WorkerResultMessage,
} from './workers/protocol';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

const ui = {
  errorBanner: el<HTMLDivElement>('banner-error'),
  warnBanner: el<HTMLDivElement>('banner-warn'),
  micPill: el<HTMLSpanElement>('mic-state'),
  resolutionInfo: el<HTMLSpanElement>('resolution-info'),
  rpmRoot: el<HTMLElement>('rpm-display'),
  canvas: el<HTMLCanvasElement>('spectrum'),
  startBtn: el<HTMLButtonElement>('btn-start'),
};

function showError(message: string): void {
  ui.errorBanner.textContent = message;
  ui.errorBanner.hidden = false;
}
function clearError(): void {
  ui.errorBanner.hidden = true;
  ui.errorBanner.textContent = '';
}
let persistentWarn = '';
function showWarn(message: string): void {
  ui.warnBanner.textContent = message;
  ui.warnBanner.hidden = false;
}
function clearWarn(): void {
  if (persistentWarn) {
    ui.warnBanner.textContent = persistentWarn;
    ui.warnBanner.hidden = false;
  } else {
    ui.warnBanner.hidden = true;
    ui.warnBanner.textContent = '';
  }
}
function setMicPill(state: 'idle' | 'recording' | 'error', text: string): void {
  ui.micPill.dataset.state = state;
  ui.micPill.textContent = text;
}

let sampleRate = 48000;
let busy = false;
let capture: MicCapture | null = null;
let wakeLock: WakeLockSentinel | null = null;
let pendingFrames = 0;
let lastResult: WorkerResultMessage | null = null;
let lastErrorText = '';

const MAX_PENDING_FRAMES = 6;

const worker: Worker = new AnalysisWorker();
const canvas = new SpectrumCanvas(ui.canvas);
const rpmDisplay = new RpmDisplay(ui.rpmRoot);

function queueError(message: string): void {
  if (message === lastErrorText) return;
  lastErrorText = message;
  showError(`分析 Worker 錯誤：${message}`);
}

worker.onmessage = (ev: MessageEvent<WorkerOutMessage>) => {
  const msg = ev.data;
  if (msg.type === 'error') {
    pendingFrames = Math.max(0, pendingFrames - 1);
    queueError(msg.message);
    return;
  }
  pendingFrames = Math.max(0, pendingFrames - 1);
  if (msg.type === 'result') handleResult(msg);
};

worker.onerror = (ev) => {
  pendingFrames = 0;
  queueError(ev.message || '未知 Worker 錯誤');
};

function currentWorkerConfig(): WorkerConfig {
  return {
    fftSize: controls.state.fftSize,
    sampleRate,
    cylinders: controls.state.cylinders,
    rpmMin: controls.state.rpmMin,
    rpmMax: controls.state.rpmMax,
  };
}

function postConfig(resetTracker: boolean): void {
  const message: MainToWorkerMessage = {
    type: 'config',
    config: currentWorkerConfig(),
    resetTracker,
  };
  worker.postMessage(message);
}

function calibratedRpm(rawRpm: number, locked: boolean): number {
  if (!locked || !Number.isFinite(rawRpm) || rawRpm <= 0) return 0;
  return rawRpm * controls.state.rpmScale + controls.state.rpmOffset;
}

function updateReadout(): void {
  if (!lastResult) {
    rpmDisplay.update({ rpm: 0, locked: false, confidence: 0 });
    return;
  }
  const { tracked, estimate } = lastResult;
  const calibrated = calibratedRpm(tracked.rpm, tracked.locked);
  rpmDisplay.update({ rpm: calibrated, locked: tracked.locked, confidence: tracked.confidence });
  const candidate = estimate.candidates[0];
  const parts = [
    `原始 ${tracked.locked ? tracked.rpm.toFixed(0) : '—'} RPM`,
    `校正後 ${tracked.locked ? calibrated.toFixed(0) : '—'} RPM`,
    `f_fire ${estimate.freqHz > 0 ? estimate.freqHz.toFixed(1) : '—'} Hz`,
    `耗時 ${lastResult.computeMs.toFixed(1)} ms`,
  ];
  if (candidate) parts.push(`命中諧波 ${candidate.hits}/${candidate.harmonicsConsidered}`);
  rpmDisplay.setStatus(parts.join(' · '));
}

function updateResolutionInfo(): void {
  canvas.setConfig({ sampleRate, fftSize: controls.state.fftSize });
  ui.resolutionInfo.textContent = canvas.resolutionLabel;
}

function handleResult(msg: WorkerResultMessage): void {
  lastResult = msg;
  canvas.pushLinearMagnitude(msg.mag, msg.df);
  updateReadout();
  if (msg.fftSize !== controls.state.fftSize || msg.sampleRate !== sampleRate) return;
  updateResolutionInfo();
}

function describeCaptureError(err: unknown): string {
  if (err instanceof CaptureError) {
    switch (err.code) {
      case 'insecure-context':
      case 'unsupported':
      case 'permission-denied':
      case 'no-microphone':
      case 'mic-busy':
      case 'context-suspended':
      case 'worklet-failed':
        return err.message;
      default:
        return err.message;
    }
  }
  if (err instanceof Error) return `啟動失敗：${err.message}`;
  return `啟動失敗：${String(err)}`;
}

function onFrame(pcm: Float32Array): void {
  if (!capture?.running) return;
  if (pendingFrames >= MAX_PENDING_FRAMES) return; // drop frame under backpressure
  pendingFrames++;
  const message: MainToWorkerMessage = {
    type: 'frame',
    pcm,
    timestampMs: performance.now(),
  };
  worker.postMessage(message, [pcm.buffer]);
}

async function requestWakeLock(): Promise<void> {
  if (!capture?.running) return;
  const wl = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock;
  if (!wl || typeof wl.request !== 'function') {
    persistentWarn = '此瀏覽器不支援 Screen Wake Lock，請手動關閉自動鎖屏並保持頁面在前景。';
    showWarn(persistentWarn);
    return;
  }
  if (document.visibilityState !== 'visible') return;
  try {
    if (wakeLock) return;
    wakeLock = await wl.request('screen');
    wakeLock.addEventListener('release', () => {
      wakeLock = null;
    });
  } catch {
    persistentWarn = '無法啟用螢幕常亮（Wake Lock）；請手動避免螢幕休眠，並保持頁面在前景。';
    showWarn(persistentWarn);
  }
}

async function releaseWakeLock(): Promise<void> {
  if (wakeLock) {
    try {
      await wakeLock.release();
    } catch {
      /* ignore */
    }
    wakeLock = null;
  }
}

function stopCapture(message?: string): void {
  const cap = capture;
  capture = null;
  if (cap) cap.stop();
  pendingFrames = 0;
  lastResult = null;
  void releaseWakeLock();
  controls.setBusy(false);
  controls.setRunning(false);
  setMicPill('idle', '麥克風：未啟動');
  rpmDisplay.update({ rpm: 0, locked: false, confidence: 0 });
  rpmDisplay.setStatus('');
  canvas.clear();
  if (message) showError(message);
}

async function startCapture(): Promise<void> {
  if (busy) return;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    showError('麥克風需要安全連線（HTTPS 或 localhost）且瀏覽器需支援 getUserMedia。請改用 https:// 開啟。');
    return;
  }
  busy = true;
  clearError();
  controls.setBusy(true, '啟動中…');
  setMicPill('idle', '麥克風：等待授權…');

  const cap = new MicCapture({
    onFrame,
    onEnded: () => {
      if (capture === cap) stopCapture('麥克風串流已中斷（裝置移除或權限被收回）。');
    },
  });
  capture = cap;
  try {
    const fftSize = controls.state.fftSize;
    const actualRate = await cap.start({
      fftSize,
      hopSize: Math.floor(fftSize / DEFAULTS.overlapDivisor),
    });
    sampleRate = actualRate;
    lastResult = null;
    pendingFrames = 0;
    worker.postMessage({ type: 'reset' } satisfies MainToWorkerMessage);
    postConfig(true);
    canvas.setConfig({ sampleRate, fftSize });
    canvas.clear();
    updateResolutionInfo();
    rpmDisplay.setStatus(`取樣率 ${(actualRate / 1000).toFixed(1)} kHz · 等待音訊…`);

    persistentWarn = '';
    clearWarn();
    setMicPill('recording', `麥克風：收音中 · ${(actualRate / 1000).toFixed(1)} kHz`);
    busy = false;
    controls.setBusy(false);
    controls.setRunning(true);
    void requestWakeLock();
  } catch (err) {
    busy = false;
    if (capture === cap) capture = null;
    cap.stop();
    controls.setBusy(false);
    controls.setRunning(false);
    setMicPill('error', '麥克風：無法啟動');
    rpmDisplay.update({ rpm: 0, locked: false, confidence: 0 });
    showError(describeCaptureError(err));
  }
}

function toggleStartStop(): void {
  if (busy) return;
  if (capture?.running) {
    stopCapture();
    clearError();
  } else {
    void startCapture();
  }
}

const controls = new Controls(
  {
    fftSize: DEFAULTS.fftSize,
    displayMaxHz: DEFAULTS.displayMaxHz,
    offset: DEFAULTS.rpmOffset,
    scale: DEFAULTS.rpmScale,
  },
  {
    onStartStop: toggleStartStop,
    onFftSizeChange(size: FftSize) {
      clearError();
      if (capture?.running) {
        capture.setFftSize(size, Math.floor(size / DEFAULTS.overlapDivisor));
        sampleRate = capture.sampleRate;
        canvas.setConfig({ fftSize: size, sampleRate });
        canvas.clear();
        lastResult = null;
        postConfig(true);
        rpmDisplay.update({ rpm: 0, locked: false, confidence: 0 });
        updateResolutionInfo();
      } else {
        canvas.setConfig({ fftSize: size });
        updateResolutionInfo();
      }
    },
    onDisplayMaxHzChange(hz) {
      canvas.setConfig({ maxHz: hz });
    },
    onEngineChange(preset, rpmMin, rpmMax) {
      controls.state.cylinders = preset.cylinders;
      controls.state.rpmMin = rpmMin;
      controls.state.rpmMax = rpmMax;
      controls.state.presetId = preset.id;
      lastResult = null;
      rpmDisplay.update({ rpm: 0, locked: false, confidence: 0 });
      postConfig(true);
    },
    onCalibrationChange(_offset, _scale) {
      updateReadout();
    },
    onRpmRangeChange(min, max) {
      controls.state.rpmMin = min;
      controls.state.rpmMax = max;
      postConfig(true);
    },
  },
);

canvas.setConfig({
  sampleRate,
  fftSize: controls.state.fftSize,
  maxHz: controls.state.displayMaxHz,
  minDb: DEFAULTS.spectrumMinDb,
  maxDb: DEFAULTS.spectrumMaxDb,
  smoothing: DEFAULTS.spectrumDisplaySmoothing,
});
canvas.start();
postConfig(true);
updateResolutionInfo();
rpmDisplay.update({ rpm: 0, locked: false, confidence: 0 });
rpmDisplay.setStatus('按「開始收音」並允許麥克風權限');

// Insecure-context / unsupported browser check on load.
if (!window.isSecureContext) {
  const isLocalFile = window.location.protocol === 'file:' || window.location.protocol === 'content:';
  showError(
    isLocalFile
      ? '瀏覽器安全政策禁止從本機檔案（file://）啟用麥克風。\n請透過 HTTPS 網址開啟並安裝為 PWA 離線應用程式，或使用本機 HTTP Server（localhost）開啟。'
      : '目前不是安全連線（HTTPS）。手機麥克風僅能在 HTTPS 或 localhost 下使用。',
  );
  ui.startBtn.disabled = true;
} else if (!navigator.mediaDevices?.getUserMedia) {
  showError('此瀏覽器不支援麥克風收音（getUserMedia）。請使用最新版 Chrome、Edge 或 Safari。');
  ui.startBtn.disabled = true;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    showWarn('頁面已切到背景：手機瀏覽器會暫停麥克風收音與估算。請回到本頁面並保持前景。');
    if (capture?.running) {
      void releaseWakeLock();
    }
  } else {
    clearWarn();
    if (capture?.running) {
      void capture.resumeContext().catch(() => undefined);
      void requestWakeLock();
    }
  }
});

window.addEventListener('pagehide', () => {
  if (capture) stopCapture();
});
window.addEventListener('beforeunload', () => {
  if (capture) stopCapture();
});

```

### `src/rpm/.gitkeep`
```text

```

### `src/rpm/estimator.ts`
```typescript
import { DEFAULTS, type EstimatorConfig } from '../config/defaults';
import { fireFrequencyToRpm, rpmToFireFrequency } from '../config/engine-presets';
import { magnitudeAt, harmonicWeight, whitenSpectrum } from './harmonic-score';

export interface EstimatorParams {
  fftSize: number;
  sampleRate: number;
  cylinders: number;
  rpmMin: number;
  rpmMax: number;
  config: EstimatorConfig;
}

export interface SpectrumInput {
  /** Unsmoothed linear magnitude spectrum (bins 0..N/2). */
  mag: Float32Array;
  /** Frame RMS of raw PCM; used for silence detection. */
  rms: number;
  /** Hz per bin = sampleRate / N. */
  df: number;
}

export interface CandidateScore {
  freqHz: number;
  rpm: number;
  /** Comb score on whitened spectrum (harmonic snr-weighted sum). */
  score: number;
  /** Fraction/weighted count of harmonics exceeding SNR threshold. */
  hits: number;
  /** Number of harmonics considered within range. */
  harmonicsConsidered: number;
  /** Mean SNR of hit harmonics. */
  meanSnr: number;
}

export interface EstimateResult {
  /** Estimated fire frequency in Hz (sub-bin refined). 0 when none. */
  freqHz: number;
  /** Estimated RPM before user offset/scale calibration. 0 when none. */
  rpm: number;
  /** Confidence 0..1. */
  confidence: number;
  /** True if confident enough to consider a valid estimate. */
  valid: boolean;
  candidates: CandidateScore[];
  reason: 'ok' | 'silence' | 'no-candidate';
}

interface ScoreEval {
  freqHz: number;
  score: number;
  hits: number;
  considered: number;
  meanSnr: number;
  oddHits: number;
  evenHits: number;
}

function scoreFrequency(
  f0: number,
  white: Float32Array,
  df: number,
  params: EstimatorParams,
): ScoreEval {
  const { config } = params;
  let score = 0;
  let hits = 0;
  let considered = 0;
  let snrSum = 0;
  let oddHits = 0;
  let evenHits = 0;
  for (let k = 1; k <= config.maxHarmonics; k++) {
    const f = k * f0;
    if (f > config.maxHarmonicHz || f >= params.sampleRate / 2 - df) break;
    considered++;
    const s = magnitudeAt(white, df, f);
    // Map SNR ratio into a bounded contribution: values below threshold contribute softly.
    const w = harmonicWeight(k);
    const contrib = Math.max(0, Math.min(s - 1, 12)) * w;
    score += contrib;
    if (s >= config.snrThreshold) {
      hits++;
      snrSum += s;
      if (k % 2 === 1) oddHits++;
      else evenHits++;
    }
  }
  const meanSnr = hits > 0 ? snrSum / hits : 0;
  // Normalize by expected harmonic count so longer combs don't dominate trivially.
  const norm = Math.max(1, Math.min(considered, 8));
  const harmonicScore = score / norm;
  return { freqHz: f0, score: harmonicScore, hits, considered, meanSnr, oddHits, evenHits };
}

/**
 * Octave discrimination: compare f0, 2*f0 and f0/2 using harmonic coverage.
 * True fundamental has energy on odd AND even harmonics; 2*f0 misses odd harmonics of f0;
 * f0/2 has gaps at 0.5x, 1.5x... So penalize candidates whose odd/even coverage is lopsided
 * or whose energy is mostly a subset of a stronger lower-frequency comb.
 */
function adjustForOctaves(
  evalResult: ScoreEval,
  f0: number,
  white: Float32Array,
  df: number,
  params: EstimatorParams,
  minF0: number,
  maxF0: number,
): number {
  let score = evalResult.score;
  // Penalize candidates whose energy is dominated by even harmonics only (likely 2*f0 of real f0).
  if (evalResult.hits >= 1) {
    const oddRatio = evalResult.oddHits / Math.max(1, evalResult.oddHits + evalResult.evenHits);
    if (evalResult.oddHits === 0 && evalResult.evenHits >= 1) {
      // No fundamental/odd energy at all: strongly penalize (it's probably an octave up).
      score *= 0.35;
    } else if (oddRatio < 0.34 && evalResult.evenHits > evalResult.oddHits) {
      score *= 0.7;
    }
  }
  // If f0/2 is in range and has strong coverage of the 0.5x, 1.5x positions (which are odd harmonics of f0/2),
  // prefer the lower fundamental.
  const half = f0 / 2;
  if (half >= minF0) {
    const reach = Math.min(evalResult.considered * 2, params.config.maxHarmonics);
    let oddHalfSnr = 0;
    let oddHalfHits = 0;
    let checked = 0;
    for (let m = 1; m <= reach; m += 2) {
      const f = m * half;
      if (f > params.config.maxHarmonicHz || f >= params.sampleRate / 2 - df) break;
      checked++;
      const s = magnitudeAt(white, df, f);
      if (s >= params.config.snrThreshold) {
        oddHalfHits++;
        oddHalfSnr += Math.min(s - 1, 12);
      }
    }
    if (checked >= 2 && oddHalfHits >= 2 && oddHalfSnr / checked > 0.5) {
      // Subharmonic has solid odd-harmonic support: penalize upper octave.
      score *= 0.55;
    }
  }
  // Compare against 2*f0 if in range: if 2*f0 has clearly richer odd/even coverage (more hits),
  // penalize f0 a bit (f0 may be a subharmonic artifact).
  const dbl = f0 * 2;
  if (dbl <= maxF0) {
    const e2 = scoreFrequency(dbl, white, df, params);
    if (e2.hits > evalResult.hits + 1 && e2.score > evalResult.score * 1.15) {
      score *= 0.6;
    }
  }
  return score;
}

function refineSubBin(
  f0: number,
  white: Float32Array,
  df: number,
  params: EstimatorParams,
): number {
  // Weighted centroid refinement across a small set of strong harmonics using their
  // 3-bin local centroids mapped back to fundamental frequency.
  let num = 0;
  let den = 0;
  for (let k = 1; k <= params.config.maxHarmonics; k++) {
    const fk = k * f0;
    if (fk > params.config.maxHarmonicHz || fk >= params.sampleRate / 2 - df) break;
    const s = magnitudeAt(white, df, fk);
    if (s < params.config.snrThreshold) continue;
    // Search local peak near expected position within ±1 bin; parabolic interpolation.
    const center = Math.round(fk / df);
    let bestBin = center;
    let bestVal = -1;
    for (let b = Math.max(1, center - 1); b <= Math.min(white.length - 2, center + 1); b++) {
      if (white[b] > bestVal) {
        bestVal = white[b];
        bestBin = b;
      }
    }
    const y0 = Math.log(white[bestBin - 1] + 1e-9);
    const y1 = Math.log(white[bestBin] + 1e-9);
    const y2 = Math.log(white[bestBin + 1] + 1e-9);
    const denom = y0 - 2 * y1 + y2;
    let offset = 0;
    if (Math.abs(denom) > 1e-9) {
      offset = (0.5 * (y0 - y2)) / denom;
      if (offset > 0.5) offset = 0.5;
      if (offset < -0.5) offset = -0.5;
    }
    const fPeak = (bestBin + offset) * df;
    const w = Math.min(s - 1, 10) * harmonicWeight(k);
    num += (fPeak / k) * w;
    den += w;
  }
  if (den <= 0) return f0;
  const refined = num / den;
  // Limit correction to ±0.75 bin around coarse candidate.
  const maxDelta = 0.75 * df;
  if (Math.abs(refined - f0) > maxDelta) {
    return f0 + Math.sign(refined - f0) * maxDelta;
  }
  return refined;
}

export function estimateRpm(
  input: SpectrumInput,
  params: EstimatorParams,
): EstimateResult {
  const { mag, rms, df } = input;
  const cfg = params.config;
  if (rms < cfg.silenceRmsThreshold) {
    return { freqHz: 0, rpm: 0, confidence: 0, valid: false, candidates: [], reason: 'silence' };
  }

  const minF0 = rpmToFireFrequency(params.rpmMin, params.cylinders);
  const maxF0 = rpmToFireFrequency(params.rpmMax, params.cylinders);
  const white = whitenSpectrum(mag, df, cfg.localFloorHalfWidthHz);

  // Coarse grid search: include linear grid plus a log grid for low frequencies where
  // df is a large fraction of f0 (e.g., twin idle f0 ~ 20 Hz, df ~ 5.86 Hz).
  const gridSet = new Set<number>();
  for (let f = minF0; f <= maxF0 + 1e-9; f += cfg.coarseStepHz) {
    gridSet.add(Number(f.toFixed(3)));
  }
  const logSteps = 180;
  for (let i = 0; i <= logSteps; i++) {
    const f = minF0 * Math.pow(maxF0 / minF0, i / logSteps);
    gridSet.add(Number(f.toFixed(3)));
  }
  // Also test half-bin-spaced positions near likely low fundamental region to improve low-RPM.
  for (let k = 1; k <= 40; k++) {
    const f = k * df * 0.25;
    if (f >= minF0 && f <= maxF0) gridSet.add(Number(f.toFixed(3)));
  }
  const grid = Array.from(gridSet).sort((a, b) => a - b);

  const evaluated: Array<ScoreEval & { adjusted: number }> = [];
  for (const f0 of grid) {
    if (f0 < minF0 || f0 > maxF0) continue;
    const e = scoreFrequency(f0, white, df, params);
    const adjusted = adjustForOctaves(e, f0, white, df, params, minF0, maxF0);
    evaluated.push({ ...e, adjusted });
  }
  evaluated.sort((a, b) => b.adjusted - a.adjusted);

  if (evaluated.length === 0) {
    return { freqHz: 0, rpm: 0, confidence: 0, valid: false, candidates: [], reason: 'no-candidate' };
  }

  // Deduplicate close peaks (within 0.5 bin or 3% frequency) to avoid neighboring grid points dominating.
  const picked: Array<ScoreEval & { adjusted: number }> = [];
  for (const e of evaluated) {
    if (picked.length >= 5) break;
    if (e.hits < cfg.minHarmonicHits) continue;
    const tooClose = picked.some(
      (p) => Math.abs(p.freqHz - e.freqHz) < Math.max(df * 0.5, e.freqHz * 0.04),
    );
    if (!tooClose) picked.push(e);
  }
  if (picked.length === 0) {
    // Fallback: allow single-hit if score still meaningfully high (helps high RPM where comb spans fewer bins)
    const top = evaluated[0];
    if (top && top.hits >= 1 && top.meanSnr >= cfg.snrThreshold * 1.5) {
      picked.push(top);
    } else {
      return { freqHz: 0, rpm: 0, confidence: 0, valid: false, candidates: [], reason: 'no-candidate' };
    }
  }

  const best = picked[0];
  const refinedF0 = refineSubBin(best.freqHz, white, df, params);
  const refinedEval = scoreFrequency(refinedF0, white, df, params);
  const finalScore = adjustForOctaves(refinedEval, refinedF0, white, df, params, minF0, maxF0);
  const finalEval = finalScore > 0 ? { ...refinedEval, score: finalScore } : refinedEval;

  // Confidence components:
  // 1) harmonic SNR of hit harmonics (saturating)
  const snrPart = Math.min(1, Math.max(0, (finalEval.meanSnr - 1) / 6));
  // 2) harmonic hit coverage
  const coverage = Math.min(1, finalEval.hits / Math.max(3, Math.min(finalEval.considered, 6)));
  // 3) comb score strength
  const scorePart = Math.min(1, finalEval.score / 4);
  // 4) separation from runner-up
  const second = picked[1];
  const sep = second && second.adjusted > 0 ? Math.min(1, (best.adjusted - second.adjusted) / Math.max(0.001, best.adjusted)) : 1;
  // Penalize if hit count below minHarmonicHits
  const hitPenalty = finalEval.hits < cfg.minHarmonicHits ? 0.5 : 1;
  const confidence = Math.max(
    0,
    Math.min(1, (0.4 * snrPart + 0.3 * coverage + 0.2 * scorePart + 0.1 * sep) * hitPenalty),
  );

  // Valid if confidence above lock threshold and hits enough
  const valid = confidence >= 0.25 && finalEval.hits >= 1;

  const candidates: CandidateScore[] = picked.map((e) => ({
    freqHz: e.freqHz,
    rpm: fireFrequencyToRpm(e.freqHz, params.cylinders),
    score: e.adjusted,
    hits: e.hits,
    harmonicsConsidered: e.considered,
    meanSnr: e.meanSnr,
  }));

  return {
    freqHz: refinedF0,
    rpm: fireFrequencyToRpm(refinedF0, params.cylinders),
    confidence,
    valid,
    candidates,
    reason: 'ok',
  };
}

export function defaultEstimatorParams(partial: Partial<EstimatorParams> & {
  fftSize: number;
  sampleRate: number;
  cylinders: number;
}): EstimatorParams {
  return {
    rpmMin: 800,
    rpmMax: 12000,
    config: DEFAULTS.estimator,
    ...partial,
  };
}

```

### `src/rpm/harmonic-score.ts`
```typescript
/**
 * Harmonic comb scoring helpers.
 * All frequencies in Hz; magnitudes from linear spectrum; bin width df = sampleRate / N.
 */

export interface SpectrumView {
  mag: Float32Array;
  df: number; // Hz per bin
  sampleRate: number;
}

/**
 * Interpolated magnitude at arbitrary frequency (linear interpolation between bins).
 */
export function magnitudeAt(mag: Float32Array, df: number, freqHz: number): number {
  if (freqHz <= 0) return mag[0] ?? 0;
  const pos = freqHz / df;
  const i0 = Math.floor(pos);
  if (i0 >= mag.length - 1) return mag[mag.length - 1] ?? 0;
  const frac = pos - i0;
  return mag[i0] * (1 - frac) + mag[i0 + 1] * frac;
}

/**
 * Build a whitened spectrum: each bin divided by its local median floor (computed over
 * a symmetric window of ±halfWidthHz). Small epsilon prevents division blowup.
 * Returned values are SNR-like ratios around 1 for noise.
 */
export function whitenSpectrum(
  mag: Float32Array,
  df: number,
  halfWidthHz: number,
): Float32Array {
  const n = mag.length;
  const out = new Float32Array(n);
  const halfBins = Math.max(2, Math.round(halfWidthHz / df));
  const scratch: number[] = [];
  for (let k = 0; k < n; k++) {
    const lo = Math.max(1, k - halfBins);
    const hi = Math.min(n - 1, k + halfBins);
    scratch.length = 0;
    for (let j = lo; j <= hi; j++) scratch.push(mag[j]);
    scratch.sort((a, b) => a - b);
    const med = scratch[scratch.length >> 1] ?? 0;
    out[k] = mag[k] / (med + 1e-9);
  }
  return out;
}

/** Weight for harmonic number k (1-based). Slight boost for lower harmonics. */
export function harmonicWeight(k: number): number {
  return 1 / (1 + 0.08 * (k - 1));
}

```

### `src/rpm/tracker.ts`
```typescript
import { DEFAULTS, type TrackerConfig } from '../config/defaults';

export interface TrackerInput {
  /** Uncalibrated RPM estimate for this frame; 0 if none. */
  rpm: number;
  /** Frame confidence 0..1. */
  confidence: number;
  valid: boolean;
  /** Timestamp in ms (performance.now() or synthetic in tests). */
  timestampMs: number;
}

export interface TrackerOutput {
  /** Tracked (smoothed) RPM; 0 when unlocked or no estimate. */
  rpm: number;
  /** Whether tracker currently holds lock. */
  locked: boolean;
  /** Confidence used for display (damped while unlocked / low confidence). */
  confidence: number;
}

interface Snapshot {
  rpm: number;
  confidence: number;
  valid: boolean;
  timestampMs: number;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export class RpmTracker {
  private readonly cfg: TrackerConfig;
  private readonly history: number[] = [];
  private readonly snapshots: Snapshot[] = [];
  private emaRpm = 0;
  private locked = false;
  private lockCount = 0;
  private unlockCount = 0;
  private outlierCount = 0;
  private outlierCandidateRpm = 0;
  private lastConfidence = 0;
  private lastTimestampMs = 0;

  constructor(config: TrackerConfig = DEFAULTS.tracker) {
    this.cfg = config;
  }

  reset(): void {
    this.history.length = 0;
    this.snapshots.length = 0;
    this.emaRpm = 0;
    this.locked = false;
    this.lockCount = 0;
    this.unlockCount = 0;
    this.outlierCount = 0;
    this.outlierCandidateRpm = 0;
    this.lastConfidence = 0;
    this.lastTimestampMs = 0;
  }

  /** Median of recent accepted raw RPM estimates (useful for debugging/tests). */
  get recentMedian(): number {
    return this.history.length > 0 ? median(this.history) : 0;
  }

  get isLocked(): boolean {
    return this.locked;
  }

  update(input: TrackerInput): TrackerOutput {
    const cfg = this.cfg;
    const dtMs = this.lastTimestampMs > 0 ? Math.max(1, input.timestampMs - this.lastTimestampMs) : 100;
    const dtSec = Math.min(0.5, dtMs / 1000);
    this.lastTimestampMs = input.timestampMs;

    const usable =
      input.valid &&
      input.confidence >= cfg.minFrameConfidence &&
      Number.isFinite(input.rpm) &&
      input.rpm > 0;

    if (!usable) {
      this.unlockCount++;
      this.outlierCount = 0;
      this.lastConfidence = input.confidence;
      if (this.locked && this.unlockCount >= cfg.unlockFrames) {
        this.locked = false;
        this.history.length = 0;
        this.emaRpm = 0;
        this.lockCount = 0;
      }
      return {
        rpm: this.locked ? this.emaRpm : 0,
        locked: this.locked,
        confidence: this.locked ? this.lastConfidence * 0.8 : Math.min(0.2, input.confidence * 0.5),
      };
    }

    this.unlockCount = 0;

    // Outlier rejection when locked: large jump in single frame.
    if (this.locked && this.emaRpm > 0) {
      const maxDelta = Math.max(
        cfg.outlierMinDeltaRpm,
        this.emaRpm * cfg.outlierDeltaRatio,
        cfg.maxAccelRpmPerSec * Math.max(dtSec, 0.05),
      );
      if (Math.abs(input.rpm - this.emaRpm) > maxDelta) {
        this.outlierCount++;
        // Track repeated consistent outliers: a genuine gear/throttle jump may persist.
        const consistent =
          this.outlierCount > 1 &&
          Math.abs(input.rpm - this.outlierCandidateRpm) <= Math.max(200, input.rpm * 0.1);
        if (!consistent) {
          this.outlierCandidateRpm = input.rpm;
          this.outlierCount = 1;
        }
        this.lastConfidence = input.confidence;
        if (this.outlierCount >= cfg.outlierConfirmFrames && consistent) {
          // Accept the new level: reset history and re-lock to candidate.
          this.history.length = 0;
          this.history.push(input.rpm);
          this.emaRpm = input.rpm;
          this.outlierCount = 0;
          this.lockCount = cfg.lockFrames;
          return { rpm: this.emaRpm, locked: true, confidence: input.confidence };
        }
        return {
          rpm: this.emaRpm,
          locked: true,
          confidence: this.lastConfidence * 0.85,
        };
      }
      this.outlierCount = 0;
    }

    // Push into median history.
    this.history.push(input.rpm);
    if (this.history.length > cfg.medianWindow) this.history.shift();
    const med = median(this.history);

    // Acceleration limiting: during acceleration allow faster response by limiting EMA jump.
    if (!this.locked) {
      this.emaRpm = med;
      this.lockCount++;
      this.lastConfidence = input.confidence;
      if (this.lockCount >= cfg.lockFrames && input.confidence >= cfg.lockDisplayThreshold) {
        this.locked = true;
      }
      return {
        rpm: this.locked ? this.emaRpm : 0,
        locked: this.locked,
        confidence: this.locked ? this.lastConfidence : Math.min(0.2, input.confidence * 0.5),
      };
    }

    const alpha = cfg.emaAlpha;
    let next = this.emaRpm + alpha * (med - this.emaRpm);
    const maxStep = cfg.maxAccelRpmPerSec * Math.max(dtSec, 0.02);
    if (next - this.emaRpm > maxStep) next = this.emaRpm + maxStep;
    if (this.emaRpm - next > maxStep) next = this.emaRpm - maxStep;
    this.emaRpm = next;
    // Smooth confidence a little and keep a floor while locked.
    this.lastConfidence = Math.max(this.locked ? 0.3 : 0, this.lastConfidence * 0.6 + input.confidence * 0.4);

    return { rpm: this.emaRpm, locked: true, confidence: this.lastConfidence };
  }
}

```

### `src/ui/.gitkeep`
```text

```

### `src/ui/controls.ts`
```typescript
import { DISPLAY_MAX_HZ_OPTIONS, FFT_SIZE_OPTIONS, type DisplayMaxHz, type FftSize } from '../config/defaults';
import { ENGINE_PRESETS, type EnginePreset } from '../config/engine-presets';

export interface ControlState {
  presetId: string;
  fftSize: FftSize;
  displayMaxHz: DisplayMaxHz;
  rpmOffset: number;
  rpmScale: number;
  rpmMin: number;
  rpmMax: number;
  cylinders: number;
}

export interface ControlCallbacks {
  onStartStop: () => void;
  onFftSizeChange: (size: FftSize) => void;
  onDisplayMaxHzChange: (hz: DisplayMaxHz) => void;
  onEngineChange: (preset: EnginePreset, rpmMin: number, rpmMax: number) => void;
  onCalibrationChange: (offset: number, scale: number) => void;
  onRpmRangeChange: (min: number, max: number) => void;
}

const STORAGE_KEY = 'web-rpm-detector:settings:v1';

function req<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function loadSavedState(): Partial<ControlState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<ControlState>) : {};
  } catch {
    return {};
  }
}

function saveState(state: ControlState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore storage quota / private mode errors */
  }
}

export class Controls {
  readonly state: ControlState;
  private readonly cb: ControlCallbacks;
  private readonly startBtn: HTMLButtonElement;
  private readonly presetSel: HTMLSelectElement;
  private readonly fftSel: HTMLSelectElement;
  private readonly freqSel: HTMLSelectElement;
  private readonly offsetInput: HTMLInputElement;
  private readonly scaleInput: HTMLInputElement;
  private readonly rpmMinInput: HTMLInputElement;
  private readonly rpmMaxInput: HTMLInputElement;
  private readonly runningNote: HTMLElement;
  private running = false;
  private lockedControls = false;

  constructor(
    initial: { fftSize: FftSize; displayMaxHz: DisplayMaxHz; offset: number; scale: number },
    cb: ControlCallbacks,
  ) {
    this.cb = cb;
    const saved = loadSavedState();
    const preset0 = ENGINE_PRESETS.find((p) => p.id === saved.presetId) ?? ENGINE_PRESETS[0];

    this.state = {
      presetId: preset0.id,
      cylinders: preset0.cylinders,
      fftSize: saved.fftSize === 16384 ? 16384 : initial.fftSize,
      displayMaxHz: saved.displayMaxHz === 1000 ? 1000 : initial.displayMaxHz,
      rpmOffset: typeof saved.rpmOffset === 'number' ? clamp(saved.rpmOffset, -1000, 1000) : initial.offset,
      rpmScale: typeof saved.rpmScale === 'number' ? clamp(saved.rpmScale, 0.5, 1.5) : initial.scale,
      rpmMin: typeof saved.rpmMin === 'number' ? clamp(saved.rpmMin, 300, 6000) : preset0.rpmMin,
      rpmMax: typeof saved.rpmMax === 'number' ? clamp(saved.rpmMax, 1000, 20000) : preset0.rpmMax,
    };

    this.startBtn = req<HTMLButtonElement>('btn-start');
    this.presetSel = req<HTMLSelectElement>('preset-select');
    this.fftSel = req<HTMLSelectElement>('fft-select');
    this.freqSel = req<HTMLSelectElement>('freq-select');
    this.offsetInput = req<HTMLInputElement>('rpm-offset');
    this.scaleInput = req<HTMLInputElement>('rpm-scale');
    this.rpmMinInput = req<HTMLInputElement>('rpm-min');
    this.rpmMaxInput = req<HTMLInputElement>('rpm-max');
    this.runningNote = req<HTMLElement>('running-note');

    for (const p of ENGINE_PRESETS) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      this.presetSel.appendChild(opt);
    }
    this.presetSel.value = this.state.presetId;

    this.fftSel.innerHTML = '';
    for (const n of FFT_SIZE_OPTIONS) {
      const opt = document.createElement('option');
      opt.value = String(n);
      opt.textContent = `${n}（Δf 依實際取樣率）`;
      this.fftSel.appendChild(opt);
    }
    this.fftSel.value = String(this.state.fftSize);

    this.freqSel.innerHTML = '';
    for (const hz of DISPLAY_MAX_HZ_OPTIONS) {
      const opt = document.createElement('option');
      opt.value = String(hz);
      opt.textContent = `0 – ${hz} Hz`;
      this.freqSel.appendChild(opt);
    }
    this.freqSel.value = String(this.state.displayMaxHz);

    this.offsetInput.value = String(this.state.rpmOffset);
    this.scaleInput.value = this.state.rpmScale.toFixed(2);
    this.rpmMinInput.value = String(this.state.rpmMin);
    this.rpmMaxInput.value = String(this.state.rpmMax);

    this.startBtn.addEventListener('click', () => this.cb.onStartStop());
    this.fftSel.addEventListener('change', () => {
      const n = Number(this.fftSel.value) === 16384 ? 16384 : 8192;
      this.state.fftSize = n;
      saveState(this.state);
      this.cb.onFftSizeChange(n);
    });
    this.freqSel.addEventListener('change', () => {
      const hz = Number(this.freqSel.value) === 1000 ? 1000 : 500;
      this.state.displayMaxHz = hz;
      saveState(this.state);
      this.cb.onDisplayMaxHzChange(hz);
    });
    this.presetSel.addEventListener('change', () => {
      const preset = ENGINE_PRESETS.find((p) => p.id === this.presetSel.value) ?? ENGINE_PRESETS[0];
      this.state.presetId = preset.id;
      this.state.cylinders = preset.cylinders;
      this.state.rpmMin = preset.rpmMin;
      this.state.rpmMax = preset.rpmMax;
      this.rpmMinInput.value = String(preset.rpmMin);
      this.rpmMaxInput.value = String(preset.rpmMax);
      saveState(this.state);
      this.cb.onEngineChange(preset, preset.rpmMin, preset.rpmMax);
    });

    const commitCalibration = () => {
      const offset = clamp(Number.isFinite(Number(this.offsetInput.value)) ? Number(this.offsetInput.value) : 0, -1000, 1000);
      const scaleRaw = Number(this.scaleInput.value);
      const scale = clamp(Number.isFinite(scaleRaw) ? scaleRaw : 1, 0.5, 1.5);
      this.state.rpmOffset = offset;
      this.state.rpmScale = scale;
      saveState(this.state);
      this.cb.onCalibrationChange(offset, scale);
    };
    this.offsetInput.addEventListener('change', () => {
      this.offsetInput.value = String(clamp(Math.round(Number(this.offsetInput.value) || 0), -1000, 1000));
      commitCalibration();
    });
    this.scaleInput.addEventListener('change', () => {
      commitCalibration();
      this.scaleInput.value = this.state.rpmScale.toFixed(2);
    });

    const commitRange = () => {
      const rawMin = Number(this.rpmMinInput.value) || 800;
      const rawMax = Number(this.rpmMaxInput.value) || 12000;
      const min = clamp(Math.round(rawMin / 50) * 50, 300, 6000);
      const max = clamp(Math.round(rawMax / 100) * 100, Math.max(min + 500, 1000), 20000);
      this.state.rpmMin = min;
      this.state.rpmMax = max;
      this.rpmMinInput.value = String(min);
      this.rpmMaxInput.value = String(max);
      saveState(this.state);
      this.cb.onRpmRangeChange(min, max);
    };
    this.rpmMinInput.addEventListener('change', commitRange);
    this.rpmMaxInput.addEventListener('change', commitRange);
  }

  setRunning(running: boolean): void {
    this.running = running;
    this.startBtn.textContent = running ? '停止收音' : '開始收音';
    this.startBtn.classList.toggle('running', running);
    this.startBtn.setAttribute('aria-pressed', String(running));
    this.presetSel.disabled = running || this.lockedControls;
    this.runningNote.textContent = running ? '引擎預設需先停止收音才能切換' : '';
  }

  setBusy(busy: boolean, label?: string): void {
    this.lockedControls = busy;
    this.startBtn.disabled = busy;
    if (busy) {
      this.startBtn.textContent = label ?? '啟動中…';
    } else {
      this.setRunning(this.running);
    }
  }
}

```

### `src/ui/rpm-display.ts`
```typescript
export interface RpmDisplayInput {
  /** Calibrated RPM from tracker; 0 / NaN when unlocked. */
  rpm: number;
  locked: boolean;
  /** 0..1 confidence from tracker. */
  confidence: number;
}

export type DisplayState = 'idle' | 'listening' | 'locked' | 'low-confidence' | 'no-lock';

const LOW_CONFIDENCE_THRESHOLD = 0.4;

export class RpmDisplay {
  private readonly root: HTMLElement;
  private readonly valueEl: HTMLElement;
  private readonly confidenceFill: HTMLElement;
  private readonly confidenceLabel: HTMLElement;
  private readonly stateBadge: HTMLElement;
  private readonly detailEl: HTMLElement | null;

  constructor(root: HTMLElement) {
    this.root = root;
    const valueEl = root.querySelector<HTMLElement>('[data-role="rpm-value"]');
    const confidenceFill = root.querySelector<HTMLElement>('[data-role="confidence-fill"]');
    const confidenceLabel = root.querySelector<HTMLElement>('[data-role="confidence-label"]');
    const stateBadge = root.querySelector<HTMLElement>('[data-role="rpm-state"]');
    if (!valueEl || !confidenceFill || !confidenceLabel || !stateBadge) {
      throw new Error('RpmDisplay: missing required DOM elements');
    }
    this.valueEl = valueEl;
    this.confidenceFill = confidenceFill;
    this.confidenceLabel = confidenceLabel;
    this.stateBadge = stateBadge;
    this.detailEl = root.querySelector<HTMLElement>('[data-role="rpm-detail"]');
  }

  update(input: RpmDisplayInput): void {
    const { rpm, locked, confidence } = input;
    const conf = Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0;
    this.confidenceFill.style.width = `${Math.round(conf * 100)}%`;
    this.confidenceLabel.textContent = `信心 ${(conf * 100).toFixed(0)}%`;

    let state: DisplayState;
    if (locked && Number.isFinite(rpm) && rpm > 0) {
      state = conf < LOW_CONFIDENCE_THRESHOLD ? 'low-confidence' : 'locked';
    } else {
      state = 'no-lock';
    }

    if (locked && Number.isFinite(rpm) && rpm > 0) {
      this.valueEl.textContent = Math.round(rpm).toString();
      this.valueEl.classList.toggle('low-confidence', state === 'low-confidence');
      this.stateBadge.textContent = state === 'low-confidence' ? '低信心' : '已鎖定';
    } else {
      this.valueEl.textContent = '—';
      this.valueEl.classList.remove('low-confidence');
      this.stateBadge.textContent = '未鎖定';
    }
    this.stateBadge.dataset.state = state;
    this.root.dataset.state = state;
  }

  setStatus(text: string): void {
    if (!this.detailEl) return;
    this.detailEl.textContent = text;
  }
}

```

### `src/ui/spectrum-canvas.ts`
```typescript
import { EPSILON } from '../dsp/spectrum';

export interface SpectrumCanvasConfig {
  sampleRate: number;
  fftSize: number;
  maxHz: number;
  minDb: number;
  maxDb: number;
  /** 0 = no display smoothing, 0.9 = heavy smoothing. Independent from RPM estimator. */
  smoothing: number;
}

const SURFACE: Record<string, string> = {};

function cssVar(name: string, fallback: string): string {
  if (typeof getComputedStyle !== 'function') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function getColor(key: string, fallback: string): string {
  if (!SURFACE[key]) SURFACE[key] = cssVar(key, fallback);
  return SURFACE[key];
}

export class SpectrumCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private cfg: SpectrumCanvasConfig = {
    sampleRate: 48000,
    fftSize: 8192,
    maxHz: 500,
    minDb: -95,
    maxDb: -5,
    smoothing: 0.35,
  };
  private df = 48000 / 8192;
  private smoothedDb: Float32Array = new Float32Array(0);
  private hasData = false;
  private rafId = 0;
  private running = false;
  private lastDrawMs = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
  }

  setConfig(patch: Partial<SpectrumCanvasConfig>): void {
    const prev = this.cfg;
    this.cfg = { ...prev, ...patch };
    if (
      this.cfg.sampleRate !== prev.sampleRate ||
      this.cfg.fftSize !== prev.fftSize
    ) {
      this.df = this.cfg.sampleRate / this.cfg.fftSize;
      this.smoothedDb = new Float32Array(this.cfg.fftSize / 2 + 1);
      this.hasData = false;
    }
    if (!this.running) this.draw();
  }

  /** Feed an unsmoothed linear magnitude spectrum (bins 0..N/2). */
  pushLinearMagnitude(mag: Float32Array, df: number): void {
    this.df = df;
    const bins = mag.length;
    if (this.smoothedDb.length !== bins) {
      this.smoothedDb = new Float32Array(bins);
      this.hasData = false;
    }
    const a = this.cfg.smoothing <= 0 ? 1 : 1 - Math.min(0.95, this.cfg.smoothing);
    const target = this.smoothedDb;
    const minDb = this.cfg.minDb - 10;
    if (!this.hasData) {
      for (let k = 0; k < bins; k++) {
        target[k] = Math.max(minDb, 20 * Math.log10(mag[k] + EPSILON));
      }
      this.hasData = true;
    } else {
      for (let k = 0; k < bins; k++) {
        const db = Math.max(minDb, 20 * Math.log10(mag[k] + EPSILON));
        target[k] = target[k] + (db - target[k]) * a;
      }
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const tick = (now: number) => {
      if (!this.running) return;
      if (now - this.lastDrawMs >= 30) {
        this.lastDrawMs = now;
        this.draw();
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  clear(): void {
    this.hasData = false;
    if (this.smoothedDb.length > 0) this.smoothedDb.fill(this.cfg.minDb - 10);
    this.draw();
  }

  get resolutionLabel(): string {
    const df = this.cfg.sampleRate / this.cfg.fftSize;
    const frameMs = (this.cfg.fftSize / this.cfg.sampleRate) * 1000;
    return `取樣率 ${(this.cfg.sampleRate / 1000).toFixed(1)} kHz · Δf ${df.toFixed(2)} Hz/bin · 窗長 ${frameMs.toFixed(0)} ms`;
  }

  private resize(): { w: number; h: number; dpr: number } {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    return { w, h, dpr };
  }

  private draw(): void {
    const { w, h, dpr } = this.resize();
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bg = getColor('--bg-canvas', '#070b14');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const padL = 34;
    const padR = 8;
    const padT = 8;
    const padB = 22;
    const plotW = Math.max(1, w - padL - padR);
    const plotH = Math.max(1, h - padT - padB);
    const { maxHz, minDb, maxDb } = this.cfg;

    const grid = getColor('--grid', 'rgba(148,163,184,0.18)');
    const text = getColor('--text-muted', '#94a3b8');
    ctx.font = '10px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;

    // Horizontal dB grid lines
    const dbStep = maxDb - minDb > 80 ? 20 : 10;
    ctx.strokeStyle = grid;
    ctx.fillStyle = text;
    ctx.textAlign = 'right';
    for (let db = minDb; db <= maxDb + 1e-6; db += dbStep) {
      const y = padT + plotH * (1 - (db - minDb) / (maxDb - minDb));
      ctx.beginPath();
      ctx.moveTo(padL, y + 0.5);
      ctx.lineTo(padL + plotW, y + 0.5);
      ctx.stroke();
      ctx.fillText(`${db}`, padL - 5, y);
    }

    // Vertical frequency grid lines
    const hzStep = maxHz <= 500 ? 50 : 100;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let hz = 0; hz <= maxHz; hz += hzStep) {
      const x = padL + plotW * (hz / maxHz);
      ctx.beginPath();
      ctx.moveTo(x + 0.5, padT);
      ctx.lineTo(x + 0.5, padT + plotH);
      ctx.stroke();
      ctx.fillText(hz === maxHz ? `${hz} Hz` : `${hz}`, x, padT + plotH + 5);
    }

    if (!this.hasData || this.smoothedDb.length < 2) {
      ctx.fillStyle = text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText('尚未收到音訊 — 按「開始收音」', padL + plotW / 2, padT + plotH / 2);
      return;
    }

    const bins = this.smoothedDb.length;
    const spec = this.smoothedDb;
    const maxBin = Math.min(bins - 1, maxHz / this.df);
    const yForDb = (db: number) =>
      padT + plotH * (1 - Math.max(0, Math.min(1, (db - minDb) / (maxDb - minDb))));

    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, padT, plotW, plotH);
    ctx.clip();

    // Filled area under spectrum (peak per pixel column)
    const columns = Math.max(2, Math.floor(plotW));
    ctx.beginPath();
    ctx.moveTo(padL, padT + plotH);
    for (let col = 0; col <= columns; col++) {
      const binStart = Math.floor((col / columns) * maxBin);
      const binEnd = Math.min(bins - 1, Math.max(binStart + 1, Math.floor(((col + 1) / columns) * maxBin)));
      let peak = -Infinity;
      for (let b = binStart; b <= binEnd; b++) {
        if (spec[b] > peak) peak = spec[b];
      }
      const x = padL + (col / columns) * plotW;
      const y = yForDb(peak);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.closePath();

    const gradTop = getColor('--spec-top', 'rgba(56,189,248,0.42)');
    const gradBot = getColor('--spec-bottom', 'rgba(56,189,248,0.02)');
    const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    grad.addColorStop(0, gradTop);
    grad.addColorStop(1, gradBot);
    ctx.fillStyle = grad;
    ctx.fill();

    // Line
    ctx.beginPath();
    for (let col = 0; col <= columns; col++) {
      const binStart = Math.floor((col / columns) * maxBin);
      const binEnd = Math.min(bins - 1, Math.max(binStart + 1, Math.floor(((col + 1) / columns) * maxBin)));
      let peak = -Infinity;
      for (let b = binStart; b <= binEnd; b++) {
        if (spec[b] > peak) peak = spec[b];
      }
      const x = padL + (col / columns) * plotW;
      const y = yForDb(peak);
      if (col === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = getColor('--accent', '#38bdf8');
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // Peak marker (strongest bin within displayed range)
    let peakBin = 1;
    for (let b = 1; b <= Math.floor(maxBin); b++) if (spec[b] > spec[peakBin]) peakBin = b;
    const peakHz = peakBin * this.df;
    const label = `峰值 ${peakHz.toFixed(0)} Hz (${spec[peakBin].toFixed(0)} dB)`;
    ctx.fillStyle = text;
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(label, padL + plotW - 4, padT + 3);
  }
}

```

### `src/workers/.gitkeep`
```text

```

### `src/workers/analysis.worker.ts`
```typescript
/// <reference lib="webworker" />
import { DEFAULTS, type EstimatorConfig } from '../config/defaults';
import { hannWindow, windowCoherentGain } from '../dsp/window';
import { computeMagnitudeSpectrum, rms } from '../dsp/spectrum';
import { estimateRpm } from '../rpm/estimator';
import { RpmTracker } from '../rpm/tracker';
import type { MainToWorkerMessage, WorkerConfig, WorkerOutMessage } from './protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

let config: WorkerConfig | null = null;
let windowCache: { fftSize: number; window: Float32Array; gain: number } | null = null;
let estimatorConfig: EstimatorConfig = DEFAULTS.estimator;
const tracker = new RpmTracker(DEFAULTS.tracker);

function getWindow(fftSize: number): { window: Float32Array; gain: number } {
  if (!windowCache || windowCache.fftSize !== fftSize) {
    const window = hannWindow(fftSize);
    windowCache = { fftSize, window, gain: windowCoherentGain(window) };
  }
  return windowCache;
}

function handleMessage(msg: MainToWorkerMessage): void {
  if (msg.type === 'config') {
    const prev = config;
    config = msg.config;
    estimatorConfig = DEFAULTS.estimator;
    if (msg.resetTracker || !prev || prev.fftSize !== config.fftSize) {
      tracker.reset();
    }
    return;
  }
  if (msg.type === 'reset') {
    tracker.reset();
    return;
  }
  if (msg.type !== 'frame') return;
  if (!config) {
    ctx.postMessage({ type: 'error', message: 'Worker received frame before config' } satisfies WorkerOutMessage);
    return;
  }
  const start = performance.now();
  const cfg = config;
  const pcm = msg.pcm;
  const { window, gain } = getWindow(cfg.fftSize);
  // Ensure frame length matches configured FFT size.
  let frame = pcm;
  if (pcm.length !== cfg.fftSize) {
    frame = new Float32Array(cfg.fftSize);
    frame.set(pcm.subarray(0, Math.min(pcm.length, cfg.fftSize)));
  }
  const level = rms(frame);
  const mag = computeMagnitudeSpectrum(frame, window, gain);
  const df = cfg.sampleRate / cfg.fftSize;

  const estimate = estimateRpm(
    { mag, rms: level, df },
    {
      fftSize: cfg.fftSize,
      sampleRate: cfg.sampleRate,
      cylinders: cfg.cylinders,
      rpmMin: cfg.rpmMin,
      rpmMax: cfg.rpmMax,
      config: estimatorConfig,
    },
  );

  const tracked = tracker.update({
    rpm: estimate.rpm,
    confidence: estimate.confidence,
    valid: estimate.valid,
    timestampMs: msg.timestampMs,
  });

  const result: WorkerOutMessage = {
    type: 'result',
    mag,
    fftSize: cfg.fftSize,
    sampleRate: cfg.sampleRate,
    df,
    rms: level,
    estimate: {
      freqHz: estimate.freqHz,
      rpm: estimate.rpm,
      confidence: estimate.confidence,
      valid: estimate.valid,
      reason: estimate.reason,
      candidates: estimate.candidates,
    },
    tracked,
    timestampMs: msg.timestampMs,
    computeMs: performance.now() - start,
  };
  ctx.postMessage(result, [mag.buffer] as unknown as Transferable[]);
}

ctx.onmessage = (ev: MessageEvent<MainToWorkerMessage>) => {
  try {
    handleMessage(ev.data);
  } catch (err) {
    ctx.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    } satisfies WorkerOutMessage);
  }
};

```

### `src/workers/protocol.ts`
```typescript
export interface WorkerConfig {
  fftSize: number;
  sampleRate: number;
  cylinders: number;
  rpmMin: number;
  rpmMax: number;
}

export type MainToWorkerMessage =
  | { type: 'config'; config: WorkerConfig; resetTracker?: boolean }
  | { type: 'frame'; pcm: Float32Array; timestampMs: number }
  | { type: 'reset' };

export interface WorkerCandidate {
  freqHz: number;
  rpm: number;
  score: number;
  hits: number;
  harmonicsConsidered: number;
  meanSnr: number;
}

export interface WorkerResultMessage {
  type: 'result';
  /** Linear, unsmoothed magnitude spectrum bins 0..N/2 (transferred). */
  mag: Float32Array;
  fftSize: number;
  sampleRate: number;
  df: number;
  rms: number;
  estimate: {
    freqHz: number;
    rpm: number;
    confidence: number;
    valid: boolean;
    reason: string;
    candidates: WorkerCandidate[];
  };
  tracked: {
    rpm: number;
    locked: boolean;
    confidence: number;
  };
  timestampMs: number;
  computeMs: number;
}

export type WorkerErrorMessage = {
  type: 'error';
  message: string;
};

export type WorkerOutMessage = WorkerResultMessage | WorkerErrorMessage;

```

### `tests/dsp/.gitkeep`
```text

```

### `tests/dsp/fft.test.ts`
```typescript
import { describe, expect, it } from 'vitest';
import { fftInPlace, magnitudeSpectrum } from '../../src/dsp/fft';
import { hannWindow, windowCoherentGain } from '../../src/dsp/window';
import { computeMagnitudeSpectrum } from '../../src/dsp/spectrum';
import { makeSine } from '../fixtures/synth';

describe('Hann window', () => {
  it('has zero endpoints, unit center and symmetry', () => {
    const w = hannWindow(256);
    expect(w.length).toBe(256);
    expect(w[0]).toBeCloseTo(0, 6);
    expect(w[255]).toBeCloseTo(0, 6);
    for (let i = 0; i < 256; i++) {
      expect(w[i]).toBeCloseTo(w[255 - i], 5);
    }
    expect(w[128]).toBeGreaterThan(0.99);
    const gain = windowCoherentGain(w);
    expect(gain).toBeGreaterThan(0.49);
    expect(gain).toBeLessThan(0.51);
  });
});

describe('Radix-2 FFT', () => {
  it('rejects non-power-of-two sizes', () => {
    expect(() => fftInPlace(new Float32Array(12), new Float32Array(12))).toThrow();
  });

  it('simple DFT check against naive reference for N=8', () => {
    const n = 8;
    const real = new Float32Array([1, 2, 3, 4, 0, -1, 0.5, 0.25]);
    const orig = real.slice();
    const imag = new Float32Array(n);
    fftInPlace(real, imag);
    for (let k = 0; k < n; k++) {
      let re = 0;
      let im = 0;
      for (let t = 0; t < n; t++) {
        const ang = (-2 * Math.PI * k * t) / n;
        re += orig[t] * Math.cos(ang);
        im += orig[t] * Math.sin(ang);
      }
      expect(real[k]).toBeCloseTo(re, 3);
      expect(imag[k]).toBeCloseTo(im, 3);
    }
  });

  it('sine peak lands on correct bin with expected amplitude', () => {
    const n = 4096;
    const sr = 48000;
    const bin = 320;
    const freq = (bin * sr) / n; // 3750 Hz exactly on bin
    const amp = 0.8;
    const signal = makeSine(freq, sr, n, amp);
    const mag = magnitudeSpectrum(signal);
    let peak = 0;
    let peakBin = 0;
    for (let k = 0; k < mag.length; k++) {
      if (mag[k] > mag[peakBin]) {
        peak = mag[k];
        peakBin = k;
      }
    }
    expect(peakBin).toBe(bin);
    // Raw FFT magnitude at peak is A*N/2
    expect(peak).toBeCloseTo((amp * n) / 2, 0);
  });

  it('Cyclic shift does not break power-of-two transform', () => {
    const n = 1024;
    const sr = 48000;
    const bin = 100;
    const freq = (bin * sr) / n;
    const signal = makeSine(freq, sr, n, 1);
    const mag = magnitudeSpectrum(signal);
    expect(mag.length).toBe(n / 2 + 1);
    expect(mag[bin]).toBeGreaterThan(mag[bin - 1] * 10);
    expect(mag[bin]).toBeGreaterThan(mag[bin + 1] * 10);
  });
});

describe('Windowed calibrated magnitude spectrum', () => {
  it('recovers sine amplitude with Hann window and coherent gain', () => {
    const n = 8192;
    const sr = 48000;
    const bin = 512;
    const freq = (bin * sr) / n; // exact bin
    const amp = 0.5;
    const w = hannWindow(n);
    const gain = windowCoherentGain(w);
    const sig = makeSine(freq, sr, n, amp);
    const mag = computeMagnitudeSpectrum(sig, w, gain);
    expect(mag.length).toBe(n / 2 + 1);
    let peakBin = 0;
    for (let k = 1; k < mag.length; k++) if (mag[k] > mag[peakBin]) peakBin = k;
    expect(peakBin).toBe(bin);
    expect(mag[peakBin]).toBeCloseTo(amp, 2);
  });

  it('recovers amplitude without window using coherentGain=1', () => {
    const n = 2048;
    const sr = 48000;
    const bin = 64;
    const freq = (bin * sr) / n;
    const sig = makeSine(freq, sr, n, 0.25);
    const mag = computeMagnitudeSpectrum(sig, null, 1);
    expect(mag[bin]).toBeCloseTo(0.25, 3);
    expect(mag[bin - 1]).toBeLessThan(0.01);
  });
});

```

### `tests/dsp/spectrum.test.ts`
```typescript
import { describe, expect, it } from 'vitest';
import { frequencyAxis, magnitudeToDb, rms } from '../../src/dsp/spectrum';
import { hannWindow, windowCoherentGain, applyWindow } from '../../src/dsp/window';
import { computeMagnitudeSpectrum } from '../../src/dsp/spectrum';
import { makeSine } from '../fixtures/synth';

describe('dB conversion and spectrum utilities', () => {
  it('converts magnitude to dB', () => {
    const db = magnitudeToDb(new Float32Array([1, 0.1, 0.01, 0]));
    expect(db[0]).toBeCloseTo(0, 5);
    expect(db[1]).toBeCloseTo(-20, 5);
    expect(db[2]).toBeCloseTo(-40, 5);
    expect(db[3]).toBeLessThan(-200);
  });

  it('computes RMS of a full-scale sine as A/sqrt(2)', () => {
    const sr = 48000;
    const sig = makeSine(1000, sr, sr, 0.6);
    expect(rms(sig)).toBeCloseTo(0.6 / Math.SQRT2, 2);
    expect(rms(new Float32Array(10))).toBe(0);
  });

  it('builds frequency axis with correct spacing', () => {
    const axis = frequencyAxis(8192, 48000);
    expect(axis.length).toBe(4097);
    expect(axis[0]).toBe(0);
    expect(axis[1]).toBeCloseTo(48000 / 8192, 5);
    expect(axis[axis.length - 1]).toBeCloseTo(24000, 3);
  });

  it('applyWindow multiplies sample-by-sample', () => {
    const input = new Float32Array([1, 2, 3, 4]);
    const w = new Float32Array([0, 0.5, 1, 0.5]);
    const out = applyWindow(input, w);
    expect(Array.from(out)).toEqual([0, 1, 3, 2]);
  });

  it('Hann-windowed dB spectrum shows peak and decaying sidelobes/noise floor', () => {
    const n = 8192;
    const sr = 48000;
    const freq = (1000 * n) / sr; // 170.67 not exact
    const exactBin = Math.round(freq);
    const exactFreq = (exactBin * sr) / n;
    const sine = makeSine(exactFreq, sr, n, 0.9);
    const w = hannWindow(n);
    const mag = computeMagnitudeSpectrum(sine, w, windowCoherentGain(w));
    const db = magnitudeToDb(mag);
    let peak = 0;
    for (let i = 0; i < db.length; i++) if (db[i] > db[peak]) peak = i;
    expect(peak).toBe(exactBin);
    expect(db[peak]).toBeCloseTo(20 * Math.log10(0.9), 1);
    expect(db[peak - 50]).toBeLessThan(-100);
  });
});

```

### `tests/fixtures/.gitkeep`
```text

```

### `tests/fixtures/synth.ts`
```typescript
/**
 * Deterministic synthetic signal helpers for DSP / RPM tests.
 * No real audio fixtures shipped: signals are generated on the fly.
 */

export interface EngineSynthOptions {
  /** Fire frequency in Hz. */
  fireHz: number;
  sampleRate: number;
  durationSec: number;
  numHarmonics?: number;
  /** Spectral tilt: amplitude of harmonic k is harmonicDecay^(k-1). */
  harmonicDecay?: number;
  /** Optional override: amplitude for each harmonic (1-based index). */
  harmonicAmps?: number[];
  noiseStd?: number;
  seed?: number;
  /** Add a narrowband sinusoidal interference (other mechanical noise). */
  interferenceHz?: number;
  interferenceAmp?: number;
}

/** Simple deterministic PRNG (mulberry32) returning [0,1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Approximate Gaussian noise via sum of uniforms. */
export function gaussian(rand: () => number): number {
  return (rand() + rand() + rand() + rand() - 2) * 1.7320508;
}

export function synthesizeEngine(opts: EngineSynthOptions): Float32Array {
  const sr = opts.sampleRate;
  const n = Math.round(opts.durationSec * sr);
  const out = new Float32Array(n);
  const numHarmonics = opts.numHarmonics ?? 12;
  const decay = opts.harmonicDecay ?? 0.82;
  const rand = mulberry32(opts.seed ?? 12345);
  const phases: number[] = [];
  const amps: number[] = [];
  for (let k = 1; k <= numHarmonics; k++) {
    amps.push(opts.harmonicAmps?.[k - 1] ?? Math.pow(decay, k - 1) * (0.75 + 0.5 * rand()));
    phases.push(rand() * Math.PI * 2);
  }
  const noiseStd = opts.noiseStd ?? 0.05;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let s = 0;
    for (let k = 1; k <= numHarmonics; k++) {
      const f = k * opts.fireHz;
      if (f >= sr / 2) break;
      s += amps[k - 1] * Math.sin(2 * Math.PI * f * t + phases[k - 1]);
    }
    if (opts.interferenceHz && opts.interferenceAmp) {
      s += opts.interferenceAmp * Math.sin(2 * Math.PI * opts.interferenceHz * t);
    }
    s += noiseStd * gaussian(rand);
    out[i] = s * 0.25;
  }
  return out;
}

export function makeSine(
  freqHz: number,
  sampleRate: number,
  length: number,
  amplitude = 1,
): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return out;
}

/** Take the most recent N samples from a longer buffer. */
export function lastFrame(samples: Float32Array, n: number, offsetFromEnd = 0): Float32Array {
  const end = samples.length - offsetFromEnd;
  const start = Math.max(0, end - n);
  const out = new Float32Array(n);
  out.set(samples.subarray(start, Math.min(samples.length, start + n)));
  return out;
}

```

### `tests/rpm/.gitkeep`
```text

```

### `tests/rpm/estimator.test.ts`
```typescript
import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../../src/config/defaults';
import { hannWindow, windowCoherentGain } from '../../src/dsp/window';
import { computeMagnitudeSpectrum, rms } from '../../src/dsp/spectrum';
import { estimateRpm, defaultEstimatorParams } from '../../src/rpm/estimator';
import { synthesizeEngine, lastFrame, gaussian, mulberry32 } from '../fixtures/synth';

const SR = 48000;
const N = 8192;
const w = hannWindow(N);
const gain = windowCoherentGain(w);

function estimateFromSignal(
  samples: Float32Array,
  cylinders = 2,
  fftSize = N,
) {
  const frame = lastFrame(samples, fftSize);
  const win = fftSize === N ? w : hannWindow(fftSize);
  const g = fftSize === N ? gain : windowCoherentGain(win);
  const mag = computeMagnitudeSpectrum(frame, win, g);
  return estimateRpm(
    { mag, rms: rms(frame), df: SR / fftSize },
    defaultEstimatorParams({
      fftSize,
      sampleRate: SR,
      cylinders,
      rpmMin: 800,
      rpmMax: 12000,
      config: DEFAULTS.estimator,
    }),
  );
}

describe('RPM estimator on synthetic twin-cylinder engine signals', () => {
  // 2018 Versys 650: 4-stroke twin (C=2) => f_fire = RPM / 60
  for (const rpm of [1500, 3000, 5000, 8000]) {
    it(`estimates ${rpm} RPM within ±100 RPM (noise + decaying harmonics)`, () => {
      const fireHz = rpm / 60;
      const samples = synthesizeEngine({
        fireHz,
        sampleRate: SR,
        durationSec: 1.2,
        noiseStd: 0.08,
        seed: 100 + rpm,
      });
      const res = estimateFromSignal(samples);
      expect(res.reason).toBe('ok');
      expect(res.valid).toBe(true);
      expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
      expect(res.confidence).toBeGreaterThan(0.25);
    });
  }

  it('works with 16384-point FFT at low RPM (idle ~1200 RPM)', () => {
    const rpm = 1200;
    const samples = synthesizeEngine({
      fireHz: rpm / 60,
      sampleRate: SR,
      durationSec: 1.5,
      noiseStd: 0.05,
      seed: 7,
    });
    const res = estimateFromSignal(samples, 2, 16384);
    expect(res.valid).toBe(true);
    expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
  });

  it('handles 4-stroke single cylinder preset (C=1, f=RPM/120)', () => {
    const rpm = 4000; // fireHz = 33.33 Hz
    const samples = synthesizeEngine({
      fireHz: rpm / 120,
      sampleRate: SR,
      durationSec: 1.5,
      noiseStd: 0.06,
      seed: 42,
    });
    const res = estimateFromSignal(samples, 1);
    expect(res.valid).toBe(true);
    expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
  });

  it('does not double RPM when 2nd harmonic dominates fundamental', () => {
    // Fire fundamental 50 Hz (3000 RPM twin). Second harmonic 3x stronger than fundamental.
    const rpm = 3000;
    const fireHz = rpm / 60;
    const samples = synthesizeEngine({
      fireHz,
      sampleRate: SR,
      durationSec: 1.2,
      noiseStd: 0.04,
      seed: 555,
      numHarmonics: 10,
      harmonicAmps: [0.35, 1.0, 0.3, 0.75, 0.25, 0.55, 0.2, 0.4, 0.15, 0.3],
    });
    const res = estimateFromSignal(samples);
    expect(res.valid).toBe(true);
    expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
  });

  it('does not double RPM when fundamental is nearly missing but odd harmonics exist', () => {
    // Missing fundamental (0.03), strong 2nd harmonic, moderate 3rd and 5th harmonics.
    const rpm = 3000;
    const fireHz = rpm / 60;
    const samples = synthesizeEngine({
      fireHz,
      sampleRate: SR,
      durationSec: 1.2,
      noiseStd: 0.03,
      seed: 556,
      numHarmonics: 11,
      harmonicAmps: [0.03, 1.0, 0.55, 0.7, 0.45, 0.5, 0.3, 0.35, 0.2, 0.25, 0.15],
    });
    const res = estimateFromSignal(samples);
    expect(res.valid).toBe(true);
    expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
  });

  it('does not report half RPM (subharmonic) when odd harmonics are missing', () => {
    // Signal has harmonics at 50, 100, 150... Hz (f0 = 50 Hz). Half candidate 25 Hz would
    // need energy at 25, 75, 125, 175 Hz which are absent.
    const rpm = 3000;
    const fireHz = rpm / 60;
    const samples = synthesizeEngine({
      fireHz,
      sampleRate: SR,
      durationSec: 1.2,
      noiseStd: 0.03,
      seed: 557,
      numHarmonics: 10,
      harmonicAmps: [1.0, 0.8, 0.9, 0.6, 0.7, 0.5, 0.5, 0.4, 0.3, 0.25],
    });
    const res = estimateFromSignal(samples);
    expect(res.valid).toBe(true);
    expect(res.rpm).toBeGreaterThan(rpm * 0.85);
    expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
  });

  it('ignores a strong unrelated interference tone', () => {
    const rpm = 5000;
    const samples = synthesizeEngine({
      fireHz: rpm / 60,
      sampleRate: SR,
      durationSec: 1.2,
      noiseStd: 0.05,
      seed: 77,
      interferenceHz: 137,
      interferenceAmp: 0.45,
    });
    const res = estimateFromSignal(samples);
    expect(res.valid).toBe(true);
    expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
  });

  it('reports no lock / low confidence on noise-only input', () => {
    const rand = mulberry32(999);
    const noise = new Float32Array(SR);
    for (let i = 0; i < noise.length; i++) noise[i] = gaussian(rand) * 0.08;
    const res = estimateFromSignal(noise);
    expect(res.valid).toBe(false);
    expect(res.confidence).toBeLessThan(0.3);
  });

  it('reports silence reason on silent input', () => {
    const res = estimateFromSignal(new Float32Array(SR));
    expect(res.reason).toBe('silence');
    expect(res.valid).toBe(false);
    expect(res.rpm).toBe(0);
    expect(res.confidence).toBe(0);
  });
});

```

### `tests/rpm/tracker.test.ts`
```typescript
import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../../src/config/defaults';
import { RpmTracker } from '../../src/rpm/tracker';

const cfg = DEFAULTS.tracker;

function feed(
  tracker: RpmTracker,
  values: Array<{ rpm: number; confidence?: number; valid?: boolean }>,
  intervalMs = 100,
) {
  let t = 1000;
  let last = tracker.update({ rpm: 0, confidence: 0, valid: false, timestampMs: t });
  for (const v of values) {
    t += intervalMs;
    last = tracker.update({
      rpm: v.rpm,
      confidence: v.confidence ?? 0.9,
      valid: v.valid ?? true,
      timestampMs: t,
    });
  }
  return last;
}

describe('RpmTracker', () => {
  it('locks after consecutive valid frames and smooths via median + EMA', () => {
    const tracker = new RpmTracker(cfg);
    const out = feed(tracker, [
      { rpm: 3000 },
      { rpm: 3100 },
      { rpm: 3000 },
      { rpm: 3050 },
      { rpm: 3000 },
    ]);
    expect(out.locked).toBe(true);
    // Smoothed output near median (~3020) and not jumping exactly to raw last value.
    expect(out.rpm).toBeGreaterThan(2950);
    expect(out.rpm).toBeLessThan(3100);
  });

  it('median rejects a single isolated spike within the window', () => {
    const tracker = new RpmTracker(cfg);
    // Lock at ~3000
    feed(tracker, [
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
    ]);
    // Feed raw values where one is a spike but within outlier threshold (so it enters median buffer)
    const t = 1200;
    const after = [
      { rpm: 3000, timestampMs: t },
      { rpm: 3700, timestampMs: t + 100 }, // spike
      { rpm: 3000, timestampMs: t + 200 },
      { rpm: 3000, timestampMs: t + 300 },
      { rpm: 3000, timestampMs: t + 400 },
    ];
    let out = tracker.update({ rpm: 0, confidence: 0, valid: false, timestampMs: 1150 });
    for (const s of after) {
      out = tracker.update({ rpm: s.rpm, confidence: 0.9, valid: true, timestampMs: s.timestampMs });
    }
    expect(out.locked).toBe(true);
    expect(Math.abs(out.rpm - 3000)).toBeLessThan(50);
  });

  it('rejects large outlier jumps while locked and keeps showing tracked value', () => {
    const tracker = new RpmTracker(cfg);
    feed(tracker, [
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
    ]);
    const out = feed(tracker, [{ rpm: 9000 }, { rpm: 9000 }], 100);
    expect(out.locked).toBe(true);
    expect(out.rpm).toBeCloseTo(3000, -1);
  });

  it('accepts a persistent new level after confirm frames (e.g. rev jump)', () => {
    const tracker = new RpmTracker(cfg);
    feed(tracker, [
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
    ]);
    const out = feed(
      tracker,
      [
        { rpm: 7000 },
        { rpm: 7000 },
        { rpm: 7000 },
        { rpm: 7000 },
      ],
      100,
    );
    expect(out.locked).toBe(true);
    expect(out.rpm).toBeGreaterThan(6500);
  });

  it('accelerates smoothly toward a valid gradual ramp (acceleration limit)', () => {
    const tracker = new RpmTracker(cfg);
    feed(tracker, [
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
    ]);
    const out = feed(
      tracker,
      [
        { rpm: 3100 },
        { rpm: 3200 },
        { rpm: 3300 },
      ],
      100,
    );
    expect(out.rpm).toBeGreaterThan(3000);
    expect(out.rpm).toBeLessThanOrEqual(3350);
  });

  it('unlocks and drops output after sustained low-confidence/invalid frames', () => {
    const tracker = new RpmTracker(cfg);
    const lockedOut = feed(tracker, [
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
    ]);
    expect(lockedOut.locked).toBe(true);
    const invalid = Array.from({ length: cfg.unlockFrames + 1 }, () => ({
      rpm: 0,
      confidence: 0,
      valid: false,
    }));
    const out = feed(tracker, invalid);
    expect(out.locked).toBe(false);
    expect(out.rpm).toBe(0);
    expect(out.confidence).toBeLessThan(0.25);
  });

  it('stays unlocked when frames are always low confidence', () => {
    const tracker = new RpmTracker(cfg);
    const out = feed(
      tracker,
      Array.from({ length: 10 }, () => ({ rpm: 3000, confidence: 0.1, valid: true })),
    );
    expect(out.locked).toBe(false);
    expect(out.rpm).toBe(0);
  });

  it('reset clears locked state', () => {
    const tracker = new RpmTracker(cfg);
    feed(tracker, [
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
    ]);
    tracker.reset();
    expect(tracker.isLocked).toBe(false);
    expect(tracker.recentMedian).toBe(0);
  });
});

```

### `tsconfig.json`
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "module": "ESNext",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "types": ["vite/client"]
  },
  "include": ["src", "tests"]
}

```

### `vite.config.ts`
```typescript
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
      manifest: {
        name: 'Web RPM Detector — 機車轉速計',
        short_name: 'RPM 轉速計',
        description: '透過麥克風即時分析引擎聲頻譜並估算轉速（RPM）的離線 PWA 工具',
        theme_color: '#070b14',
        background_color: '#070b14',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
  },
});

```
