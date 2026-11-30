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
};
let stream, generation = 0, request, previewUrl, film;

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
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
  for (const id of ["ink", "layers", "minor-layers", "passages", "sources"]) $(id).replaceChildren();
  $("photo").removeAttribute("src");
  for (const id of ["inspection", "reading", "playback", "shot", "detail-list", "view-reading"]) $(id).hidden = true;
  $("capture").hidden = false;
  $("upload").value = "";
  $("status").textContent = "";
  $("quality").textContent = "";
  $("shot-title").textContent = "";
  $("shot-detail").textContent = "";
  $("detail-list").open = $("source-detail").open = false;
}

async function analyze(file) {
  if (!file) return;
  reset();
  const controller = new AbortController();
  request = controller;
  $("capture").hidden = true;
  $("inspection").hidden = false;
  $("status").textContent = "Looking for creases…";
  previewUrl = URL.createObjectURL(file);
  $("photo").src = previewUrl;
  try {
    const response = await fetch("/inspect", {
      method: "POST", body: file, cache: "no-store", credentials: "omit",
      headers: { "X-Palm-Lab": "1", "X-Palm-View": "reading" }, signal: controller.signal,
    });
    const data = await response.json();
    if (request !== controller) return;
    if (!response.ok) throw new Error(data.error);
    $("photo").src = data.original;
    await $("photo").decode();
    if (request !== controller) return;
    URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
    film = new TraceFilm(data, {
      ink: $("ink"), layers: $("layers"), minorLayers: $("minor-layers"), controls: $("playback"),
      detail: $("shot-detail"), title: $("shot-title"), shot: $("shot"), slider: $("timeline"),
      play: $("play"), replay: $("replay"), details: $("detail-list"),
    }, () => showReading(data.reading));
    $("status").textContent = "";
    const warning = data.quality_failures.map((flag) => qualityMessages[flag]).filter(Boolean)[0];
    $("quality").textContent = [
      film.marks.length ? "Overlays show experimental detections from this photo." : "No crease paths could be traced.",
      warning,
    ].filter(Boolean).join(" ");
    $("plate").scrollIntoView({ block: "nearest" });
    film.start();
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
