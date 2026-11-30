# The Hand in Ink · local Palmistry Lab

The main page traces the visible Heart, Head and Life creases separately, plays a labeled sequence over the photo and opens an experimental Cheiro reading. Each passage links back to its trace. The [annotation inspector](http://localhost:8014/annotate) keeps the earlier baseline available for comparison and private labels. The FATE gallery still uses its existing Palmistry flow.

After the front photo, capture or upload the same hand from its little-finger side. The view controls keep both images in the session. The front map places nine region markers using landmarks. The side overlay follows a supported image boundary, with abstention when the hand still faces the camera or the edge is unclear. The boundary alone cannot establish individual relationship creases or mount height. Side-edge tracking uses the change in brightness across the candidate outline. [OpenCV edge-detection background](https://docs.opencv.org/4.10.0/da/d5c/tutorial_canny_detector.html)

## Windows launch

Run from the repository root in PowerShell with Python 3.12:

```powershell
Set-Location D:\Future
py -3.12 -m venv .venv/palm-lab
$palmPython = '.\.venv\palm-lab\Scripts\python.exe'
& $palmPython -m pip install -r fate/palm_lab/requirements.txt
& $palmPython -m fate.palm_lab fetch-model
& $palmPython -m fate.palm_lab serve
```

Open [The Hand in Ink](http://localhost:8014/). The first launch may take longer while Python loads the vision libraries. After setup, only the last command is needed. The model fetch verifies the SHA-256 and writes under the repository’s ignored `tmp/palm-lab`. Photo handling works offline. The service binds IPv4 loopback only and accepts up to 20 MiB and 48 megapixels per still JPEG, PNG or WebP. HEIC needs conversion.

## Physical Android camera

Keep the Windows lab running. Enable USB debugging on your Android phone, connect it by a data USB cable, and authorize your computer on the device. In desktop Chrome open `chrome://inspect/#devices`, enable **Discover USB devices**, and under **Port forwarding** map device port `8014` to `127.0.0.1:8014`. Open [localhost on Android](http://localhost:8014/) in the phone’s Chrome and allow camera access. The localhost origin is camera-compatible, and USB forwarding keeps the development service on loopback. Remove the forwarding rule when finished. [Chrome DevTools USB forwarding](https://developer.chrome.com/docs/devtools/remote-debugging/local-server)

If Android Platform Tools are installed, the equivalent is:

```powershell
adb devices
adb reverse tcp:8014 tcp:8014
# After the session
adb reverse --remove tcp:8014
```

## Manual test

On the main page, take or upload a photo. Watch the labeled sequence, replay or scrub it, then use a reading’s **See on photo** button to return to the exact crease. Try a second photo and verify that the first trace and reading clear. The steps below exercise the separate annotation inspector.

1. In **Explore detections**, consent to local processing. Upload a well-lit left and right palm in separate sessions, keeping the wrist and fingertips in frame. Try **Open camera** on the phone too. Record the phone/browser and whether the stream stops after capture.
2. Check side, normalization, the palm outline and joint positions against each photo. Try a rotated copy and a deliberately mirrored copy. Enable **Photo is mirrored** for the latter, select **Analyze again**, and check that the proposed subject side returns to the original.
3. Select Heart, Head and Life in turn. Enable the mask and candidate paths, then trace the actual centerline in cyan. Reject a misplaced candidate, undo or clear a point sequence, and choose **Unclear** for a feature you cannot see. Turn off tracing to pan when zoomed. Sample the same hand twice in different light.
4. Try mild blur, a clipped hand, the back of your hand and a photo without a hand. Note false paths, missed paths and warnings. Clear the session or reload to discard the working image and traces.
5. Share the phone/browser and a short account of which lines appeared, which lined up, and which conditions failed. Keep originals and any spatial exports private. Exploratory corrections can guide the prototype and do not qualify as release labels.

## Private annotation and evaluation

The browser sends unmodified bytes to the in-memory development service on the Windows host. Responses are marked no-store. No original or derived image, annotation, or image digest is automatically written to a file, browser storage, a log, or My Fate. Clicking download creates a local file with the selected annotation geometry and image digest. Keep it under restricted access outside version control and cloud sync. A USB-connected phone still sends the photo to the Windows process.

Use **Blind human annotation** for independent labels. This mode only decodes and EXIF-corrects the image. It does not run inference. The labeler must have had no access to predictions for the photo. Use pseudonymous photo, subject and reviewer codes and a separate consent and usage-rights record. For release work, two blinded reviewers independently label identical originals, then adjudicate differences to a single final export for each photo. Keep both original reviews separately. On the original frame, draw the palm boundary and crease centerline and optionally enter clockwise wrist-to-middle-base rotation about vertical up. A negative control sets all features absent. Use Unclear for unobservable positives and ambiguous features. Preserve the original file because its SHA-256 ties the label to the prediction.

Create a private `manifest.json` with one record per original. `file` is relative to the manifest. Set `mirrored` only when known from the capture workflow. `repeat_group` is optional and identifies the same hand photographed across sessions. Keep both hands and all repeat captures of each subject in one partition.

```json
[
  {"id":"P001-L-1","file":"originals/P001-L-1.jpg","split":"train","mirrored":false},
  {"id":"P002-R-1","file":"originals/P002-R-1.jpg","split":"calibration","mirrored":false},
  {"id":"P003-R-1","file":"originals/P003-R-1.jpg","split":"test","repeat_group":"P003-R"},
  {"id":"P003-R-2","file":"originals/P003-R-2.jpg","split":"test","repeat_group":"P003-R"}
]
```

```powershell
& $palmPython -m fate.palm_lab predict D:\PrivatePalm\manifest.json D:\PrivatePalm\predictions.json --operator O01
$palmLabels = (Get-ChildItem D:\PrivatePalm\adjudicated\*.json).FullName
& $palmPython -m fate.palm_lab.cohort D:\PrivatePalm\manifest.json D:\PrivatePalm\predictions.json @palmLabels
```

The operator and reviewer identities must differ. The wrapper verifies subject-disjoint train, calibration and test partitions, rejects duplicate digests, and adapts the existing Block 14 scorer without changing its geometry or tolerance. It reports photo-level Wilson intervals and same-hand pair agreement on class and localization against each photo’s label. Photo-level intervals are descriptive for repeated shots. Release estimates still need predeclared subject-level resampling or other appropriate cluster-aware intervals. Use the original scorer directly for one independently labeled photo or an already assembled pair of version-1 files. Exploratory labels are deliberately rejected by the independent scorer.

Add `--principal` to the `predict` command to score the current photo-view tracer. It uses separate anatomy-guided regions, paired pixel contrast across the crease and curvature-aware tracking. It keeps a visible path only when there is sufficient pixel support. The search regions are engineering priors and do not supply crease points or source interpretations. Fine creases and junctions are outside this profile. [Background on tracing curvilinear structures](https://www.computer.org/csdl/journal/tp/1998/02/i0113/13rRUyfbwrN)

## Current boundaries

MediaPipe estimates pose and handedness. A geometric chirality check can suggest palm or back when the projected hand is open and the raw handedness score passes a screening cutoff. Rolled, edge-on, malformed or incorrectly mirrored inputs can mislead it. OpenCV separately registers, enhances and skeletonizes dark image structures. Potential junctions include noise. The palm outline is a pose-derived hull. Raw handedness score and crease strength are uncalibrated, and the same photograph mirrored or rotated can change the detector's outcome. The prototype offers no automatic minor line, marking, tactile quality or symbolic reading. One photo per session captures the current lab scope.

Use the [recognition evidence and dataset audit](../evidence/palmistry-lab-v1.md) for current measurements and the [Block 14 contract](../evidence/block14-palm-foundation.md) for the unchanged consumer release gate. The module remains open for independent recognition evidence, full reading and consumer integration, and the user's physical testing and explicit approval.

## Developer checks

```powershell
& $palmPython -m unittest fate.palm_lab.test_lab -v
npm --prefix fate/web ci
npx --prefix fate/web playwright install chromium
node fate/palm_lab/verify-browser.mjs
```

The browser check requires the running lab at port 8014. It uses the repository’s existing CC0 fixture to test the inspector and the photo view’s abstention. Set `FATE_PALM_QA_THREE_LINES` to a locally held photograph with three visible creases to exercise the positive upload and synthetic camera paths. The script does not save screenshots of that private fixture.
