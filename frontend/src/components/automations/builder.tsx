'use client'
import '@xyflow/react/dist/style.css'
import {
  addEdge, Background, Controls, Handle, Position, ReactFlow, ReactFlowProvider, useEdgesState, useNodesState, useReactFlow, type Connection, type Edge, type Node, type NodeProps,
} from '@xyflow/react'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { toast } from 'sonner'
import { Field } from '@/components/shared/field'
import { SimpleSelect } from '@/components/shared/filters'
import { PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Switch } from '@/components/ui/controls'
import { Input, Textarea } from '@/components/ui/input'
import { useAction } from '@/hooks/use-action'
import { useMe } from '@/hooks/use-me'
import { api } from '@/lib/api'
import { useContactSummary, useTeam } from '@/lib/queries'
import { cn, uid } from '@/lib/utils'
import { useUi } from '@/store/ui'
import type { ActionKind, Automation, ConditionKind, FlowData, FlowEdge, FlowNode, TriggerKind } from '@/types'
import { ACTIONS, blank, CONDITIONS, describe, problem, TRIGGERS, TYPE_ICON, usesKeywords, type Names } from './flow'

type StepNode = Node<{ step: FlowData; title: string; text: string; bad: boolean }, 'step'>
const KIND = { trigger: 'Trigger', condition: 'Condition', action: 'Action' }
const dot = 'size-3! border-2! border-card! bg-subtle!'

function StepCard({ data: { step, title, text, bad }, selected }: NodeProps<StepNode>) {
  const Icon = TYPE_ICON[step.type]
  return (
    <div className={cn('w-60 rounded-lg border bg-card px-3.5 py-3 text-left shadow-card transition-colors', selected && 'border-foreground', bad && 'border-destructive')}>
      {step.type !== 'trigger' && <Handle type="target" position={Position.Left} className={dot} />}
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" />{KIND[step.type]}</p>
      <p className="mt-1 text-[13px] font-medium">{title}</p>
      <p className={cn('line-clamp-2 text-[13px] break-words text-muted-foreground', !text && 'text-warning-foreground')}>{text || 'Not set up yet'}</p>
      {step.type === 'condition' ? (
        <div className="mt-2.5 grid gap-1 border-t pt-2 text-right text-xs font-medium">
          {(['yes', 'no'] as const).map((h) => <p key={h} className="relative -mr-3.5 pr-4">{h === 'yes' ? 'Yes' : 'No'}<Handle type="source" id={h} position={Position.Right} className={cn(dot, h === 'yes' && 'bg-chart-read!')} /></p>)}
        </div>
      ) : <Handle type="source" position={Position.Right} className={dot} />}
    </div>
  )
}
const nodeTypes = { step: StepCard }

const toEdge = (e: FlowEdge): Edge => ({ ...e, sourceHandle: e.sourceHandle ?? null })
const toFlow = (n: StepNode): FlowNode => ({ id: n.id, position: { x: Math.round(n.position.x), y: Math.round(n.position.y) }, ...n.data.step })
const fromEdge = (e: Edge): FlowEdge => ({ id: e.id, source: e.source, target: e.target, sourceHandle: (e.sourceHandle as 'yes' | 'no' | undefined) ?? null })
const START: Pick<Automation, 'nodes' | 'edges'> = {
  nodes: [{ id: 'trigger', position: { x: 0, y: 60 }, ...blank('trigger') }, { id: 'reply', position: { x: 340, y: 60 }, ...blank('action') }] as FlowNode[],
  edges: [{ id: 'start', source: 'trigger', target: 'reply', sourceHandle: null }],
}

function Editor({ step, onChange, onDelete, tags, names }: { step: FlowData; onChange: (s: FlowData) => void; onDelete?: () => void; tags: string[]; names: Names }) {
  const [words, setWords] = useState(step.type === 'trigger' ? step.data.keywords.join(', ') : '')
  const list = <datalist id="flow-tags">{tags.map((t) => <option key={t} value={t} />)}</datalist>
  return (
    <div className="grid gap-4">
      {step.type === 'trigger' && <>
        <Field label="When"><SimpleSelect value={step.data.kind} onChange={(k) => onChange({ ...step, data: { ...step.data, kind: k as TriggerKind, match: k === 'faq' ? 'contains' : step.data.match } })} options={Object.entries(TRIGGERS).map(([value, t]) => ({ value, label: t.label }))} /></Field>
        {usesKeywords(step.data.kind) && <>
          <Field label="Keywords" hint="Separate with commas"><Input value={words} placeholder="PRICE, PRICES" onChange={(e) => { setWords(e.target.value); onChange({ ...step, data: { ...step.data, keywords: [...new Set(e.target.value.split(',').map((w) => w.trim()).filter(Boolean))] } }) }} /></Field>
          <Field label="Match"><SimpleSelect value={step.data.match} onChange={(m) => onChange({ ...step, data: { ...step.data, match: m as 'exact' | 'contains' } })} options={[{ value: 'exact', label: 'Message is exactly this' }, { value: 'contains', label: 'Message contains this' }]} /></Field>
        </>}
      </>}
      {step.type === 'condition' && <>
        <Field label="Check"><SimpleSelect value={step.data.kind} onChange={(k) => onChange({ ...step, data: { kind: k as ConditionKind, value: '' } })} options={Object.entries(CONDITIONS).map(([value, c]) => ({ value, label: c.label }))} /></Field>
        {step.data.kind === 'has_tag' ? <Field label="Tag"><Input list="flow-tags" maxLength={40} value={step.data.value} onChange={(e) => onChange({ ...step, data: { ...step.data, value: e.target.value } })} /></Field>
          : <p className="text-[13px] text-muted-foreground">Open {names.hours.opensAt} to {names.hours.closesAt}. <Link href="/settings/messages" className="underline underline-offset-2">Change hours</Link></p>}
      </>}
      {step.type === 'action' && <>
        <Field label="Do"><SimpleSelect value={step.data.kind} onChange={(k) => onChange({ ...step, data: { kind: k as ActionKind, value: '' } })} options={Object.entries(ACTIONS).map(([value, a]) => ({ value, label: a.label }))} /></Field>
        {step.data.kind === 'reply' && <Field label="Message"><Textarea rows={5} maxLength={4096} value={step.data.value} onChange={(e) => onChange({ ...step, data: { ...step.data, value: e.target.value } })} /></Field>}
        {step.data.kind === 'tag' && <Field label="Tag"><Input list="flow-tags" maxLength={40} value={step.data.value} onChange={(e) => onChange({ ...step, data: { ...step.data, value: e.target.value } })} /></Field>}
        {step.data.kind === 'assign' && <Field label="Team member"><SimpleSelect value={step.data.value} placeholder="Choose" onChange={(value) => onChange({ ...step, data: { ...step.data, value } })} options={names.team.filter((m) => m.status === 'active').map((m) => ({ value: m.id, label: m.name }))} /></Field>}
      </>}
      {list}
      {onDelete && <Button variant="outline" size="sm" className="justify-self-start text-danger-foreground" onClick={onDelete}><Trash2 />Delete step</Button>}
    </div>
  )
}

export const FlowBuilder = ({ existing }: { existing?: Automation }) => <ReactFlowProvider><Builder existing={existing} /></ReactFlowProvider>

function Builder({ existing }: { existing?: Automation }) {
  const router = useRouter()
  const flow = useReactFlow()
  const { pending, run } = useAction()
  const theme = useUi((s) => s.theme)
  const { workspace } = useMe()
  const team = useTeam().data
  const tags = useContactSummary().data?.tags ?? []
  const names = useMemo<Names>(() => ({ team: team ?? [], hours: workspace.settings.messages }), [team, workspace])
  const start = existing ?? START
  const [name, setName] = useState(existing?.name ?? '')
  const [active, setActive] = useState(existing?.active ?? true)
  const [nameError, setNameError] = useState('')
  const [badId, setBadId] = useState<string>()
  const [openId, setOpenId] = useState<string | null>(existing ? null : 'trigger')
  const [nodes, setNodes, onNodes] = useNodesState<StepNode>(start.nodes.map(({ id, position, ...step }) => ({ id, position, type: 'step', deletable: step.type !== 'trigger', selected: !existing && id === 'trigger', data: { step, title: '', text: '', bad: false } })))
  const [edges, setEdges, onEdges] = useEdgesState<Edge>(start.edges.map(toEdge))
  const box = useRef<HTMLDivElement>(null)
  const shown = useMemo(() => nodes.map((n) => { const d = describe(n.data.step, names); return { ...n, data: { ...n.data, title: d.title, text: d.text, bad: n.id === badId } } }), [nodes, names, badId])
  const open = nodes.find((n) => n.id === openId)
  useEffect(() => { if (openId && !open) setOpenId(null) }, [openId, open])

  const connect = (c: Connection) => { setBadId(undefined); setEdges((list) => addEdge({ ...c, id: uid('e') }, list)) }
  // No links into the trigger, to itself, or twice.
  const valid = (c: Connection | Edge) => c.source !== c.target && nodes.find((n) => n.id === c.target)?.data.step.type !== 'trigger' && !edges.some((e) => e.source === c.source && e.target === c.target && (e.sourceHandle ?? null) === (c.sourceHandle ?? null))

  const add = (type: 'condition' | 'action', at?: { x: number; y: number }) => {
    const id = uid('n')
    let position = at
    if (!position) {
      // Beside the selected step, below anything already there.
      const from = open ?? nodes.reduce((a, b) => (b.position.x > a.position.x ? b : a))
      const x = from.position.x + 340
      position = { x, y: Math.max(from.position.y, ...nodes.filter((n) => Math.abs(n.position.x - x) < 200).map((n) => n.position.y + 190)) }
      const handle = from.data.step.type === 'condition' ? (edges.some((e) => e.source === from.id && e.sourceHandle === 'yes') ? 'no' : 'yes') : null
      setEdges((list) => [...list, { id: uid('e'), source: from.id, target: id, sourceHandle: handle }])
    }
    setNodes((list) => [...list.map((n) => ({ ...n, selected: false })), { id, type: 'step', position, selected: true, data: { step: blank(type), title: '', text: '', bad: false } }])
    setOpenId(id)
    setTimeout(() => void flow.fitView({ duration: 250, maxZoom: 1, padding: 0.2 }), 60)
  }
  const drop = (e: DragEvent) => {
    e.preventDefault()
    const type = e.dataTransfer.getData('application/relay-step')
    if (type === 'condition' || type === 'action') add(type, flow.screenToFlowPosition({ x: e.clientX - 60, y: e.clientY - 20 }))
  }
  const change = (id: string, step: FlowData) => { setBadId(undefined); setNodes((list) => list.map((n) => (n.id === id ? { ...n, data: { ...n.data, step } } : n))) }

  const save = () => {
    const body = { name: name.trim(), active, nodes: nodes.map(toFlow), edges: edges.map(fromEdge) }
    if (!body.name) { setNameError('Enter a name'); return document.getElementById('flow-name')?.focus() }
    const wrong = problem(body.nodes, body.edges, names)
    if (wrong) {
      setBadId(wrong.id)
      if (wrong.id) { setOpenId(wrong.id); setNodes((list) => list.map((n) => ({ ...n, selected: n.id === wrong.id }))) }
      return toast.error(wrong.message)
    }
    return run(() => (existing ? api.patch(`automations/${existing.id}`, body) : api.post('automations', body)), { refresh: ['automations'], success: active ? `${body.name} is on` : 'Rule saved', done: () => router.push('/automations') })
  }

  return (
    <>
      <PageHeader title={<span className="flex items-center gap-2"><Button variant="ghost" size="icon-sm" asChild><Link href="/automations" aria-label="Back to automations"><ArrowLeft /></Link></Button>{existing ? 'Edit rule' : 'Create rule'}</span>}>
        <label className="mr-2 flex items-center gap-2 text-[13px]"><Switch checked={active} onCheckedChange={setActive} />Active</label>
        <Button variant="brand" loading={pending} onClick={() => void save()}>Save rule</Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="w-full sm:w-80">
          <Input id="flow-name" aria-label="Rule name" aria-invalid={nameError ? true : undefined} placeholder="Rule name" maxLength={120} value={name} onChange={(e) => { setName(e.target.value); setNameError('') }} />
          {nameError && <p role="alert" className="mt-1 text-xs text-danger-foreground">{nameError}</p>}
        </div>
        <div className="flex gap-2 sm:ml-auto">
          {(['condition', 'action'] as const).map((t) => (
            <Button key={t} variant="outline" draggable className="cursor-grab" title="Click, or drag onto the canvas" onDragStart={(e) => { e.dataTransfer.setData('application/relay-step', t); e.dataTransfer.effectAllowed = 'move' }} onClick={() => add(t)}><Plus />{KIND[t]}</Button>
          ))}
        </div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <Card className="overflow-hidden">
          <div ref={box} className="h-[min(64vh,36rem)] min-h-96" onDrop={drop} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move' }}>
            <ReactFlow
              nodes={shown} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodes} onEdgesChange={onEdges} onConnect={connect} isValidConnection={valid}
              onNodeClick={(_, n) => setOpenId(n.id)} onPaneClick={() => setOpenId(null)} forceColorMode={theme} fitView fitViewOptions={{ maxZoom: 1, padding: 0.2 }} minZoom={0.3} maxZoom={1.4}
              deleteKeyCode={['Delete', 'Backspace']} defaultEdgeOptions={{ type: 'smoothstep' }} style={{ '--xy-background-color': 'var(--background)' } as CSSProperties} aria-label="Rule steps"
            >
              <Background gap={18} color="var(--input)" /><Controls showInteractive={false} />
            </ReactFlow>
          </div>
        </Card>
        <Card className="p-5">
          {open ? <>
            <h2 className="mb-4 text-sm font-medium">{KIND[open.data.step.type]}</h2>
            <Editor key={open.id} step={open.data.step} onChange={(s) => change(open.id, s)} tags={tags} names={names} onDelete={open.data.step.type === 'trigger' ? undefined : () => void flow.deleteElements({ nodes: [{ id: open.id }] })} />
          </> : <p className="text-[13px] text-muted-foreground">Choose a step to edit it. Drag from a dot to connect two steps, and press Delete to remove a connection.</p>}
        </Card>
      </div>
    </>
  )
}
