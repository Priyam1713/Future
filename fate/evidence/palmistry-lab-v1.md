# Palmistry Lab v1 recognition evidence

The Hand in Ink is an experimental development build for Palmistry. Use the [launch and private annotation guide](../palm_lab/README.md) and [feature and primary-source audit](palmistry-module-audit.md). The [Block 14 consumer gate](block14-palm-foundation.md) remains open with its original thresholds.

## Pipeline and scope

| Capability | Local baseline | Limits |
| --- | --- | --- |
| Hand presence and anatomical pose | MediaPipe Hand Landmarker with CPU inference. Returns up to two hands for screening and the 21 image landmarks for one detected hand. Float16 v1 asset is SHA-256 pinned. | A detected hand could be dorsal, folded or partially outside the frame. Joint landmarks contain no crease annotation. |
| Surface and handedness | Use MediaPipe's subject-side candidate and the sign of projected index-to-little-finger position in the wrist-aligned frame. Require minimum projected width and a raw score cutoff. Accept a mirror declaration and allow a separately labeled manual surface override. | Raw side score is uncalibrated. Mistakes in side, capture mirroring, or a nearly edge-on pose can invert surface classification. |
| Registration and palm region | EXIF-normalized frame, then wrist-to-middle-base affine registration. The Inspector returns both affine matrices, rotation, reflection, dimensions and a pose-derived palm polygon. | Perspective and out-of-plane tilt remain. The crop and polygon approximate the palmar region. No physical scale, texture matching or subject identification. |
| Quality | Bounds and finger projection detect some clips and folds. Luma percentiles and Laplacian variance screen exposure, low contrast and blur. More severe failures suppress paths. | Natural skin texture, interpolation, compression and lighting can confound these checks. Occluded parts may receive model landmarks anyway. |
| Creases | Adaptive histogram equalization and multiscale black-hat filtering enhance dark structure. Threshold, close and thin the mask, extract connected skeleton trunks, then propose Heart, Head or Life from position and direction. | A shadow or skin texture can resemble a crease. A candidate may be wrong, shortened or missing. A strong filter response is not confidence. No partial lines are stitched across gaps. |
| Junctions | Skeleton neighbor transitions identify potential junction points in the normalized image. | Individual branches, true cross-line intersections and special markings remain unclassified. |

The Workbench Qwen3-VL adapter remains useful as a legacy enum suggestion path, but its declared side, coarse usability and absence of spatial output make it unsuitable as the registration baseline or as reference labels. For a learned comparison after obtaining permissioned human centerlines, evaluate a small three-channel U-Net on the same registered region and score it against the fixed OpenCV baseline. Training or choosing weights now would lack an independently labeled target-domain set. The task download uses the versioned Google model URL. The model and third-party packages are installed locally and stay outside Git. [Google model documentation](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker) · [Google model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Hand%20Tracking%20%28Lite_Full%29%20with%20Fairness%20Oct%202021.pdf) · [OpenCV morphology](https://docs.opencv.org/4.x/d9/d61/tutorial_py_morphological_ops.html)

## Observed development results

One Windows CPU run used four originals, derived variants of one original, and a generated blank control. Timings below cover detection and geometry after decoding and exclude startup, preview encoding and browser requests. Files used for this probe are development samples and are excluded from future held-out scoring. The original photos have no independently labeled crease geometry for this project.

| Input | Raw pose side | Rotation | Candidate paths | Observed quality or result | Time |
| --- | --- | ---: | --- | --- | ---: |
| CC0 left palm | Left | +40.06° | Life | Low texture flag, partial candidate only | 66.4 ms |
| Galaxy S25+ palm | Right | −12.70° | — | Thumb clipping flag | 28.7 ms |
| Same palm rotated 90° counterclockwise | Right | −104.75° | — | Clipping and surface abstention. Measured shift −92.05° | 23.0 ms |
| Same palm mirrored with mirror declared | Right | +14.13° | — | Mask generated, with 26 possible junctions and no classified path | 61.2 ms |
| Same palm with 12 px Gaussian blur | Right | −11.05° | — | Clipping and possible blur flags | 24.7 ms |
| Same palm with upper third cropped | Right | −14.22° | — | Clipping flag | 27.3 ms |
| S25+ dorsal hand, surface undeclared | Right | −1.45° | — | Back candidate suppressed crease extraction | 25.4 ms |
| Same dorsal hand, back declared | Right | −1.45° | — | Crease extraction skipped | 19.7 ms |
| Open right palm photo | Right | +5.72° | Heart | No quality flag. Path label has no independent verification | 59.1 ms |
| Generated blank | — | — | — | No hand detected | 11.8 ms |

Before the surface check, the dorsal photo produced a false Life candidate. The revised heuristic suppresses it on that same development photo. No Head candidate appeared in the final real-photo probe. The separate synthetic image test exercises all three path classes and the mask arithmetic only. The repeated inputs above are transforms of one photo, so same-hand repeatability across independent photos is unmeasured. Held-out precision, recall, localization error, negative-control rates, subgroup behavior and calibration remain unmeasured. The browser journey used a synthetic video device. Physical Android camera and USB forwarding are pending.

Photos used in this probe include the existing CC0 left hand by Lezlie Rewatch, the Galaxy S25+ front and back by MixPG under CC BY 4.0, and the open right palm by Eyefive45 under CC BY-SA 4.0. The latter three originals were used as local diagnostic inputs. No copies, transforms or derived spatial outputs from these three are included in the patch. [Lezlie Rewatch](https://commons.wikimedia.org/wiki/File:Left_Hand_of_a_Female_Human.png) · [MixPG front](https://commons.wikimedia.org/wiki/File:Right_hand_front.jpg) · [MixPG back](https://commons.wikimedia.org/wiki/File:Right_hand_back.jpg) · [Eyefive45](https://commons.wikimedia.org/wiki/File:Right_Hand_Palm.png)

## Data audit and held-out work

| Lead | Capture and annotation | Rights, consent and diversity | Scope decision |
| --- | --- | --- | --- |
| MPW-180 | Smartphone videos from 180 participants using 11 brands. Varying poses and flash/ambient lighting. Its target is biometric matching. No verified independent major-crease or marking labels for this task. | Paper describes written academic-research consent, anonymization and restricted institution storage. CC BY-NC 4.0. Skin-tone coverage for crease localization is unverified. | Useful for understanding phone capture variation. Outside product model/evaluation data. [Primary paper](https://www.mdpi.com/2076-3417/15/21/11368) |
| Diff-Palm | Palmprint regions and principal-crease representation, synthetic augmentation and mixed source domains. The paper's own benchmark measures identity matching. | Supplement describes 48,000 web-sourced regions. Source image consent, commercial rights and phone/skin-tone balance still require review. A repository license cannot grant rights to the underlying images. | Geometry and augmentation research lead. No ground-truth labels or training corpus imported. [Paper](https://openaccess.thecvf.com/content/CVPR2025/papers/Jin_Diff-Palm_Realistic_Palmprint_Generation_with_Polynomial_Creases_and_Intra-Class_Variation_Controllable_Diffusion_Models_CVPR_2025_paper.pdf) · [Supplement](https://openaccess.thecvf.com/content/CVPR2025/supplemental/Jin_Diff-Palm_Realistic_Palmprint_CVPR_2025_supplemental.pdf) |
| THUPALMLAB | Commercial scanner and biometric ridges. No verified labeled consumer-photo creases. | Non-commercial research and education terms. Controlled acquisition does not establish phone pose, skin-tone and lighting coverage. | Outside product/phone-photo validation. [Dataset terms](https://ivg.au.tsinghua.edu.cn/dataset/THUPALMLAB.php) |
| Public demonstration photos | A small number of actual photographs, with source descriptions of side/surface and one documented phone pair. No independent line labels. | Individual licenses above. A copyright license does not establish participant consent for training or coverage of different conditions. | Local engineering smoke only. |
| Consented local collection | Full originals with blinded centerlines, surface, side, angles, markings, same-hand repeats and negative controls. Capture across pose, lighting, device and skin-tone strata with conditions recorded. | Obtain informed opt-in for the intended processing, use and retention. Restrict storage and treat geometry as sensitive. | Required for meaningful recognition acceptance. No qualifying collection available in this pass. |

Use the private CLI to produce untouched predictions and apply the Block 14 scoring contract. Freeze train, calibration and test partitions at subject level. Two blinded humans adjudicate the reference before comparison. Preserve at least 100 held-out participants and 50 negatives, per-feature ≥95% precision and ≥80% recall, ≥90% precision in each condition, ≥80% localized recall where applicable, calibrated confidence and ≤2% false positives on negatives. Current prototype candidates are outside consumer release.

## Software verification

- 2,522 native, 92 FATE, 77 Workbench, 46 Codex and three Palm Lab tests passed. The inherited smoke and verification programs passed 3,515 CLI cases and 52 independent verifiers. Both existing web builds passed. Palm Lab dependency and lint checks passed.
- Workbench passed all nine browser tests. The full FATE browser run passed 125 of 126, including the Palmistry journeys. The unchanged Numerology date journey timed out while opening its room before reaching the date form. It passed three focused rechecks.
- The running lab passed upload, tracing, rejection, reanalysis, export, keyboard, zoom, clearing and synthetic camera cleanup at 390px and 1280px in Chromium. The browser check asserted same-origin uploads, empty browser storage and rejection of a submission without a same-origin header. A batch smoke run produced geometry against the repository's CC0 photograph.
