import { imageToDataUrl } from './reportPdf'
import logoSrc from '../assets/aires-day.png'

const clean = (s: string) => s.replace(/\u00a0/g, ' ').replace(/[—–]/g, '-').replace(/[^\x00-\xff]/g, '')
const money = (n: number) => `$ ${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(n)}`

export async function createLoanQuotePdf(input: { client: string; description: string; price: number; quoteNumber: string; date: string }): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const autoTable = (await import('jspdf-autotable')).default
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight()
  const blue: [number, number, number] = [37, 99, 235]
  try { doc.addImage(await imageToDataUrl(logoSrc), 'PNG', 14, 12, 32, 17) } catch { /* PDF remains readable if the logo cannot load. */ }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(45)
  doc.text('AIRES Y DESTINOS', w - 14, 20, { align: 'right' })
  doc.setFont('helvetica', 'bold'); doc.setFontSize(22); doc.setTextColor(...blue)
  doc.text('COTIZACIÓN', 14, 47)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(90)
  doc.text(`Cotización ${input.quoteNumber}`, 14, 55)
  doc.text(`Fecha: ${input.date}`, w - 14, 55, { align: 'right' })
  doc.setDrawColor(...blue); doc.setLineWidth(0.7); doc.line(14, 60, w - 14, 60)
  doc.setFont('helvetica', 'bold'); doc.setTextColor(45); doc.text('Cliente', 14, 71)
  doc.setFont('helvetica', 'normal'); doc.text(clean(input.client || 'Cliente'), 14, 77)
  doc.setFont('helvetica', 'bold'); doc.text('Servicio solicitado', 14, 91)
  const tax = Math.round(input.price * 0.19), total = input.price + tax
  autoTable(doc, {
    startY: 96,
    head: [['DESCRIPCIÓN DEL SERVICIO', 'PRECIO']],
    body: [[clean(input.description || 'Servicio solicitado'), money(input.price)]],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 4, lineColor: [226, 232, 240], textColor: [30, 41, 59], overflow: 'linebreak' },
    headStyles: { fillColor: blue, textColor: 255, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 125 }, 1: { halign: 'right' } },
    margin: { left: 14, right: 14, bottom: 24 },
  })
  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(80)
  doc.text(`Subtotal: ${money(input.price)}`, w - 14, y, { align: 'right' }); y += 7
  doc.text(`IVA (19%): ${money(tax)}`, w - 14, y, { align: 'right' }); y += 10
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...blue)
  doc.text(`TOTAL: ${money(total)}`, w - 14, y, { align: 'right' })
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(80)
  doc.text('Cordial saludo,', 14, Math.min(h - 25, y + 25))
  doc.setFont('helvetica', 'bold'); doc.text('Aires y Destinos', 14, Math.min(h - 18, y + 32))
  doc.setDrawColor(226, 232, 240); doc.line(14, h - 13, w - 14, h - 13)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(130); doc.text('Aires y Destinos', 14, h - 8)
  return doc.output('blob')
}

export const loanQuoteMoney = money
