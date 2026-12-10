import { File, Paths } from 'expo-file-system';

const PDFJS_LIB_FILENAME = 'pdfjs_3_11_174_lib.min.js';
const PDFJS_WORKER_FILENAME = 'pdfjs_3_11_174_worker.min.js';

const LIB_MIRRORS = [
  'https://cdn.staticfile.net/pdf.js/3.11.174/pdf.min.js',
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js',
];

const WORKER_MIRRORS = [
  'https://cdn.staticfile.net/pdf.js/3.11.174/pdf.worker.min.js',
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
];

export interface PdfJsBundle {
  libCode: string;
  workerCode: string;
}

let memoryBundle: PdfJsBundle | null = null;

async function fetchFromMirrors(mirrors: string[]): Promise<string> {
  let lastError: unknown = null;
  for (const url of mirrors) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) {
        lastError = new Error(`HTTP ${resp.status}`);
        continue;
      }
      const text = await resp.text();
      if (text && text.length > 50_000) {
        return text;
      }
      lastError = new Error('Downloaded script is unexpectedly short');
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('无法下载内置 PDF 阅读引擎，请检查网络或改用外部应用打开');
}

export async function loadPdfJsBundle(): Promise<PdfJsBundle> {
  if (memoryBundle) return memoryBundle;

  const libFile = new File(Paths.cache, PDFJS_LIB_FILENAME);
  const workerFile = new File(Paths.cache, PDFJS_WORKER_FILENAME);

  try {
    if (libFile.exists && workerFile.exists) {
      const [libCode, workerCode] = await Promise.all([
        libFile.text(),
        workerFile.text(),
      ]);
      if (libCode.length > 50_000 && workerCode.length > 50_000) {
        memoryBundle = { libCode, workerCode };
        return memoryBundle;
      }
    }
  } catch {
    // Cache corrupted or unreadable; re-download below
  }

  const [libCode, workerCode] = await Promise.all([
    fetchFromMirrors(LIB_MIRRORS),
    fetchFromMirrors(WORKER_MIRRORS),
  ]);

  try {
    await libFile.write(libCode);
    await workerFile.write(workerCode);
  } catch {
    // Non-fatal: still usable from memory
  }

  memoryBundle = { libCode, workerCode };
  return memoryBundle;
}
