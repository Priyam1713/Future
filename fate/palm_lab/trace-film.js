const named = { heart: "Heart line", head: "Head line", life: "Life line", edge: "Palm edge" };
const namespace = "http://www.w3.org/2000/svg";

function svg(tag, attrs = {}) {
  const element = document.createElementNS(namespace, tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  return element;
}

function labelPlacement(anchor, labelWidth, height, width, scale, tracePoints, placed) {
  const labelHeight = scale * 1.36;
  const [cx, cy] = anchor;
  let best;
  for (const side of [1, -1]) {
    const x = Math.max(scale * .3, Math.min(width - labelWidth - scale * .3,
      cx + (side === 1 ? scale * 1.15 : -labelWidth - scale * 1.15)));
    for (const distance of [-1, -2, 0, 1, 2, -3, 3, -4, 4]) {
      const y = Math.max(scale * .3, Math.min(height - labelHeight - scale * .3, cy + distance * scale));
      const box = { x, y, right: x + labelWidth, bottom: y + labelHeight };
      const overlap = placed.some((r) =>
        x < r.right + scale * .25 && box.right > r.x - scale * .25 &&
        y < r.bottom + scale * .25 && box.bottom > r.y - scale * .25);
      const coversTrace = tracePoints.some(([px, py]) =>
        px > x - scale * .15 && px < box.right + scale * .15 &&
        py > y - scale * .15 && py < box.bottom + scale * .15);
      const leader = Math.hypot(Math.max(x - cx, cx - box.right, 0), y + labelHeight / 2 - cy);
      const cost = leader + scale * (Number(overlap) * 50 + Number(coversTrace) * 20);
      if (!best || cost < best.cost) best = { ...box, cost };
    }
  }
  return best;
}

export class TraceFilm {
  constructor(result, ui, onComplete) {
    this.ui = ui;
    this.onComplete = onComplete;
    this.position = 0;
    this.index = null;
    this.frame = 0;
    this.running = false;
    const [width, height] = result.metadata.working_size;
    ui.ink.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const scale = Math.min(width, height) / 22;
    const projected = ([x, y]) => [x * width, y * height];
    const marks = Object.entries(named).flatMap(([key, label]) =>
      result.candidates[key] ? [{ key, label, points: result.candidates[key].points.map(projected), ms: 970 }] : []);
    const tracePoints = [];
    for (const { points } of marks) {
      tracePoints.push(points[0]);
      for (let i = 1; i < points.length; i++) {
        const [x, y] = points[i - 1];
        const [dx, dy] = [points[i][0] - x, points[i][1] - y];
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (scale / 3)));
        for (let j = 1; j <= steps; j++) tracePoints.push([x + dx * j / steps, y + dy * j / steps]);
      }
    }
    this.duration = 0;
    const labels = svg("g");
    const placed = [];
    this.marks = marks.map((mark, index) => {
      const points = mark.points;
      const [cx, cy] = points[Math.floor(points.length / 2)];
      const group = svg("g", { class: `mark ${mark.key}`, "data-key": mark.key, "data-state": "pending" });
      const path = svg("polyline", { class: "trace-shape", points: points.join(" "), pathLength: 1 });
      group.append(path);
      for (const [x, y] of [points[0], points.at(-1)]) {
        group.append(svg("circle", { class: "trace-endpoint", cx: x, cy: y, r: scale * .18 }));
      }
      ui.ink.append(group);

      const label = svg("g", { class: `trace-label ${mark.key}`, "data-state": "pending" });
      const labelWidth = scale * (mark.label.length * .54 + 1);
      const box = labelPlacement([cx, cy], labelWidth, height, width, scale, tracePoints, placed);
      const { x, y } = box;
      placed.push(box);
      const text = svg("text", { x: x + scale * .48, y: y + scale * .98, "font-size": scale });
      text.textContent = mark.label;
      label.append(svg("line", { x1: cx, y1: cy, x2: Math.max(x, Math.min(box.right, cx)), y2: y + scale * .67 }),
        svg("rect", { x, y, width: labelWidth, height: scale * 1.36, rx: scale * .24 }), text);
      labels.append(label);

      const button = document.createElement("button");
      button.type = "button";
      button.dataset.layer = mark.key;
      button.textContent = mark.label;
      button.onclick = () => this.focus(index);
      ui.layers.append(button);

      const start = this.duration;
      this.duration += mark.ms;
      return { ...mark, group, path, callout: label, button, start };
    });
    ui.ink.append(labels);
    ui.controls.hidden = this.marks.length === 0;
    ui.shot.hidden = this.marks.length === 0;
    ui.slider.max = this.duration || 1;
    ui.slider.oninput = () => {
      this.stop();
      this.paint(ui.slider.valueAsNumber);
    };
    ui.replay.onclick = () => this.play(true);
    ui.play.onclick = () => this.running ? this.stop() : this.play(this.position >= this.duration);
  }

  start() {
    if (!this.marks.length || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.paint(this.duration);
      return;
    }
    this.play();
  }

  play(fromStart = false) {
    this.stop();
    if (fromStart) this.paint(0);
    const origin = performance.now() - this.position;
    this.running = true;
    this.ui.play.textContent = "Pause";
    const advance = (now) => {
      this.paint(now - origin);
      if (this.position < this.duration) this.frame = requestAnimationFrame(advance);
      else this.stop();
    };
    this.frame = requestAnimationFrame(advance);
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.running = false;
    this.ui.play.textContent = "Play";
  }

  focus(index) {
    const mark = this.marks[index];
    if (!mark) return;
    this.stop();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.paint(mark.start + mark.ms - 1);
      mark.path.style.strokeDashoffset = "0";
    } else {
      const origin = performance.now();
      const advance = (now) => {
        this.paint(mark.start + Math.min(now - origin, mark.ms - 1));
        if (now - origin < mark.ms) this.frame = requestAnimationFrame(advance);
        else mark.path.style.strokeDashoffset = "0";
      };
      this.frame = requestAnimationFrame(advance);
    }
  }

  paint(ms) {
    this.position = Math.min(this.duration, Math.max(0, ms));
    const next = this.marks.findIndex(({ start, ms }) => this.position < start + ms);
    this.ui.slider.value = this.position;
    if (next !== this.index) {
      this.index = next;
      for (const [i, mark] of this.marks.entries()) {
        const state = next === -1 || i < next ? "traced" : i === next ? "active" : "pending";
        mark.group.dataset.state = mark.callout.dataset.state = state;
        mark.button.setAttribute("aria-current", i === next ? "true" : "false");
        mark.path.style.strokeDashoffset = state === "traced" ? "0" : "1";
      }
    }
    if (next === -1) {
      this.ui.title.textContent = "Trace complete";
      this.ui.detail.textContent = this.marks.length ? `${this.marks.length} overlays` : "";
      this.onComplete();
      return;
    }
    const mark = this.marks[next];
    mark.path.style.strokeDashoffset = 1 - (this.position - mark.start) / mark.ms;
    if (this.ui.title.textContent !== mark.label) {
      this.ui.title.textContent = mark.label;
      this.ui.detail.textContent = `${next + 1} of ${this.marks.length}`;
    }
  }
}
