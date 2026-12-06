import { twoBus } from "../tools/calculators/calculations.js";

// The same case opens in the two-bus calculator.
const study = twoBus({ source: 1, r: 0.02, x: 0.25, p: 0.9, qOverP: 0.33 });
const nose = study.curve.at(-1);
const mint = "#83ebc3";
const gold = "#ffcb86";
const muted = "#c0d8cf";

export function renderStudyFigure(container) {
  const canvas = document.createElement("canvas");
  const summary = `Receiving-bus voltage versus active load. The high- and low-voltage solutions meet at ${study.pMax.toFixed(2)} pu active load and ${nose.v.toFixed(2)} pu voltage.`;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", summary);
  canvas.textContent = summary;
  canvas.style.display = "block";
  canvas.style.width = "100%";
  container.replaceChildren(canvas);

  function draw() {
    const width = canvas.getBoundingClientRect().width;
    if (!width) return;
    const height = Math.round(Math.min(206, Math.max(168, width * 0.42)));
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(canvas.width / width, canvas.height / height);

    const left = 32, right = width - 14, top = 26, bottom = height - 35;
    const px = p => left + p / 1.5 * (right - left);
    const py = v => bottom - v * (bottom - top);

    function line(x1, y1, x2, y2, color, dash = []) {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.setLineDash(dash);
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    ctx.font = '10px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillStyle = muted;
    ctx.lineWidth = 0.8;
    ctx.textAlign = "right";
    for (const v of [0, 0.25, 0.5, 0.75, 1]) {
      const y = py(v);
      line(left, y, right, y, "rgba(173,224,204,0.24)", [2, 4]);
      ctx.fillText(v.toFixed(2), left - 5, y + 3);
    }
    ctx.textAlign = "center";
    for (const p of [0, 0.3, 0.6, 0.9, 1.2, 1.5]) {
      const x = px(p);
      line(x, top, x, bottom, "rgba(173,224,204,0.22)", [2, 4]);
      ctx.fillText(p.toFixed(1), x, bottom + 13);
    }

    function trace(points, key, moveToStart) {
      points.forEach((point, index) => {
        const x = px(point.p), y = py(point[key]);
        if (moveToStart && index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
    }

    ctx.beginPath();
    trace(study.curve, "v", true);
    trace(study.curve.slice().reverse(), "low", false);
    ctx.closePath();
    const wash = ctx.createLinearGradient(left, top, right, bottom);
    wash.addColorStop(0, "rgba(97,216,171,0.13)");
    wash.addColorStop(1, "rgba(97,216,171,0.03)");
    ctx.fillStyle = wash;
    ctx.fill();

    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const [key, weight, dash] of [["v", 2.6, []], ["low", 1.65, [5, 4]]]) {
      ctx.beginPath();
      trace(study.curve, key, true);
      ctx.lineWidth = weight;
      ctx.setLineDash(dash);
      ctx.strokeStyle = mint;
      ctx.stroke();
    }

    const nx = px(nose.p), ny = py(nose.v);
    ctx.lineWidth = 0.85;
    line(nx, ny, nx, bottom, "rgba(255,203,134,0.5)", [2, 4]);
    ctx.beginPath();
    ctx.arc(nx, ny, 7, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,203,134,0.18)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(nx, ny, 3.3, 0, Math.PI * 2);
    ctx.fillStyle = gold;
    ctx.fill();
    ctx.textAlign = "right";
    ctx.fillText(`Pmax ${nose.p.toFixed(2)} pu`, nx - 10, ny + 3);

    ctx.fillStyle = muted;
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.fillText("Voltage (pu)", left, 12);
    ctx.textAlign = "center";
    ctx.fillText("Active load (pu)", (right + left) / 2, height - 2);
  }

  draw();
  const observer = new ResizeObserver(draw);
  observer.observe(container);
  return () => observer.disconnect();
}
