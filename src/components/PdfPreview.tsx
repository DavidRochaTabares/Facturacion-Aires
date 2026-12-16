import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { Spinner } from './ui'

// Read the already-authorized bytes directly. No native PDF plug-in or signed URL is needed.
export function PdfPreview({ file, title }: { file: Blob; title: string }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [width, setWidth] = useState(0)
  const container = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const node = container.current!
    const measure = () => setWidth(node.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let cancelled = false
    let task: PDFDocumentLoadingTask | undefined
    setPdf(null); setPage(1); setLoading(true); setError(false)
    async function open() {
      const [lib, data] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), file.arrayBuffer()])
      if (cancelled) return
      lib.GlobalWorkerOptions.workerSrc = workerUrl
      task = lib.getDocument({ data, isEvalSupported: false, useSystemFonts: true })
      task.onPassword = () => { if (!cancelled) setError(true) }
      const doc = await task.promise
      if (!cancelled) setPdf(doc)
    }
    open().catch(() => { if (!cancelled) setError(true) })
    return () => { cancelled = true; void task?.destroy() }
  }, [file])

  useEffect(() => {
    if (!pdf || !width) return
    let cancelled = false
    let task: RenderTask | undefined
    setLoading(true); setError(false)
    async function paint(doc: PDFDocumentProxy) {
      const sheet = await doc.getPage(page)
      const node = canvas.current
      if (!node || cancelled) return
      const base = sheet.getViewport({ scale: 1 })
      const displayWidth = Math.min(width, 860) * zoom
      // Bound the bitmap on high-density phones and only keep the current page in memory.
      const scale = Math.min(displayWidth / base.width * Math.min(window.devicePixelRatio || 1, 2),
        3500 / Math.max(base.width, base.height), Math.sqrt(6000000 / (base.width * base.height)))
      const viewport = sheet.getViewport({ scale })
      node.width = Math.ceil(viewport.width)
      node.height = Math.ceil(viewport.height)
      node.style.width = displayWidth + 'px'
      const context = node.getContext('2d')
      if (!context) throw new Error('Canvas unavailable')
      task = sheet.render({ canvasContext: context, viewport })
      await task.promise
      if (!cancelled) setLoading(false)
    }
    paint(pdf).catch(() => { if (!cancelled) setError(true) })
    return () => { cancelled = true; task?.cancel() }
  }, [pdf, width, page, zoom])

  useEffect(() => { container.current?.scrollTo(0, 0) }, [page, file])

  const control = 'rounded-md p-1.5 hover:bg-surface disabled:opacity-40'
  return <div className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-lg bg-surface2 text-fg" aria-label={title}>
    <div className="flex shrink-0 flex-wrap items-center justify-center gap-1 border-b border-line px-1 py-1 text-xs">
      {pdf && pdf.numPages > 1 && <>
        <button type="button" className={control} aria-label="Página anterior" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button>
        <span>{page} / {pdf.numPages}</span>
        <button type="button" className={control} aria-label="Página siguiente" disabled={page === pdf.numPages} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button>
      </>}
      <button type="button" className={control} aria-label="Alejar" disabled={zoom <= 0.5} onClick={() => setZoom(zoom - 0.25)}><Minus size={16} /></button>
      <button type="button" className={control} title="Ajustar al ancho" onClick={() => setZoom(1)}>{Math.round(zoom * 100)} %</button>
      <button type="button" className={control} aria-label="Acercar" disabled={zoom >= 3} onClick={() => setZoom(zoom + 0.25)}><Plus size={16} /></button>
    </div>
    <div ref={container} className="relative min-h-0 flex-1 overflow-auto overscroll-contain">
      {error ? <p role="alert" className="p-4 text-center text-sm">No se pudo mostrar el PDF. Descárgalo para abrirlo en tu dispositivo.</p>
        : loading && <div role="status" className="absolute inset-0 flex items-center justify-center gap-2 text-sm"><Spinner />Cargando PDF…</div>}
      <canvas ref={canvas} aria-label={title + ', página ' + page} className={error ? 'hidden' : loading ? 'invisible' : 'mx-auto block bg-white shadow-sm'} />
    </div>
  </div>
}
