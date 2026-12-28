import { useEffect, useState } from 'react'
import { Modal } from '@/components/ui/overlays'
import { Button, Field, Input } from '@/components/ui/primitives'

const local = (d: Date) => { const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}` }

export function PublishScheduleModal({ open, onClose, targets, onConfirm }: { open: boolean; onClose: () => void; targets: string; onConfirm: (iso: string) => void }) {
  const [v, setV] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => { if (open) { const d = new Date(Date.now() + 3600_000); d.setMinutes(0); setV(local(d)); setErr('') } }, [open])
  return (
    <Modal open={open} onClose={onClose} title="Schedule publishing" description={`Publish to ${targets} at a set time.`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => {
        const t = new Date(v)
        if (isNaN(t.getTime()) || t.getTime() < Date.now()) return setErr('Choose a date and time in the future.')
        onConfirm(t.toISOString())
      }}>Schedule</Button></>}>
      <Field label="Publish at"><Input type="datetime-local" value={v} min={local(new Date())} onChange={(e) => { setV(e.target.value); setErr('') }} /></Field>
      {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
      <p className="mt-3 text-xs text-muted">Time zone: Asia/Dhaka (GMT+6). Each destination publishes independently.</p>
    </Modal>
  )
}
