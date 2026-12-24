'use client'
import { cloneElement, useId, type ReactElement, type ReactNode } from 'react'
import { Label } from '@/components/ui/label'

/** Label, control, hint and error, wired together for screen readers. */
export function Field({ label, error, hint, optional, action, children }: { label: string; error?: string; hint?: ReactNode; optional?: boolean; action?: ReactNode; children: ReactElement<Record<string, unknown>> }) {
  const id = useId()
  const note = error || hint
  return (
    <div className="grid content-start gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}{optional && <span className="font-normal text-muted-foreground"> (optional)</span>}</Label>
        {action}
      </div>
      {cloneElement(children, { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': note ? `${id}-note` : undefined })}
      {note && <p id={`${id}-note`} role={error ? 'alert' : undefined} className={error ? 'text-xs text-danger-foreground' : 'text-xs text-muted-foreground'}>{note}</p>}
    </div>
  )
}

export const SettingRow = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-6 py-3.5">
    <div className="min-w-0">
      <p className="text-[13px] font-medium">{title}</p>
      {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
    </div>
    <div className="shrink-0">{children}</div>
  </div>
)
