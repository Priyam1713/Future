"""Local experimental hand pose and image-derived crease candidates."""

import base64
from collections import deque
from hashlib import sha256
from io import BytesIO

import cv2 as cv
import mediapipe as mp
import numpy as np
from PIL import Image, ImageOps

MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/"
             "hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task")
MODEL_HASH = "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1"
MODEL_ID = f"fate-palm-opencv-v1+mediapipe-0.10.32:{MODEL_HASH}"
FILM_MODEL_ID = f"fate-palm-opencv-film-v2+mediapipe-0.10.32:{MODEL_HASH}"
MAX_BYTES = 20 * 1024 * 1024
SIZE = 480
LINES = ("heart", "head", "life")
NEIGHBORS = [(x, y) for y in (-1, 0, 1) for x in (-1, 0, 1) if x or y]


def decode(raw):
    if not 0 < len(raw) <= MAX_BYTES:
        raise ValueError("Choose a photo up to 20 MiB.")
    try:
        with Image.open(BytesIO(raw)) as image:
            if image.format not in ("PNG", "JPEG", "WEBP") or getattr(image, "is_animated", False):
                raise ValueError("Choose a still JPEG, PNG or WebP.")
            width, height = image.size
            if min(width, height) < 240 or width * height > 48_000_000:
                raise ValueError("Use at least 240 pixels per side and at most 48 megapixels.")
            exif = image.getexif().get(274, 1)
            image = ImageOps.exif_transpose(image)
            original_size = image.size
            image.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
            rgb = Image.new("RGB", image.size, "white")
            rgb.paste(image.convert("RGB"), mask=image.convert("RGBA").getchannel("A"))
            return np.array(rgb), {"image_sha256": sha256(raw).hexdigest(),
                                   "exif_orientation": exif, "original_size": original_size,
                                   "working_size": rgb.size}
    except (OSError, Image.DecompressionBombError) as exc:
        raise ValueError("This photo could not be decoded.") from exc


def image_url(image, extension):
    encoded = cv.imencode(f".{extension}", image)[1].tobytes()
    return f"data:image/{extension};base64," + base64.b64encode(encoded).decode("ascii")


def deskew(landmarks):
    wrist, middle = landmarks[[0, 9]]
    axis = middle - wrist
    length = np.linalg.norm(axis)
    if length < 24:
        raise ValueError("The palm occupies too little of the picture.")
    up = axis / length
    across = np.array([-up[1], up[0]])
    thumb_on_right = np.dot(landmarks[5] - landmarks[17], across) > 0
    # Canonical display puts the thumb side on the left.
    if thumb_on_right:
        across = -across
    scale = 0.62 * SIZE / length
    linear = np.array([across, -up]) * scale
    matrix = np.column_stack((linear, [.50 * SIZE, .83 * SIZE] - linear @ wrist))
    # An inset pose polygon limits filtering to the estimated palmar interior.
    outline = np.array([wrist - .30 * length * across, wrist + .30 * length * across,
                        (wrist + landmarks[2]) / 2 - .12 * length * across,
                        (wrist + landmarks[17]) / 2 + .19 * length * across,
                        *landmarks[[1, 2, 5, 9, 13, 17]]])
    palm = cv.convexHull(cv.transform(outline[None], matrix)[0].astype(np.float32)).reshape(-1, 2)
    rotation = float(np.degrees(np.arctan2(axis[0], -axis[1])))
    return matrix, palm, thumb_on_right, rotation


def path_from_component(xy):
    pixels = set(map(tuple, xy.tolist()))

    def sweep(start):
        parents = {start: None}
        queue = deque([start])
        while queue:
            node = queue.popleft()
            for dx, dy in NEIGHBORS:
                neighbor = (node[0] + dx, node[1] + dy)
                if neighbor in pixels and neighbor not in parents:
                    parents[neighbor] = node
                    queue.append(neighbor)
        return node, parents

    far, _ = sweep(tuple(xy[0]))
    end, parents = sweep(far)
    path = []
    while end is not None:
        path.append(end)
        end = parents[end]
    return cv.approxPolyDP(np.array(path, dtype=np.float32), 2.0, False).reshape(-1, 2)


def find_creases(gray, region):
    equalized = cv.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8)).apply(gray)
    smooth = cv.GaussianBlur(equalized, (5, 5), 0)
    enhanced = np.maximum.reduce([
        cv.morphologyEx(smooth, cv.MORPH_BLACKHAT,
                        cv.getStructuringElement(cv.MORPH_ELLIPSE, (size, size)))
        for size in (9, 17, 27)
    ])
    threshold = max(7, float(np.percentile(enhanced[region != 0], 84)))
    binary = np.where((enhanced >= threshold) & (region != 0), 255, 0).astype("uint8")
    binary = cv.morphologyEx(binary, cv.MORPH_CLOSE,
                             cv.getStructuringElement(cv.MORPH_ELLIPSE, (5, 5)))
    thin = cv.ximgproc.thinning(binary & region)
    count, labels, stats, _ = cv.connectedComponentsWithStats(thin)
    candidates = {}
    detail_paths = []
    for i in sorted(range(1, count), key=lambda i: int(stats[i, cv.CC_STAT_AREA]), reverse=True)[:30]:
        if stats[i, cv.CC_STAT_AREA] < 24:
            break
        y, x = np.where(labels == i)
        path = path_from_component(np.column_stack((x, y)))
        span_x, span_y = np.ptp(path, axis=0) / SIZE
        cx, cy = x.mean() / SIZE, y.mean() / SIZE
        if span_y >= .13 and span_y > .85 * span_x and cx < .56 and cy > .47:
            feature = "life"
        elif span_x >= .13 and span_x > span_y:
            feature = "heart" if cy < .43 else "head" if cy < .63 else None
        else:
            feature = None
        if feature and feature not in candidates:
            candidates[feature] = (path, float(enhanced[y, x].mean()))
        elif len(detail_paths) < 16 and np.linalg.norm(np.diff(path, axis=0), axis=1).sum() >= 30:
            detail_paths.append(path)
    # Count neighbors around each skeleton pixel in cyclic order. Three or
    # more transitions indicate a possible junction, including texture noise.
    ring = [(0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1)]
    adjacent = [np.roll(thin != 0, (dy, dx), axis=(0, 1)) for dx, dy in ring]
    transitions = np.sum([~adjacent[i - 1] & neighbor for i, neighbor in enumerate(adjacent)], axis=0)
    branch_pixels = (255 * ((thin != 0) & (transitions >= 3))).astype("uint8")
    _, _, _, centers = cv.connectedComponentsWithStats(branch_pixels)
    return thin, candidates, centers[1:][:160], detail_paths


def recover_transverse_paths(thin, candidates, detail_paths):
    """Recover supported pieces of transverse ridges merged with other creases."""
    for feature, top, bottom in (("heart", .23, .45), ("head", .42, .65)):
        if feature in candidates:
            continue
        band = thin.copy()
        band[:round(top * SIZE)] = 0
        band[round(bottom * SIZE):] = 0
        count, labels, stats, _ = cv.connectedComponentsWithStats(band)
        for i in sorted(range(1, count), key=lambda i: -int(stats[i, cv.CC_STAT_WIDTH]))[:8]:
            if stats[i, cv.CC_STAT_WIDTH] < .16 * SIZE:
                break
            y, x = np.where(labels == i)
            path = path_from_component(np.column_stack((x, y)))
            span_x, span_y = np.ptp(path, axis=0)
            if span_x < .16 * SIZE or span_x < 1.3 * span_y:
                continue
            if any(np.linalg.norm(path[:, None] - used[None, :], axis=2).min(axis=1).mean() < 14
                   for used, _ in candidates.values()):
                continue
            candidates[feature] = (path, None)
            detail_paths[:] = [detail for detail in detail_paths if
                               np.linalg.norm(path[:, None] - detail[None, :], axis=2).min(axis=1).mean() >= 14]
            break


class Recognizer:
    def __init__(self, path):
        model = path.read_bytes()
        if sha256(model).hexdigest() != MODEL_HASH:
            raise ValueError("The hand landmarker file does not match the pinned SHA-256.")
        options = mp.tasks.vision.HandLandmarkerOptions(
            base_options=mp.tasks.BaseOptions(model_asset_buffer=model), num_hands=2)
        self.detector = mp.tasks.vision.HandLandmarker.create_from_options(options)

    def analyze(self, rgb, metadata, *, mirrored=False, surface="unknown", previews=False, reading_view=False):
        height, width = rgb.shape[:2]
        result = self.detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
        output = {"model_id": FILM_MODEL_ID if reading_view else MODEL_ID,
                  "metadata": {**metadata, "input_mirrored": mirrored},
                  "surface": {"automatic": None, "declared": surface},
                  "hand": None, "palm_region": None, "quality": {}, "quality_failures": [],
                  "features": {}, "candidates": {}, "junctions": [], "abstained": []}
        if previews:
            output["original"] = image_url(cv.cvtColor(rgb, cv.COLOR_RGB2BGR), "jpeg")

        def finish():
            output["abstained"] = [f for f in ("palm", "orientation", *LINES, "marking")
                                    if f not in output["features"]]
            if output["surface"]["automatic"] is None:
                output["abstained"].append("surface")
            return output

        failures = output["quality_failures"]
        if len(result.hand_landmarks) != 1:
            failures.append("multiple_hands" if result.hand_landmarks else "no_hand_detected")
            return finish()
        unit = np.array([(p.x, p.y) for p in result.hand_landmarks[0]])
        landmarks = unit * [width, height]
        label = result.handedness[0][0]
        side = label.category_name.lower()
        if mirrored:
            side = {"left": "right", "right": "left"}[side]
        output["hand"] = {"landmarks": unit.tolist(), "side_candidate": side,
                          "uncalibrated_handedness_score": label.score}
        if np.any((unit < .012) | (unit > .988)):
            failures.append("possible_clipping")
        if np.any(np.linalg.norm(landmarks[[8, 12, 16, 20]] - landmarks[[5, 9, 13, 17]],
                                axis=1) < .45 * np.linalg.norm(landmarks[9] - landmarks[0])):
            failures.append("possible_folded_or_occluded_fingers")
        try:
            matrix, palm, reflected, rotation = deskew(landmarks)
        except ValueError:
            failures.append("palm_too_small")
            return finish()
        inverse = cv.invertAffineTransform(matrix)
        normalized = cv.warpAffine(rgb, matrix, (SIZE, SIZE), borderMode=cv.BORDER_CONSTANT)
        output["metadata"].update(working_to_normalized=matrix.tolist(),
                                  normalized_to_working=inverse.tolist(), normalized_size=[SIZE, SIZE],
                                  rotation_degrees=rotation, normalization_reflects=bool(reflected))

        def original_points(path):
            return np.clip(cv.transform(path[None], inverse)[0] / [width, height], 0, 1).tolist()

        closed_palm = np.concatenate((palm, palm[:1]))
        output["palm_region"] = {"points": original_points(closed_palm),
                                 "normalized_points": (closed_palm / SIZE).tolist()}
        if previews and not reading_view:
            output["normalized"] = image_url(cv.cvtColor(normalized, cv.COLOR_RGB2BGR), "jpeg")
        across_width = abs(np.dot(matrix[0, :2], landmarks[5] - landmarks[17]))
        if across_width >= .28 * SIZE and label.score >= .8:
            right_in_unmirrored_frame = bool(reflected) != mirrored
            output["surface"]["automatic"] = ("palm" if right_in_unmirrored_frame == (side == "right")
                                                else "back")
        if surface == "back":
            failures.append("back_declared")
            return finish()
        if surface == "unknown" and output["surface"]["automatic"] != "palm":
            failures.append("back_candidate" if output["surface"]["automatic"] == "back"
                            else "surface_unclear")
            if not reading_view or output["surface"]["automatic"] == "back":
                return finish()
        if output["surface"]["automatic"] == "palm":
            output["features"]["palm"] = {"label": "present", "points": output["palm_region"]["points"]}
        output["features"]["orientation"] = {"label": side, "rotation_degrees": rotation}
        region = np.zeros((SIZE, SIZE), np.uint8)
        cv.fillConvexPoly(region, palm.astype(np.int32), 255)
        region = cv.erode(region, cv.getStructuringElement(cv.MORPH_ELLIPSE, (19, 19)))
        valid = cv.warpAffine(np.full((height, width), 255, np.uint8), matrix, (SIZE, SIZE))
        region[valid != 255] = 0
        gray = cv.cvtColor(normalized, cv.COLOR_RGB2GRAY)
        if cv.countNonZero(region) < 300:
            failures.append("insufficient_palm_region")
            return finish()
        pixels = gray[region != 0]
        dark, bright = np.percentile(pixels, (5, 95))
        sharpness = cv.Laplacian(gray, cv.CV_32F)[region != 0].var()
        output["quality"] = {"luma_p05": float(dark), "luma_p95": float(bright),
                             "laplacian_variance": float(sharpness)}
        if dark < 12 or bright > 249 or bright - dark < 22:
            failures.append("poor_exposure_or_contrast")
        if sharpness < 12:
            failures.append("possible_blur_or_low_texture")
        blocked = ("poor_exposure_or_contrast" in failures if reading_view else
                   any(flag != "possible_blur_or_low_texture" for flag in failures))
        if sharpness < 4 or blocked:
            return finish()
        thin, candidates, junctions, detail_paths = find_creases(gray, region)
        if reading_view:
            recover_transverse_paths(thin, candidates, detail_paths)
        if previews:
            if not reading_view:
                mask = np.zeros((SIZE, SIZE, 4), dtype=np.uint8)
                mask[thin != 0] = (255, 217, 152, 200)
                output["crease_mask"] = image_url(mask, "png")
            output["detail_paths"] = [original_points(path) for path in detail_paths]
            points = original_points(junctions.astype(np.float32)) if len(junctions) else []
            if reading_view:
                separated = []
                for point in points:
                    if all(np.linalg.norm(np.subtract(point, other)) >= .038 for other in separated):
                        separated.append(point)
                    if len(separated) == 8:
                        break
                points = separated
            output["detail_junctions"] = points
        output["junctions"] = (junctions / SIZE).tolist()
        for feature, (path, strength) in candidates.items():
            points = original_points(path)
            output["features"][feature] = {"label": "present", "points": points}
            output["candidates"][feature] = {"points": points, "normalized_points": (path / SIZE).tolist(),
                                             "uncalibrated_blackhat_strength": strength}
        return finish()
