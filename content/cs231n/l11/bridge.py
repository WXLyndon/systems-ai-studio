# %% Byte pairs · 字节对
from collections import Counter
import numpy as np

def merge(tokens, pair):
    out = []
    i = 0
    while i < len(tokens):
        if tuple(tokens[i:i+2]) == pair:
            out.append(pair[0] + pair[1])
            i += 2
        else:
            out.append(tokens[i])
            i += 1
    return out

def split_bytes(piece):
    return [bytes([b]) for b in piece.encode("utf-8")]

tokens = split_bytes("banana")
rules = []
for _ in range(4):
    counts = Counter(zip(tokens, tokens[1:]))
    pair = max(counts, key=lambda p: (counts[p], p))
    tokens = merge(tokens, pair)
    rules.append(pair)
    print(pair, counts[pair], tokens)
    assert b"".join(tokens) == b"banana"
assert rules[0] == (b"n", b"a") and tokens == [b"banana"]
assert merge(split_bytes("aaa"), (b"a", b"a")) == [b"aa", b"a"]
test = split_bytes("banana猫")
for pair in rules:
    test = merge(test, pair)
assert len(test) == 4 and b"".join(test).decode("utf-8") == "banana猫"

def costs(v, t, tied=False, d=32, layers=2):
    return ((1 if tied else 2)*v*d, 2*t*d*v, 4*layers*t*t*d, 4*layers*t*d)

# Two independent pieces. Compare 0 merges with 1 merge.
assert costs(256, 12) == (16384, 196608, 36864, 3072)
assert costs(257, 8) == (16448, 131584, 16384, 2048)
assert costs(257, 8, True) == (8224, 131584, 16384, 2048)

# %% RMSNorm · 平移与缩放
def rms(x):
    return x / np.sqrt(np.mean(x**2, axis=-1, keepdims=True) + 1e-5)

def ln(x):
    return rms(x - x.mean(axis=-1, keepdims=True))

x = np.array([-3., -1., 1., 3.])
np.testing.assert_allclose(ln(x), rms(x))
np.testing.assert_allclose(ln(x + 2), ln(x))
assert not np.allclose(rms(x + 2), rms(x))
np.testing.assert_array_equal(rms(x * 0), np.zeros_like(x))
print("shift by 2", ln(x + 2), rms(x + 2))

# %% RoPE · 相对旋转
def rotate(pair, pos, omega):
    c, s = np.cos(pos * omega), np.sin(pos * omega)
    return np.array([[c, -s], [s, c]]) @ pair

q, k = np.eye(2)
for omega in (1., .01):
    m, n = 4, 2
    score = rotate(q, m, omega) @ rotate(k, n, omega)
    np.testing.assert_allclose(score, np.sin((m - n) * omega))
    np.testing.assert_allclose(score, rotate(q, m+3, omega) @ rotate(k, n+3, omega))
    print(omega, score)

# %% SwiGLU · 门控与参数量
def swiglu(x, gate, up, down):
    g = gate @ x
    return down @ ((g / (1 + np.exp(-g))) * (up @ x))

gate = np.array([[-1., 0.], [0., 1.], [1., 1.]])
up = np.array([[2., 0.], [0., 1.], [0., 2.]])
down = np.array([[1., 0., 0.], [0., 1., 1.]])
np.testing.assert_allclose(swiglu(np.array([1., 0.]), gate, up, down), [-2/(1+np.e), 0.])
d, f = 32, 64
h = min(range(1, f+1), key=lambda w: abs(3*d*w - 2*d*f))
assert (h, 3*d*h, 2*d*f) == (43, 4128, 4096)
print("width, SwiGLU, GELU", h, 3*d*h, 2*d*f)
