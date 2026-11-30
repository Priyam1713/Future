import unittest
from pathlib import Path

from fate.palm_evaluation import FEATURES
from fate.palm_lab.cohort import score_cohort
from fate.palm_lab.photo_reading import read_photo


class PhotoReadingTests(unittest.TestCase):
    def test_reading_links_to_detected_features_and_withholds_uncertain_surface(self):
        result = {"quality_failures": [], "candidates": {
            "head": {"normalized_points": [[.2, .4], [.6, .55]]}}}
        reading = read_photo(result)
        self.assertEqual([row["feature"] for row in reading["passages"]], ["head"])
        self.assertIn("downward", reading["passages"][0]["context"])
        self.assertTrue(reading["references"])
        result["quality_failures"].append("surface_unclear")
        self.assertFalse(read_photo(result)["references"])
        result["candidates"].clear()
        self.assertFalse(read_photo(result)["passages"])


class CohortTests(unittest.TestCase):
    def test_split_privacy_and_repeatability(self):
        partitions = ["train", "calibration", "test", "test"]
        manifest = [{"id": str(i), "split": split, "repeat_group": split}
                    for i, split in enumerate(partitions)]
        features = {key: {"label": None} for key in FEATURES}
        features["life"] = {"label": "present", "points": [[.2, .4], [.25, .7]]}
        labels = {"schema_version": 1, "label_origin": "independent-human", "photos": [
            {"id": row["id"], "image_sha256": row["id"], "subject": row["split"],
             "reviewer": "human", "license": "test fixture", "conditions": ["synthetic"], "features": features}
            for row in manifest]}
        predictions = {"schema_version": 1, "model_id": "test", "operator": "model-runner", "photos": [
            {"id": row["id"], "image_sha256": row["id"], "features": {"life": features["life"]}}
            for row in manifest]}
        result = score_cohort(manifest, labels, predictions, "test")
        self.assertEqual((result["photos"], result["subjects"]), (2, 1))
        self.assertEqual(result["same_hand_repeatability"]["life"]["both_localized_rate"], 1)
        labels["photos"][0]["subject"] = "test"
        with self.assertRaisesRegex(ValueError, "more than one partition"):
            score_cohort(manifest, labels, predictions, "test")


class RecognitionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from fate.palm_lab import recognition as pipeline
        cls.pipeline = pipeline

    def test_pixels_generate_three_paths_with_no_landmarks_supplied(self):
        p = self.pipeline
        gray = p.np.full((p.SIZE, p.SIZE), 166, p.np.uint8)
        region = p.np.zeros_like(gray)
        region[105:408, 95:410] = 255
        lines = (
            [(180, 153), (240, 155), (310, 163), (365, 171)],
            [(180, 219), (240, 232), (305, 250), (360, 256)],
            [(148, 230), (160, 266), (162, 320), (145, 363)],
        )
        for line in lines:
            p.cv.polylines(gray, [p.np.array(line, p.np.int32)], False, 68, 5)
        mask, candidates, _, _ = p.find_creases(gray, region)
        self.assertEqual(set(candidates), {"heart", "head", "life"})
        self.assertGreater(p.cv.countNonZero(mask), 180)
        self.assertFalse(p.cv.countNonZero(mask[region == 0]))

    def test_transverse_recovery_stays_on_skeleton_and_avoids_duplicates(self):
        p = self.pipeline
        thin = p.np.zeros((p.SIZE, p.SIZE), dtype=p.np.uint8)
        p.cv.line(thin, (140, 234), (258, 260), 255, 1)
        candidates = {}
        p.recover_transverse_paths(thin, candidates, [])
        self.assertEqual(set(candidates), {"head"})
        path, score = candidates["head"]
        self.assertIsNone(score)
        self.assertTrue(all(thin[round(y), round(x)] for x, y in path))

    def test_photo_normalization_round_trip_and_negative(self):
        p = self.pipeline
        path = Path("tmp/palm-lab/hand_landmarker.task")
        if not path.exists():
            self.skipTest("Fetch the pinned Hand Landmarker to run the real-photo test")
        fixture = Path("workbench/tests/assets/palm-cc0.png")
        rgb, meta = p.decode(fixture.read_bytes())
        model = p.Recognizer(path)
        actual = model.analyze(rgb, meta, previews=True)
        self.assertEqual(actual["hand"]["side_candidate"], "left")
        self.assertEqual(actual["surface"]["automatic"], "palm")
        self.assertEqual(len(actual["hand"]["landmarks"]), 21)
        self.assertTrue(actual["crease_mask"].startswith("data:image/png;base64,"))
        transform = p.np.array(actual["metadata"]["working_to_normalized"])
        inverse = p.np.array(actual["metadata"]["normalized_to_working"])
        point = p.np.array([640, 490, 1])
        self.assertTrue(p.np.allclose(inverse @ [*(transform @ point), 1], point[:2]))
        mirrored = model.analyze(p.np.ascontiguousarray(rgb[:, ::-1]), meta, mirrored=True)
        self.assertEqual(mirrored["hand"]["side_candidate"], "left")
        blank = model.analyze(p.np.full((480, 480, 3), 128, p.np.uint8), {})
        self.assertIn("no_hand_detected", blank["quality_failures"])
        self.assertFalse(blank["features"])
