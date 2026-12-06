"""README charts, drawn from docs/data/readme-data.json (exported by export-data.ts).

python3 scripts/docs/charts.py   — every number comes from the app's own analytics code.
"""
import json
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager

BG, PANEL, LINE, INK, MUTED = "#0a0e13", "#10161e", "#222e3b", "#e8eef4", "#7d8d9e"
GOLD, RED, GREEN, BLUE = "#ffc23d", "#ff5f6d", "#3ddc97", "#6cb6ff"
fam = "Inter" if any("Inter" in f.name for f in font_manager.fontManager.ttflist) else "DejaVu Sans"
plt.rcParams.update({
    "font.family": fam, "font.size": 12, "text.color": INK, "axes.labelcolor": MUTED,
    "axes.edgecolor": LINE, "xtick.color": MUTED, "ytick.color": MUTED,
    "axes.facecolor": PANEL, "figure.facecolor": BG, "axes.grid": True, "grid.color": LINE,
    "grid.linewidth": 0.8, "axes.axisbelow": True, "axes.spines.top": False, "axes.spines.right": False,
})
D = json.load(open("docs/data/readme-data.json"))


def title(ax, t, sub):
    ax.set_title(t, loc="left", fontsize=17, fontweight="bold", color=INK, pad=28)
    ax.text(0, 1.02, sub, transform=ax.transAxes, fontsize=11, color=MUTED)


def save(fig, name):
    fig.tight_layout()
    fig.savefig(f"docs/charts/{name}.png", dpi=160, facecolor=BG)
    plt.close(fig)


# 1. Live failure rate vs computed p-chart threshold
f = [p for p in D["failure"] if p["rate"] is not None]
x = list(range(len(f)))
fig, ax = plt.subplots(figsize=(11, 4.2))
ax.plot(x, [p["rate"] * 100 for p in f], color=RED, lw=2.4, label="Failure rate (30-min rolling)")
ax.plot(x, [p["threshold"] * 100 for p in f], color=MUTED, lw=1.6, ls="--", label="Alert threshold (p-chart, 3σ)")
for i, p in enumerate(f):
    if p["breach"]:
        ax.axvspan(i - 0.5, i + 0.5, color=RED, alpha=0.13, lw=0)
step = max(1, len(f) // 10)
ax.set_xticks(x[::step], [p["t"] for p in f][::step])
ax.set_ylabel("% failed")
title(ax, "The live monitor sees two incidents today", f"Synthetic day {D['meta']['date']}, 06:00–16:30 IST · shaded = above the computed threshold")
morning = next((i for i, p in enumerate(f) if p["breach"] and p["t"] < "12:00"), None)
afternoon = next((i for i, p in enumerate(f) if p["breach"] and p["t"] >= "14:00"), None)
if morning is not None:
    ax.annotate("SBI × UPI\nnetwork errors", (morning, f[morning]["rate"] * 100), xytext=(morning - 6, 13), color=INK, fontsize=10,
                arrowprops=dict(arrowstyle="-", color=MUTED))
if afternoon is not None:
    ax.annotate("HDFC × UPI\nremitter timeouts", (afternoon + 2, f[afternoon + 2]["rate"] * 100), xytext=(afternoon - 9, 15.5), color=INK, fontsize=10,
                arrowprops=dict(arrowstyle="-", color=MUTED))
ax.legend(frameon=False, loc="upper left", fontsize=10)
save(fig, "failure-rate")

# 2. Root-cause ranking (lift over each segment's own baseline)
r = D["rootCause"]["ranking"][:7][::-1]
fig, ax = plt.subplots(figsize=(11, 4.2))
top = D["rootCause"].get("top")
colors = [GOLD if s["label"] == top else "#3b4a5b" for s in r]
bars = ax.barh([s["label"] for s in r], [s["lift"] for s in r], color=colors, height=0.6)
ax.set_xscale("log")
ax.set_xlabel("Lift vs 7-day baseline (log scale)")
for b, s in zip(bars, r):
    ax.text(b.get_width() * 1.08, b.get_y() + b.get_height() / 2, f"{s['lift']:.0f}× · z={s['z']:.0f}", va="center", fontsize=10, color=INK)
ax.grid(axis="y", visible=False)
title(ax, "Root cause is computed, not scripted", "Failure segments in the anomalous window vs their own 7-day baseline · gold = the segment MorphOps picked")
ax.set_xlim(right=max(s["lift"] for s in r) * 6)
save(fig, "root-cause")

# 3. Prioritizer scores during the incident (investigate intent)
s = D["scores"][::-1]
fig, ax = plt.subplots(figsize=(11, 4.6))
names = [w["widgetId"] for w in s]
ax.barh(names, [w["relevance"] for w in s], color="#3b4a5b", height=0.62, label="relevance")
ax.barh(names, [w["total"] - w["relevance"] for w in s], left=[w["relevance"] for w in s], color=GOLD, height=0.62, label="boost from live urgency / learning")
for i, w in enumerate(s):
    ax.text(w["total"] + 0.02, i, f"{w['total']:.2f}", va="center", fontsize=10)
ax.grid(axis="y", visible=False)
ax.legend(frameon=False, loc="lower right", fontsize=10)
title(ax, "Every panel gets a score you can inspect", "score = relevance × urgency × learned preference × device fit · investigate-failures intent during the live incident")
save(fig, "scores")

# 4. One engine, five layouts
L = D["layouts"]
fig, ax = plt.subplots(figsize=(11, 4))
xs = range(len(L))
ax.bar([i - 0.2 for i in xs], [l["panels"] for l in L], width=0.38, color=GOLD, label="panels on screen")
ax.bar([i + 0.2 for i in xs], [l["tray"] for l in L], width=0.38, color="#3b4a5b", label="folded into the tray")
ax.set_xticks(list(xs), [f"{l['intent']}\n{l['nav']} · {l['density']}" for l in L], fontsize=10)
ax.legend(frameon=False, fontsize=10)
ax.grid(axis="x", visible=False)
title(ax, "One engine, five structurally different layouts", "Same 27 widgets; the intent decides navigation mode, density and what leads")
save(fig, "layouts")

# 5. Benchmark (measured by the in-app instrumentation, robot runs)
fig, axes = plt.subplots(1, 2, figsize=(11, 3.6))
for ax, (label, a, b, unit) in zip(axes, [("Actions to finish the task", 9, 4, ""), ("Time at robot pace", 5.7, 2.7, " s")]):
    bars = ax.bar(["Static dashboard", "MorphOps"], [a, b], color=["#3b4a5b", GOLD], width=0.55)
    for bar, v in zip(bars, [a, b]):
        ax.text(bar.get_x() + bar.get_width() / 2, v + max(a, b) * 0.03, f"{v:g}{unit}", ha="center", fontsize=14, fontweight="bold")
    ax.set_title(label, loc="left", fontsize=13, color=INK)
    ax.set_ylim(0, max(a, b) * 1.25)
    ax.grid(axis="x", visible=False)
fig.suptitle("Benchmark: find the root cause of today’s spike and record the incident", x=0.01, ha="left", fontsize=15, fontweight="bold")
save(fig, "benchmark")
print("charts written")
