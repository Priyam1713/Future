"""Experimental photo-only readings over proposed geometry."""

from math import atan2, degrees

from future.palmistry import DATA

RULES = {rule["id"]: rule for rule in DATA["rules"]}
LABELS = {"heart": "Heart line", "head": "Head line", "life": "Life line"}


def read_photo(result):
    passages = []
    constraints = result["quality_failures"]
    candidates = result["candidates"]
    hook = ""
    for feature, label in LABELS.items():
        candidate = candidates.get(feature)
        if candidate is None:
            continue
        path = candidate["normalized_points"]
        passage = {"feature": feature, "label": label, "context": "", "rules": []}
        if feature == "heart":
            passage["observation"] = "The trace crosses the upper palm below the fingers."
            passage["context"] = ("Cheiro reads this line through the theme of affection. "
                                  "Its symbolic reading depends on where the index-side end lands. "
                                  "This trace alone leaves that origin open.")
            passage["rules"] = ["palm.cheiro.heart.origin.jupiter",
                                "palm.cheiro.heart.origin.between_jupiter_saturn",
                                "palm.cheiro.heart.origin.saturn"]
        elif feature == "head":
            thumb_end, far_end = sorted((path[0], path[-1]), key=lambda point: point[0])
            angle = degrees(atan2(far_end[1] - thumb_end[1], far_end[0] - thumb_end[0]))
            if far_end[1] > thumb_end[1]:
                passage["observation"] = f"The traced endpoints descend about {round(angle)}° toward the wrist."
                passage["context"] = ("If this segment follows the Head line, its downward direction suggests "
                                      "Cheiro’s imaginative theme. His reading also depends on hand shape.")
                passage["rules"] = ["palm.cheiro.head.sloping", "palm.cheiro.head.very_sloping"]
            else:
                passage["observation"] = "The detected segment stays level or rises toward the fingers."
                passage["context"] = ("Cheiro distinguishes a clearly straight, unbroken line from one that bends "
                                      "or slopes. A partial trace leaves that reading open.")
                passage["rules"] = ["palm.cheiro.head.straight"]
        else:
            passage["observation"] = "The candidate follows a segment near the base of the thumb."
            passage["context"] = ("A rising branch toward the index finger would carry an aspiration theme in Cheiro’s "
                                  "tradition. This trace does not establish that branch.")
            passage["rules"] = ["palm.cheiro.life.jupiter_branch"]
        passages.append(passage)
    if "heart" in candidates and "head" in candidates:
        def descent(name):
            a, b = sorted((candidates[name]["normalized_points"][0],
                           candidates[name]["normalized_points"][-1]), key=lambda point: point[0])
            return degrees(atan2(b[1] - a[1], b[0] - a[0]))

        heart_angle, head_angle = descent("heart"), descent("head")
        if round(heart_angle) != round(head_angle):
            steeper = "Head" if head_angle > heart_angle else "Heart"
            hook = (f"The {steeper} trace angles farther toward the wrist. Replay the two traces to compare "
                    "their courses. Cheiro examines those shapes separately before drawing a symbolic reading.")
        else:
            hook = ("The two traces end at a similar angle. Their origins and endpoints still matter separately "
                    "in Cheiro’s reading.")
    elif "life" in candidates:
        hook = "Start at the thumb pad and follow the curve toward the wrist. Branches can change the traditional reading."
    if "surface_unclear" in constraints:
        for passage in passages:
            passage["context"] = "The palm surface is uncertain, so the reading leaves this feature open."
            passage["rules"] = []
    ids = dict.fromkeys(id_ for passage in passages for id_ in passage["rules"])
    return {"profile": "cheiro-photo-reflection-v2-experimental", "passages": passages, "hook": hook,
            "source": {key: DATA["source"][key] for key in ("url", "edition")},
            "references": [{key: RULES[id_][key] for key in ("id", "text", "locator")} for id_ in ids]}
