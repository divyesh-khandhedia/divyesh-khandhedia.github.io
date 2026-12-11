import { parseFiles } from './parsers.js';

self.addEventListener('message', async ({ data: files }) => {
  try {
    self.postMessage({ recording: await parseFiles(files) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
});
