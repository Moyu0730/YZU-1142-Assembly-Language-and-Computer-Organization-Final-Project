# FloorSet 測資視覺化（ICCAD 2026 Problem C）

瀏覽器版的 FloorSet Challenge 測資視覺化工具：上傳官方格式的測資（可附解答），畫出 blocks、pins、nets 與各項約束，並把官方 cost 公式代入數值逐步算給你看。單一 `index.html`，沒有任何外部套件，可直接用 GitHub Pages 發布。

## 使用方式

1. 開啟 `index.html`（或 GitHub Pages 網址），預設會載入內建範例。
2. **上傳測資 JSON**（必要），可選擇再 **上傳解答 JSON**；也能把檔案直接拖到畫面上。
3. 左側「版圖」可切換：上傳的解答／參考解（`ground_truth`）／示意排列（shelf packing，只是讓你看出區塊大小，不是解答）。
4. 右側列出 hard constraints、HPWL、bbox 面積、soft violations、Cost 與 Total Score 權重，全部代入實際數值。點公式下方的 `#i` / `G1` / `M1` 標籤可以在圖上標示對應的區塊或群組。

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
├── index.html                      # 頁面骨架（GitHub Pages 入口）
├── assets/
│   ├── css/style.css               # 樣式與淺色／深色主題
│   ├── js/engine.js                # 評分引擎（不碰 DOM，對應官方 evaluator）
│   ├── js/app.js                   # UI：檔案載入、Canvas 繪圖、公式面板
│   └── image/logo.svg              # Logo／favicon
├── tests/engine_test.js            # 評分引擎回歸測試
├── export_testcase.py              # 官方驗證集 → JSON 匯出工具
├── op_wrapper.py                   # 官方提供的執行檔 wrapper（參考用）
├── problem_description.pdf         # 題目說明
├── qa_list.pdf                     # 官方 Q&A
└── official_presentation_slide.pdf # 官方簡報
```

檔名一律使用小寫 `snake_case`（`README.md` 依慣例保留大寫）。

## 開發

```bash
node tests/engine_test.js   # 評分引擎測試，需要 Node.js 18 以上
```

不需要 build。本機直接開 `index.html` 就能使用（`file://` 也可以，因為沒有用 ES module）。

參考資料：[IntelLabs/FloorSet iccad2026contest](https://github.com/IntelLabs/FloorSet/tree/main/iccad2026contest)、`problem_description.pdf`、`qa_list.pdf`。
