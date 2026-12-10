import { useLayoutEffect, useRef, useState } from 'react'
import { Portrait } from './CommandRoom'
import { agents, agentName, phases, roleState, type Task } from './mission'
import './crew-chat.css'

const legacyRecipients: Record<string, string[]> = {
  lead: ['architect'],
  architect: ['backend'],
  backend: ['frontend'],
  frontend: ['qa', 'review'],
  qa: ['delivery'],
  review: ['delivery'],
  delivery: ['user'],
}

function recipientName(id: string) {
  return id === 'user' ? '你' : agentName(id)
}

function excerpt(output: string) {
  // Older runs saved the entire handoff as Markdown. Select actual prose, leaving the full record intact.
  const lines = output
    .split(/\n\s*Codex CLI 记录的最近命令[：:]/u)[0]
    .replace(/```[\s\S]*?(?:```|$)/gu, '')
    .split(/\r?\n/u)
    .filter((line) => !/^\s*(?:#|\||──|---|\*\*[^*]{1,20}\*\*\s*[：:]?\s*$)/u.test(line))
    .map((line) =>
      line
        .replace(/^\s*(?:[-*+]\s+|>\s*|\d+[.、)）]\s*)/u, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1')
        .replace(/(?:\*\*|__|`)/gu, '')
        .trim(),
    )
    .filter((line) => line && !/^[^。！？!?；;]{1,18}[：:]$/u.test(line))
  return lines.slice(0, 2).join(' ')
}

function compact(text: string, limit: number) {
  const clean = text.replace(/\s+/gu, ' ').trim()
  const characters = Array.from(clean)
  const firstSentence = characters
    .slice(0, limit)
    .join('')
    .match(/^.{4,}?[。！？!?]/u)
  if (firstSentence && limit < 90) return firstSentence[0].trim()
  return characters.length <= limit ? clean : characters.slice(0, limit - 1).join('') + '…'
}

function timestamp(value: string) {
  return new Date(value).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

function HandoffLog({ task }: { task?: Task }) {
  const events =
    task?.events.filter(
      (event) =>
        event.attempt === task.attempt &&
        (event.status === 'done' || event.status === 'failed' || event.chat?.text),
    ) ?? []
  const active =
    task?.phase === 'running' ? agents.filter((agent) => roleState(task, agent.id) === 'running') : []
  const [pausedAt, setPausedAt] = useState<number | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const end = pausedAt ?? events.length
  const pending = events.length - end
  const recent = events.slice(Math.max(0, end - 5), end)

  useLayoutEffect(() => {
    const view = scroller.current
    if (pausedAt !== null || !view) return
    const follow = () => {
      view.scrollTop = view.scrollHeight
    }
    follow()
    const observer = new ResizeObserver(follow)
    observer.observe(view)
    return () => observer.disconnect()
  }, [events.length, pausedAt])

  function rememberPosition() {
    const view = scroller.current
    if (!view) return
    const nearBottom = view.scrollHeight - view.clientHeight - view.scrollTop < 16
    setPausedAt((previous) => (nearBottom ? null : (previous ?? events.length)))
  }

  return (
    <section className="crew-chat" aria-label="小队通讯">
      <div className="crew-chat__header">
        <div className="crew-chat__title">
          <i className="crew-chat__glyph" aria-hidden="true" />
          <h2>小队通讯</h2>
        </div>
        <span className={'crew-chat__state' + (task?.phase === 'running' ? ' is-live' : '')}>
          <i aria-hidden="true" />
          {task ? phases[task.phase] : '待命'}
        </span>
      </div>
      <div
        ref={scroller}
        className="crew-chat__log"
        role="log"
        aria-label="最近五条交接消息"
        aria-live="polite"
        aria-relevant="additions"
        tabIndex={0}
        onScroll={rememberPosition}
      >
        {recent.length ? (
          recent.map((event, i) => {
            const member = agents.find((agent) => agent.id === event.role)
            const failed = event.status === 'failed'
            const recipients = failed ? [] : (event.chat?.to ?? legacyRecipients[event.role] ?? [])
            const text = failed
              ? '本次执行中断，详情见执行记录。'
              : event.chat?.text.trim() || excerpt(event.message)
            const isExcerpt = !failed && !event.chat?.text && Boolean(text)
            return (
              <article
                className={'crew-chat__message' + (failed ? ' is-failed' : '')}
                key={end - recent.length + i}
              >
                <div className="crew-chat__sender" aria-hidden="true">
                  {member ? <Portrait agent={member} /> : '•'}
                </div>
                <div className="crew-chat__bubble">
                  <div className="crew-chat__meta">
                    <b style={{ color: member?.color }}>{member?.name ?? event.role}</b>
                    {recipients.length > 0 && (
                      <span className="crew-chat__to">
                        <span aria-label="交接给">→</span> {recipients.map(recipientName).join(' / ')}
                      </span>
                    )}
                    <time dateTime={event.at}>{timestamp(event.at)}</time>
                  </div>
                  <p>
                    {isExcerpt && <span className="crew-chat__source">摘录</span>}
                    {compact(text, isExcerpt ? 64 : 90) || '已提交交接记录。'}
                  </p>
                </div>
              </article>
            )
          })
        ) : (
          <div className="crew-chat__empty">
            <i className="crew-chat__receiver" aria-hidden="true">
              <span />
            </i>
            <strong>{task?.error ? '执行已中断' : task ? '等待首条交接' : '频道待命'}</strong>
            <p>
              {task?.error
                ? '本轮没有交接消息，请在执行记录中查看详情。'
                : task
                  ? '本轮的成员交接将在这里显示。'
                  : '发布委托后，在这里查看成员间的交接。'}
            </p>
          </div>
        )}
      </div>
      {pending > 0 ? (
        <button type="button" className="crew-chat__latest" onClick={() => setPausedAt(null)}>
          查看 {pending} 条新消息 ↓
        </button>
      ) : active.length > 0 ? (
        <div className="crew-chat__activity" role="status">
          <i aria-hidden="true" />
          {active.map((agent) => agent.name).join(' / ')} 正在处理
        </div>
      ) : null}
    </section>
  )
}

export function CrewChat({ task }: { task?: Task }) {
  return <HandoffLog key={task ? task.id + '/' + task.attempt : 'idle'} task={task} />
}
