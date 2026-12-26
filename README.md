# Web RPM Detector

以手機瀏覽器開啟、透過麥克風收音，即時把引擎聲音從時域轉成頻譜，並由頻譜估算機車引擎轉速（RPM）的 Web 工具。

> 目前狀態：規劃與目錄骨架階段，尚未有可執行的應用程式。

## 1. 可行性結論

**定位為「可能需要校正的 RPM 估算器」，而不是打開就能精準讀數的轉速表。**

| 面向 | 評估 |
| --- | --- |
| 手機麥克風即時收音 | 可行。現代 iOS Safari / Android Chrome 透過 `getUserMedia` + Web Audio API 可取得即時 PCM。 |
| 即時頻譜顯示 | 可行。以 Canvas 2D 搭配 FFT 即可穩定更新；FFT 可放在 Web Worker 避免拖慢畫面。 |
| 由頻譜推算 RPM | 技術上可行，但不是直接把「最大峰值 × 係數」就會準。需要諧波組合評分、抗倍頻錯誤與時間平滑，必要時需用實車轉速表校正。 |
| 精度 | 穩態、低噪音且校正後可望有實用參考值；怠速、急加速、風噪、麥克風低頻衰減與引擎族差異會明顯影響結果。實際誤差需用實測驗證。 |
| 部署 | 純前端靜態網站即可，無需後端 |

### 關鍵限制

- **前景限制**：手機鎖屏、切到背景或瀏覽器暫停 `AudioContext` 時，收音與估算會停止。需保持頁面在前景，可搭配 Screen Wake Lock（依瀏覽器支援度）。
- **裝置差異**：不同手機麥克風在 20–100 Hz 的靈敏度差很多，且可能自動增益、降噪或飽和失真。請關閉 AGC / 降噪 / 回音消除，並避免收音爆音。
- **單靠 FFT 的解析度**：引擎點火基頻可能低到 12.5 Hz；取樣率 48 kHz、FFT 8192 點時解析度約 5.86 Hz/bin，低轉速的基頻只有少數幾個 bin。因此必須利用諧波與次 bin 估計，不能只看單一峰值。
- **排氣與機械噪音**：CVT、風扇、排氣口、車殼共振都會產生其他頻率成分；演算法要能區分「點火諧波序列」與無關噪音。
- **只關注四行程引擎**：四行程與二行程、單缸與多缸的點火頻率換算不同；MVP 應先聚焦不同汽缸數量之四行程檔車。

### 安全提醒

本工具僅供車輛靜止時診斷或調校使用。請在通風處以中柱架車、遠離風扇與傳動等旋轉部件及高溫排氣管；**切勿在騎乘中或引擎運轉時手持手機靠近引擎**。麥克風收音會受環境噪音影響，請勿在密閉空間長時間原地高轉運轉。

## 2. 訊號與演算法建議

### 2.1 引擎點火頻率與 RPM

令 `f_fire` 為點火／排氣脈衝基頻（Hz）、`C` 為汽缸數、`RPM` 為引擎轉速：

| 引擎型式 | 點火頻率 | 反推 RPM |
| --- | --- | --- |
| 四行程 | `f_fire = RPM / 60 × C / 2 = RPM × C / 120` | `RPM = 120 × f_fire / C` |

多缸引擎若各缸點火間隔不均（例如部分 V 型雙缸），單純乘上汽缸數會失準，另以常見汽缸形式建模，並參數化調整。

### 2.2 即時處理管線

```
getUserMedia
  → AudioWorklet：取得單聲道 PCM、切成重疊 frame
  → Web Worker：Hann window → FFT → 振幅／dB 頻譜 → RPM 估算
  → 主執行緒：Canvas 頻譜 + RPM／信心分數顯示
```

- 收音與運算不要放在同一個主執行緒迴圈；AudioWorklet 負責低延遲擷取，Worker 負責 FFT 與估算，主執行緒只畫最新結果。
- 若想最快看到頻譜，第一版可先在主執行緒做 FFT；若出現掉幀或操作卡頓，再把同一段 DSP 搬進 Worker，UI 不需改。
- 建議的收音參數（部分手機瀏覽器可能忽略個別 constraint，仍以實際串流為準）：

```js
navigator.mediaDevices.getUserMedia({
  audio: {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: { ideal: 1 },
  },
  video: false,
});
```

- 必須以 `AudioContext.sampleRate` 的實際值計算頻率軸，不要假設一定是 48 kHz。
- 開始收音要由使用者點擊按鈕觸發，並處理權限拒絕、找不到麥克風、非 HTTPS 等錯誤狀態。
- `AnalyserNode` 可用於最初的視覺化驗證，但正式資料路徑建議自行做 FFT：可控制 frame 大小、重疊、視窗與 smoothing，也才能用合成訊號做單元測試。

### 2.3 FFT 參數（以 48 kHz 為例）

頻率解析度 `Δf = sampleRate / N`，單一 frame 時間長度 `N / sampleRate`：

| FFT 點數 `N` | 時間長度 | 頻率解析度 | 適用 |
| ---: | ---: | ---: | --- |
| 2,048 | 42.7 ms | 23.44 Hz | 太快，不適合低轉速 RPM |
| 4,096 | 85.3 ms | 11.72 Hz | 僅適合中高轉速或快速顯示 |
| 8,192 | 170.7 ms | 5.86 Hz | **建議起始預設** |
| 16,384 | 341.3 ms | 2.93 Hz | 怠速／低轉速更穩，但瞬態較慢 |

建議：

- 預設 `N = 8192`，使用 Hann window；hop 可設 2048（75% overlap，48 kHz 下最多約 23.4 次/秒更新），畫面則用 `requestAnimationFrame` 取最新結果繪製。
- 提供 8192 / 16384 切換；怠速不明顯時改用 16384，急加速則用 8192 或更短。
- 頻譜顯示預設 0–500 Hz，足以涵蓋常見點火基頻與前數個諧波；可調成 0–1,000 Hz。
- 顯示可用 dB（例如 `20 × log10(|X[k]| + ε)`）讓較弱的高次諧波可見；RPM 估算使用未受畫面平滑影響的頻譜資料，兩者不要混用。
- 顯示層可以做時間平滑或峰值保持，但估算器要獨立處理，避免平滑造成 RPM 反應遲鈍。

### 2.4 由頻譜估算 RPM

不建議「取最大峰值後直接換算」：最強峰值可能是 2 倍或 3 倍諧波，會造成 RPM 成倍誤判；基頻也可能被麥克風低頻衰減吃掉。

建議流程：

1. **建立候選頻率**：依引擎預設的 RPM 範圍換算 `f_fire` 搜尋區間。例如四行程單缸 800–12,000 RPM 對應 6.67–100 Hz。
2. **諧波梳狀評分（harmonic comb）**：對每個候選 `f0` 計算 `S(f0) = Σ w_k × M(k × f0)`，`k = 1…K`（例如到 8–12 次或 500 Hz 為止）。`M(f)` 應先做噪音底正規化（例如除以局部中位數或做 spectral whitening），避免低頻大能量與寬頻噪音主導分數。HPS（harmonic product spectrum）是替代方案，但梳狀評分較容易調整權重與加入缺失諧波容忍。
3. **降低倍頻／半頻錯誤**：同時比較 `f0`、`2 × f0`、`f0 / 2` 的諧波覆蓋情形。真基頻 `f0` 在奇數倍（1×、3×、5×…）與偶數倍都應有諧波能量；`2 × f0` 會漏掉奇數倍，`f0 / 2` 則在 0.5×、1.5×、2.5×… 等位置缺少能量。再配合前幾幀的連續性挑選，不要每一幀獨立跳動。
4. **時間追蹤與平滑**：用 3–5 幀中位數濾波加上 EMA，限制合理加速度，突然跳變先視為離群值；失去鎖定時顯示「—」或「低信心」，不要硬顯示假數字。
5. **信心分數**：由諧波能量相對噪音底、被命中的諧波數量與近期穩定度組成；低信心時在 UI 明確提示。
6. **校正**：提供可選的 RPM 校正倍率／補償，以實車轉速表（OBD-II、感應式轉速計或已知怠速規格）比對後記錄在 `docs/`。

### 2.5 畫面與操作建議（行動優先）

- 主畫面大字顯示 **RPM + 信心狀態 + 收音狀態**，下方為即時頻譜 Canvas。
- 只顯示頻域是合理的 MVP 範圍；時域波形可作為 debug 開關，不必一開始就做。
- 控制項：開始／停止、引擎預設（四行程單缸／二行程單缸）、FFT 大小、RPM 範圍（進階）、校正值（進階）。
- 深色高對比、大按鈕、單手可操作；需要時使用 Screen Wake Lock 保持螢幕開啟。
- 純前端、無後端；PWA（manifest + 圖示 + 離線殼）可在核心功能穩定後再加強安裝體驗，但麥克風仍必須在 HTTPS 下使用。

## 3. 建議技術選型

| 項目 | 建議 | 理由 |
| --- | --- | --- |
| 建置工具 | Vite + TypeScript | 啟動快、靜態輸出、型別有助於 DSP 介面與測試 |
| UI | 原生 DOM + Canvas 2D | 畫面簡單、無框架負擔；避免框架重渲染影響即時繪圖 |
| 音訊 | Web Audio API + AudioWorklet | 低延遲取得原始 PCM，取代已過時的 ScriptProcessorNode |
| 運算 | 自製 radix-2 FFT + Web Worker | 可測試、可控制視窗與重疊；Worker 隔離重運算 |
| 測試 | Vitest | 以合成訊號驗證 FFT 與 RPM 估算，不需實車即可回歸 |
| 部署 | GitHub Pages / Vercel / Netlify 等 HTTPS 靜態託管 | 無後端、手機直接開；本機手機測試需 HTTPS tunnel |
| PWA | 核心穩定後再加 | 可安裝、可快取靜態資源，但不影響麥克風安全上下文要求 |

## 4. 專案結構

目前已建立以下目錄骨架，空目錄以 `.gitkeep` 佔位；根目錄的 `package.json`、`index.html`、`vite.config.ts`、`tsconfig.json` 等會在 M1 初始化時補上。

```
Web-RPM-Detector/
├─ README.md
├─ docs/                  # 設計筆記、演算法說明、校正與實測紀錄
├─ public/
│  └─ icons/              # PWA 圖示與靜態資源（後期）
├─ src/
│  ├─ audio/              # 麥克風權限、AudioContext、AudioWorklet、PCM frame 擷取
│  ├─ config/             # 引擎預設（行程／汽缸數／RPM 範圍）與 FFT 預設參數
│  ├─ dsp/                # window、FFT、magnitude/dB 頻譜與頻率軸
│  ├─ rpm/                # 諧波評分、候選頻率、倍頻排除、平滑與信心分數
│  ├─ ui/                 # Canvas 頻譜、RPM 讀數、控制項與狀態顯示
│  └─ workers/            # 將 FFT + RPM 估算移出主執行緒的 Worker
└─ tests/
   ├─ dsp/                # FFT、window、頻譜的單元測試
   ├─ rpm/                # 合成引擎訊號的 RPM、諧波、噪音與平滑測試
   └─ fixtures/           # 短音檔、合成訊號產生器設定與測試資料說明
```

| 目錄 | 放什麼 | 預計代表檔案（待實作） |
| --- | --- | --- |
| `docs/` | 架構決策、校正步驟、實測誤差與已知限制 | `calibration.md`、`measurements/` |
| `public/icons/` | 靜態資源與 PWA 圖示 | `icon-192.png`、`icon-512.png` |
| `src/audio/` | 取得麥克風串流、建立 AudioContext 與 AudioWorkletNode、傳出音訊 frame、錯誤處理 | `capture.ts`、`pcm-worklet.ts` |
| `src/config/` | 引擎與 DSP 的預設設定，集中管理魔術數字 | `engine-presets.ts`、`defaults.ts` |
| `src/dsp/` | 純函式 DSP：Hann window、FFT、頻譜與頻率軸 | `window.ts`、`fft.ts`、`spectrum.ts` |
| `src/rpm/` | 由頻譜估算點火基頻與 RPM、追蹤與信心分數 | `estimator.ts`、`harmonic-score.ts`、`tracker.ts` |
| `src/ui/` | 主執行緒的 DOM 與 Canvas 呈現、按鈕事件 | `spectrum-canvas.ts`、`rpm-display.ts`、`controls.ts` |
| `src/workers/` | 接收 PCM frame、執行 DSP 與 RPM 估算、回傳結果 | `analysis.worker.ts` |
| `tests/dsp/` | 已知正弦波／脈衝的 FFT 與頻譜正確性 | `fft.test.ts`、`spectrum.test.ts` |
| `tests/rpm/` | 合成諧波訊號的 RPM 準確度、倍頻錯誤、噪音與平滑行為 | `estimator.test.ts`、`tracker.test.ts` |
| `tests/fixtures/` | 短音檔與測試資料；避免存放過大檔案並註明來源／授權 | `README.md`、`*.wav`（後期） |

> 之後補上根目錄檔案時，建議包含：`index.html`、`package.json`、`vite.config.ts`、`tsconfig.json`、`.gitignore`、`src/main.ts`，以及 AudioWorklet 的載入方式（依 Vite 設定放在 `src/audio/` 或 `public/worklets/`）。

## 5. 分階段實作路線

| 階段 | 內容 | 完成標準 |
| --- | --- | --- |
| M0（目前） | 可行性評估、README、目錄骨架 | 目錄與文件就緒 |
| M1 | Vite + TS 專案、麥克風權限、AudioWorklet 擷取、即時頻譜 Canvas | 手機 HTTPS 開啟可授權並看到即時頻譜，UI 不卡頓 |
| M2 | 自製 FFT、Hann window、頻譜正規化與單元測試 | 合成正弦波峰值位置與振幅正確 |
| M3 | 諧波梳狀評分、RPM 換算、追蹤平滑、信心分數、引擎預設與控制 UI | 合成訊號可穩定估出 RPM；低信心時不亂跳 |
| M4 | 實車收音、與轉速表比對校正、文件化誤差、PWA 與部署 | 完成校正紀錄，公開 HTTPS 版本可手機使用 |

### 驗證方式

- **合成訊號優先**：以已知基頻（如 12.5、25、50、75、100 Hz）產生含諧波、噪音、缺失基頻與爆音的測試訊號，檢查 RPM 與倍頻判斷。
- **實車校正**：以固定轉速（怠速、3,000、5,000、7,000 RPM 等）同時記錄麥克風音訊與參考轉速，量化不同轉速與距離下的誤差。
- **回歸測試**：每次調整視窗、FFT 大小或評分權重，都重跑合成測試與校正音檔，避免只對單一車輛過擬合。

## 6. 待辦事項

- 主要目標車款：四行程雙缸檔車(2018 Versys 650)。不支援二行程
- 可用的參考轉速來源僅有車上轉速表故需以可輸入offset參數調整，可接受誤差範圍+-100RPM。
- 優先支援的裝置 Android Chrome
- 打包單一HTML檔案可執行
