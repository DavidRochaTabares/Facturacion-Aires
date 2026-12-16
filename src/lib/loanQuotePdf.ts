import { imageToDataUrl } from './reportPdf'
import logoSrc from '../assets/aires-day-wide.png'
import spineSrc from '../assets/spinedev-day.png'

const clean = (s: string) => s.replace(/\u00a0/g, ' ').replace(/[—–]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x00-\xff]/g, '')
const formatter = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })
export const loanQuoteMoney = (n: number) => '$ ' + formatter.format(n)
export function quoteAmounts(price: number, withVat: boolean) {
  const vat = withVat ? Math.round(price * 19 / 100) : 0
  return { vat, total: price + vat }
}

type Quote = { company: string; description: string; price: number; withVat: boolean; quoteNumber: string; date: string }
type Color = [number, number, number]
const navy: Color = [15, 34, 75], blue: Color = [23, 63, 164], muted: Color = [82, 99, 125]
const red: Color = [223, 12, 49], paper: Color = [243, 247, 253], white: Color = [255, 255, 255]

export async function createLoanQuotePdf(input: Quote): Promise<Blob> {
  const [{ jsPDF }, { default: autoTable }, logo, spineLogo] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), imageToDataUrl(logoSrc), imageToDataUrl(spineSrc),
  ])
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  doc.setProperties({ title: 'Cotización ' + input.quoteNumber, author: 'Aires y Destinos' })
  const w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight()
  const left = 17, right = w - left
  const { price, withVat, quoteNumber } = input
  const { vat, total } = quoteAmounts(price, withVat)
  const label = (str: string, x: number, y: number, size: number, color: Color, bold = false, align: 'left' | 'right' = 'left') => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(...color)
    doc.text(clean(str), x, y, { align })
  }
  const rule = (y: number) => doc.setDrawColor(216, 225, 239).setLineWidth(0.3).line(left, y, right, y)
  const image = doc.getImageProperties(logo)
  doc.addImage(logo, 'PNG', left, 14, 25, 25 * image.height / image.width, 'agency', 'FAST')
  label('Aires y Destinos', 47, 22, 16, navy, true)
  label('AGENCIA DE VIAJES', 47, 28, 8, muted, true)
  label(quoteNumber, right, 24, 11, blue, true, 'right')
  rule(40)
  label('Cotización', left, 58, 29, navy, true)
  label('Bogotá, ' + input.date, right, 57, 10, muted, false, 'right')

  const company = clean(input.company.trim())
  let start = 71
  if (company) {
    label('CLIENTE', left + 5, 76, 8, blue, true)
    doc.setFont('helvetica', 'bold').setFontSize(14)
    const lines: string[] = doc.splitTextToSize(company, right - left - 7)
    lines.forEach((line, i) => label(line, left + 5, 84 + i * 6, 14, navy, true))
    doc.setFillColor(...red).rect(left, 73, 1, 12 + (lines.length - 1) * 6, 'F')
    start = 97 + (lines.length - 1) * 6
  }
  autoTable(doc, {
    startY: start, theme: 'plain',
    head: [['DESCRIPCIÓN DEL SERVICIO', 'PRECIO']],
    body: [[clean(input.description.trim()) || 'Servicio solicitado', loanQuoteMoney(price)]],
    styles: { font: 'helvetica', fontSize: 11, cellPadding: 5, textColor: navy, overflow: 'linebreak' },
    headStyles: { fillColor: navy, textColor: white, fontSize: 9, cellPadding: 4 },
    bodyStyles: { fillColor: paper, minCellHeight: 23 },
    columnStyles: { 1: { cellWidth: 59, halign: 'right', fontStyle: 'bold' } },
    didParseCell: ({ column, cell }) => { if (column.index === 1) cell.styles.halign = 'right' },
    margin: { left, right: left, top: 26, bottom: 25 },
  })
  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9
  if (y + (withVat ? 44 : 23) > h - 24) { doc.addPage(); y = 32 }
  if (withVat) {
    label('Subtotal', 107, y + 4, 10, muted)
    label(loanQuoteMoney(price), right - 5, y + 4, 10, navy, false, 'right')
    label('IVA (19 %)', 107, y + 12, 10, muted)
    label(loanQuoteMoney(vat), right - 5, y + 12, 10, navy, false, 'right')
    y += 18
  }
  doc.setFillColor(...blue).roundedRect(102, y, right - 102, 19, 2, 2, 'F')
  label('TOTAL', 107, y + 11.8, 10, white, true)
  const amount = loanQuoteMoney(total)
  doc.setFont('helvetica', 'bold').setFontSize(16)
  label(amount, right - 5, y + 12, Math.min(16, 16 * 60 / doc.getTextWidth(amount)), white, true, 'right')
  label('Cordial saludo,', left, y + 8, 10, muted)
  label('Aires y Destinos', left, y + 15, 12, navy, true)

  const pages = doc.getNumberOfPages()
  const spine = doc.getImageProperties(spineLogo)
  const spineWidth = 21, spineHeight = spineWidth * spine.height / spine.width
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setFillColor(...blue).rect(0, 0, w - 33, 2, 'F')
    doc.setFillColor(...red).rect(w - 33, 0, 33, 2, 'F')
    if (i > 1) {
      label('Aires y Destinos', left, 17, 11, navy, true)
      label(quoteNumber, right, 17, 10, blue, true, 'right')
    }
    rule(h - 19)
    label('Aires y Destinos', left, h - 12, 9, navy, true)
    doc.addImage(spineLogo, 'PNG', (w - spineWidth) / 2, h - 13 - spineHeight / 2, spineWidth, spineHeight, 'spinedev', 'FAST')
    label(quoteNumber + (pages > 1 ? '   /   ' + i + ' de ' + pages : ''), right, h - 12, 9, muted, false, 'right')
  }
  return doc.output('blob')
}
