const signature = 'FuP_pHySPCD%';
const labelOffset = 20;
const labelSize = 32;
const titleLineSize = 60;
const valueSize = 4;
const textDecoder = new TextDecoder('windows-1252');

function byteView(data) {
  return data instanceof Uint8Array ? data : new Uint8Array(data);
}

export function isPsseBinary(data) {
  const bytes = byteView(data);
  if (bytes.length < signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature.charCodeAt(i)) return false;
  }
  return true;
}

function readLabel(bytes, start, length) {
  return textDecoder.decode(bytes.subarray(start, start + length)).split('\0', 1)[0].trim();
}

export function parsePsse(data, name) {
  const bytes = byteView(data);
  if (!isPsseBinary(bytes)) return null;
  if (bytes.length < labelOffset + 2 * titleLineSize) {
    throw new Error('The PSS/E channel-file header is incomplete.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const channelCount = view.getFloat32(12, true);
  const layout = view.getFloat32(16, true);
  if (!Number.isInteger(channelCount) || channelCount < 1 || layout !== 2) {
    throw new Error('This PSS/E channel-file layout is unsupported. Export the channels as CSV.');
  }

  const titleOffset = labelOffset + channelCount * labelSize;
  const dataOffset = titleOffset + 2 * titleLineSize;
  if (dataOffset > bytes.length) {
    throw new Error('The PSS/E channel descriptions are incomplete.');
  }

  const rowSize = (channelCount + 2) * valueSize;
  const endMarkerSize = 2 * valueSize;
  const dataSize = bytes.length - dataOffset;
  const hasEndMarker = dataSize >= endMarkerSize && dataSize % rowSize === endMarkerSize
    && view.getFloat32(bytes.length - endMarkerSize, true) === 0
    && view.getFloat32(bytes.length - valueSize, true) === -9999;
  const sampleBytes = hasEndMarker ? dataSize - endMarkerSize : dataSize;
  if (sampleBytes % rowSize !== 0) {
    throw new Error('The PSS/E channel file ends in an incomplete sample.');
  }
  const sampleCount = sampleBytes / rowSize;
  if (sampleCount === 0) throw new Error('This PSS/E channel file contains no samples.');

  const x = new Float32Array(sampleCount);
  const series = Array.from({ length: channelCount }, (_, index) => ({
    name: readLabel(bytes, labelOffset + index * labelSize, labelSize) || `Channel ${index + 1}`,
    x,
    y: new Float32Array(sampleCount),
  }));
  for (let sample = 0; sample < sampleCount; sample += 1) {
    const offset = dataOffset + sample * rowSize;
    const rowChannelCount = view.getFloat32(offset, true);
    const timestamp = view.getFloat32(offset + valueSize, true);
    if (rowChannelCount !== channelCount || !Number.isFinite(timestamp)) {
      throw new Error(`The PSS/E channel file has an invalid sample at row ${sample + 1}.`);
    }
    x[sample] = timestamp;
    for (let channel = 0; channel < channelCount; channel += 1) {
      const value = view.getFloat32(offset + (channel + 2) * valueSize, true);
      series[channel].y[sample] = Number.isFinite(value) ? value : NaN;
    }
  }

  const title = readLabel(bytes, titleOffset, titleLineSize) || name;
  return {
    title,
    format: 'PSS/E binary',
    series,
    xLabel: 'Time (s)',
    warnings: hasEndMarker ? [] : ['This PSS/E recording has no end marker.'],
  };
}
