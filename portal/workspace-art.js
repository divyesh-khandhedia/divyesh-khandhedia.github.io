const tau = 2 * Math.PI;

function stroke(ctx, path, color, width = 1.6) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke(new Path2D(path));
}

function circle(ctx, x, y, radius, color, filled = false) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, tau);
  if (filled) {
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
}

function lab(ctx) {
  const ink = "#206652";
  // Generator, breaker, sending bus, transformer and two outgoing feeders.
  circle(ctx, 29, 38, 11, ink);
  stroke(ctx, "M22 38 Q25.5 31 29 38 T36 38", ink, 1.3);
  stroke(ctx, "M40 38 H57 M66 38 H123 M156 38 H187", ink);
  stroke(ctx, "M57 33 H66 V43 H57 Z", ink);
  stroke(ctx, "M89 19 V56 M187 13 V63", ink, 3.4);
  circle(ctx, 133, 38, 10, ink);
  circle(ctx, 146, 38, 10, ink);
  stroke(ctx, "M187 22 H223 V16 H253 M187 54 H223 V60 H253", ink);
  stroke(ctx, "M250 12 L258 16 L250 20 Z M250 56 L258 60 L250 64 Z", ink);
  for (const [x, y] of [[89, 38], [187, 22], [187, 54]]) circle(ctx, x, y, 2.5, ink, true);
}

function calculators(ctx) {
  const ink = "#305f92";
  const secondary = "#6591b4";
  circle(ctx, 43, 38, 23, "#92adc6");
  stroke(ctx, "M15 38 H71 M43 11 V65 M80 38 H264", "#97b1c9", 0.9);
  const angles = [-Math.PI / 6, Math.PI / 2, 7 * Math.PI / 6];
  for (const [index, angle] of angles.entries()) {
    ctx.save();
    ctx.translate(43, 38);
    ctx.rotate(angle);
    stroke(ctx, "M0 0 H22 M17 -2.5 L22 0 L17 2.5", index === 0 ? ink : secondary);
    ctx.restore();
  }
  circle(ctx, 43, 38, 2, ink, true);
  for (const [index, phase] of [tau / 3, 0].entries()) {
    ctx.beginPath();
    for (let x = 80; x <= 261; x++) {
      const y = 38 - 19 * Math.sin((x - 80) / 87 * tau + phase);
      if (x === 80) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineWidth = index === 0 ? 1.3 : 1.9;
    ctx.strokeStyle = index === 0 ? secondary : ink;
    ctx.stroke();
  }
}

function workbench(ctx) {
  const ink = "#956127";
  stroke(ctx, "M19 12 V61 H263", "#b7a27f", 0.9);
  ctx.setLineDash([3.5, 3]);
  stroke(ctx, "M19 52 H64 V26 H165 V42 H261", "#a58150", 1.4);
  ctx.setLineDash([]);
  // Superpose a rising and falling step on an underdamped second-order response.
  const step = t => t <= 0 ? 0 : 1 - Math.exp(-t / 20) * (Math.cos(t / 8) + 0.4 * Math.sin(t / 8));
  ctx.beginPath();
  for (let x = 19; x <= 261; x++) {
    const y = 52 - 26 * step(x - 64) + 16 * step(x - 165);
    if (x === 19) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineWidth = 2;
  ctx.strokeStyle = ink;
  ctx.stroke();
}

const illustrations = { lab, calculators, workbench };

export function renderWorkspaceArt(container, type) {
  const paint = illustrations[type];
  if (!paint) return;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "display:block;width:100%;height:76px";
  container.replaceChildren(canvas);

  function draw() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(canvas.width / width, canvas.height / height);
    // Narrow thumbnails show a detail at a readable scale.
    const scale = Math.min(height / 76, Math.max(0.85, width / 280));
    const center = width < 180 ? { lab: 123, calculators: 50, workbench: 92 }[type] : 140;
    ctx.translate(width / 2 - center * scale, (height - 76 * scale) / 2);
    ctx.scale(scale, scale);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    paint(ctx);
  }

  draw();
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  return () => observer.disconnect();
}
