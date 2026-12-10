export const agents = [
  {
    id: 'lead',
    name: 'JARVIS',
    role: '队长',
    color: '#f4bb55',
    job: '拆解目标、安排分工，明确本轮验收条件。',
  },
  {
    id: 'architect',
    name: 'ATLAS',
    role: '架构师',
    color: '#b9a4ed',
    job: '检查项目结构，确定改动范围和接口约定。',
  },
  {
    id: 'frontend',
    name: 'PIXEL',
    role: '前端工程师',
    color: '#88cfc5',
    job: '实现界面与交互，将变更说明交给下游。',
  },
  {
    id: 'backend',
    name: 'KERNEL',
    role: '后端工程师',
    color: '#90b9ec',
    job: '实现业务逻辑、数据与接口变更。',
  },
  {
    id: 'qa',
    name: 'PROBE',
    role: '测试工程师',
    color: '#aac885',
    job: '按验收条件检查候选成果，记录测试证据。',
  },
  {
    id: 'review',
    name: 'SENTRY',
    role: '审查员',
    color: '#f2ab96',
    job: '审查候选变更，记录风险和未验证项。',
  },
  { id: 'delivery', name: 'RELAY', role: '交付员', color: '#d5b3c9', job: '汇总变更、检查结果和交付说明。' },
] as const
export type Agent = (typeof agents)[number]
export type AgentEvent = {
  role: string
  status: 'running' | 'done' | 'failed'
  message: string
  chat?: { to: string[]; text: string }
  at: string
  attempt: number
}
export type Delivery = {
  version: number
  base: string
  head: string
  diff: string
  files: string[]
  at: string
  decision?: string
  feedback?: string
  reviewedAt?: string
}
export type Task = {
  id: string
  title: string
  project: string
  criteria: string[]
  phase: 'running' | 'awaiting_review' | 'accepted' | 'failed' | 'cancelled'
  createdAt: string
  updatedAt: string
  attempt: number
  error?: string
  feedback?: string
  events: AgentEvent[]
  deliveries: Delivery[]
}
export type State = { revision: number; tasks: Task[] }
export type Brief = { title: string; criteria: string[]; project: string }
interface Studio {
  state(): Promise<State>
  listen(fn: (state: State) => void): () => void
  chooseProject(): Promise<string | null>
  create(input: Brief): Promise<void>
  retry(input: { id: string }): Promise<void>
  cancel(id: string): Promise<void>
  review(input: {
    id: string
    version: number
    decision: 'accept' | 'rework'
    feedback: string
  }): Promise<void>
  folder(input: { id: string; version: number }): Promise<void>
}
declare global {
  interface Window {
    studio?: Studio
  }
}

export const phases: Record<Task['phase'], string> = {
  running: '执行中',
  awaiting_review: '待验收',
  accepted: '已通过',
  failed: '执行失败',
  cancelled: '已中止',
}
export const agentName = (id: string) => agents.find((agent) => agent.id === id)?.name ?? id
export function roleState(task: Task | undefined, role: string) {
  const event = task?.events.filter((item) => item.attempt === task.attempt && item.role === role).at(-1)
  if (event?.status === 'running' && task?.phase !== 'running') return 'stopped'
  return event?.status ?? 'idle'
}
export const roleLabels = {
  idle: '待命',
  running: '工作中',
  done: '已交接',
  failed: '失败',
  stopped: '已停止',
}
export function stamp(date: string, day = false) {
  return new Date(date).toLocaleString(
    'zh-CN',
    day
      ? { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }
      : { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false },
  )
}
