// Reads the text out of a PDF with the vendored pdf.js build (vendor/pdfjs, v6.5.438).
// Everything happens in the browser: the file is never uploaded anywhere.
// The library is about 2 MB, so it's loaded the first time someone picks a PDF.
import type { TextItem } from './statement-parser.js';

interface PdfPage {
  getTextContent(): Promise<{ items: { str?: string; transform: number[]; width: number; height: number }[] }>;
}
interface PdfDocument {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
}
interface PdfLoadingTask {
  promise: Promise<PdfDocument>;
  onPassword: (submit: (password: string) => void, reason: number) => void;
  destroy(): Promise<void>;
}
interface PdfJs {
  GlobalWorkerOptions: { workerSrc: string };
  PasswordResponses: { INCORRECT_PASSWORD: number };
  getDocument(src: { data: Uint8Array }): PdfLoadingTask;
}

const vendored = (file: string): string => new URL(`../../../vendor/pdfjs/${file}`, import.meta.url).href;

let loading: Promise<PdfJs> | null = null;

function loadPdfJs(): Promise<PdfJs> {
  loading ??= (import(vendored('pdf.min.js')) as Promise<PdfJs>).then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = vendored('pdf.worker.min.js');
    return lib;
  }).catch((err) => {
    loading = null; // a dropped connection shouldn't break every later attempt
    throw err;
  });
  return loading;
}

/** Thrown when the user closes the password prompt, so callers can stop quietly. */
export class PdfCancelled extends Error {}

export async function readPdfText(
  file: File,
  askPassword: (wasWrong: boolean) => Promise<string | null>,
): Promise<TextItem[]> {
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });

  const cancelled = new Promise<never>((_resolve, reject) => {
    task.onPassword = (submit, reason) => {
      void askPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD).then((password) => {
        if (password === null) reject(new PdfCancelled());
        else submit(password);
      });
    };
  });

  try {
    const doc = await Promise.race([task.promise, cancelled]);
    const items: TextItem[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items: runs } = await (await doc.getPage(n)).getTextContent();
      for (const run of runs) {
        if (!run.str?.trim()) continue;
        items.push({ text: run.str, x: run.transform[4], y: run.transform[5], width: run.width, height: run.height || 10, page: n });
      }
    }
    return items;
  } finally {
    task.promise.catch(() => { /* already reported, or abandoned by a cancelled password */ });
    void task.destroy();
  }
}
