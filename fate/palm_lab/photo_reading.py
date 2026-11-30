"""Experimental photo-only readings over proposed geometry."""

from future.palmistry import DATA

RULES = {rule["id"]: rule for rule in DATA["rules"]}
LABELS = {"heart": "Heart line", "head": "Head line", "life": "Life line"}


def read_photo(result):
    passages = []
    constraints = result["quality_failures"]
    for feature, label in LABELS.items():
        candidate = result["candidates"].get(feature)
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
            if far_end[1] > thumb_end[1]:
                passage["observation"] = "The detected segment drops toward the wrist as it crosses the palm."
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
    if "surface_unclear" in constraints:
        for passage in passages:
            passage["context"] = "The palm surface is uncertain, so the reading leaves this feature open."
            passage["rules"] = []
    ids = dict.fromkeys(id_ for passage in passages for id_ in passage["rules"])
    return {"profile": "cheiro-photo-reflection-v1-experimental", "passages": passages,
            "source": {key: DATA["source"][key] for key in ("url", "edition")},
            "references": [{key: RULES[id_][key] for key in ("id", "text", "locator")} for id_ in ids]}
