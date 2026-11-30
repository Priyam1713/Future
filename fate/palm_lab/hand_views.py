"""Visible geometry for complementary views of one hand."""

import cv2 as cv
import numpy as np

from .principal_creases import sample, track


def front_regions(joints, to_original):
    wrist, thumb, index, middle, ring, little = joints[[0, 1, 5, 9, 13, 17]]
    length = wrist[1] - middle[1]
    centers = {
        name: base + [.0, .095 * length]
        for name, base in zip(("Jupiter", "Saturn", "Apollo", "Mercury"), (index, middle, ring, little))
    }
    centers.update({
        "Venus": .58 * thumb + .42 * wrist,
        "Luna": .31 * little + .69 * wrist,
        "Lower Mars": .48 * index + .52 * thumb,
        "Upper Mars": .62 * little + .38 * wrist,
        "Plain of Mars": .59 * middle + .41 * wrist,
    })
    points = to_original(np.asarray(list(centers.values()), dtype=np.float32))
    return [{"label": name, "point": point} for name, point in zip(centers, points)]


def trace_side_edge(rgb, joints):
    wrist, thumb, index, middle, little = joints[[0, 4, 5, 9, 17]]
    axis = middle - wrist
    length = np.linalg.norm(axis)
    if length < 24:
        return None, "palm_too_small"
    up = axis / length
    across = np.array([-up[1], up[0]])
    if abs((index - little) @ across) > .53 * length:
        return None, "side_too_frontal"
    thumb_offset = (thumb - wrist) @ across
    if abs(thumb_offset) < .10 * length:
        return None, "side_edge_unclear"
    outward = -np.sign(thumb_offset) * across
    anchor = wrist + np.linspace(.22, .98, 65)[:, None] * (little - wrist)
    offsets = np.linspace(.035, .32, 47) * length
    xy = anchor[:, None, :] + offsets[None, :, None] * outward
    gray = cv.GaussianBlur(cv.cvtColor(rgb, cv.COLOR_RGB2GRAY).astype(np.float32), (0, 0), 1.45)
    stride = max(2., .019 * length)
    outer, inner = xy + stride * outward, xy - stride * outward
    height, width = gray.shape
    valid = ((outer >= 0) & (outer < [width - 1, height - 1]) &
             (inner >= 0) & (inner < [width - 1, height - 1])).all(axis=2)
    gradient = sample(gray, outer) - sample(gray, inner)
    # Either background polarity is possible. Require one sign throughout the edge.
    options = []
    for sign in (1, -1):
        response = sign * gradient
        chosen = track(np.where(valid, np.clip(response, -20, 45), -80), offsets / 3, .0005)
        rows = np.arange(len(anchor))
        selected = response[rows, chosen]
        supported = np.flatnonzero(valid[rows, chosen] & (selected >= 14))
        if supported.size:
            sections = np.split(supported, np.flatnonzero(np.diff(supported) > 4) + 1)
            run = max(sections, key=len)
            if len(run) >= 42:
                options.append((len(run), float(selected[run].mean()), chosen, run))
    if not options:
        return None, "side_edge_unclear"
    _, _, chosen, run = max(options, key=lambda item: item[:2])
    rows = np.arange(run[0], run[-1] + 1)
    path = cv.approxPolyDP(xy[rows, chosen[rows]].astype(np.float32), 1.4, False).reshape(-1, 2)
    return (path / [width, height]).tolist(), None
