# Notebook helpers · 看图与画曲线，按需展开
import base64
from html import escape
import struct
import zlib

class Figure:
    def __init__(self, html):
        self.html = html

    def _repr_html_(self):
        return self.html

def show(html):
    # Jupyter provides display. In a plain script the numeric report still works.
    try:
        render = display
    except NameError:
        return
    render(Figure(html))

def thumbnail(rgb):
    # Encode the original 32 × 32 RGB pixels without additional libraries.
    def chunk(kind, data):
        size = struct.pack(">I", len(data))
        crc = struct.pack(">I", zlib.crc32(kind + data))
        return size + kind + data + crc
    header = struct.pack(">IIBBBBB", 32, 32, 8, 2, 0, 0, 0)
    rows = b"".join(b"\0" + row.tobytes() for row in rgb)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")
    return base64.b64encode(png).decode()

def gallery(ids, probs=None):
    cards = []
    for i, idx in enumerate(ids):
        label = names[labels[idx]]
        caption = f"#{idx} · {label}"
        if probs is not None:
            top = np.argsort(-probs[i], kind="stable")[:2]
            caption += "".join(f"<br>{names[k]} {probs[i, k]:.1%}" for k in top)
        cards.append(f'<div><img width="96" alt="{label}" src="data:image/png;base64,{thumbnail(images[idx])}"><br>{caption}</div>')
    if cards:
        show('<div style="display:flex;gap:16px;flex-wrap:wrap">' + "".join(cards) + "</div>")

def chart(metric):
    colors = ["#007e73", "#d65b12", "#6654c0"]
    lines, legend = [], []
    rounds = max(len(history) for _, history, _ in runs.values())
    ceiling = 1 if metric else max(max(row[0], row[2]) for _, history, _ in runs.values() for row in history)
    for j, (name, (best_epoch, history, _)) in enumerate(runs.items()):
        color = colors[j] if j < len(colors) else f"hsl({j * 137 % 360},65%,35%)"
        legend.append(f'<span style="color:{color}">{escape(str(name))} · best 最佳轮 {best_epoch}</span>')
        for offset in (0, 2):
            values = [row[offset + metric] for row in history]
            points = [(54 + 410*i/max(1, rounds-1), 192 - v/max(ceiling, 1e-9)*156)
                      for i, v in enumerate(values)]
            coords = " ".join(f"{x},{y}" for x, y in points)
            dash = "5 4" if offset else "none"
            lines.append(f'<polyline fill="none" stroke="{color}" stroke-width="2" stroke-dasharray="{dash}" points="{coords}"/>')
            if offset:
                x, y = points[best_epoch - 1]
                lines.append(f'<circle cx="{x}" cy="{y}" r="5" fill="{color}"/>')
            elif len(points) == 1:
                x, y = points[0]
                lines.append(f'<rect x="{x-7}" y="{y-7}" width="14" height="14" fill="none" stroke="{color}"/>')
    title = "Accuracy · 准确率" if metric else "CE · 交叉熵"
    last_tick = f'<text x="460" y="212">{rounds}</text>' if rounds > 1 else ""
    key = ("□ train 训练　● validation 验证" if rounds == 1 else
           "━ train 训练　┄ validation 验证　● min validation CE 最佳轮")
    show(f'<b>{title}</b> · {key}'
         f'<div style="display:flex;gap:16px;flex-wrap:wrap;overflow-wrap:anywhere">{"".join(legend)}</div>'
         '<svg viewBox="0 0 500 225" style="max-width:640px;width:100%;background:white;font:13px sans-serif">'
         '<path d="M54 36 V192 H464" fill="none" stroke="gray"/>'
         f'<text x="4" y="40">{ceiling:.2f}</text><text x="29" y="195">0</text>'
         f'<text x="50" y="212">1</text><text x="220" y="212">Epoch / 轮次</text>{last_tick}'
         + "".join(lines) + "</svg>")

# Lesson · 先看训练样本与原始标签
gallery(train_ids[:8])
