const $ = (id) => document.getElementById(id);
const features = {
  heart: "Heart line", head: "Head line", life: "Life line",
  palm: "Palm region", orientation: "Hand side", marking: "One visible marking",
};
const traceGuide = {
  heart: "Look just below the finger bases for the upper transverse crease.",
  head: "Look for the crease crossing the middle of the palm from the thumb side.",
  life: "Look for the crease that curves around the base of the thumb.",
  palm: "Trace the palm outline between the finger bases and wrist.",
  marking: "Place one point at the center of a visible mark.",
};
const minimum = { heart: 2, head: 2, life: 2, palm: 3, marking: 1 };
const warnings = {
  no_hand_detected: "No hand pose found. Try even light with all fingers and the wrist visible.",
  multiple_hands: "More than one hand detected. Photograph one hand at a time.",
  possible_clipping: "Part of the hand may be cut off.",
  possible_folded_or_occluded_fingers: "Fingers may be folded or hidden.",
  palm_too_small: "Move closer while keeping the whole hand in frame.",
  insufficient_palm_region: "Too little of the palm region is visible.",
  poor_exposure_or_contrast: "The palm is too dark, bright or low-contrast for this baseline.",
  possible_blur_or_low_texture: "The palm may be blurred or have too little texture.",
  back_declared: "Crease extraction skipped for a declared back-of-hand image.",
  back_candidate: "Pose geometry suggests the back of a hand. Crease extraction skipped.",
  surface_unclear: "The hand surface is unclear. Declare it if you can verify it.",
};
const blind = () => $("mode").value === "decode";
const normalized = () => $("view").value === "normalized";
let result, controller, stream, selectedFile, cameraSession = 0;
let observations = {};
let rejected = new Set();
let cursor = [0.5, 0.5];

for (const [value, text] of Object.entries(features)) $("feature").add(new Option(text, value));

function stopCamera() {
  cameraSession++;
  stream?.getTracks().forEach((track) => track.stop());
  stream = undefined;
  $("video").srcObject = null;
  $("camera-panel").hidden = true;
}

function clearReview() {
  controller?.abort();
  controller = undefined;
  result = undefined;
  observations = {};
  rejected = new Set();
  cursor = [0.5, 0.5];
  $("review").hidden = true;
  $("photo").removeAttribute("src");
  $("mask-image").removeAttribute("src");
  $("overlay").replaceChildren();
  $("details").textContent = "";
  $("export-status").textContent = "";
  $("status").textContent = "";
}

function clear() {
  stopCamera();
  clearReview();
  selectedFile = undefined;
  $("analyze-again").hidden = true;
  for (const id of ["file", "id", "subject", "reviewer", "license", "conditions", "rotation"]) $(id).value = "";
}

async function load(file, revisiting = false) {
  if (!file || !$("consent").checked) return;
  const oldTraces = revisiting ? observations : {};
  clearReview();
  observations = oldTraces;
  selectedFile = file;
  $("analyze-again").hidden = blind();
  $("analyze-again").disabled = true;
  const request = new AbortController();
  controller = request;
  $("status").textContent = blind() ? "Decoding the photo locally…" : "Analyzing the photo locally…";
  try {
    const response = await fetch(blind() ? "/decode" : "/inspect", {
      method: "POST", body: file, credentials: "omit", cache: "no-store",
      signal: request.signal,
      headers: { "X-Palm-Lab": "1", "X-Palm-Surface": $("surface").value,
        "X-Palm-Mirror": $("mirrored").checked ? "1" : "0" },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    if (controller !== request) return;
    result = data;
    for (const name of Object.keys(features)) observations[name] ??= { label: null, points: [] };
    $("view").value = data.normalized ? "normalized" : "original";
    $("view").disabled = !data.normalized;
    $("zoom").value = "1";
    $("draw").checked = false;
    $("technical").hidden = blind();
    $("predict").hidden = blind();
    for (const id of ["model", "mask", "joints", "junctions"]) $(id + "-label").hidden = blind();
    for (const id of ["reviewer", "license", "conditions"]) $(id + "-label").hidden = !blind();
    $("export").textContent = blind() ? "Download blinded labels" : "Download exploratory annotations";
    $("quality").textContent = blind()
      ? "Label from the photo alone. Trace the visible centerline or mark it unclear."
      : data.quality_failures.map((id) => warnings[id]).join(" ") ||
        "The baseline ran without a quality flag. Dashed amber paths are experimental. Cyan traces are yours.";
    if (!blind()) $("details").textContent = JSON.stringify({
      model: data.model_id, pose: data.hand && {
        side_candidate: data.hand.side_candidate,
        raw_handedness_score: data.hand.uncalibrated_handedness_score,
      },
      surface: data.surface, quality_metrics: data.quality,
      abstained: data.abstained,
      candidate_strengths: Object.fromEntries(Object.entries(data.candidates)
        .map(([key, value]) => [key, value.uncalibrated_blackhat_strength])),
      transform: data.metadata,
    }, null, 2);
    $("review").hidden = false;
    $("status").textContent = "Photo ready to inspect.";
    selectFeature();
  } catch (error) {
    if (controller === request) $("status").textContent = error.message;
  } finally {
    if (controller === request) {
      controller = undefined;
      $("analyze-again").disabled = false;
    }
  }
}

function project(point, forward) {
  if (!normalized()) return point;
  const meta = result.metadata;
  const from = forward ? meta.working_size : meta.normalized_size;
  const to = forward ? meta.normalized_size : meta.working_size;
  const matrix = forward ? meta.working_to_normalized : meta.normalized_to_working;
  return matrix.map(([a, b, c], i) => (a * point[0] * from[0] + b * point[1] * from[1] + c) / to[i]);
}

function render() {
  if (!result) return;
  const norm = normalized();
  const [w, h] = norm ? result.metadata.normalized_size : result.metadata.working_size;
  const feature = $("feature").value;
  const overlay = $("overlay");
  const photo = $("photo");
  photo.src = norm ? result.normalized : result.original;
  photo.width = w;
  photo.height = h;
  $("plate").dataset.zoom = $("zoom").value;
  overlay.setAttribute("viewBox", `0 0 ${w} ${h}`);
  overlay.replaceChildren();
  const tracing = $("draw").checked && feature !== "orientation";
  overlay.classList.toggle("tracing", tracing);
  overlay.setAttribute("tabindex", tracing ? "0" : "-1");
  $("mask-image").hidden = !norm || !$("mask").checked || !result.crease_mask;
  if (!$("mask-image").hidden) $("mask-image").src = result.crease_mask;

  function draw(tag, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    overlay.append(node);
  }
  function line(points, classes) {
    draw("polyline", { points: points.map(([x,y]) => `${x * w},${y * h}`).join(" "), class: classes });
  }
  function dot([x, y], kind) {
    draw("circle", { cx: x * w, cy: y * h, r: Math.max(3, w * .006), class: kind });
  }
  if (!blind() && $("joints").checked) {
    const palm = result.palm_region;
    if (palm) line(norm ? palm.normalized_points : palm.points, "pose");
    result.hand?.landmarks.forEach((point) => dot(project(point, true), "joint"));
  }
  if (!blind() && $("model").checked) {
    for (const [name, path] of Object.entries(result.candidates)) {
      if (rejected.has(name)) continue;
      line(norm ? path.normalized_points : path.points, name === feature ? "estimate selected" : "estimate");
    }
  }
  if (!blind() && norm && $("junctions").checked) result.junctions.forEach((point) => dot(point, "junction"));
  if ($("human").checked) {
    for (const [name, entry] of Object.entries(observations)) {
      if (entry.label !== "present" || !entry.points.length) continue;
      const trace = entry.points.map((point) => project(point, true));
      const classes = name === feature ? "manual selected" : "manual";
      if (name === "palm" && trace.length >= 3) trace.push(trace[0]);
      line(trace, classes);
      if (trace.length === 1) {
        draw("circle", { cx: trace[0][0] * w, cy: trace[0][1] * h, r: Math.max(3, w * .006), fill: "#84f0f2" });
      }
    }
  }
  if (tracing) dot(cursor, "cursor");
  const candidate = result.candidates?.[feature];
  const observation = observations[feature];
  const model = blind() ? "" : candidate ? (rejected.has(feature) ? "Candidate rejected. " : "Candidate path available. ") :
    feature === "orientation" && result.hand ? `Candidate side is ${result.hand.side_candidate}. ` :
    feature === "palm" && result.palm_region ? "Pose-derived region available. " :
    "No automatic classification for this feature. ";
  $("feature-note").textContent = model + (minimum[feature]
    ? `${observation.points.length} human points. ${traceGuide[feature]}`
    : "Declare the subject’s left or right hand.");
  $("undo").disabled = $("reset").disabled = observation.points.length === 0;
  $("reject").hidden = !candidate;
  $("reject").textContent = rejected.has(feature) ? "Restore candidate" : "Reject candidate";
}

function selectFeature() {
  const feature = $("feature").value;
  const side = feature === "orientation";
  const options = [["", "Unclear"], ["absent", "Absent"],
    ...(side ? [["left", "Left"], ["right", "Right"]] : [["present", "Present"]])];
  $("label").replaceChildren(...options.map(([value, text]) => new Option(text, value)));
  $("label").value = observations[feature].label ?? "";
  $("rotation-label").hidden = !side;
  $("rotation").value = observations.orientation.rotation_degrees ?? "";
  $("draw").disabled = side;
  render();
}

function addPoint(point) {
  const original = project(point, false);
  if (original.some((value) => value < 0 || value > 1)) return;
  const entry = observations[$("feature").value];
  if (entry.points.length >= 250) return;
  entry.label = $("label").value = "present";
  if ($("feature").value === "marking") entry.points = [];
  entry.points.push(original);
  render();
}

$("overlay").addEventListener("click", (event) => {
  const box = event.currentTarget.getBoundingClientRect();
  cursor = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
  addPoint(cursor);
});
$("overlay").addEventListener("keydown", (event) => {
  if (!$("draw").checked) return;
  const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (move) {
    event.preventDefault();
    cursor = cursor.map((value, i) => Math.max(0, Math.min(1, value + move[i] * (event.shiftKey ? .025 : .005))));
    render();
  }
  if (event.key === "Enter") {
    event.preventDefault();
    addPoint(cursor);
  }
});

function save(value, name) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportAnnotation() {
  const id = $("id").value.trim(), subject = $("subject").value.trim();
  const reviewer = $("reviewer").value.trim(), license = $("license").value.trim();
  const conditions = $("conditions").value.split(",").map((value) => value.trim()).filter(Boolean);
  if (!id || !subject || (blind() && (!reviewer || !license || !conditions.length))) {
    throw new Error("Enter the photo ID, subject code, and all displayed review details.");
  }
  const annotations = {};
  for (const [name, entry] of Object.entries(observations)) {
    annotations[name] = { label: entry.label };
    if (entry.label !== "present" || !minimum[name]) continue;
    if (entry.points.length < minimum[name]) throw new Error(`Add more points for ${features[name]} or mark it unclear.`);
    annotations[name].points = name === "palm" ? [...entry.points, entry.points[0]] : entry.points;
  }
  if (annotations.palm.label === "absent" && Object.entries(annotations)
      .some(([name, value]) => name !== "palm" && value.label !== "absent")) {
    throw new Error("For a negative control, set every feature to absent.");
  }
  if (["left", "right"].includes(annotations.orientation.label) && $("rotation").value !== "") {
    if (!$("rotation").validity.valid) throw new Error("Use a rotation from −180 through 180 degrees.");
    annotations.orientation.rotation_degrees = $("rotation").valueAsNumber;
  }
  save({ schema_version: 1, label_origin: blind() ? "independent-human" : "exploratory-human",
    photos: [{ id, subject, image_sha256: result.metadata.image_sha256, features: annotations,
      ...(blind() ? { reviewer, license, conditions } : { rejected_candidates: [...rejected] }) }] },
    blind() ? "palm-labels.json" : "palm-exploratory.json");
}

$("export").onclick = () => {
  try {
    exportAnnotation();
    $("export-status").textContent = "Annotation download started.";
  } catch (error) {
    $("export-status").textContent = error.message;
  }
};
$("predict").onclick = () => {
  const id = $("id").value.trim();
  if (!id) {
    $("export-status").textContent = "Enter the photo ID first.";
    return;
  }
  save({ schema_version: 1, model_id: result.model_id, prediction_origin: "exploratory",
    photos: [{ id, image_sha256: result.metadata.image_sha256, features: result.features,
      mirror_declared: result.metadata.input_mirrored, surface_declared: result.surface.declared,
      quality_failures: result.quality_failures }] }, "palm-prediction.json");
};
$("consent").onchange = () => {
  $("file").disabled = $("camera").disabled = !$("consent").checked;
  if (!$("consent").checked) clear();
};
$("mode").onchange = () => {
  clear();
  $("surface-label").hidden = $("mirror-label").hidden = blind();
};
for (const id of ["surface", "mirrored"]) $(id).onchange = () => {
  if (selectedFile) $("status").textContent = "Select Analyze again to apply the capture settings.";
};
$("analyze-again").onclick = () => load(selectedFile, true);
$("file").onchange = () => {
  stopCamera();
  $("id").value = "";
  load($("file").files[0]);
};
$("clear").onclick = clear;
$("stop").onclick = stopCamera;
window.addEventListener("pagehide", clear);
$("camera").onclick = async () => {
  stopCamera();
  const attempt = cameraSession;
  try {
    const camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    if (attempt !== cameraSession) {
      camera.getTracks().forEach((track) => track.stop());
      return;
    }
    stream = camera;
    $("video").srcObject = stream;
    $("camera-panel").hidden = false;
    await $("video").play();
  } catch {
    if (attempt !== cameraSession) return;
    stopCamera();
    $("status").textContent = "Camera unavailable. Check permissions and open the lab from localhost, or choose a photo file.";
  }
};
$("snap").onclick = () => {
  const video = $("video");
  if (!video.videoWidth) return;
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0);
  stopCamera();
  const attempt = cameraSession;
  $("file").value = "";
  $("id").value = "";
  canvas.toBlob((photo) => { if (attempt === cameraSession) load(photo); }, "image/jpeg", .94);
};
$("feature").onchange = selectFeature;
$("label").onchange = () => {
  const entry = observations[$("feature").value];
  entry.label = $("label").value || null;
  if (entry.label !== "present") entry.points = [];
  render();
};
$("rotation").oninput = () => { observations.orientation.rotation_degrees = $("rotation").value; };
$("undo").onclick = () => { observations[$("feature").value].points.pop(); render(); };
$("reset").onclick = () => { observations[$("feature").value].points = []; render(); };
$("reject").onclick = () => {
  const feature = $("feature").value;
  if (!rejected.delete(feature)) rejected.add(feature);
  render();
};
for (const id of ["view", "zoom", "model", "mask", "joints", "junctions", "human", "draw"]) $(id).onchange = render;
