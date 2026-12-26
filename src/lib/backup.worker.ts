import { buildZip, type ZipEntry } from './zip';

self.onmessage = async (e: MessageEvent<ZipEntry[]>) => {
  let done = 0;
  try {
    const zip = await buildZip(e.data, (n) => self.postMessage({ progress: (done += n) }));
    self.postMessage({ zip });
  } catch (err) {
    self.postMessage({ error: String(err) });
  }
};
