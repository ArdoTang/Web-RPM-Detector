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
