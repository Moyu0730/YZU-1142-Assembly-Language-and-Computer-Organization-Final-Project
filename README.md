# FloorSet 測資視覺化（ICCAD 2026 Problem C）

瀏覽器版的 FloorSet Challenge 測資視覺化工具：上傳官方格式的測資（可附解答），畫出 blocks、pins、nets 與各項約束，可以直接拖曳區塊，並把官方 cost 公式（以 LaTeX 呈現）代入數值逐步算給你看。純靜態網站，不需要 build，可直接用 GitHub Pages 發布。

## 使用方式

1. 開啟 GitHub Pages 網址，預設會載入內建範例。
2. **上傳測資 JSON**（必要），可選擇再 **上傳解答 JSON**；也能把檔案直接拖到畫面上。
3. 左側「版圖」可切換：上傳的解答／參考解（`ground_truth`）／示意排列（shelf packing，只是讓你看出區塊大小，不是解答）。
4. **直接拖曳區塊**：soft 與 fixed-shape 可移動，preplaced 固定不動。區塊靠近其他區塊的邊會自動吸附（按住 <kbd>Alt</kbd> 可暫停），Cost 即時更新。<kbd>Ctrl</kbd>+<kbd>Z</kbd> 復原，「重設」還原版圖，「匯出解答」下載 `{"positions": [...]}`。
5. 右側最上方是 Cost 總覽，下面每一段評分步驟都可以展開，看公式與代入後的數值。點 `#i`、`G1`、`M1` 標籤可在圖上標示對應的區塊或群組。
6. 右上角齒輪打開**設定**：背景主題（淺色／深色／深藍）、公式大小、小數位數、拖曳吸附與吸附距離、背景連線透明度、原點座標軸、滑鼠提示。變更立即生效並記在瀏覽器中，可一鍵恢復預設值。
7. **匯出圖片**：先預覽，再選 PNG（1×／2×／3×）或 PDF，可選擇是否包含標題與評分摘要、圖例。底色與當下主題相同；PDF 為無損嵌入的單頁文件，不依賴任何外部套件。

## 測資格式（官方 `solve()` 輸入）

和 `op_wrapper.py` 傳給執行檔 stdin 的 payload 相同：

```json
{
  "block_count": 21,
  "area_targets": [...],                  // [n]，-1 為 padding
  "b2b_connectivity": [[i, j, w], ...],   // block-block nets
  "p2b_connectivity": [[pin, blk, w], ...],
  "pins_pos": [[x, y], ...],
  "constraints": [[fixed, preplaced, mib_id, cluster_id, boundary], ...],
  "target_positions": [[x, y, w, h], ...],  // -1 表示未指定

  "hpwl_baseline": 0.0, "area_baseline": 0.0,  // 選填，計算 gap 用（也可給資料集的 metrics）
  "ground_truth": [[x, y, w, h], ...]           // 選填，參考解
}
```

Boundary bitmask：1=左、2=右、4=上、8=下（角落是兩個相加，例如 5=左上）。

**解答格式**（官方 `solve()` 輸出）：`{"positions": [[x, y, w, h], ...]}`。也接受純陣列，或 `--save-solutions` 輸出的 `{"solutions": [...]}`。

### 從官方驗證集匯出

把 `export_testcase.py` 放進 `FloorSet/iccad2026contest/`，執行：

```bash
python export_testcase.py                  # 匯出 100 題到 testcases_json/
python export_testcase.py --test-id 0 99   # 只匯出指定題目
```

target positions 與 baseline 的產生方式和 `ContestEvaluator.evaluate` 相同。

## 評分（與 `iccad2026_evaluate.py` 一致）

- **Hard**（違反任一項就是 Cost = M = 10）：不可重疊（兩方向交集都 > 1e-6）；soft block 滿足 `|w·h − a|/a ≤ 1%`；fixed 區塊的 (w, h)、preplaced 區塊的 (x, y, w, h) 必須和輸入相符（容差 1e-4）。
- **HPWL**：以區塊中心計算的加權 Manhattan 距離，b2b + p2b；`HPWL_gap = (HPWL − base)/base`。
- **Area**：`(x_max − x_min)(y_max − y_min)`；`Area_gap = (Area − base)/base`。
- **Soft**：`V_rel = (V_boundary + V_grouping + V_mib) / N_soft`，其中 `N_soft = |B_boundary| + Σ(|G_p|−1) + Σ(|M_q|−1)`。
- **Cost** = `min{(1 + 0.5·(max(0,HPWL_gap) + max(0,Area_gap))) · e^(2·V_rel) · max(0.7, RF^0.3), 10 − 1e-6}`，其中 RF = 你的 runtime / median。
- **Total Score** = `Σ ω_n · Cost_n`，`ω_n = e^(n/12) / Σ_{j=21..120} e^(j/12)`。

## 專案結構

```
.
├── index.html                          # 頁面骨架（GitHub Pages 入口）
├── assets/
│   ├── css/style.css                   # 樣式與淺色／深色主題
│   ├── image/logo.svg                  # Logo／favicon
│   └── js/
│       ├── main.js                     # Composition root：組裝 model、view、controller
│       ├── utils.js                    # 格式化、KaTeX 渲染、DOM 小工具
│       ├── core/                       # 不碰 DOM，可在 Node 測試
│       │   ├── engine.js               # 評分引擎（對應官方 iccad2026_evaluate.py）
│       │   ├── floorplan_model.js      # Model：測資、版圖、評分參數
│       │   ├── view_state.js           # 檢視狀態：相機、選取、圖層
│       │   ├── settings_model.js       # 使用者設定：驗證、儲存（localStorage）
│       │   ├── commands.js             # 移動／重設指令與復原紀錄
│       │   ├── geometry.js             # 吸附、點選判定、鏡頭縮放
│       │   ├── pdf.js                  # 無相依的單頁 PDF 產生器
│       │   └── observable.js           # 事件發布／訂閱基底類別
│       ├── views/
│       │   ├── canvas_view.js          # 畫面上的版圖：鏡頭、提示、圖例
│       │   ├── floorplan_renderer.js   # 版圖繪製（畫面與匯出共用）
│       │   ├── export_view.js          # 匯出預覽對話框與 PNG／PDF 輸出
│       │   ├── sidebar_view.js         # 測資摘要、檢視設定、區塊列表
│       │   ├── score_view.js           # Cost 總覽與公式面板
│       │   ├── settings_view.js        # 設定對話框與主題套用
│       │   └── color_strategies.js     # 著色模式
│       └── controllers/
│           ├── app_controller.js       # 所有使用者動作的單一入口
│           ├── pointer_controller.js   # 滑鼠／觸控互動
│           └── io_controller.js        # 上傳、拖放、範例、說明
├── tests/
│   ├── engine_test.js                  # 評分引擎回歸測試
│   ├── editing_test.js                 # Model、指令、吸附測試
│   ├── settings_test.js                # 設定驗證與儲存測試
│   └── pdf_test.js                     # PDF 結構與無損影像測試
├── package.json                        # ES module 設定與 npm test
├── export_testcase.py                  # 官方驗證集 → JSON 匯出工具
├── op_wrapper.py                       # 官方提供的執行檔 wrapper（參考用）
├── problem_description.pdf             # 題目說明
├── qa_list.pdf                         # 官方 Q&A
└── official_presentation_slide.pdf     # 官方簡報
```

檔名一律使用小寫 `snake_case`（`README.md`、`package.json` 依慣例保留原名）。

## 架構

採用 MVC，搭配以下 design pattern：

| Pattern | 位置 | 用途 |
|---|---|---|
| Observer | `observable.js` → Model／ViewState／CommandHistory／SettingsModel | 狀態一變動就通知各 View 重繪（每個 frame 最多一次） |
| Command | `commands.js` | 移動、重設都是可 `undo()` 的指令，由 `CommandHistory` 管理 |
| State | `pointer_controller.js` | 滑鼠互動拆成 Idle → Pressed → Panning／DraggingBlock 四個狀態 |
| Strategy | `color_strategies.js` | 著色模式可抽換，畫布與下拉選單只依賴共同介面 |
| Dependency Injection | `settings_model.js` | 儲存層由外部注入，瀏覽器用 localStorage、測試用記憶體物件 |
| Facade／Mediator | `app_controller.js` | View 與其他 Controller 只透過它操作 Model，錯誤提示、清除紀錄等規則集中在這裡 |

`core/` 底下的檔案不依賴 DOM，評分邏輯與編輯邏輯都可以直接在 Node 測試。

## 開發

```bash
npm test                                 # 評分引擎與編輯邏輯測試（Node.js 18 以上）
python -m http.server 8000               # 本機預覽：http://localhost:8000
```

不需要 build。因為使用 ES module，本機預覽要透過 HTTP server，不能直接雙擊用 `file://` 開啟。公式由 KaTeX 0.16.9（cdnjs）渲染；CDN 無法連線時會改為顯示 LaTeX 原始碼。

參考資料：[IntelLabs/FloorSet iccad2026contest](https://github.com/IntelLabs/FloorSet/tree/main/iccad2026contest)、`problem_description.pdf`、`qa_list.pdf`。
