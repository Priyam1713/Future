"""Score an independently labeled cohort with subject-disjoint splits."""

import argparse
import itertools
import json
import math
from collections import defaultdict
from pathlib import Path

from fate.palm_evaluation import (
    FEATURES,
    GEOMETRY,
    evaluate,
    geometry_error,
    index,
    ratio,
)

SPLITS = {"train", "calibration", "test"}


def wilson(hits, total):
    if not total:
        return None
    observed = hits / total
    z = 1.959963984540054
    denom = 1 + z * z / total
    midpoint = (observed + z * z / (2 * total)) / denom
    margin = z * math.sqrt((observed * (1 - observed) + z * z / (4 * total)) / total) / denom
    return [max(0, midpoint - margin), min(1, midpoint + margin)]


def intervals(report):
    for row in report.values():
        row["precision_95_wilson_photo_level"] = wilson(row["tp"], row["tp"] + row["fp"])
        row["recall_95_wilson_photo_level"] = wilson(row["tp"], row["positive"])
        rate = row["negative_false_positive_rate"]
        count = row["negative_controls"]
        row["negative_fp_95_wilson_photo_level"] = wilson(round(rate * count), count) if count else None
        if row["localized_recall"] is not None:
            row["localized_recall_95_wilson_photo_level"] = wilson(
                round(row["localized_recall"] * row["positive"]), row["positive"])


def repeatability(groups, reference, suggested, tolerance):
    result = {}
    for feature in FEATURES:
        trials = together = localized = 0
        for members in groups.values():
            for first, second in itertools.combinations(members, 2):
                labels = [reference[id_]["features"][feature] for id_ in (first, second)]
                if labels[0]["label"] in (None, "absent") or labels[0]["label"] != labels[1]["label"]:
                    continue
                trials += 1
                predictions = [suggested[id_]["features"].get(feature, {}) for id_ in (first, second)]
                if any(label["label"] != guess.get("label") for label, guess in zip(labels, predictions)):
                    continue
                together += 1
                if feature in GEOMETRY and all(
                    guess.get("points") and geometry_error(label["points"], guess["points"]) <= tolerance
                    for label, guess in zip(labels, predictions)
                ):
                    localized += 1
        result[feature] = {"pairs": trials, "both_correct": together,
                           "both_correct_rate": ratio(together, trials),
                           "both_localized": localized if feature in GEOMETRY else None,
                           "both_localized_rate": ratio(localized, trials) if feature in GEOMETRY else None}
    return result


def score_cohort(manifest, labels, predictions, split):
    reference, entries, suggested = index(labels["photos"]), index(manifest), index(predictions["photos"])
    if (labels.get("label_origin") != "independent-human"
            or {row["split"] for row in entries.values()} != SPLITS or split not in SPLITS):
        raise ValueError("Use independent human labels and train, calibration and test partitions.")
    if entries.keys() != reference.keys() or entries.keys() != suggested.keys():
        raise ValueError("Manifest, labels and predictions must contain exactly the same photo IDs.")
    subject_splits, digest_ids, repeat_subjects, repeat_sides = {}, {}, {}, {}
    groups = defaultdict(list)
    for id_, row in entries.items():
        subject = reference[id_]["subject"]
        digest = reference[id_]["image_sha256"]
        if subject_splits.setdefault(subject, row["split"]) != row["split"]:
            raise ValueError("A subject appears in more than one partition.")
        if digest_ids.setdefault(digest, id_) != id_:
            raise ValueError("A photo digest appears more than once.")
        group = row.get("repeat_group")
        if group:
            if repeat_subjects.setdefault(group, subject) != subject:
                raise ValueError("A repeat group must refer to one subject and one hand.")
            side = reference[id_]["features"]["orientation"]["label"]
            if side in ("left", "right") and repeat_sides.setdefault(group, side) != side:
                raise ValueError("A repeat group contains labels from both hands.")
            if row["split"] == split:
                groups[group].append(id_)
    # Check the full batch for independence and schema validity. Publish metrics
    # for the requested split only.
    selected = [id_ for id_, row in entries.items() if row["split"] == split]
    evaluate(labels, predictions)
    report = evaluate({**labels, "photos": [reference[id_] for id_ in selected]},
                      {**predictions, "photos": [suggested[id_] for id_ in selected]})
    intervals(report["overall"])
    for summary in report["by_condition"].values():
        intervals(summary)
    report.update(split=split, subjects=len({reference[id_]["subject"] for id_ in selected}),
                  same_hand_repeatability=repeatability(groups, reference, suggested,
                                                        report["normalized_path_tolerance"]))
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("predictions", type=Path)
    parser.add_argument("labels", nargs="+", type=Path)
    parser.add_argument("--split", choices=sorted(SPLITS), default="test")
    args = parser.parse_args()

    def read(path):
        return json.loads(path.read_text(encoding="utf-8"))

    try:
        documents = [read(path) for path in args.labels]
        if any(doc.get("label_origin") != "independent-human" or doc.get("schema_version") != 1
               for doc in documents):
            raise ValueError("Use version-1 blinded human label exports.")
        labels = {**documents[0], "photos": [photo for doc in documents for photo in doc["photos"]]}
        print(json.dumps(score_cohort(read(args.manifest), labels, read(args.predictions), args.split),
                         indent=2, allow_nan=False))
    except (KeyError, OSError, TypeError, ValueError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
