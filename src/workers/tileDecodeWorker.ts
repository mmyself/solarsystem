/// <reference lib="webworker" />

interface DecodeRequest {
  id: number;
  url: string;
}

interface DecodeResponse {
  id: number;
  bitmap?: ImageBitmap;
  error?: string;
}

self.onmessage = async (event: MessageEvent<DecodeRequest>) => {
  const { id, url } = event.data;
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none' });
    const msg: DecodeResponse = { id, bitmap };
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg, [bitmap]);
  } catch (err) {
    const msg: DecodeResponse = { id, error: err instanceof Error ? err.message : String(err) };
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg);
  }
};
