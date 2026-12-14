# %% RGB · 像素与缩放
import numpy as np

image = np.array([
    [[255, 128, 32], [48, 196, 160]],
    [[64, 112, 240], [224, 80, 144]],
], dtype=np.uint8)
scaled = image.astype(np.float32) / 255
print(image.shape, image.size)
print(scaled[0, 0].round(3))
assert scaled.shape == (2, 2, 3) and scaled.size == 12
np.testing.assert_allclose(scaled[0, 0, 1], 128 / 255)

# %% Layout · 换轴与展平
n = 16
nhwc = np.repeat(image[None], n, axis=0)
nchw = nhwc.transpose(0, 3, 1, 2)
flat_hwc = nhwc.reshape(n, -1)
flat_chw = nchw.reshape(n, -1)
print(nhwc.shape, nchw.shape, flat_chw.shape)
print(flat_hwc[0])
print(flat_chw[0])
assert flat_chw.shape == (n, 12)
assert flat_hwc[0, 3] == flat_chw[0, 1] == 48
np.testing.assert_array_equal(nchw.transpose(0, 2, 3, 1), nhwc)

# Same shape, wrong channel grouping / 形状相同，通道分组错误
wrong = nhwc.reshape(n, 3, 2, 2)
print(wrong[0, 0, 0, 1], nchw[0, 0, 0, 1])
assert wrong[0, 0, 0, 1] == 128

# %% NumPy · 矩阵乘法与广播
X = image[0].astype(np.float32)
W = np.array([[1, 0], [0, 1], [0, 0]], dtype=np.float32)
b = np.array([-10, 10], dtype=np.float32)
scores = X @ W + b
print(scores, scores.argmax(axis=1))
np.testing.assert_array_equal(scores, [[245, 138], [38, 206]])
np.testing.assert_array_equal(scores.argmax(axis=1), [0, 1])

# One bias per sample by mistake / 误把偏置加到样本轴
per_sample = X @ W + b[:, None]
print(per_sample)
assert per_sample.shape == scores.shape
assert not np.array_equal(per_sample, scores)

X3 = image.reshape(-1, 3)[:3].astype(np.float32)
print(X3 @ W + b)
try:
    X3 @ W + b[:, None]
except ValueError as error:
    print("Expected shape mismatch / 预期的形状错误", error)
else:
    raise AssertionError("Expected incompatible shapes (3, 2) and (2, 1)")
