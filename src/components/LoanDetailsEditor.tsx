import { useState } from 'react'
import { CheckCircle2, Pencil, Save } from 'lucide-react'
import { requestsService } from '../services/requests'
import type { LoanDetails } from '../types/requests'
import { Modal, Spinner } from './ui'

const fields: { key: keyof LoanDetails; label: string; max: number; rows: number }[] = [
  { key: 'requested_item', label: 'Producto o servicio solicitado', max: 1000, rows: 2 },
  { key: 'loan_notes', label: 'Especificaciones adicionales', max: 1000, rows: 2 },
  { key: 'description', label: 'Descripción detallada', max: 4000, rows: 4 },
  { key: 'observations', label: 'Observaciones adicionales', max: 4000, rows: 3 },
]

export function LoanDetailsEditor({ requestId, itemId, details, description, observations, onSaved }: {
  requestId: string; itemId: string | null; details: Record<string, string | number>
  description: string; observations: string; onSaved: (values: LoanDetails) => Promise<void>
}) {
  const [original, setOriginal] = useState<LoanDetails | null>(null)
  const [draft, setDraft] = useState<LoanDetails | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const current: LoanDetails = {
    requested_item: String(details.requested_item ?? ''),
    loan_notes: String(details.loan_notes ?? ''),
    description: description ?? '',
    observations: observations ?? '',
  }
  const open = () => {
    setOriginal(current)
    setDraft(current)
    setError('')
    setSaved(false)
  }
  const close = () => {
    if (!saving) { setOriginal(null); setDraft(null); setError('') }
  }
  const changed = draft && original && fields.some(({ key }) => draft[key].trim() !== original[key])
  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!draft || !original || !changed || saving) return
    const values: LoanDetails = {
      requested_item: draft.requested_item.trim(), loan_notes: draft.loan_notes.trim(),
      description: draft.description.trim(), observations: draft.observations.trim(),
    }
    setSaving(true)
    setError('')
    try {
      await requestsService.editLoanDetails(requestId, itemId, original, values)
      await onSaved(values)
      setOriginal(null)
      setDraft(null)
      setSaved(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron guardar los datos.')
    } finally { setSaving(false) }
  }

  return <>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={open}><Pencil size={14} />Editar datos del préstamo</button>
      {saved && <span role="status" className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={15} />Datos guardados</span>}
    </div>
    {draft && <Modal open onClose={close} title={<span className="request-heading">Editar datos del préstamo</span>}>
      <form onSubmit={save} className="space-y-3">
        <p className="text-xs text-muted">Organiza la información en los campos correspondientes. Los datos guardados también se mostrarán al cliente. El texto del PDF se prepara en «Descripción para la cotización».</p>
        {fields.map(({ key, label, max, rows }) => <label key={key} className="block text-sm font-medium">
          {label}
          <textarea className="input mt-1 block resize-y font-normal" rows={rows} maxLength={max} value={draft[key]} disabled={saving}
            onChange={e => { setDraft(prev => prev && { ...prev, [key]: e.target.value }); setError('') }} />
        </label>)}
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={close} disabled={saving}>Cancelar</button>
          <button type="submit" className="btn-primary" disabled={!changed || saving}>{saving ? <Spinner /> : <Save size={15} />}{saving ? 'Guardando…' : 'Guardar cambios'}</button>
        </div>
      </form>
    </Modal>}
  </>
}
