import type { RequestAttachment } from '../types/requests'
import { AttachmentCard, type UrlResolver } from './AttachmentPreview'

const dateFormat = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
})

export function LoanDocuments({ files, kind, resolve, onRemoveOrder, onRemoveQuote }: {
  files: RequestAttachment[]; kind: 'purchase_order' | 'quotation'; resolve: UrlResolver
  onRemoveOrder?: (file: RequestAttachment) => void
  onRemoveQuote?: (file: RequestAttachment) => void
}) {
  const documents = files.filter(file => file.kind === kind)
  const removeAction = (file: RequestAttachment) => {
    if (file.kind === 'purchase_order' && file.uploaded_by === 'client' && onRemoveOrder) return () => onRemoveOrder(file)
    if (file.kind === 'quotation' && file.uploaded_by === 'agency' && onRemoveQuote) return () => onRemoveQuote(file)
  }
  if (!documents.length) return <p className="mt-1 text-xs text-muted">
    {kind === 'quotation' ? 'Aún no se ha subido una cotización.' : 'Pendiente de adjuntar la orden de compra.'}
  </p>
  return <ul className="mt-2 space-y-3">
    {documents.map(file => <li key={file.id}>
      <AttachmentCard att={file} resolve={resolve} alwaysPreview onRemove={removeAction(file)} />
      <p className="mt-1 text-xs text-muted">Subida el <time dateTime={file.created_at}>{dateFormat.format(new Date(file.created_at))}</time></p>
    </li>)}
  </ul>
}
