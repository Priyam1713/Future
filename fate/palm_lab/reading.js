const $ = (id) => document.getElementById(id);
const names = { heart: "Heart line", head: "Head line", life: "Life line", details: "Fine details" };
const svg = "http://www.w3.org/2000/svg";
const headers = { "X-Palm-Lab": "1", "X-Palm-View": "reading" };
const qualityMessages = {
  no_hand_detected: "No hand was detected. Try again with your palm open and centered.",
  multiple_hands: "Use a photo with one hand in frame.",
  back_candidate: "The photo appears to show the back of your hand. Turn your palm toward the camera.",
  surface_unclear: "The palm surface is hard to see. Try holding your palm flat toward the camera.",
  possible_clipping: "Part of the hand may be out of frame.",
  possible_folded_or_occluded_fingers: "Try a photo with your fingers relaxed and visible.",
  palm_too_small: "Move closer while keeping your whole hand visible.",
  insufficient_palm_region: "Too little of the palm is visible.",
  poor_exposure_or_contrast: "Try softer, more even light to reveal the creases.",
  possible_blur_or_low_texture: "Some creases are faint. Try a sharper photo in diffuse light.",
};
let stream, generation = 0, request, previewUrl, result;
const visible = new Set();

function closeCamera() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = undefined;
  $("camera").srcObject = null;
  $("camera-panel").hidden = true;
  $("take").disabled = true;
}

function reset() {
  generation++;
  closeCamera();
  request?.abort();
  request = undefined;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
  result = undefined;
  for (const id of ["ink", "layers", "passages", "sources"]) $(id).replaceChildren();
  $("photo").removeAttribute("src");
  for (const id of ["inspection", "reading"]) $(id).hidden = true;
  $("capture").hidden = false;
  $("upload").value = "";
  $("status").textContent = "";
  $("quality").textContent = "";
  $("confirm-error").textContent = "";
  $("observations").reset();
  $("confirm").close();
  $("submit").disabled = false;
  visible.clear();
}

function element(name, attributes) {
  const node = document.createElementNS(svg, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function showOverlay() {
  const [width, height] = result.metadata.working_size;
  const ink = $("ink");
  ink.setAttribute("viewBox", `0 0 ${width} ${height}`);
  ink.replaceChildren();
  const groups = Object.entries(result.candidates).map(([name, { points }]) => [name, [points], []]);
  const detailPaths = result.detail_paths ?? [];
  const points = [];
  for (const point of result.detail_junctions ?? []) {
    if (points.every(([x, y]) => Math.hypot(x - point[0], y - point[1]) >= .038)) points.push(point);
    if (points.length === 10) break;
  }
  if (detailPaths.length || points.length) groups.push(["details", detailPaths, points]);
  const toPixels = ([x, y]) => [x * width, y * height];
  const layers = $("layers");
  layers.replaceChildren();
  for (const [index, [name, paths, junctions]] of groups.entries()) {
    const group = element("g", { class: name, "data-key": name,
      visibility: visible.has(name) ? "visible" : "hidden" });
    const traceDelay = index * 160;
    for (const [pathIndex, points] of paths.entries()) {
      const line = element("polyline", {
        class: "stroke", pathLength: 1, points: points.map(toPixels).join(" "),
      });
      line.style.animationDelay = `${traceDelay + pathIndex * 25}ms`;
      group.append(line);
    }
    for (const [pointIndex, point] of junctions.entries()) {
      const [cx, cy] = toPixels(point);
      const marker = element("circle", { class: "ring", cx, cy,
        r: Math.min(width, height) * .012, pathLength: 1 });
      marker.style.animationDelay = `${traceDelay + 220 + pointIndex * 42}ms`;
      group.append(marker);
    }
    ink.append(group);
    const button = document.createElement("button");
    button.dataset.layer = name;
    button.textContent = names[name];
    button.setAttribute("aria-pressed", visible.has(name));
    button.onclick = () => {
      if (!visible.delete(name)) visible.add(name);
      group.setAttribute("visibility", visible.has(name) ? "visible" : "hidden");
      button.setAttribute("aria-pressed", visible.has(name));
    };
    layers.append(button);
  }
  $("replay").hidden = groups.length === 0;
  return groups.length;
}

async function send(path, body, controller) {
  const response = await fetch(path, { method: "POST", body, headers,
    cache: "no-store", credentials: "omit", signal: controller.signal });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

async function analyze(file) {
  if (!file) return;
  reset();
  const controller = new AbortController();
  request = controller;
  $("capture").hidden = true;
  $("inspection").hidden = false;
  $("replay").hidden = $("read").hidden = true;
  $("status").textContent = "Looking for creases…";
  previewUrl = URL.createObjectURL(file);
  $("photo").src = previewUrl;
  try {
    const data = await send("/inspect", file, controller);
    if (request !== controller) return;
    $("photo").src = data.original;
    await $("photo").decode();
    if (request !== controller) return;
    URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
    result = data;
    Object.keys(names).forEach((key) => visible.add(key));
    const overlayCount = showOverlay();
    $("status").textContent = "";
    const warning = data.quality_failures.map((flag) => qualityMessages[flag]).filter(Boolean)[0];
    $("quality").textContent = [
      overlayCount ? "Colored traces are suggestions from this photo." : "No crease paths were traced.",
      warning,
    ].filter(Boolean).join(" ");
    $("read").hidden = !data.hand || data.surface.automatic === "back";
  } catch (error) {
    if (request !== controller) return;
    reset();
    $("status").textContent = error.message;
  }
}

$("open-camera").onclick = async () => {
  reset();
  const attempt = generation;
  $("capture").hidden = true;
  $("camera-panel").hidden = false;
  $("status").textContent = "Opening camera…";
  try {
    const camera = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } }, audio: false,
    });
    if (attempt !== generation) {
      camera.getTracks().forEach((track) => track.stop());
      return;
    }
    stream = camera;
    $("camera").srcObject = camera;
    await $("camera").play();
    if (attempt !== generation) return;
    $("take").disabled = false;
    $("status").textContent = "";
  } catch {
    if (attempt !== generation) return;
    reset();
    $("status").textContent = "Camera unavailable. Allow camera access or upload a photo.";
  }
};
$("take").onclick = () => {
  const camera = $("camera");
  if (!camera.videoWidth) return;
  const frame = document.createElement("canvas");
  frame.width = camera.videoWidth;
  frame.height = camera.videoHeight;
  frame.getContext("2d").drawImage(camera, 0, 0);
  closeCamera();
  $("capture").hidden = false;
  const attempt = generation;
  frame.toBlob((file) => { if (attempt === generation) void analyze(file); }, "image/jpeg", .94);
};
$("upload").onchange = (event) => analyze(event.target.files[0]);
$("close-camera").onclick = $("replace").onclick = reset;
$("replay").onclick = showOverlay;
window.addEventListener("pagehide", reset);

$("read").onclick = () => {
  if (!result) return;
  const form = $("observations");
  if (!form.elements.side.value && result.hand?.side_candidate) {
    form.elements.side.value = result.hand.side_candidate;
  }
  $("confirm").showModal();
};
function cancelReading() {
  if (!$("submit").disabled) return;
  request?.abort();
  request = undefined;
  $("submit").disabled = false;
}
$("confirm").addEventListener("cancel", cancelReading);
$("cancel").onclick = () => {
  cancelReading();
  $("confirm").close();
};

function appendText(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

$("observations").onsubmit = async (event) => {
  event.preventDefault();
  const { side, heart, head, life } = Object.fromEntries(new FormData(event.currentTarget));
  const lines = {};
  if (heart) lines.heart = { presence: "present", origin: heart };
  if (head) {
    lines.head = { presence: "present", curvature: head };
    if (head === "straight") Object.assign(lines.head, { clarity: "clear", continuity: "unbroken" });
  }
  if (life) lines.life = { presence: "present", branch_to: life };
  if (!Object.keys(lines).length) {
    $("confirm-error").textContent = "Choose at least one visible detail.";
    return;
  }
  const controller = new AbortController();
  request = controller;
  $("confirm-error").textContent = "";
  $("submit").disabled = true;
  try {
    const data = await send("/reading", JSON.stringify({ confirmed: true, hand: { side, lines } }), controller);
    if (request !== controller) return;
    $("reading-title").textContent = data.narrative.title;
    const passages = $("passages");
    const sources = $("sources");
    passages.replaceChildren();
    sources.replaceChildren();
    for (const chapter of data.narrative.chapters) {
      const section = document.createElement("section");
      appendText(section, "h3", chapter.title);
      appendText(section, "p", chapter.body);
      passages.append(section);
    }
    for (const connection of data.narrative.connections) appendText(passages, "p", connection.body);
    if (data.narrative.abstained) appendText(passages, "p", "Cheiro’s rules leave these details open.");
    const source = appendText(sources, "a", data.source.edition);
    source.href = data.source.url;
    source.target = "_blank";
    source.rel = "noreferrer";
    for (const rule of data.rules) {
      const section = document.createElement("section");
      appendText(section, "p", rule.text);
      appendText(section, "small", rule.locator);
      sources.append(section);
    }
    $("confirm").close();
    $("reading").hidden = false;
    $("reading").focus({ preventScroll: true });
    $("reading").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  } catch (error) {
    if (request === controller) $("confirm-error").textContent = error.message;
  } finally {
    if (request === controller) $("submit").disabled = false;
  }
};
