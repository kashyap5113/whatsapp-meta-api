'use client'
import { Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

export type Option = { value: string; label: string } | string
const norm = (o: Option) => (typeof o === 'string' ? { value: o, label: o } : o)

export const FilterBar = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('flex flex-wrap items-center gap-2 px-5 py-3.5', className)}>{children}</div>
)

export const SearchInput = ({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) => (
  <div className={cn('relative w-full sm:w-64', className)}>
    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
    <Input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} className="pl-9" />
  </div>
)

export const SimpleSelect = ({ value, onChange, options, placeholder, label, className, id, invalid }: { value: string; onChange: (v: string) => void; options: Option[]; placeholder?: string; label?: string; className?: string; id?: string; invalid?: boolean }) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger id={id} aria-label={label} aria-invalid={invalid || undefined} className={className}><SelectValue placeholder={placeholder} /></SelectTrigger>
    <SelectContent>{options.map(norm).map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
  </Select>
)

/** A select whose first option clears the filter. */
export const FilterSelect = ({ all, options, ...props }: { value: string; onChange: (v: string) => void; options: Option[]; all: string; label: string; className?: string }) => (
  <SimpleSelect {...props} className={cn('w-auto min-w-32', props.className)} options={[{ value: 'all', label: all }, ...options]} />
)
