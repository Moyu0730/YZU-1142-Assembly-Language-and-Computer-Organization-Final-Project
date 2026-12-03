"""Export FloorSet-Lite validation cases to JSON for visualizer.html.

Put this file in FloorSet/iccad2026contest/ (next to iccad2026_evaluate.py) and run:
    python export_testcase.py                 # all 100 cases
    python export_testcase.py --test-id 0 99  # selected cases

Each JSON holds exactly the solve() payload that op_wrapper.py pipes to the
executable, plus hpwl_baseline / area_baseline / ground_truth for scoring.
Target positions and baselines are built the same way ContestEvaluator.evaluate does.
"""
import argparse
import json
from pathlib import Path

from iccad2026_evaluate import ContestEvaluator

ap = argparse.ArgumentParser()
ap.add_argument("--data-path", default="../")
ap.add_argument("--test-id", type=int, nargs="*")
ap.add_argument("--out-dir", default="testcases_json")
args = ap.parse_args()

ev = ContestEvaluator(args.data_path, verbose=False)
ev._load_dataset()
out = Path(args.out_dir)
out.mkdir(exist_ok=True)

for idx in args.test_id if args.test_id else range(len(ev.dataset)):
    sample = ev.dataset[idx]
    area, b2b, p2b, pins, cons = sample["input"]
    n = int((area != -1).sum().item())
    base, gt = ev._extract_baseline(idx, sample["label"], b2b, p2b, pins, n)

    target = [[-1.0] * 4 for _ in range(n)]
    for i in range(n):
        if cons[i, 1] != 0:  # preplaced: x, y, w, h
            target[i] = [float(v) for v in gt[i]]
        elif cons[i, 0] != 0:  # fixed-shape: w, h
            target[i][2:] = [float(gt[i][2]), float(gt[i][3])]

    payload = {
        "test_id": idx,
        "block_count": n,
        "area_targets": area.tolist(),
        "b2b_connectivity": b2b.tolist(),
        "p2b_connectivity": p2b.tolist(),
        "pins_pos": pins.tolist(),
        "constraints": cons.tolist(),
        "target_positions": target,
        "hpwl_baseline": float(base["hpwl_baseline"]),
        "area_baseline": float(base["area_baseline"]),
        "ground_truth": [[float(v) for v in p] for p in gt],
    }
    path = out / f"case_{idx:03d}_n{n}.json"
    path.write_text(json.dumps(payload))
    print(f"wrote {path}")
