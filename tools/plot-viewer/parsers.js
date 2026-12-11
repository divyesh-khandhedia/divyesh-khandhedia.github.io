import { parsePsse } from './psse.js';

const delimiters = new Map([
  [',', 'CSV'],
  ['\t', 'TSV'],
  [';', 'Semicolon-delimited text'],
  ['|', 'Pipe-delimited text'],
  [' ', 'Whitespace-delimited text'],
]);

const waveformExports = new Map([
  ['.psout', 'Convert the PSCAD .PSOUT file to legacy .INF/.OUT using the PSCAD PSOUT Reader.'],
  ['.chf', 'Export the PSLF channel data as CSV or delimited text.'],
  ['.chn', 'Export the simulator channel data as CSV or delimited text.'],
  ['.oti', 'Export the ETAP results as CSV or delimited text.'],
  ['.otd', 'Export the ETAP results as CSV or delimited text.'],
  ['.etap', 'Export the ETAP results as CSV or delimited text.'],
]);

const projectExtensions = new Set([
  '.raw', '.rawx', '.dyr', '.sav', '.snp', '.sld', '.epc', '.dyd', '.pwb', '.pscx', '.pslx', '.psc',
]);

const extension = (name) => name.match(/\.[^.]+$/)?.[0].toLowerCase() ?? '';
const stem = (name) => name.replace(/\.[^.]+$/, '');
const basename = (name) => stem(name).toLowerCase();

export async function parseFiles(files) {
  const selected = Array.from(files);
  if (!selected.length) throw new Error('Choose a waveform or data file to plot.');

  const configs = selected.filter((file) => extension(file.name) === '.cfg');
  const combined = selected.filter((file) => extension(file.name) === '.cff');
  if (combined.length || configs.length) {
    const data = selected.filter((file) => extension(file.name) === '.dat');
    if (combined.length === 1 && selected.length === 1) return orderRecording(await parseComtrade(combined));
    if (configs.length !== 1 || data.length !== 1 || combined.length) {
      throw new Error('Choose one COMTRADE .CFF file or one matching .CFG and .DAT pair.');
    }
    if (basename(configs[0].name) !== basename(data[0].name)) {
      throw new Error('The COMTRADE .CFG and .DAT files must have the same name before their extensions.');
    }
    const companions = selected.filter((file) => file !== configs[0] && file !== data[0]);
    if (companions.some((file) => !['.hdr', '.inf'].includes(extension(file.name)) || basename(file.name) !== basename(configs[0].name))) {
      throw new Error('Choose files from a single COMTRADE recording.');
    }
    return orderRecording(await parseComtrade([...configs, ...data]));
  }

  const info = selected.filter((file) => extension(file.name) === '.inf');
  const outputs = selected.filter((file) => extension(file.name) === '.out');
  if (info.length || outputs.length > 1) {
    if (info.length > 1 || selected.length !== info.length + outputs.length) {
      throw new Error('Choose the .OUT files and optional .INF from one PSCAD run.');
    }
    return orderRecording(await parsePscad(outputs, info[0]));
  }

  if (selected.length !== 1) throw new Error('Choose one text data file or all companion files for one recording.');
  const [file] = selected;
  const ext = extension(file.name);
  if (projectExtensions.has(ext)) {
    throw new Error('This file type contains a project or model. Export your waveform or channel results as CSV or delimited text.');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ext === '.out' || ext === '.outx') {
    const native = parsePsse(bytes, file.name);
    if (native) return orderRecording(native);
  }
  const contents = await readTextExport(file, bytes);
  if (ext === '.out' && (pscadPart(file.name) || /\b(?:PSCAD|EMTDC)\b/i.test(contents.slice(0, 1000)))) {
    return orderRecording(await parsePscad(outputs, undefined, contents));
  }
  const recording = parseTable(contents, file.name);
  return orderRecording(recording);
}

async function readTextExport(file, bytes) {
  const data = bytes ?? new Uint8Array(await file.arrayBuffer());
  const ext = extension(file.name);
  const bom = (data[0] << 8) | data[1];
  let contents;
  if (bom === 0xfffe || bom === 0xfeff) {
    contents = new TextDecoder(bom === 0xfffe ? 'utf-16le' : 'utf-16be').decode(data);
  } else {
    const sample = data.subarray(0, 512);
    let evenNulls = 0;
    let oddNulls = 0;
    let controls = 0;
    for (let index = 0; index < sample.length; index++) {
      const byte = sample[index];
      if (byte === 0 && index % 2 === 0) evenNulls++;
      if (byte === 0 && index % 2 === 1) oddNulls++;
      if (byte < 32 && ![9, 10, 12, 13].includes(byte)) controls++;
    }
    const littleEndian = oddNulls > sample.length * 0.3 && evenNulls === 0;
    const bigEndian = evenNulls > sample.length * 0.3 && oddNulls === 0;
    if (littleEndian || bigEndian) {
      contents = new TextDecoder(littleEndian ? 'utf-16le' : 'utf-16be').decode(data);
    } else {
      if (evenNulls || oddNulls || controls > sample.length * 0.02) {
        throw new Error(waveformExports.get(ext) ?? (
          ext === '.dat' ? 'This .DAT file is binary. Include the matching .CFG if it is a COMTRADE recording.'
            : 'This binary or encoded format is unsupported. Export the waveform data as CSV or delimited text.'
        ));
      }
      contents = new TextDecoder().decode(data);
      if (contents.slice(0, 4096).includes('\ufffd')) contents = new TextDecoder('windows-1252').decode(data);
    }
  }
  return contents.replace(/^\uFEFF/, '');
}

function pscadPart(name) {
  const match = stem(name).match(/^(.*)_(\d{2,})$/);
  return match && { stem: match[1], number: Number(match[2]) };
}

async function parsePscad(outputs, info, preloaded) {
  if (!outputs.length) throw new Error('Add the matching PSCAD .OUT data files with the .INF file.');
  const firstPart = pscadPart(outputs[0].name);
  const title = info ? stem(info.name) : firstPart?.stem ?? stem(outputs[0].name);
  const group = title.toLowerCase();
  const parts = new Map();
  for (const file of outputs) {
    const part = pscadPart(file.name);
    const number = basename(file.name) === group ? 1 : part?.stem.toLowerCase() === group ? part.number : 0;
    if (number < 1 || !Number.isSafeInteger(number) || parts.has(number)) {
      throw new Error('Use one PSCAD run. The .INF and all .OUT files need the same base name.');
    }
    parts.set(number, file);
  }

  const channelNames = new Map();
  if (info) {
    const metadata = await readTextExport(info);
    for (const record of metadata.split(/\r\n|\n|\r/)) {
      const number = record.match(/^\s*PGB\(\s*(\d+)\s*\)/i);
      if (!number) continue;
      const name = record.match(/\bDesc\s*=\s*"((?:[^"]|"")*)"/i)?.[1]?.replace(/""/g, '"');
      const unit = record.match(/\bUnits\s*=\s*"([^"]*)"/i)?.[1]?.trim();
      channelNames.set(Number(number[1]), { name: name?.trim(), unit });
    }
    if (!channelNames.size) throw new Error('The .INF file has no recognizable PSCAD PGB channel definitions.');
  }

  const series = [];
  const included = new Set();
  const warnings = [];
  for (const [number, file] of [...parts].sort(([left], [right]) => left - right)) {
    const text = preloaded ?? await readTextExport(file);
    const data = parseTable(text, file.name, { pscad: true });
    warnings.push(...(data.warnings ?? []));
    data.series.forEach((channel) => {
      const index = (number - 1) * 10 + channel.column;
      const metadata = channelNames.get(index);
      included.add(index);
      series.push({ name: metadata?.name || `Channel ${index}`, unit: metadata?.unit, x: channel.x, y: channel.y });
    });
  }
  if (!info) warnings.push('Add the matching .INF file to show PSCAD channel names and units.');
  const absent = [...channelNames.keys()].filter((index) => !included.has(index)).length;
  if (absent) warnings.push(`${absent} PSCAD channel${absent === 1 ? ' is' : 's are'} missing from the selected .OUT files.`);
  return { title, format: 'PSCAD INF/OUT', series, xLabel: 'Time (s)', warnings };
}

function splitFields(line, delimiter) {
  if (delimiter === ' ') {
    const cells = line.trim().match(/"(?:[^"]|"")*"|'(?:[^']|'')*'|\S+/g) ?? [];
    return cells.map((cell) => cell.replace(/^(?:"(.*)"|'(.*)')$/, (_, double, single) => double?.replace(/""/g, '"') ?? single.replace(/''/g, "'")));
  }
  if (!line.includes('"')) return line.split(delimiter).map((cell) => cell.trim());

  const fields = [];
  let field = '';
  let quoted = false;
  for (let offset = 0; offset < line.length; offset++) {
    const character = line[offset];
    if (character === '"' && (quoted || !field.trim())) {
      if (quoted && line[offset + 1] === '"') {
        field += '"';
        offset++;
      } else {
        quoted = !quoted;
      }
    } else if (character === delimiter && !quoted) {
      fields.push(field.trim());
      field = '';
    } else {
      field += character;
    }
  }
  fields.push(field.trim());
  return fields;
}

const missingValue = /^(?:|n\/?a|nan|#n\/a|null|none|-+|\*+|[+-]?(?:inf(?:inity)?|1\.#(?:ind|qnan|snan)))$/i;
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eEdD][+-]?\d+)?$/;

function numberCell(cell, delimiter) {
  if (!cell) return NaN;
  let value = cell;
  if (delimiter !== ',' && /^[+-]?(?:\d+,\d*|,\d+)(?:[eEdD][+-]?\d+)?$/.test(value)) {
    value = value.replace(',', '.');
  } else if (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(value)) {
    value = value.replaceAll(',', '');
  }
  if (!decimal.test(value)) return NaN;
  const number = Number(value.replace(/[dD]/, 'e'));
  return Number.isFinite(number) ? number : NaN;
}

function timestampCell(cell) {
  const clock = cell?.match(/^(\d{1,2}):(\d{2}):(\d{2})([.,]\d+)?$/);
  if (clock && +clock[1] < 24 && +clock[2] < 60 && +clock[3] < 60) {
    return +clock[1] * 3600 + +clock[2] * 60 + +clock[3] + +(clock[4]?.replace(',', '.') ?? 0);
  }
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(cell ?? '')) return NaN;
  const iso = cell.replace(' ', 'T').replace(',', '.');
  return Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : `${iso}Z`) / 1000;
}

function lineContent(line) {
  return line.trim().replace(/^(?:#|\/\/|%|!)\s*/, '');
}

function inferTable(lines, choices) {
  let best;
  const samples = [];
  for (let index = 0; index < lines.length && samples.length < 256; index++) {
    const line = lineContent(lines[index]);
    if (line) samples.push({ index, line });
  }
  for (const delimiter of choices) {
    const groups = new Map();
    for (const { index, line } of samples) {
      if (line !== lines[index].trim()) continue;
      const cells = splitFields(line, delimiter);
      const numeric = cells.map((cell) => Number.isFinite(numberCell(cell, delimiter)));
      const count = numeric.filter(Boolean).length;
      const dates = cells.map((cell, column) => !numeric[column] && Number.isFinite(timestampCell(cell)));
      const dateCount = dates.filter(Boolean).length;
      if (!count || count + dateCount < Math.min(2, cells.length)) continue;
      const width = cells.length;
      const quality = (count + dateCount + cells.filter((cell) => missingValue.test(cell)).length) / width;
      if (quality < 0.5) continue;
      let group = groups.get(width);
      if (!group) {
        group = { delimiter, width, first: index, count: 0, quality: 0, numeric: numeric.slice(), dates: dates.slice() };
        groups.set(width, group);
      }
      group.count++;
      group.quality += quality ** 3;
      numeric.forEach((value, column) => { group.numeric[column] ||= value; });
      dates.forEach((value, column) => { group.dates[column] ||= value; });
    }
    for (const candidate of groups.values()) {
      const score = candidate.quality * (candidate.width === 1 ? 0.7 : 4) * (delimiter === ' ' ? 0.99 : 1) + Math.min(candidate.width, 24) * 0.06;
      if (!best || score > best.score) best = { ...candidate, score };
    }
  }
  return best;
}

function readHeaders(lines, table) {
  for (let index = table.first - 1, checked = 0; index >= 0 && checked < 5; index--) {
    const line = lineContent(lines[index]);
    if (!line) continue;
    checked++;
    const cells = splitFields(line, table.delimiter);
    const hasData = cells.some((cell) => Number.isFinite(numberCell(cell, table.delimiter)) || Number.isFinite(timestampCell(cell)));
    if (cells.length === table.width && (cells.some(timeHeader) || (!hasData && cells.some((cell) => !missingValue.test(cell))))) {
      return { cells, start: index + 1 };
    }
  }
  return { cells: [], start: table.first };
}

function channelHeader(header) {
  const match = header?.match(/^(.*?)\s*(?:\[([^\]]+)\]|\(([^\)]+)\))\s*$/);
  const unit = match?.[2] ?? match?.[3];
  if (match?.[1] && unit && /^(?:[%°µμΩ]|[a-z])[a-z0-9%°µμΩ/ .^*²³-]{0,20}$/i.test(unit) && !/\s{2}/.test(unit)) {
    return { name: match[1].trim(), unit: unit.trim() };
  }
  return { name: header };
}

function timeHeader(header) {
  if (!header) return undefined;
  const { name, unit } = channelHeader(header);
  const normalized = name.trim().replace(/[_-]+/g, ' ').toLowerCase();
  const match = normalized.match(/^(?:(?:elapsed|simulation|relative|absolute|recorded)\s+)?(?:time(?:stamp)?|date\s*[/ ]\s*time|t)(?:\s+(.+))?$/);
  if (!match && !/^(?:sec(?:onds?)?|msec|ms)$/.test(normalized)) return undefined;
  const timeUnit = (unit ?? match?.[1] ?? (/^m(?:s|sec)$/.test(normalized) ? 'ms' : 's')).toLowerCase();
  const units = new Map([
    [/^(?:s|sec|secs|seconds?)$/, 1],
    [/^(?:ms|msec|msecs|milliseconds?)$/, 1e-3],
    [/^(?:us|µs|μs|usec|µsec|μsec|microseconds?)$/, 1e-6],
    [/^(?:ns|nsec|nanoseconds?)$/, 1e-9],
    [/^(?:min|mins|minutes?)$/, 60],
    [/^(?:h|hr|hrs|hours?)$/, 3600],
  ]);
  for (const [pattern, scale] of units) {
    if (pattern.test(timeUnit)) return { label: 'Time (s)', scale };
  }
  return { label: header, scale: 1 };
}

function exportFormat(contents, title, delimiter) {
  const preamble = contents.slice(0, 4096);
  const textFormat = delimiter === ' ' && extension(title) === '.csv' ? 'CSV' : delimiters.get(delimiter);
  if (/\b(?:PSS[ ./®]*E|PSSE)\b/i.test(preamble)) return `PSS®E text / ${textFormat}`;
  if (/\bPSLF\b/i.test(preamble)) return `PSLF text / ${textFormat}`;
  if (/\bETAP\b/i.test(preamble)) return `ETAP text / ${textFormat}`;
  if (/\b(?:PSCAD|EMTDC)\b/i.test(preamble)) return `PSCAD text / ${textFormat}`;
  return textFormat;
}

function parseTable(contents, title, { pscad = false } = {}) {
  const lines = contents.split(/\r\n|\n|\r/);
  const table = inferTable(lines, pscad ? [' '] : delimiters.keys());
  if (!table || (pscad && table.width < 2)) {
    const ext = extension(title);
    throw new Error(waveformExports.get(ext) ?? (
      ext === '.dat' ? 'No numeric table was found. Include the matching .CFG if this is a COMTRADE recording.'
        : 'No numeric data table was found. Use CSV, TSV, or delimited text with a column of numbers to plot.'
    ));
  }

  const { delimiter, width } = table;
  const { cells: rawHeaders, start } = pscad ? { cells: [], start: table.first } : readHeaders(lines, table);
  const timeHeaders = rawHeaders.map(timeHeader);
  const namedTime = timeHeaders.findIndex((header, column) => header && (table.numeric[column] || table.dates[column]));
  const hasAxis = width > 1;
  let axisColumn = -1;
  if (hasAxis) {
    axisColumn = pscad ? 0 : namedTime;
    if (axisColumn < 0) axisColumn = table.dates.findIndex(Boolean);
    if (axisColumn < 0) axisColumn = table.numeric.findIndex(Boolean);
  }
  const datesOnAxis = axisColumn >= 0 && table.dates[axisColumn] && !table.numeric[axisColumn];
  const time = pscad || datesOnAxis ? { label: 'Time (s)', scale: 1 } : timeHeaders[axisColumn];
  const xLabel = time?.label ?? (hasAxis ? rawHeaders[axisColumn] || 'X' : 'Sample');
  const x = [];
  const channels = Array.from({ length: width }, (_, column) => {
    if (column === axisColumn) return undefined;
    const { name, unit } = channelHeader(rawHeaders[column]);
    return { name: name || `Channel ${column + (axisColumn < 0 || column < axisColumn ? 1 : 0)}`, unit, x, y: [], column, count: 0 };
  }).filter(Boolean);

  let firstTimestamp;
  let previousClock;
  let midnightWrap = 0;
  for (let index = start; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line || lineContent(line) !== line) continue;
    const cells = splitFields(line, delimiter);
    if (cells.length > width && cells.slice(width).some(Boolean)) continue;
    let xValue = x.length + 1;
    if (hasAxis) {
      const cell = cells[axisColumn];
      xValue = datesOnAxis ? timestampCell(cell) : numberCell(cell, delimiter);
      if (!Number.isFinite(xValue)) continue;
    }
    const values = channels.map(({ column }) => numberCell(cells[column], delimiter));
    if (!values.some(Number.isFinite) && channels.some(({ column }) => !missingValue.test(cells[column] ?? ''))) continue;
    if (datesOnAxis) {
      if (xValue < 86400 && previousClock !== undefined && previousClock - xValue > 43200) midnightWrap += 86400;
      previousClock = xValue;
      xValue += midnightWrap;
      firstTimestamp ??= xValue;
      xValue -= firstTimestamp;
    }
    x.push(xValue * (time?.scale ?? 1));
    channels.forEach((channel, offset) => {
      const value = values[offset];
      channel.y.push(value);
      if (Number.isFinite(value)) channel.count++;
    });
  }

  const series = channels.filter(({ count }) => count).map(({ count, column, ...channel }) => pscad ? { ...channel, column } : channel);
  if (!series.length) throw new Error('The file has no numeric channels that can be plotted.');
  const warnings = datesOnAxis ? ['Timestamp values are shown as seconds since the first recorded sample.'] : [];
  return { title, format: exportFormat(contents, title, delimiter), series, xLabel, warnings };
}

function orderRecording(recording) {
  const byAxis = new Map();
  const seen = new Set();
  for (const { x } of recording.series) {
    if (seen.has(x)) continue;
    seen.add(x);
    if (x.some((value, index) => index > 0 && value < x[index - 1])) {
      byAxis.set(x, Array.from(x.keys()).sort((left, right) => x[left] - x[right]));
    }
  }
  if (!byAxis.size) return recording;
  const axes = new Map([...byAxis].map(([x, order]) => [x, order.map((index) => x[index])]));
  const series = recording.series.map((channel) => {
    const order = byAxis.get(channel.x);
    return order ? { ...channel, x: axes.get(channel.x), y: order.map((index) => channel.y[index]) } : channel;
  });
  return { ...recording, series, warnings: [...(recording.warnings ?? []), 'Samples were sorted by their horizontal-axis values.'] };
}

async function parseComtrade(files) {
  const inputs = Array.from(files);
  const combinedFiles = inputs.filter((file) => /\.cff$/i.test(file.name));
  if (combinedFiles.length > 1) {
    throw new Error("Open one COMTRADE CFF recording at a time.");
  }

  const combined = combinedFiles[0];
  let configuration;
  let dataSource;
  let recordingName;
  const warnings = [];

  if (combined) {
    const sections = comtradeCombinedSections(await combined.arrayBuffer());
    configuration = comtradeConfiguration(sections.configuration);
    if (sections.encoding && sections.encoding !== configuration.encoding) {
      throw new Error("The COMTRADE CFF configuration and data headers specify different encodings.");
    }
    dataSource = sections.data;
    recordingName = combined.name;
  } else {
    const cfgFiles = inputs.filter((file) => /\.cfg$/i.test(file.name));
    const datFiles = inputs.filter((file) => /\.dat$/i.test(file.name));
    if (cfgFiles.length !== 1) {
      throw new Error("Select one COMTRADE CFG file with its corresponding DAT file.");
    }

    const cfg = cfgFiles[0];
    const prefix = cfg.name.slice(0, -4).toLowerCase();
    const matchingFiles = datFiles.filter((file) => file.name.slice(0, -4).toLowerCase() === prefix);
    const dat = matchingFiles.length === 1 ? matchingFiles[0] : datFiles.length === 1 ? datFiles[0] : null;
    if (!dat) {
      throw new Error(`Add the COMTRADE DAT file that goes with ${cfg.name}.`);
    }
    if (matchingFiles.length === 0) {
      warnings.push(`The selected COMTRADE files have different base names (${cfg.name} and ${dat.name}).`);
    }

    configuration = comtradeConfiguration(comtradeText(new Uint8Array(await cfg.arrayBuffer())));
    dataSource = configuration.encoding === "ASCII" ? await dat.text() : new Uint8Array(await dat.arrayBuffer());
    recordingName = cfg.name;
  }

  return comtradeRecording(configuration, dataSource, recordingName, warnings);
}

function comtradeCombinedSections(buffer) {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder();
  const header = /^---\s*file type:\s*(CFG|HDR|INF|DAT)(?:\s+(ASCII|BINARY32|BINARY|FLOAT32))?(?:\s*:\s*(\d+))?\s*---$/i;
  let configurationStart;
  let configurationEnd;

  for (let offset = 0; offset < bytes.length;) {
    let end = offset;
    while (end < bytes.length && bytes[end] !== 10 && bytes[end] !== 13) end += 1;
    const line = decoder.decode(bytes.subarray(offset, end)).trim();
    let next = end;
    if (bytes[next] === 13) next += 1;
    if (bytes[next] === 10) next += 1;
    const match = header.exec(line);
    if (match) {
      const [, sectionName, formatName, byteCount] = match;
      const section = sectionName.toUpperCase();
      if (configurationStart !== undefined && configurationEnd === undefined) configurationEnd = offset;
      if (section === "CFG") {
        configurationStart = next;
        configurationEnd = undefined;
      }
      if (section === "DAT" && configurationStart !== undefined) {
        const length = byteCount === undefined ? bytes.length - next : Number(byteCount);
        if (!Number.isSafeInteger(length) || length > bytes.length - next) {
          throw new Error("The binary COMTRADE CFF data is shorter than the declared byte count.");
        }
        return {
          configuration: comtradeText(bytes.subarray(configurationStart, configurationEnd)),
          encoding: formatName?.toUpperCase(),
          data: bytes.subarray(next, next + length),
        };
      }
    }
    offset = next;
  }

  throw new Error("The COMTRADE CFF file must contain both CFG and DAT sections.");
}

function comtradeText(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function comtradeConfiguration(source) {
  const lines = source.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  const fields = (line) => line?.split(",").map((cell) => cell.trim()) ?? [];
  const [station, device, revision = "1991"] = fields(lines[0]);
  const [totalValue, analogValue = "", digitalValue = ""] = fields(lines[1]);
  const analogMatch = /^(\d+)\s*A$/i.exec(analogValue);
  const digitalMatch = /^(\d+)\s*D$/i.exec(digitalValue);
  const analogCount = Number(analogMatch?.[1]);
  const digitalCount = Number(digitalMatch?.[1]);
  const total = Number(totalValue);
  if (!Number.isSafeInteger(total) || total <= 0 || total !== analogCount + digitalCount || total > lines.length - 2) {
    throw new Error("The COMTRADE CFG has an invalid channel count.");
  }

  const channels = [];
  for (let index = 0; index < total; index += 1) {
    const channel = fields(lines[index + 2]);
    const analog = index < analogCount;
    if (!/^\d+$/.test(channel[0] ?? "") || channel.length < (analog ? 7 : 2)) {
      throw new Error(`The COMTRADE CFG channel definition on line ${index + 3} is incomplete.`);
    }
    const name = channel[1] || `${analog ? "Analog" : "Digital"} ${channel[0]}`;
    if (analog) {
      const gain = Number(channel[5]);
      const offset = Number(channel[6]);
      if (!channel[5] || !Number.isFinite(gain) || !Number.isFinite(offset)) {
        throw new Error(`The COMTRADE CFG scaling for ${name} is invalid.`);
      }
      channels.push({ name, unit: channel[4] || undefined, gain, offset });
    } else {
      channels.push({ name, digital: true });
    }
  }

  let cursor = total + 3;
  const rateCountField = lines[cursor++]?.trim();
  const rateCount = Number(rateCountField);
  const segments = [];
  if (!/^\d+$/.test(rateCountField ?? "") || !Number.isSafeInteger(rateCount) || Math.max(1, rateCount) > lines.length - cursor - 3) {
    throw new Error("The COMTRADE CFG has an invalid sample-rate table.");
  }

  let startSample = 1;
  let startTime = 0;
  for (let index = 0; index < Math.max(1, rateCount); index += 1) {
    const [rateValue, endValue] = fields(lines[cursor++]);
    const rate = Number(rateValue);
    const end = Number(endValue);
    if (!rateValue || !endValue || !Number.isFinite(rate) || rate < 0 || (rateCount > 0 && rate === 0)
        || !Number.isSafeInteger(end) || end < startSample) {
      throw new Error("The COMTRADE CFG has an invalid sample rate or ending sample number.");
    }
    segments.push({ rate, end, startSample, startTime });
    if (rate > 0) startTime += (end - startSample) / rate;
    startSample = end;
  }

  const startDate = lines[cursor++];
  const triggerDate = lines[cursor++];
  const encoding = lines[cursor++]?.trim().toUpperCase();
  if (!["ASCII", "BINARY", "BINARY32", "FLOAT32"].includes(encoding)) {
    throw new Error("The COMTRADE CFG must specify ASCII, BINARY, BINARY32 or FLOAT32 data.");
  }
  const multiplier = Number(lines[cursor]?.trim() || "1");
  if (!Number.isFinite(multiplier) || multiplier <= 0) {
    throw new Error("The COMTRADE CFG timestamp multiplier must be positive.");
  }
  const timeBase = [startDate, triggerDate].some((date) => /:\d+\.\d{7,}/.test(date)) ? 1e-9 : 1e-6;

  return {
    station, device, revision: revision || "1991", encoding, multiplier, timeBase, analogCount, digitalCount, channels, segments,
    timestampRequired: rateCount === 0,
  };
}

function comtradeRecording(config, source, filename, warnings) {
  const { encoding, analogCount, digitalCount, revision, segments } = config;
  const timestamps = [];
  const timetable = [];
  const series = config.channels.map(({ name, unit, digital }) => ({ name, unit, digital, y: [] }));
  let previousSample;
  let segmentIndex = 0;

  function recordTime(sample, timestamp) {
    if (!Number.isSafeInteger(sample) || sample < 1 || (previousSample !== undefined && sample <= previousSample)) {
      throw new Error("COMTRADE DAT sample numbers must be positive and increasing.");
    }
    previousSample = sample;
    while (segmentIndex < segments.length - 1 && sample > segments[segmentIndex].end) segmentIndex += 1;
    const { rate, startSample, startTime } = segments[segmentIndex];
    timetable.push(rate > 0 ? startTime + (sample - startSample) / rate : NaN);
    timestamps.push(timestamp * config.multiplier * config.timeBase);
  }

  function recordAnalog(index, raw) {
    const { gain, offset } = config.channels[index];
    series[index].y.push(Number.isFinite(raw) ? raw * gain + offset : NaN);
  }

  if (encoding === "ASCII") {
    const content = typeof source === "string" ? source : new TextDecoder().decode(source);
    const expectedWidth = 2 + series.length;
    const lines = content.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
    for (let line = 0; line < lines.length; line += 1) {
      if (!lines[line].trim()) continue;
      const fields = lines[line].split(",").map((cell) => cell.trim());
      if (fields.length === expectedWidth + 1 && fields.at(-1) === "") fields.pop();
      if (fields.length !== expectedWidth) {
        throw new Error(`COMTRADE DAT line ${line + 1} has ${fields.length} fields. Expected ${expectedWidth}.`);
      }
      const timestamp = fields[1] === "" ? NaN : Number(fields[1]);
      if (fields[1] && (!Number.isFinite(timestamp) || timestamp < 0)) {
        throw new Error(`COMTRADE DAT line ${line + 1} has an invalid timestamp.`);
      }
      recordTime(Number(fields[0]), timestamp);
      for (let index = 0; index < analogCount; index += 1) {
        const cell = fields[index + 2];
        const value = cell === "" || (cell === "99999" && revision !== "1991") ? NaN : Number(cell);
        if (Number.isNaN(value) && cell && !/^(?:nan|99999)$/i.test(cell)) {
          throw new Error(`COMTRADE DAT line ${line + 1} contains an invalid analog value.`);
        }
        recordAnalog(index, value);
      }
      for (let index = 0; index < digitalCount; index += 1) {
        const cell = fields[analogCount + index + 2];
        if (cell !== "0" && cell !== "1" && cell !== "") {
          throw new Error(`COMTRADE DAT line ${line + 1} contains an invalid digital value.`);
        }
        series[analogCount + index].y.push(cell === "" ? NaN : Number(cell));
      }
    }
  } else {
    const view = new DataView(source.buffer, source.byteOffset, source.byteLength);
    const analogBytes = encoding === "BINARY" ? 2 : 4;
    const readAnalog = {
      BINARY: (offset) => view.getInt16(offset, true),
      BINARY32: (offset) => view.getInt32(offset, true),
      FLOAT32: (offset) => view.getFloat32(offset, true),
    }[encoding];
    const missing = { BINARY: revision === "1991" ? -1 : -32768, BINARY32: -2147483648, FLOAT32: -3.4028234663852886e38 }[encoding];
    const digitalOffset = 8 + analogCount * analogBytes;
    const recordBytes = digitalOffset + Math.ceil(digitalCount / 16) * 2;
    if (view.byteLength % recordBytes !== 0) {
      throw new Error(`The COMTRADE DAT byte count is incompatible with its ${recordBytes}-byte record size.`);
    }
    for (let start = 0; start < view.byteLength; start += recordBytes) {
      const timestamp = view.getUint32(start + 4, true);
      recordTime(view.getUint32(start, true), timestamp === 0xFFFFFFFF ? NaN : timestamp);
      for (let index = 0; index < analogCount; index += 1) {
        const raw = readAnalog(start + 8 + index * analogBytes);
        recordAnalog(index, raw === missing ? NaN : raw);
      }
      for (let wordIndex = 0; wordIndex < Math.ceil(digitalCount / 16); wordIndex += 1) {
        const word = view.getUint16(start + digitalOffset + wordIndex * 2, true);
        const count = Math.min(16, digitalCount - wordIndex * 16);
        for (let bit = 0; bit < count; bit += 1) {
          series[analogCount + wordIndex * 16 + bit].y.push((word >> bit) & 1);
        }
      }
    }
  }

  if (!timestamps.length) throw new Error("The COMTRADE recording has no samples.");
  let x = timetable;
  // COMTRADE uses the CFG sampling timetable when the rate count is nonzero.
  // A zero rate count makes the timestamps stored in each DAT record authoritative.
  if (config.timestampRequired) {
    x = timestamps.map((value, index) => Number.isFinite(value) ? value : timetable[index]);
    if (x.some((value, index) => !Number.isFinite(value) || (index > 0 && value < x[index - 1]))) {
      throw new Error("The COMTRADE timestamps are incomplete or out of order.");
    }
    if (timestamps.some((value) => !Number.isFinite(value))) {
      warnings.push("Missing DAT timestamps were calculated using the sampling rate in the CFG.");
    }
  }
  const expectedSamples = segments.at(-1).end;
  if (x.length !== expectedSamples) {
    warnings.push(`The COMTRADE CFG declares ${expectedSamples} samples and the DAT contains ${x.length}.`);
  }

  return {
    title: config.station || config.device || filename.replace(/\.[^.]+$/, ""),
    format: `COMTRADE ${encoding}`,
    xLabel: "Time (s)",
    series: series.map((channel) => ({ ...channel, x })),
    warnings,
  };
}
