"""Trace dark valleys in separate anatomical search corridors."""

import cv2 as cv
import numpy as np

# Offsets from the middle-finger base, in units of palm breadth and length.
# These define search corridors. The returned points come from pixel evidence.
CORRIDORS = {
    "heart": ((-.22, .06), (-.08, .17), (.24, .30), (.56, .37), (.80, .43)),
    "head": ((-.65, .15), (-.28, .25), (.03, .36), (.36, .49), (.69, .61)),
    "life": ((-.58, .32), (-.40, .32), (-.22, .40), (-.09, .56),
             (-.045, .75), (-.13, .88), (-.36, .99)),
}


def corridor_controls(joints, controls):
    breadth = abs(joints[17, 0] - joints[5, 0])
    length = joints[0, 1] - joints[9, 1]
    return joints[9] + np.asarray(controls) * [breadth, length]


def sample_curve(controls):
    distance = np.r_[0, np.cumsum(np.linalg.norm(np.diff(controls, axis=0), axis=1))]
    samples = np.linspace(0, distance[-1], round(distance[-1] / 3) + 1)
    points = np.stack([np.interp(samples, distance, v) for v in controls.T], axis=1)
    points = cv.GaussianBlur(points.astype(np.float32), (1, 7), 1.2, borderType=cv.BORDER_REPLICATE)
    tangent = np.gradient(points, axis=0)
    normal = tangent[:, [1, 0]] * [-1, 1] / np.maximum(.001, np.linalg.norm(tangent, axis=1, keepdims=True))
    return points, normal.astype(np.float32)


def sample(image, xy, interpolation=cv.INTER_LINEAR):
    return cv.remap(image, xy[..., 0].astype(np.float32), xy[..., 1].astype(np.float32), interpolation)


def track(ridge, offsets, drift_weight):
    steps = np.arange(len(offsets))[:, None]
    # Track lateral velocity as well as position. Changing direction sharply
    # costs more than following the same valley through a weak junction.
    velocity = np.array([0, -1, 1, -2, 2])
    predecessors = steps - velocity
    valid = (predecessors >= 0) & (predecessors < len(steps))
    predecessors = np.clip(predecessors, 0, len(steps) - 1)
    bend = 1.7 * (velocity[:, None] - velocity[None, :])**2
    drift = drift_weight * offsets**2
    parents = np.zeros((*ridge.shape, len(velocity)), dtype=np.int8)
    costs = (ridge[0] - drift)[:, None] - .7 * velocity**2
    for row in range(1, len(ridge)):
        choices = costs[predecessors] - bend
        parents[row] = choices.argmax(axis=-1)
        costs = np.where(valid, choices.max(axis=-1), -np.inf)
        costs += (ridge[row] - drift)[:, None] - .55 * velocity**2
    path = np.empty(len(ridge), dtype=np.intp)
    path[-1], speed = np.unravel_index(costs.argmax(), costs.shape)
    for row in range(len(path) - 1, 0, -1):
        path[row - 1] = predecessors[path[row], speed]
        speed = parents[row, path[row], speed]
    return path


def trace_one(gray, region, controls, width, exclusion, drift_weight):
    axis, normal = sample_curve(controls)
    normals = normal[:, None, :]
    offsets = np.arange(-width, width + 1, 2, dtype=np.float32)
    locations = axis[:, None, :] + normals * offsets[None, :, None]
    center = sample(gray, locations)
    ridge = np.maximum.reduce([
        np.minimum(sample(gray, locations + radius * normals), sample(gray, locations - radius * normals)) - center
        for radius in (3.5, 6., 9.)
    ])
    inside = sample(region, locations, cv.INTER_NEAREST) > 0
    for path in exclusion:
        inside &= np.min(np.linalg.norm(locations[:, :, None] - path[None, None, :], axis=3), axis=2) > 12
    values = np.where(inside, np.clip(ridge, -5, 14), -36)
    indices = track(values, offsets, drift_weight)
    rows = np.arange(len(axis))
    path = locations[rows, indices]
    supported = inside[rows, indices] & (ridge[rows, indices] >= 2.1)
    support = np.flatnonzero(supported)
    if len(support) < .50 * len(rows):
        return None
    # Keep only the strongest supported run when a long gap interrupts the trace.
    runs = np.split(support, np.flatnonzero(np.diff(support) > 7) + 1)
    best = max(runs, key=len)
    if len(best) < .46 * len(rows):
        return None
    start, end = best[[0, -1]]
    score = float(np.mean(ridge[best, indices[best]]))
    if score < 5.5:
        return None
    section = cv.GaussianBlur(path[start:end + 1], (1, 5), .85, borderType=cv.BORDER_REPLICATE)
    return cv.approxPolyDP(section, .85, False).reshape(-1, 2), score


def principal_creases(gray, region, joints):
    gray = cv.GaussianBlur(gray.astype(np.float32), (0, 0), 1.15)
    traced = {}
    for feature, offsets in CORRIDORS.items():
        controls = corridor_controls(joints, offsets)
        exclusion = [traced["heart"][0]] if feature == "head" and "heart" in traced else []
        width, drift = (36, .008) if feature == "life" else (26, .003)
        result = trace_one(gray, region, controls, width, exclusion, drift)
        if result is not None:
            traced[feature] = result
    return traced


def tracing_region(joints, palm, size):
    wrist, index, little = joints[[0, 5, 17]]
    length = wrist[1] - joints[9, 1]
    anchors = np.array([index, little, (little + wrist) / 2])
    anchors += length * np.array([[-.15, .15], [.16, .04], [.22, 0]])
    outline = np.vstack((palm, anchors))
    mask = np.zeros((size, size), np.uint8)
    cv.fillConvexPoly(mask, cv.convexHull(outline.astype(np.float32)).astype(np.int32), 255)
    return cv.erode(mask, cv.getStructuringElement(cv.MORPH_ELLIPSE, (9, 9)))
