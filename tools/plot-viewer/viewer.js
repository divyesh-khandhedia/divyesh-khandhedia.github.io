import { WaveformChart } from './chart.js';

const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(node => [node.id, node]));
const colors = ['#2759cf', '#c33c54', '#087c72', '#ac5a0f', '#7354ba', '#1681a8', '#6b4e33', '#496519', '#9e397b', '#4b657f'];
const number = new Intl.NumberFormat('en', { maximumSignificantDigits: 7 });
const count = new Intl.NumberFormat('en');
let recording;
let mode = 'overlay';
let worker;
let loadId = 0;
const chart = new WaveformChart(ui.chart, { onHover: showReading, onZoom: domain => { ui.reset.disabled = !domain; } });

function showStatus(message = '', error = false) {
  ui.status.textContent = message;
  ui.status.classList.toggle('error', error);
  ui.status.hidden = !message;
}

function setBusy(busy) {
  ui['drop-zone'].setAttribute('aria-busy', String(busy));
  ui.browse.disabled = busy;
}

function loadFiles(files) {
  if (!files.length) return;
  worker?.terminate();
  const request = ++loadId;
  setBusy(true);
  showStatus(`Opening ${files.length === 1 ? files[0].name : `${files.length} files`}…`);
  try {
    worker = new Worker(new URL('./reader.js', import.meta.url), { type: 'module' });
    worker.addEventListener('message', ({ data }) => {
      if (request !== loadId) return;
      finishLoad();
      if (data.error) showStatus(data.error, true);
      else showRecording(data.recording);
    }, { once: true });
    worker.addEventListener('error', () => {
      if (request !== loadId) return;
      finishLoad();
      showStatus('The file reader could not finish. Refresh the page or try a smaller recording.', true);
    }, { once: true });
    worker.postMessage(files);
  } catch {
    finishLoad();
    showStatus('The file reader could not start. Open this page in a current browser.', true);
  }
}

function finishLoad() {
  worker?.terminate();
  worker = undefined;
  setBusy(false);
}

function makeExample() {
  const x = Float64Array.from({ length: 1201 }, (_, i) => i / 2400);
  const series = [];
  const phases = ['A', 'B', 'C'];
  for (const [i, phase] of phases.entries()) {
    series.push({
      name: `Voltage ${phase}`, unit: 'kV', x,
      y: x.map(t => {
        const during = t >= 0.16 && t < 0.252;
        const amplitude = during && i === 0 ? 21 : during ? 91 : 106;
        return amplitude * Math.sin(2 * Math.PI * 60 * t - i * 2 * Math.PI / 3);
      }),
    });
  }
  for (const [i, phase] of phases.entries()) {
    series.push({
      name: `Current ${phase}`, unit: 'kA', x,
      y: x.map(t => {
        const transient = i === 0 && t >= 0.16 && t < 0.252;
        const amplitude = transient ? 5.8 : t < 0.252 ? 0.64 : 0.17;
        return amplitude * Math.sin(2 * Math.PI * 60 * t - i * 2 * Math.PI / 3 - 0.4);
      }),
    });
  }
  series.push({ name: 'Breaker open', unit: 'state', digital: true, x, y: x.map(t => Number(t >= 0.252)) });
  return { title: 'Three-phase fault recording', format: 'Example', series, xLabel: 'Time (s)' };
}

function showRecording(data) {
  if (!data?.series?.length) {
    showStatus('This recording has no numerical channels to plot.', true);
    return;
  }
  const initiallyVisible = data.format === 'Example' ? 3 : 6;
  recording = {
    ...data,
    series: data.series.map((series, index) => ({
      ...series,
      color: colors[index % colors.length],
      visible: index < initiallyVisible,
    })),
  };
  const samples = recording.series.reduce((maximum, series) => Math.max(maximum, series.x.length), 0);
  const channelCount = recording.series.length;
  ui['recording-title'].textContent = recording.title;
  ui['recording-meta'].textContent = `${recording.format} · ${count.format(channelCount)} ${channelCount === 1 ? 'channel' : 'channels'} · ${count.format(samples)} ${samples === 1 ? 'sample' : 'samples'}`;
  ui['channel-search'].value = '';
  ui['channel-search'].disabled = false;
  ui.overlay.disabled = false;
  ui.stacked.disabled = false;
  renderChannels();
  updatePlot(false);
  showStatus((data.warnings ?? []).join(' '));
}

function renderChannels() {
  const filter = ui['channel-search'].value.trim().toLowerCase();
  const rows = document.createDocumentFragment();
  for (const [index, series] of recording.series.entries()) {
    if (filter && !`${series.name} ${series.unit ?? ''}`.toLowerCase().includes(filter)) continue;
    const row = document.createElement('li');
    const label = document.createElement('label');
    label.className = 'channel-item';
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.checked = series.visible;
    toggle.dataset.channel = index;
    const swatch = document.createElement('span');
    swatch.className = 'channel-swatch';
    swatch.style.setProperty('--channel-color', series.color);
    swatch.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.className = 'channel-name';
    name.textContent = series.name;
    const unit = document.createElement('span');
    unit.className = 'channel-unit';
    unit.textContent = series.unit ?? '';
    label.append(toggle, swatch, name, unit);
    row.append(label);
    rows.append(row);
  }
  ui['channel-empty'].hidden = Boolean(rows.childElementCount);
  ui['channel-list'].replaceChildren(rows);
}

function updatePlot(preserveZoom = true) {
  const visible = recording.series.filter(series => series.visible).length;
  ui['selected-count'].textContent = `${count.format(visible)} / ${count.format(recording.series.length)}`;
  ui['select-all'].disabled = visible === recording.series.length;
  ui['select-none'].disabled = !visible;
  ui['export-png'].disabled = !visible;
  ui['export-csv'].disabled = !visible;
  ui['chart-empty'].hidden = Boolean(visible);
  if (mode === 'stacked' && visible) {
    ui['chart-frame'].style.setProperty('--plot-height', `${Math.max(370, visible * 95 + 48)}px`);
  } else {
    ui['chart-frame'].style.removeProperty('--plot-height');
  }
  chart.setData(recording.series, recording.xLabel, { preserveZoom });
}

function setMode(nextMode) {
  mode = nextMode;
  ui.overlay.setAttribute('aria-pressed', String(mode === 'overlay'));
  ui.stacked.setAttribute('aria-pressed', String(mode === 'stacked'));
  chart.setMode(mode);
  updatePlot();
}

function showReading(info) {
  ui.readout.hidden = !info;
  if (!info || !recording) return;
  const readings = info.values.slice(0, 6).map(item => {
    const value = Number.isFinite(item.y) ? number.format(item.y) : '—';
    return `${item.name} ${value}${item.unit && Number.isFinite(item.y) ? ` ${item.unit}` : ''}`;
  });
  if (info.values.length > 6) readings.push(`+${info.values.length - 6} more`);
  ui.readout.textContent = [`${recording.xLabel} ${number.format(info.x)}`, ...readings].join(' · ');
}

function setAllChannels(visible) {
  for (const series of recording.series) series.visible = visible;
  for (const toggle of ui['channel-list'].querySelectorAll('input')) toggle.checked = visible;
  updatePlot();
}

function safeHeader(value) {
  const text = String(value);
  const protectedText = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${protectedText.replaceAll('"', '""')}"`;
}

function download(blob, extension, title = recording.title) {
  const filename = title.replace(/\.(?:csv|tsv|txt|dat|cfg|cff|outx?|log)$/i, '')
    .replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[.-]+|[.-]+$/g, '').slice(0, 100) || 'waveforms';
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.${extension}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv() {
  const visible = recording.series.filter(series => series.visible);
  const labels = visible.map(series => series.unit ? `${series.name} (${series.unit})` : series.name);
  const parts = [[recording.xLabel, ...labels].map(safeHeader).join(',') + '\r\n'];
  const positions = visible.map(() => 0);
  let rows = [];
  while (true) {
    let nextX = Infinity;
    for (const [i, series] of visible.entries()) {
      if (positions[i] < series.x.length) nextX = Math.min(nextX, series.x[positions[i]]);
    }
    if (!Number.isFinite(nextX)) break;
    const row = [nextX];
    for (const [i, series] of visible.entries()) {
      const position = positions[i];
      const hasSample = series.x[position] === nextX;
      const value = series.y[position];
      row.push(hasSample && Number.isFinite(value) ? value : '');
      if (hasSample) positions[i] += 1;
    }
    rows.push(row.join(',') + '\r\n');
    if (rows.length === 1000) {
      parts.push(rows.join(''));
      rows = [];
    }
  }
  parts.push(rows.join(''));
  download(new Blob(parts, { type: 'text/csv;charset=utf-8' }), 'csv');
}

function exportPng() {
  const plot = chart.getExportCanvas();
  const image = document.createElement('canvas');
  const scale = Math.max(0.5, plot.width / ui.chart.clientWidth);
  const context = image.getContext('2d');
  const title = recording.title;
  const labels = recording.series.filter(series => series.visible).map(series => ({
    text: series.unit ? `${series.name} (${series.unit})` : series.name,
    color: series.color,
  }));
  const margin = 14 * scale;
  const lineHeight = 18 * scale;
  const font = `${12 * scale}px system-ui, sans-serif`;
  const plotWidth = plot.width;
  context.font = font;
  let x = margin;
  let y = 47 * scale;
  for (const label of labels) {
    const width = Math.min(context.measureText(label.text).width + 26 * scale, plotWidth - margin * 2);
    if (x > margin && x + width > plotWidth - margin) {
      x = margin;
      y += lineHeight;
    }
    Object.assign(label, { x, y, width });
    x += width;
  }
  const headerHeight = Math.ceil(y + 12 * scale);
  if (plot.height + headerHeight > 16000) {
    showStatus('The image is too tall to export. Show fewer channels or switch to overlay.', true);
    return;
  }
  image.width = plotWidth;
  image.height = headerHeight + plot.height;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, image.width, image.height);
  context.font = `600 ${16 * scale}px system-ui, sans-serif`;
  context.fillStyle = '#17243a';
  context.fillText(title, margin, 25 * scale, image.width - margin * 2);
  context.font = font;
  for (const label of labels) {
    context.fillStyle = label.color;
    context.fillRect(label.x, label.y - 8 * scale, 9 * scale, 3 * scale);
    context.fillStyle = '#263850';
    context.fillText(label.text, label.x + 13 * scale, label.y, Math.max(1, label.width - 16 * scale));
  }
  context.drawImage(plot, 0, headerHeight);
  image.toBlob(blob => {
    if (blob) download(blob, 'png', title);
    else showStatus('The image could not be exported.', true);
  });
}

ui.browse.addEventListener('click', () => ui.files.click());
ui.files.addEventListener('change', () => {
  loadFiles([...ui.files.files]);
  ui.files.value = '';
});
ui.demo.addEventListener('click', () => {
  loadId += 1;
  finishLoad();
  showRecording(makeExample());
});
document.addEventListener('dragover', event => {
  if (event.dataTransfer.types.includes('Files')) event.preventDefault();
});
document.addEventListener('drop', event => {
  if (event.dataTransfer.types.includes('Files')) event.preventDefault();
});
const dropZone = ui['drop-zone'];
dropZone.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.dataTransfer.dropEffect = 'copy';
  dropZone.classList.add('is-dragging');
});
dropZone.addEventListener('dragleave', event => {
  if (!dropZone.contains(event.relatedTarget)) dropZone.classList.remove('is-dragging');
});
dropZone.addEventListener('drop', event => {
  dropZone.classList.remove('is-dragging');
  loadFiles([...event.dataTransfer.files]);
});
ui['channel-search'].addEventListener('input', renderChannels);
ui['channel-list'].addEventListener('change', event => {
  const toggle = event.target;
  if (toggle.dataset.channel === undefined) return;
  recording.series[Number(toggle.dataset.channel)].visible = toggle.checked;
  updatePlot();
});
ui['select-all'].addEventListener('click', () => setAllChannels(true));
ui['select-none'].addEventListener('click', () => setAllChannels(false));
ui.overlay.addEventListener('click', () => setMode('overlay'));
ui.stacked.addEventListener('click', () => setMode('stacked'));
ui.reset.addEventListener('click', () => chart.resetZoom());
ui['export-csv'].addEventListener('click', exportCsv);
ui['export-png'].addEventListener('click', exportPng);

showRecording(makeExample());
