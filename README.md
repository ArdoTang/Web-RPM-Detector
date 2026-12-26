# Web RPM Detector（機車轉速計 PWA）

透過手機或電腦麥克風收音，即時將引擎聲從時域轉換為頻譜，並利用諧波梳狀評分估算四行程引擎轉速（RPM）的**離線跨平台 PWA 工具**。

* **純前端、無後端伺服器**：首次在 HTTPS 網址開啟並安裝為 PWA 後，即可**完全斷網離線使用**（支援 Android、iOS、Windows、macOS）。

* **核心技術**：Vite + TypeScript + Web Audio API (`AudioWorklet`) + 自製 Radix-2 FFT (`Web Worker`) + Canvas 2D。

## 1. 快速開始與部署

### 本機開發與測試

```
npm install
npm run dev      # 啟動開發伺服器（http://localhost:5173）
npm test         # 執行合成訊號單元測試（Vitest）
npm run build    # 建置 PWA 靜態檔案至 dist/

```

### 部署與安裝為離線 App（無需架設後端）

麥克風（`getUserMedia`）受限於瀏覽器安全政策（Secure Context），**不可直接雙擊本機 `file://` 開啟**，必須透過 `https://` 或 `http://localhost` 載入：

1. **免費靜態託管（推薦）**：

   * 執行 `npm run build` 後，將 `dist/` 資料夾上傳至 **GitHub Pages**、**Cloudflare Pages** 或 **Netlify Drop**（全免費、自動提供 HTTPS）。

2. **安裝至手機 / 電腦（啟用完全離線模式）**：

   * **Android (Chrome)**：開啟部署網址 → 點擊右上角選單 `⋮` → 選擇「**安裝應用程式**」或「**加到主畫面**」。

   * **iOS (Safari)**：開啟部署網址 → 點擊底部分享按鈕 → 選擇「**加入主畫面**」。

   * **Windows / macOS (Chrome / Edge)**：開啟部署網址 → 點擊網址列右側的「**安裝圖示**」。

   * 安裝完成後，Service Worker 會自動快取所有程式與運算模組，**後續開啟飛航模式或處於無網路山區皆可正常離線使用**。

## 2. 系統架構與訊號管線

```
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

```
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

## 3. 引擎轉速的時域／頻域理論與文獻依據

### 3.1 四行程等間隔點火（Even Firing）公式

四行程引擎每兩轉（720° 曲軸角）完成一次工作循環，各汽缸均勻點火時，其點火／排氣脈衝基頻（firing frequency）為：

$$
f_{\text{fire}} = \frac{\text{RPM} \times C}{120} \quad \Longleftrightarrow \quad \text{RPM} = \frac{120 \times f_{\text{fire}}}{C}
$$

其中 $C$ 為汽缸數；排氣壓力脈衝在時域上並非純正弦波，而是接近尖銳脈衝列，因此經傅立葉轉換後會在頻域上產生基頻 $f_{\text{fire}}$ 及其整數倍諧波（$2f_{\text{fire}}, 3f_{\text{fire}}, \dots$）。

### 3.2 關鍵差異：180° 平行雙缸「不等間隔點火」（2018 Versys 650）

**2018 Kawasaki Versys 650** 採用 **180° 曲軸平行雙缸**，兩缸並非每隔 360° 等間隔點火，而是呈現 **180° / 540° 不等間隔點火**（時域特徵為「砰—砰—停—停」的成對脈衝）。

依據傅立葉級數週期性定理，訊號的真實重複週期為完整的 720°（曲軸兩轉），因此其真實基頻（0.5 階，0.5× crankshaft order）為：

$$
f_{\text{cycle}} = \frac{\text{RPM}}{120} \quad \text{（而非等間隔雙缸的 } \frac{\text{RPM}}{60} \text{）}
$$

| 引擎轉速 | 0.5 階循環基頻 (`RPM / 120`) | 1.0 階曲軸頻率 (`RPM / 60`) | 常見強諧波（1.5x, 2.0x, 2.5x...） | 
| ----- | ----- | ----- | ----- | 
| **1,300 RPM（怠速）** | 10.83 Hz | 21.67 Hz | 32.5, 43.3, 54.2, 65.0 Hz… | 
| **3,000 RPM** | 25.00 Hz | 50.00 Hz | 75.0, 100.0, 125.0, 150.0 Hz… | 
| **5,000 RPM** | 41.67 Hz | 83.33 Hz | 125.0, 166.7, 208.3, 250.0 Hz… | 
| **8,000 RPM** | 66.67 Hz | 133.33 Hz | 200.0, 266.7, 333.3, 400.0 Hz… | 

> **實測影響**：180° 雙缸在頻譜上會同時存在 `0.5` 階次（半頻）與 `1.0`、`1.5`、`2.0` 等整數／半整數曲軸階次能量。若演算法仍假設只有 `RPM / 60` 的等間隔諧波，極易在真實 RPM、0.5× RPM 與 2× RPM 之間反覆跳動。

### 3.3 麥克風低頻衰減與主頻 ≠ 基頻

智慧型手機內建麥克風多針對人聲最佳化，**100 Hz 以下常有明顯低頻衰減（roll-off）**：

* 在怠速或低轉速下，真實基頻（10.8–50 Hz）能量往往遠低於 3–8 倍高次諧波（80–500 Hz），形成所謂的基頻缺失（missing fundamental）現象。

* 頻譜上振幅最大的單一峰值（dominant frequency）經常不是點火基頻，若演算法或內插邏輯過度依賴基頻峰值，就會產生系統性倍頻誤判。

### 3.4 FFT 視窗與頻率解析度（以 48 kHz 取樣率為例）

| FFT 點數 `N` | 時間窗長 | 頻率解析度 `Δf` | 雙缸換算 `1 bin` 誤差 | 適用情境 | 
| ----- | ----- | ----- | ----- | ----- | 
| **8,192**（預設） | 170.7 ms | 5.86 Hz/bin | ±351 RPM（1.0 階） | 一般轉速與油門反應測試，更新率約 23.4 Hz | 
| **16,384** | 341.3 ms | 2.93 Hz/bin | ±176 RPM（1.0 階） | 低轉速怠速（1,000–2,000 RPM）讀數跳動較大時使用 | 

> **時頻權衡**：低轉速時必須拉長窗長（或使用 zero-padding 搭配對數頻譜拋物線內插，即 QIFFT）以壓低主瓣重疊與內插偏差；但窗長過長也會增加急加速時的頻率模糊（spectral smearing）。

## 4. 目前程式碼 BUG 診斷與實測不穩定原因

經逐行檢視核心模組，**底層 DSP（`fft.ts`、`window.ts`、`spectrum.ts`、`pcm-worklet.js` 的 75% 重疊緩衝區移位）數學上正確**；實測不準且跳動的主因集中在 **引擎物理模型、估算器（`estimator.ts`）與追蹤器（`tracker.ts`）**：

| 嚴重度 | 檔案 / 函式 | 問題說明 | 對實測的影響 | 
| ----- | ----- | ----- | ----- | 
| **高** | `src/config/engine-presets.ts` | `versys-650` 備註 `180°/360° firing`，卻套用等間隔 `f_fire = RPM / 60`（忽略 180°/540° 不等間隔點火產生的 0.5 階循環基頻與半整數階次）。 | 怠速與中低轉速在真實值、0.5× 與 2× RPM 之間劇烈跳動。 | 
| **高** | `src/rpm/estimator.ts` (`refineSubBin`) | 對**局部白化後的頻譜 `white`**（每個 bin 除數不同）進行對數拋物線內插 `Math.log(white[b])`，而非原始線性頻譜 `mag`。 | 破壞 Hann 窗主瓣的對稱性，造成次 bin 頻率估計產生系統性偏移與抖動。 | 
| **高** | `src/rpm/estimator.ts` (`whitenSpectrum`) | `localFloorHalfWidthHz = 18 Hz` 在 `N=8192, 48 kHz` 時只有 `±3 bins`（總寬僅 41 Hz），低轉速下會把 Hann 主瓣洩漏與鄰近諧波一起納入中位數計算。 | 抬高背景雜訊估計、壓低真實諧波 SNR，導致低轉速頻繁失鎖或誤判雜訊。 | 
| **中** | `src/rpm/estimator.ts` (`adjustForOctaves`) | 八度排除假設「真實基頻奇偶諧波覆蓋率均勻」，但 180° 雙缸本身就具有強烈 `0.5×` 半頻與奇偶不對稱諧波。 | 正確候選頻率反而被 `*= 0.55` 或 `*= 0.35` 懲罰，鎖定到半頻或倍頻。 | 
| **中** | `src/rpm/tracker.ts` (`update`) | `lockFrames = 2`（約 85 ms）與 `outlierConfirmFrames = 3`（約 128 ms）門檻過短，且任何一幀失鎖都會將 `outlierCount` 歸零。 | 只要偶發 0.13 秒倍頻誤判就重置歷史紀錄並直接跳值，畫面讀數非常不穩定。 | 
| **低** | `tests/fixtures/synth.ts` | 合成測試訊號皆為「等間隔正弦波疊加、基頻完整、無高通衰減」，未涵蓋 180°/540° 不等間隔點火與手機麥克風低頻衰減。 | 單元測試全數通過，卻無法在開發階段攔截實車問題。 | 

### 建議修正方向（Roadmap）

1. **區分點火模式**：在 `EnginePreset` 新增 `firingMode: 'even' | 'twin-180'`，針對 180° 平行雙缸以 `f_cycle = RPM / 120` 建立階次梳狀評分（`0.5, 1.0, 1.5, 2.0...` 曲軸階次），並停用過度激進的等間隔偶/奇懲罰。

2. **修正次 Bin 內插對象**：將 `refineSubBin()` 改為在**原始線性振幅頻譜 `mag`** 上取對數做拋物線內插（並考慮在 `N=8192` 下對低頻段做 zero-padding 至 32768 以降低 Hann QIFFT 偏差）。

3. **放寬白化視窗與低頻加權**：將 `localFloorHalfWidthHz` 依頻率調整或加大（如 `35–50 Hz`），並針對 100 Hz 以下麥克風衰減區降低基頻權重、提高 2–8 階（80–600 Hz）的穩定貢獻。

4. **穩健化追蹤器參數**：提高 `lockFrames`（如 4–5 幀）與 `outlierConfirmFrames`（如 5–6 幀），或改採遲滯（hysteresis）確認機制，避免短暫倍頻干擾造成瞬跳。

5. **補齊實車模擬測試**：在 `tests/fixtures/synth.ts` 加入 180°/540° 不等間隔脈衝與 80 Hz 高通濾波測試案例。

## 5. 實車校正指南

不同手機麥克風在 20–100 Hz 的低頻衰減與排氣管共振特性不同，建議初次使用時與車上轉速表進行比對（詳細步驟見 `docs/calibration.md`）：

1. 點擊「**進階：校正與 RPM 範圍**」（設定會自動儲存於瀏覽器本機）。

2. 先保持 `scale = 1.00`、`offset = 0`，於怠速與 3,000 / 5,000 RPM 穩態下觀察讀數：

   * **固定偏差**（各轉速皆差約固定數值）：調整 **RPM 補償 `offset`**（例：車錶 1,300 顯示 1,220，則設 `+80`）。

   * **比例偏差**（轉速越高誤差越大）：調整 **RPM 倍率 `scale`**（例：車錶 3,000 顯示 3,150，則設 `3000 / 3150 ≈ 0.95`）。

3. 若為低轉速測試，建議先切換至 **16,384 FFT**；目標精度為穩態下 **±100 RPM**。

## 6. 安全與使用注意事項

* **靜止診斷專用**：本工具僅供車輛靜止、中柱架起並於通風良好處進行診斷或調校。

* **遠離高溫與旋轉件**：收音時請將手機固定於安全位置，**切勿在騎乘中操作，或於引擎運轉時手持手機靠近風扇、鏈條與高溫排氣管**。

* **保持螢幕前景**：手機鎖屏或切換至背景時，作業系統會強制暫停麥克風收音；程式已內建 Screen Wake Lock 防止休眠，若裝置不支援請手動延長螢幕休眠時間。

## 7. 參考文獻

* Chalmers University of Technology, *Physics-Informed Two-Stage Learning Framework for Engine RPM Estimation* — 四行程點火頻率與 FFT / Envelope / ACF 諧波一致性分析。

* *Physics-Informed Neural Engine Sound Modeling with Differentiable Synthesis* (arXiv:2603.09391, 2026) — 引擎聲學諧波追蹤與低頻高解析度 STFT 視窗選擇。

* Endaq Engineering Blog, *Decoding Machinery Vibrations: Excitation Frequencies and Their Role* — 四行程／二行程點火頻率與諧波激振公式。

* Skill-Lync, *Engine Firing Order & Crankshaft Configurations* — 180° 平行雙缸 `180°/540°` 不等間隔點火分析。

* DAFx 2021, *On the Estimation of Sinusoidal Parameters via Parabolic Interpolation* — Hann 窗對數／功率振幅拋物線內插偏差分析。

* Julius O. Smith III (CCRMA / DSPRelated), *Bias of Parabolic Peak Interpolation* — QIFFT 頻率內插與 Zero-Padding 建議。

* FizziQ, *Measure and Analyze Sound with a Smartphone or Computer* — 智慧型手機內建麥克風低頻衰減、基頻與主頻差異。