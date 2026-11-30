import { TraceFilm } from "./trace-film.js";

const $ = (id) => document.getElementById(id);
const qualityMessages = {
  no_hand_detected: "No hand was detected. Use an open palm in even light.",
  multiple_hands: "Use a photo with one hand in frame.",
  back_candidate: "The photo appears to show the back of a hand.",
  surface_unclear: "The palm surface was hard to distinguish.",
  possible_clipping: "Part of the hand may be out of frame.",
  possible_folded_or_occluded_fingers: "Part of the hand may be hidden.",
  palm_too_small: "The palm is too small in the frame.",
  insufficient_palm_region: "Too little of the palm is visible.",
  poor_exposure_or_contrast: "The photo has too little usable contrast.",
  possible_blur_or_low_texture: "Some creases are faint.",
  side_too_frontal: "The palm is still facing the camera. Turn the same hand farther onto its little-finger edge.",
  side_edge_unclear: "The edge was hard to follow. Try an uncluttered background with light on the hand.",
};
let stream, generation = 0, request, previewUrl, film;
let front, side, cameraView = "front";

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
  film?.stop();
  film = undefined;
  front = side = undefined;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
  for (const id of ["ink", "layers", "passages", "sources", "region-buttons"]) $(id).replaceChildren();
  $("timeline").oninput = $("replay").onclick = $("play").onclick = null;
  $("photo").removeAttribute("src");
  for (const id of ["inspection", "reading", "playback", "shot", "view-reading"]) $(id).hidden = true;
  $("capture").hidden = false;
  $("upload").value = "";
  $("status").textContent = "";
  $("quality").textContent = "";
  $("shot-title").textContent = "";
  $("shot-detail").textContent = "";
  $("source-detail").open = false;
  $("side-upload").value = "";
  $("side-view").hidden = $("region-map").hidden = $("side-reading").hidden = true;
}

function showRegions(data) {
  $("region-map").hidden = !data.regions?.length;
  $("region-map").open = false;
  $("region-buttons").replaceChildren();
  $("region-map").ontoggle = () => {
    if (!$("region-map").open) {
      $("ink").querySelector(".region-marker")?.remove();
      for (const button of $("region-buttons").children) button.setAttribute("aria-pressed", "false");
    }
  };
  for (const region of data.regions ?? []) {
    const button = appendText($("region-buttons"), "button", region.label);
    button.onclick = () => {
      $("ink").querySelector(".region-marker")?.remove();
      const [w, h] = data.metadata.working_size;
      const marker = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      marker.classList.add("region-marker");
      marker.setAttribute("cx", region.point[0] * w);
      marker.setAttribute("cy", region.point[1] * h);
      marker.setAttribute("r", Math.min(w, h) * .027);
      $("ink").prepend(marker);
      for (const peer of $("region-buttons").children) peer.setAttribute("aria-pressed", peer === button);
    };
    button.setAttribute("aria-pressed", "false");
  }
}

function showView(view) {
  const data = view === "side" ? side : front;
  if (!data) return;
  film?.stop();
  $("ink").replaceChildren();
  $("layers").replaceChildren();
  $("photo").src = data.original;
  $("photo").alt = view === "side" ? "Side photograph of your hand" : "Front photograph of your palm";
  $("front-view").setAttribute("aria-pressed", view === "front");
  $("side-view").setAttribute("aria-pressed", view === "side");
  showRegions(data);
  film = new TraceFilm(data, {
    ink: $("ink"), layers: $("layers"), controls: $("playback"),
    detail: $("shot-detail"), title: $("shot-title"), shot: $("shot"), slider: $("timeline"),
    play: $("play"), replay: $("replay"),
  }, () => { if (view === "front") showReading(data.reading); });
  const warning = data.quality_failures.map((flag) => qualityMessages[flag]).filter(Boolean)[0];
  $("quality").textContent = warning ?? (view === "side"
    ? "The outline follows the visible palm edge."
    : film.marks.length ? "Traces follow visible sections of the detected creases." : "No major crease was clear enough to trace.");
  film.start();
}

async function analyze(file, view = "front") {
  if (!file) return;
  if (view === "front") reset();
  else request?.abort();
  const controller = new AbortController();
  request = controller;
  $("capture").hidden = true;
  $("inspection").hidden = false;
  $("status").textContent = view === "side" ? "Looking for the palm edge…" : "Looking for creases…";
  if (view === "front") {
    previewUrl = URL.createObjectURL(file);
    $("photo").src = previewUrl;
  }
  try {
    const response = await fetch("/inspect", {
      method: "POST", body: file, cache: "no-store", credentials: "omit",
      headers: { "X-Palm-Lab": "1", "X-Palm-View": view === "side" ? "side" : "reading" }, signal: controller.signal,
    });
    const data = await response.json();
    if (request !== controller) return;
    if (!response.ok) throw new Error(data.error);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
    if (view === "side") {
      side = data;
      if (front) showReading(front.reading);
      $("side-view").hidden = false;
      $("side-reading").hidden = false;
      $("side-observation").textContent = side.candidates.edge
        ? "The visible outline locates the little-finger edge. Individual edge creases remain unresolved."
        : "The little-finger edge could not be traced in this image.";
      $("show-edge").hidden = !side.candidates.edge;
    } else {
      front = data;
    }
    $("status").textContent = "";
    showView(view);
    $("plate").scrollIntoView({ block: "nearest" });
  } catch (error) {
    if (request !== controller) return;
    if (view === "front") reset();
    $("status").textContent = error.message;
  }
}

async function openCamera(view) {
  if (view === "front") reset();
  else {
    generation++;
    closeCamera();
  }
  cameraView = view;
  const attempt = generation;
  $("capture").hidden = true;
  $("camera-panel").hidden = false;
  $("camera-guide").textContent = view === "side"
    ? "Turn the same hand sideways, with its little-finger edge and wrist in frame."
    : "Hold your palm open with your fingers and wrist in frame.";
  $("camera-panel").scrollIntoView({ block: "nearest" });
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
    if (view === "front") reset();
    else closeCamera();
    $("status").textContent = "Camera unavailable. Allow camera access or upload a photo.";
  }
}
$("open-camera").onclick = () => openCamera("front");
$("side-camera").onclick = () => openCamera("side");
$("take").onclick = () => {
  const camera = $("camera");
  if (!camera.videoWidth) return;
  const frame = document.createElement("canvas");
  frame.width = camera.videoWidth;
  frame.height = camera.videoHeight;
  frame.getContext("2d").drawImage(camera, 0, 0);
  closeCamera();
  if (cameraView === "front") $("capture").hidden = false;
  const attempt = generation;
  const view = cameraView;
  frame.toBlob((file) => { if (attempt === generation) void analyze(file, view); }, "image/jpeg", .94);
};
$("upload").onchange = (event) => analyze(event.target.files[0]);
$("side-upload").onchange = (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (front) void analyze(file, "side");
};
$("front-view").onclick = () => showView("front");
$("side-view").onclick = $("show-edge").onclick = () => {
  showView("side");
  $("plate").scrollIntoView({ block: "nearest" });
};
$("close-camera").onclick = () => {
  if (cameraView === "front") reset();
  else {
    generation++;
    closeCamera();
    $("status").textContent = "";
  }
};
$("replace").onclick = reset;
$("view-reading").onclick = () => {
  $("reading").focus({ preventScroll: true });
  $("reading").scrollIntoView({ block: "start" });
};
window.addEventListener("pagehide", reset);

function appendText(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

function showReading(reading) {
  if (!$("reading").hidden || !reading) return;
  $("reading-title").textContent = reading.passages.length ? "Reading from your photo" : "Reading unavailable";
  const passages = $("passages");
  const sources = $("sources");
  $("reading-hook").textContent = reading.hook ?? "";
  if (!reading.passages.length) {
    appendText(passages, "p", "No major crease was identified clearly enough for a reading.");
  }
  for (const passage of reading.passages) {
    const section = document.createElement("section");
    section.dataset.feature = passage.feature;
    appendText(section, "h3", passage.label);
    appendText(section, "p", passage.observation);
    appendText(section, "p", passage.context);
    const button = appendText(section, "button", `See ${passage.label.toLowerCase()} on photo`);
    button.type = "button";
    button.onclick = () => {
      if ($("side-view").getAttribute("aria-pressed") === "true") showView("front");
      $("plate").scrollIntoView({ block: "center" });
      film.focus(film.marks.findIndex((mark) => mark.key === passage.feature));
    };
    passages.append(section);
  }
  $("source-detail").hidden = reading.references.length === 0;
  if (reading.references.length) {
    const source = appendText(sources, "a", reading.source.edition);
    source.href = reading.source.url;
    source.target = "_blank";
    source.rel = "noreferrer";
    for (const rule of reading.references) {
      const section = document.createElement("section");
      appendText(section, "p", rule.text);
      appendText(section, "small", rule.locator);
      sources.append(section);
    }
  }
  $("reading").hidden = false;
  $("view-reading").hidden = false;
}
