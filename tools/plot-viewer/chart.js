const colors = ['#14a387', '#547cf5', '#ee9a43', '#c264d0', '#db6675', '#40a5c2'];
const font = '11px "IBM Plex Mono", ui-monospace, SFMono-Regular, Consolas, monospace';

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

function lowerBound(values, target, inclusive = false) {
  let left = 0;
  let right = values.length;
  while (left < right) {
    const middle = Math.floor((left + right) / 2);
    if (values[middle] < target || (inclusive && values[middle] === target)) left = middle + 1;
    else right = middle;
  }
  return left;
}

function normalizeSeries(series, index) {
  const { x, y } = series;
  const length = Math.min(x.length, y.length);
  let ordered = x.length === length && length > 0 && Number.isFinite(x[0]);
  for (let i = 1; ordered && i < length; i += 1) {
    ordered = Number.isFinite(x[i]) && x[i] >= x[i - 1];
  }

  const color = series.color || colors[index % colors.length];
  if (ordered) return { ...series, color };
  const order = [];
  for (let i = 0; i < length; i += 1) {
    if (Number.isFinite(x[i])) order.push(i);
  }
  order.sort((a, b) => x[a] - x[b]);
  return { ...series, color, x: order.map(i => x[i]), y: order.map(i => y[i]) };
}

function expandRange(minimum, maximum) {
  if (minimum < maximum && Number.isFinite(maximum - minimum)) return [minimum, maximum];
  if (minimum === maximum && Number.isFinite(minimum)) {
    const spread = Math.max(Math.abs(minimum) * 0.05, 0.5);
    return [minimum - spread, maximum + spread];
  }
  return [-1, 1];
}

function tickStep(span, count) {
  const target = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  if (!Number.isFinite(magnitude) || magnitude === 0) return span;
  const mantissa = target / magnitude;
  const nice = [1, 2, 2.5, 5, 10].find(value => value >= mantissa) ?? 10;
  return nice * magnitude;
}

function ticks(minimum, maximum, step) {
  if (!Number.isFinite(step) || step <= 0) return [minimum];
  const first = Math.ceil(minimum / step - 1e-10);
  const last = Math.floor(maximum / step + 1e-10);
  const count = Math.min(50, Math.max(0, last - first + 1));
  return Array.from({ length: count }, (_, index) => (first + index) * step);
}

function formatNumber(value, increment) {
  if (Math.abs(value) < increment * 1e-8) value = 0;
  if (Math.abs(value) >= 1e6 || (value !== 0 && increment < 1e-4)) {
    const decimals = clamp(Math.ceil(Math.log10(Math.abs(value) / increment)), 1, 6);
    return value.toExponential(decimals).replace(/\.?0+e/, 'e');
  }
  const decimals = clamp(Math.ceil(-Math.log10(increment)) + 1, 0, 8);
  return String(Number(value.toFixed(decimals)));
}

function getVisibleRange(series, domain) {
  const start = lowerBound(series.x, domain[0]);
  const stop = lowerBound(series.x, domain[1], true);
  return {
    series,
    domain,
    start,
    stop,
    first: Math.max(0, start - 1),
    end: Math.min(series.x.length, stop + 1),
  };
}

function boundaryValue(series, time, right) {
  if (right < 1 || right >= series.x.length) return NaN;
  const left = right - 1;
  const x1 = series.x[left];
  const x2 = series.x[right];
  if (time <= x1 || time >= x2) return NaN;
  if (series.digital) return series.y[left];
  if (!Number.isFinite(series.y[left]) || !Number.isFinite(series.y[right])) return NaN;
  const fraction = (time - x1) / (x2 - x1);
  return series.y[left] * (1 - fraction) + series.y[right] * fraction;
}

function getVerticalAxis(ranges, height) {
  let minimum = Infinity;
  let maximum = -Infinity;
  const consider = value => {
    if (!Number.isFinite(value)) return;
    minimum = Math.min(minimum, value);
    maximum = Math.max(maximum, value);
  };
  for (const { series, domain, start, stop } of ranges) {
    consider(boundaryValue(series, domain[0], start));
    for (let i = start; i < stop; i += 1) consider(series.y[i]);
    consider(boundaryValue(series, domain[1], stop));
  }

  const [low, high] = expandRange(minimum, maximum);
  const step = tickStep(high - low, clamp(Math.floor(height / 46), 2, 6));
  const padding = (high - low) * 0.07;
  return { min: low - padding, max: high + padding, step };
}

function clipLabel(ctx, label, maxWidth) {
  if (ctx.measureText(label).width <= maxWidth) return label;
  let start = 0;
  let end = label.length;
  while (start < end) {
    const middle = Math.ceil((start + end) / 2);
    if (ctx.measureText(`${label.slice(0, middle)}…`).width > maxWidth) end = middle - 1;
    else start = middle;
  }
  return `${label.slice(0, start)}…`;
}

function drawWaveform(ctx, range, geometry, axis) {
  const { series, first, end } = range;
  const { x, y, color } = series;
  const { mapX, mapY, width } = geometry;
  const reduce = end - first > width * 3;
  let connected = false;
  let segmentLength = 0;
  let segmentStart = null;
  let previousY = null;
  let bucket = null;
  const isolated = [];

  const plot = index => {
    const horizontal = mapX(x[index]);
    const vertical = mapY(y[index], axis);
    if (connected) {
      if (series.digital) ctx.lineTo(horizontal, previousY);
      ctx.lineTo(horizontal, vertical);
    } else {
      ctx.moveTo(horizontal, vertical);
      segmentStart = [horizontal, vertical];
    }
    previousY = vertical;
    connected = true;
    segmentLength += 1;
  };
  const finishSegment = () => {
    if (segmentLength === 1) isolated.push(segmentStart);
    segmentLength = 0;
    connected = false;
  };
  const flush = () => {
    if (!bucket) return;
    const indices = [bucket.first, bucket.min, bucket.max, bucket.last].sort((a, b) => a - b);
    let previous = -1;
    for (const index of indices) {
      if (index !== previous) plot(index);
      previous = index;
    }
    bucket = null;
  };

  ctx.beginPath();
  for (let i = first; i < end; i += 1) {
    if (!Number.isFinite(y[i])) {
      flush();
      finishSegment();
    } else if (!reduce) {
      plot(i);
    } else {
      const pixel = Math.floor(mapX(x[i]));
      if (!bucket || bucket.pixel !== pixel) {
        flush();
        bucket = { pixel, first: i, last: i, min: i, max: i };
      } else {
        bucket.last = i;
        if (y[i] < y[bucket.min]) bucket.min = i;
        if (y[i] > y[bucket.max]) bucket.max = i;
      }
    }
  }
  flush();
  finishSegment();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.45;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.fillStyle = color;
  for (const [horizontal, vertical] of isolated) {
    ctx.beginPath();
    ctx.arc(horizontal, vertical, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function readTheme(canvas) {
  const styles = getComputedStyle(canvas);
  const themeValue = (name, fallback) => styles.getPropertyValue(`--chart-${name}`).trim() || fallback;
  return {
    background: themeValue('bg', '#ffffff'),
    grid: themeValue('grid', '#e8eef3'),
    axis: themeValue('axis', '#c8d3da'),
    text: themeValue('text', '#607083'),
    accent: themeValue('accent', '#0c8f79'),
  };
}

export class WaveformChart {
  constructor(canvas, { onHover = () => {}, onZoom = () => {} } = {}) {
    this.canvas = canvas;
    this.base = canvas.ownerDocument.createElement('canvas');
    this.context = canvas.getContext('2d');
    this.baseContext = this.base.getContext('2d');
    this.onHover = onHover;
    this.onZoom = onZoom;
    this.series = [];
    this.xLabel = 'Time (s)';
    this.mode = 'overlay';
    this.fullDomain = [0, 1];
    this.domain = this.fullDomain;
    this.geometry = null;
    this.hover = null;
    this.drag = null;
    this.frame = 0;
    this.dirty = true;
    this.events = new AbortController();
    this.resizeObserver = new ResizeObserver(() => this.schedule(true));
    this.resizeObserver.observe(canvas);

    const options = { signal: this.events.signal };
    canvas.addEventListener('pointerdown', event => this.beginDrag(event), options);
    canvas.addEventListener('pointermove', event => this.trackPointer(event), options);
    canvas.addEventListener('pointerup', event => this.endDrag(event), options);
    canvas.addEventListener('pointercancel', () => this.clearPointer(), options);
    canvas.addEventListener('pointerleave', () => {
      if (!this.drag) this.clearPointer();
    }, options);
    canvas.addEventListener('dblclick', () => this.resetZoom(), options);
    canvas.addEventListener('keydown', event => this.handleKey(event), options);
    this.schedule(true);
  }

  setData(series, xLabel = 'Time (s)', { preserveZoom = false } = {}) {
    const previousDomain = this.domain;
    const wasZoomed = previousDomain !== this.fullDomain;
    this.series = series.map(normalizeSeries).filter(item => item.x.length > 0);
    this.xLabel = xLabel;

    let minimum = Infinity;
    let maximum = -Infinity;
    for (const { x } of this.series) {
      minimum = Math.min(minimum, x[0]);
      maximum = Math.max(maximum, x[x.length - 1]);
    }

    this.fullDomain = this.series.length ? expandRange(minimum, maximum) : [0, 1];
    this.domain = this.fullDomain;
    if (preserveZoom && wasZoomed) {
      this.changeDomain(...previousDomain);
    } else if (wasZoomed) {
      this.onZoom(null);
    }
    this.clearPointer();
    this.schedule(true);
  }

  setMode(mode) {
    if (mode !== 'stacked' && mode !== 'overlay') return;
    this.mode = mode;
    this.clearPointer();
    this.schedule(true);
  }

  resetZoom() {
    const changed = this.domain !== this.fullDomain;
    this.domain = this.fullDomain;
    if (changed) this.onZoom(null);
    this.clearPointer();
    this.schedule(true);
  }

  destroy() {
    this.events.abort();
    this.resizeObserver.disconnect();
    cancelAnimationFrame(this.frame);
  }

  getExportCanvas() {
    if (this.dirty) {
      this.drawBase();
      this.drawOverlay();
      this.dirty = false;
    }
    return this.base;
  }

  schedule(redraw = false) {
    this.dirty ||= redraw;
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.dirty) this.drawBase();
      this.drawOverlay();
      this.dirty = false;
    });
  }

  buildGeometry(width, height) {
    const visible = this.series.filter(item => item.visible !== false);
    const ranges = visible.map(item => getVisibleRange(item, this.domain));
    const stacked = this.mode === 'stacked';
    const left = width < 440 ? 47 : 66;
    const right = width - (width < 440 ? 13 : 23);
    const top = stacked ? 8 : 13;
    const bottom = height - 46;
    const plotWidth = right - left;
    if (plotWidth < 25 || bottom <= top) return null;

    const [first, last] = this.domain;
    const xSpan = last - first;
    const offset = Math.abs(first) >= 1e6 && Math.abs(first) / xSpan > 1e5 ? this.fullDomain[0] : 0;
    const xStep = tickStep(xSpan, clamp(Math.floor(plotWidth / 85), 2, 11));
    const mapX = value => left + ((value - first) / xSpan) * plotWidth;
    const valueX = pixel => first + ((pixel - left) / plotWidth) * xSpan;
    const mapY = (value, axis) => axis.bottom - ((value - axis.min) / (axis.max - axis.min)) * (axis.bottom - axis.top);
    const lanes = [];

    if (stacked) {
      const laneHeight = (bottom - top) / ranges.length;
      const labelHeight = laneHeight > 52 ? 20 : 0;
      for (const [index, range] of ranges.entries()) {
        const laneTop = top + index * laneHeight;
        const axis = getVerticalAxis([range], laneHeight - labelHeight);
        lanes.push({
          ...axis,
          top: laneTop + labelHeight,
          bottom: laneTop + laneHeight - Math.min(7, laneHeight * 0.12),
          labelY: labelHeight ? laneTop + 9 : null,
          ranges: [range],
        });
      }
    } else {
      lanes.push({ ...getVerticalAxis(ranges, bottom - top), top, bottom, ranges });
    }
    return { left, right, top, bottom, width: plotWidth, offset, xStep, mapX, valueX, mapY, ranges, lanes };
  }

  drawBase() {
    const { canvas, base, baseContext: ctx } = this;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;
    this.geometry = null;
    if (width === 0 || height === 0) return;

    const ratio = Math.min(window.devicePixelRatio || 1, 16384 / width, 16384 / height, Math.sqrt(16_000_000 / (width * height)));
    const pixelWidth = Math.max(1, Math.round(width * ratio));
    const pixelHeight = Math.max(1, Math.round(height * ratio));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight || base.width !== pixelWidth || base.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      base.width = pixelWidth;
      base.height = pixelHeight;
    }
    const theme = readTheme(canvas);
    this.theme = theme;
    this.scale = { x: pixelWidth / width, y: pixelHeight / height };
    ctx.setTransform(this.scale.x, 0, 0, this.scale.y, 0, 0);
    ctx.fillStyle = theme.background;
    ctx.fillRect(0, 0, width, height);

    const geometry = this.buildGeometry(width, height);
    this.geometry = geometry;
    if (!geometry?.ranges.length) return;

    const { left, right, top, bottom, offset, xStep, lanes, mapX, mapY } = geometry;
    const xTicks = ticks(this.domain[0] - offset, this.domain[1] - offset, xStep);
    ctx.font = font;
    ctx.lineWidth = 1;
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = theme.grid;
    ctx.beginPath();
    for (const value of xTicks) {
      const pixel = mapX(value + offset);
      ctx.moveTo(pixel, top);
      ctx.lineTo(pixel, bottom);
    }
    ctx.stroke();

    ctx.fillStyle = theme.text;
    ctx.textAlign = 'center';
    for (const value of xTicks) ctx.fillText(formatNumber(value, xStep), mapX(value + offset), bottom + 15);
    ctx.font = '12px system-ui, sans-serif';
    const xTitle = offset ? `${this.xLabel} · offset ${offset}` : this.xLabel;
    ctx.fillText(xTitle, (left + right) / 2, bottom + 33, right - left);
    ctx.font = font;

    for (const lane of lanes) {
      ctx.strokeStyle = theme.grid;
      ctx.fillStyle = theme.text;
      ctx.textAlign = 'right';
      ctx.beginPath();
      for (const value of ticks(lane.min, lane.max, lane.step)) {
        const pixel = mapY(value, lane);
        ctx.moveTo(left, pixel);
        ctx.lineTo(right, pixel);
        ctx.fillText(formatNumber(value, lane.step), left - 8, pixel, left - 12);
      }
      ctx.stroke();

      ctx.strokeStyle = theme.axis;
      ctx.beginPath();
      ctx.moveTo(left, lane.top);
      ctx.lineTo(left, lane.bottom);
      ctx.lineTo(right, lane.bottom);
      ctx.stroke();

      if (lane.labelY) {
        const { name, unit, color } = lane.ranges[0].series;
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.fillText(clipLabel(ctx, unit ? `${name} (${unit})` : name, right - left), left + 2, lane.labelY);
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(left, lane.top, right - left, lane.bottom - lane.top);
      ctx.clip();
      for (const range of lane.ranges) drawWaveform(ctx, range, geometry, lane);
      ctx.restore();
    }
  }

  drawOverlay() {
    if (!this.geometry || !this.theme) return;
    const ctx = this.context;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.base, 0, 0);
    const { left, right, top, bottom, offset, xStep, valueX, mapX, mapY, lanes } = this.geometry;
    ctx.setTransform(this.scale.x, 0, 0, this.scale.y, 0, 0);

    if (this.drag) {
      const start = Math.min(this.drag.start, this.drag.end);
      const width = Math.abs(this.drag.end - this.drag.start);
      ctx.fillStyle = this.theme.accent;
      ctx.globalAlpha = 0.11;
      ctx.fillRect(start, top, width, bottom - top);
      ctx.globalAlpha = 0.65;
      ctx.strokeStyle = this.theme.accent;
      ctx.lineWidth = 1;
      ctx.strokeRect(start, top, width, bottom - top);
      ctx.globalAlpha = 1;
      return;
    }

    if (!this.hover) return;
    const { pixel, values } = this.hover;
    ctx.strokeStyle = this.theme.text;
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pixel, top);
    ctx.lineTo(pixel, bottom);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const lane of lanes) {
      for (const { series } of lane.ranges) {
        const point = values.get(series);
        if (!point || !Number.isFinite(point.y)) continue;
        const horizontal = mapX(point.x);
        const vertical = mapY(point.y, lane);
        if (horizontal < left || horizontal > right || vertical < lane.top || vertical > lane.bottom) continue;
        ctx.beginPath();
        ctx.arc(horizontal, vertical, 3.25, 0, Math.PI * 2);
        ctx.fillStyle = series.color;
        ctx.fill();
        ctx.strokeStyle = this.theme.background;
        ctx.stroke();
      }
    }

    const label = formatNumber(valueX(pixel) - offset, xStep / 1000);
    ctx.font = font;
    const width = ctx.measureText(label).width + 16;
    const start = clamp(pixel - width / 2, left, Math.max(left, right - width));
    ctx.fillStyle = this.theme.text;
    ctx.fillRect(start, bottom - 20, width, 19);
    ctx.fillStyle = this.theme.background;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(label, start + width / 2, bottom - 10);
  }

  eventPosition(event) {
    const rectangle = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rectangle.left, y: event.clientY - rectangle.top };
  }

  insidePlot({ x, y }) {
    const geometry = this.geometry;
    return geometry?.ranges.length && x >= geometry.left && x <= geometry.right && y >= geometry.top && y <= geometry.bottom;
  }

  beginDrag(event) {
    const position = this.eventPosition(event);
    if (event.button !== 0 || !this.insidePlot(position)) return;
    this.canvas.focus({ preventScroll: true });
    this.canvas.setPointerCapture(event.pointerId);
    this.drag = { pointer: event.pointerId, start: position.x, end: position.x };
    this.schedule();
  }

  trackPointer(event) {
    const position = this.eventPosition(event);
    const geometry = this.geometry;
    if (this.drag && geometry) {
      if (this.drag.pointer !== event.pointerId) return;
      this.drag.end = clamp(position.x, geometry.left, geometry.right);
      this.schedule();
      return;
    }
    if (!this.insidePlot(position)) {
      this.clearPointer();
      return;
    }

    const x = geometry.valueX(position.x);
    const edgeTolerance = (this.domain[1] - this.domain[0]) / geometry.width * 3;
    const values = new Map();
    const readout = [];
    for (const { series } of geometry.ranges) {
      const { name, unit, color } = series;
      const insertion = lowerBound(series.x, x, Boolean(series.digital));
      const right = Math.min(series.x.length - 1, insertion);
      const left = Math.max(0, right - 1);
      const closest = x - series.x[left] <= series.x[right] - x ? left : right;
      const index = series.digital ? Math.max(0, insertion - 1) : closest;
      const measured = x >= series.x[0] - edgeTolerance && x <= series.x[series.x.length - 1] + edgeTolerance;
      const y = measured ? series.y[index] : NaN;
      values.set(series, { x: series.digital ? clamp(x, series.x[0], series.x[series.x.length - 1]) : series.x[index], y });
      readout.push({ name, unit, color, y });
    }
    this.hover = { pixel: position.x, values };
    this.onHover({ x, values: readout });
    this.schedule();
  }

  endDrag(event) {
    if (this.drag?.pointer !== event.pointerId || !this.geometry) return;
    const geometry = this.geometry;
    const end = clamp(this.eventPosition(event).x, geometry.left, geometry.right);
    const start = this.drag.start;
    this.drag = null;
    if (Math.abs(end - start) >= 6) {
      this.clearPointer();
      this.changeDomain(geometry.valueX(Math.min(start, end)), geometry.valueX(Math.max(start, end)));
    } else {
      this.trackPointer(event);
    }
    this.schedule();
  }

  clearPointer() {
    if (this.hover) this.onHover(null);
    this.hover = null;
    this.drag = null;
    this.schedule();
  }

  changeDomain(first, last) {
    const [fullFirst, fullLast] = this.fullDomain;
    const low = clamp(first, fullFirst, fullLast);
    const high = clamp(last, fullFirst, fullLast);
    if (low >= high || (low === fullFirst && high === fullLast)) {
      this.domain = this.fullDomain;
      this.onZoom(null);
    } else {
      this.domain = [low, high];
      this.onZoom([...this.domain]);
    }
    this.schedule(true);
  }

  handleKey(event) {
    if (!this.geometry?.ranges.length) return;
    const [first, last] = this.domain;
    const [fullFirst, fullLast] = this.fullDomain;
    const width = last - first;
    const center = first + width / 2;
    let nextFirst = first;
    let nextLast = last;

    switch (event.key) {
      case '+':
      case '=':
        nextFirst = center - width * 0.35;
        nextLast = center + width * 0.35;
        break;
      case '-':
        nextFirst = center - width * 0.7;
        nextLast = center + width * 0.7;
        break;
      case 'ArrowLeft': {
        const movement = Math.min(width * 0.2, first - fullFirst);
        nextFirst -= movement;
        nextLast -= movement;
        break;
      }
      case 'ArrowRight': {
        const movement = Math.min(width * 0.2, fullLast - last);
        nextFirst += movement;
        nextLast += movement;
        break;
      }
      case 'Home':
        nextFirst = fullFirst;
        nextLast = fullLast;
        break;
      default:
        return;
    }

    event.preventDefault();
    this.clearPointer();
    this.changeDomain(nextFirst, nextLast);
  }
}
