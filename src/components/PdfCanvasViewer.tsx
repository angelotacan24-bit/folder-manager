import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Download, Loader2, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';

// Use a locally bundled worker so PDF rendering works offline and is never blocked by Chrome/Google iframe rules.
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

interface PdfCanvasViewerProps {
  src: string;
  fileName: string;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({ src, fileName }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [renderedVersion, setRenderedVersion] = useState(0);
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);

  // Load PDF bytes into pdf.js (never uses browser PDF plugin or external Google viewer)
  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    const load = async () => {
      setLoading(true);
      setError(null);
      setPdfDoc(null);
      setNumPages(0);
      canvasRefs.current = [];

      try {
        let data: Uint8Array;
        if (src.startsWith('data:')) {
          data = dataUrlToUint8Array(src);
        } else {
          const resp = await fetch(src);
          if (!resp.ok) {
            throw new Error(`Could not load PDF (${resp.status})`);
          }
          const buf = await resp.arrayBuffer();
          data = new Uint8Array(buf);
        }

        loadingTask = pdfjsLib.getDocument({ data });
        const loadedDoc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        setPdfDoc(loadedDoc);
        setNumPages(loadedDoc.numPages);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to render PDF preview.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
      if (loadingTask) {
        void loadingTask.destroy();
      }
    };
  }, [src]);

  // Render every page onto crisp HiDPI canvases whenever document or zoom changes
  useEffect(() => {
    if (!pdfDoc || numPages === 0) return;
    let cancelled = false;
    const renderTasks: pdfjsLib.RenderTask[] = [];

    const renderAll = async () => {
      const containerWidth = containerRef.current?.clientWidth
        ? Math.max(containerRef.current.clientWidth - 40, 260)
        : 680;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      for (let pageNum = 1; pageNum <= numPages; pageNum++) {
        if (cancelled) break;
        const canvas = canvasRefs.current[pageNum - 1];
        if (!canvas) continue;

        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) break;

        const baseViewport = page.getViewport({ scale: 1 });
        const fitScale = Math.min(containerWidth / baseViewport.width, 1.8);
        const viewport = page.getViewport({ scale: fitScale * scale });

        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const renderTask = page.render({ canvasContext: ctx, viewport, canvas });
        renderTasks.push(renderTask);
        try {
          await renderTask.promise;
        } catch {
          // Ignore cancellations when zooming rapidly or switching files
        }
      }
    };

    void renderAll();

    return () => {
      cancelled = true;
      for (const task of renderTasks) {
        try {
          task.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, numPages, scale, renderedVersion]);

  // Reflow on window resize
  useEffect(() => {
    let timer: number | null = null;
    const onResize = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => setRenderedVersion((v) => v + 1), 160);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2.5 p-8 text-[#57606A] dark:text-[#A39CB3]">
        <Loader2 className="w-6 h-6 animate-spin text-[#6B5B95]" />
        <span className="text-xs font-medium">Rendering PDF…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="text-sm font-medium text-[#24292F] dark:text-[#F0EEF5]">
          Could not display this PDF inline
        </p>
        <p className="text-xs text-[#57606A] dark:text-[#A39CB3] max-w-xs">{error}</p>
        <div className="flex items-center gap-2 mt-1">
          <button
            type="button"
            onClick={() => setRenderedVersion((v) => v + 1)}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#E1E4E8] dark:border-[#2C2836] bg-[#FFFFFF] dark:bg-[#14121A] text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
            Retry
          </button>
          <a
            href={src}
            download={fileName}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#6B5B95] hover:bg-[#5B4B85] text-white text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Compact zoom & page bar */}
      <div className="flex items-center justify-between gap-2 px-4 py-2 bg-[#FFFFFF] dark:bg-[#14121A] border-b border-[#E1E4E8] dark:border-[#2C2836] shrink-0">
        <span className="text-xs text-[#57606A] dark:text-[#A39CB3] tabular-nums">
          {numPages} {numPages === 1 ? 'page' : 'pages'}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.6, Number((s - 0.15).toFixed(2))))}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-[#57606A] dark:text-[#A39CB3] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] hover:text-[#24292F] cursor-pointer"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setScale(1.1)}
            className="px-2 h-8 rounded-lg text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] tabular-nums cursor-pointer"
            title="Reset zoom"
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-[#57606A] dark:text-[#A39CB3] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] hover:text-[#24292F] cursor-pointer"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
        <a
          href={src}
          download={fileName}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#4A8B8C] dark:text-[#7BBABA] hover:underline whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Download
        </a>
      </div>

      {/* Scrollable rendered canvas pages */}
      <div
        ref={containerRef}
        className="flex-1 min-h-0 overflow-auto p-5 flex flex-col items-center gap-4 bg-[#F8F9FB] dark:bg-[#0F0E13]"
      >
        {Array.from({ length: numPages }, (_, idx) => (
          <div
            key={idx}
            className="rounded-lg overflow-hidden bg-white border border-[#E1E4E8] dark:border-[#2C2836] shadow-xs"
          >
            <canvas
              ref={(el) => {
                canvasRefs.current[idx] = el;
              }}
              className="block"
            />
          </div>
        ))}
      </div>
    </div>
  );
};
