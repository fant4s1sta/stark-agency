import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CommandRoom, Portrait } from './CommandRoom'
import { CrewChat } from './CrewChat'
import {
  agents,
  agentName,
  phases,
  roleLabels,
  roleState,
  stamp,
  type Agent,
  type Brief,
  type Delivery,
  type State,
  type Task,
} from './mission'

const desktop = window.studio
type Tab = 'overview' | 'archive'
type TaskView = 'events' | 'review' | 'brief'
const empty: State = { revision: -1, tasks: [] }
const projectName = (project: string) => project.split(/[\\/]/).filter(Boolean).at(-1) || project
function Dialog({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current
    node?.showModal()
    return () => node?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={'dialog' + (wide ? ' wide' : '')}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <div className="dialog-heading">
        <h2>{title}</h2>
        <button className="icon-btn" onClick={close} aria-label="关闭">
          ×
        </button>
      </div>
      {children}
    </dialog>
  )
}
function NewTask({
  submit,
  close,
  busy,
  error,
}: {
  submit: (brief: Brief) => void
  close: () => void
  busy: boolean
  error: string
}) {
  const [project, setProject] = useState(''),
    [title, setTitle] = useState(''),
    [criteria, setCriteria] = useState('')
  const [pickError, setPickError] = useState('')
  async function pick() {
    try {
      setPickError('')
      const choice = await desktop?.chooseProject()
      if (choice) setProject(choice)
    } catch (e) {
      setPickError(String(e))
    }
  }
  const items = criteria
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  function publish(e: FormEvent) {
    e.preventDefault()
    if (project && title.trim() && items.length && !busy)
      submit({ project, title: title.trim(), criteria: items })
  }
  return (
    <Dialog title="发布委托" close={close}>
      <form onSubmit={publish} className="brief-form">
        <label>项目仓库</label>
        <button type="button" className="project-picker" disabled={!desktop || busy} onClick={pick}>
          {project || '选择本地 Git 仓库'} <span>↗</span>
        </button>
        <p className="field-note">小队从当前提交创建独立工作副本，交付后由你决定如何采用改动。</p>
        <label htmlFor="goal">任务目标</label>
        <textarea
          id="goal"
          autoFocus
          required
          maxLength={4000}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          rows={2}
          placeholder="例如：为登录页增加「记住我」选项"
        />
        <label htmlFor="criteria">
          验收条件 <small>每行一项</small>
        </label>
        <textarea
          id="criteria"
          required
          value={criteria}
          onChange={(e) => setCriteria(e.target.value)}
          rows={4}
          placeholder={'勾选后重新打开浏览器仍保持登录\n未勾选时保持原有行为'}
        />
        {(pickError || error) && (
          <p role="alert" className="warning">
            {pickError || error}
          </p>
        )}
        {!desktop && <p className="notice">当前为浏览器预览。在桌面应用中可选择仓库，并调用本机 Codex。</p>}
        <div className="actions end">
          <button type="button" onClick={close}>
            返回
          </button>
          <button
            className="primary"
            disabled={!desktop || !project || !title.trim() || !items.length || busy}
          >
            {busy ? '发布中…' : '发布给小队'} ↗
          </button>
        </div>
      </form>
    </Dialog>
  )
}
function DeliveryReview({
  task,
  delivery,
  latest,
  pending,
  canLaunch,
  respond,
  openFolder,
}: {
  task: Task
  delivery: Delivery
  latest: boolean
  pending: boolean
  canLaunch: boolean
  respond: (d: 'accept' | 'rework', v: number, f: string) => void
  openFolder: () => void
}) {
  const [feedback, setFeedback] = useState(''),
    [returning, setReturning] = useState(false)
  const canReview = latest && task.phase === 'awaiting_review'
  const events = task.events.filter(
    (e) =>
      e.attempt === delivery.version && e.status === 'done' && ['qa', 'review', 'delivery'].includes(e.role),
  )
  return (
    <section className="delivery">
      <div className="delivery-meta">
        <b>候选版本 V{delivery.version}</b>
        <span className="mono">
          {delivery.base.slice(0, 8)} → {delivery.head.slice(0, 8)}
        </span>
        <button className="link-btn" onClick={openFolder} disabled={!desktop || pending}>
          打开成果目录 ↗
        </button>
      </div>
      <h4>验收条件</h4>
      <ol className="criteria-list">
        {task.criteria.map((c, i) => (
          <li key={i}>{c}</li>
        ))}
      </ol>
      {events.map((evt) => (
        <details key={evt.role}>
          <summary>
            {agentName(evt.role)} · {agents.find((a) => a.id === evt.role)?.role}记录
          </summary>
          <pre>{evt.message}</pre>
        </details>
      ))}
      <details>
        <summary>
          文件改动 <span className="count">{delivery.files.length}</span>
        </summary>
        <pre>{delivery.files.join('\n') || '没有文件变更'}</pre>
      </details>
      <details>
        <summary>查看差异</summary>
        <pre>{delivery.diff || '两个版本之间没有文本差异。'}</pre>
      </details>
      {delivery.decision && (
        <p className="notice">
          {delivery.decision === 'accept' ? '已通过验收' : '已退回返工'}
          {delivery.feedback ? ' · ' + delivery.feedback : ''}
        </p>
      )}
      {canReview && (
        <>
          <p className="field-note">通过后将此版本登记为已验收。改动保存在独立副本中。</p>
          {returning ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (feedback.trim()) respond('rework', delivery.version, feedback.trim())
              }}
            >
              <fieldset className="criterion-picks">
                <legend>引用未通过的条件</legend>
                {task.criteria.map((criterion, i) => (
                  <button
                    key={i}
                    type="button"
                    title={criterion}
                    onClick={() =>
                      setFeedback((text) =>
                        text.includes(criterion) ? text : [text, criterion].filter(Boolean).join('\n'),
                      )
                    }
                  >
                    条件 {i + 1}
                  </button>
                ))}
              </fieldset>
              <label htmlFor="feedback">返工要求</label>
              <textarea
                id="feedback"
                autoFocus
                required
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                rows={3}
                placeholder="哪条条件未通过？请描述预期结果。"
              />
              <div className="actions">
                <button type="button" onClick={() => setReturning(false)}>
                  取消
                </button>
                <button disabled={pending || !canLaunch || !feedback.trim() || !desktop} className="primary">
                  提交返工
                </button>
              </div>
            </form>
          ) : (
            <div className="actions">
              <button onClick={() => setReturning(true)} disabled={pending || !canLaunch || !desktop}>
                要求返工
              </button>
              <button
                className="primary"
                onClick={() => respond('accept', delivery.version, '')}
                disabled={pending || !desktop}
              >
                通过验收 ✓
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
function TaskPanel({
  task,
  initialView,
  pending,
  canLaunch,
  respond,
  openFolder,
  stop,
  retry,
}: {
  initialView: TaskView
  task: Task
  pending: boolean
  canLaunch: boolean
  respond: (d: 'accept' | 'rework', v: number, f: string) => void
  openFolder: (v: number) => void
  stop: () => void
  retry: () => void
}) {
  const [view, setView] = useState<TaskView>(initialView)
  const [picked, setPicked] = useState<number | null>(null)
  const lastPhase = useRef(task.phase)
  useEffect(() => {
    if (lastPhase.current !== task.phase && task.phase === 'awaiting_review') {
      setView('review')
      setPicked(null)
    }
    lastPhase.current = task.phase
  }, [task.phase])
  const versions = [...task.deliveries].sort((a, b) => b.version - a.version)
  const delivery = versions.find((v) => v.version === picked) || versions[0]
  return (
    <section className="panel task-panel">
      <div className="task-heading">
        <span className={'phase ' + task.phase}>{phases[task.phase]}</span>
        <span className="meta">
          {projectName(task.project)}　/　第 {task.attempt} 轮
        </span>
      </div>
      <h2 className="task-title">{task.title}</h2>
      <ol className="flow-strip" aria-label="本轮协作顺序">
        {[['lead'], ['architect'], ['backend'], ['frontend'], ['qa', 'review'], ['delivery']].map((group) => (
          <li key={group[0]}>
            {group.map((role) => {
              const member = agents.find((a) => a.id === role)!
              const status = roleState(task, role)
              return (
                <span
                  key={role}
                  className={'flow-node ' + status}
                  title={member.role + ' · ' + roleLabels[status]}
                >
                  <i />
                  {member.role.replace('工程师', '').replace('员', '')}
                  <small>{roleLabels[status]}</small>
                </span>
              )
            })}
          </li>
        ))}
      </ol>
      <div className="task-nav">
        <div role="group" aria-label="任务视图">
          {(
            [
              ['events', '执行记录'],
              ['review', '交付验收'],
              ['brief', '委托详情'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              className={view === id ? 'on' : ''}
              aria-pressed={view === id}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {task.phase === 'running' && (
          <button className="link-btn danger" disabled={pending || !desktop} onClick={stop}>
            停止执行
          </button>
        )}
        {['failed', 'cancelled'].includes(task.phase) && (
          <button className="link-btn" disabled={pending || !canLaunch || !desktop} onClick={retry}>
            重新派单 ↗
          </button>
        )}
      </div>
      {task.error && (
        <p className="warning" role="alert">
          {task.error}
        </p>
      )}
      {view === 'events' && (
        <div className="event-log">
          {!task.events.length ? (
            <p className="muted">等待本轮第一条交接记录。</p>
          ) : (
            [...task.events].reverse().map((e, i) => (
              <details className="event" key={task.events.length - i}>
                <summary>
                  <time>{stamp(e.at)}</time>
                  <strong>{agentName(e.role)}</strong>
                  <span>{roleLabels[e.status]}</span>
                  <small>第 {e.attempt} 轮</small>
                </summary>
                <pre>{e.message}</pre>
              </details>
            ))
          )}
        </div>
      )}
      {view === 'brief' && (
        <div className="brief-detail">
          <h4>项目仓库</h4>
          <p className="mono">{task.project}</p>
          <h4>验收条件</h4>
          <ol className="criteria-list">
            {task.criteria.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ol>
          {task.feedback && (
            <>
              <h4>返工意见</h4>
              <p>{task.feedback}</p>
            </>
          )}
        </div>
      )}
      {view === 'review' &&
        (delivery ? (
          <>
            <label className="version-picker">
              交付记录
              <select value={delivery.version} onChange={(e) => setPicked(Number(e.target.value))}>
                {versions.map((v) => (
                  <option key={v.version} value={v.version}>
                    V{v.version} · {stamp(v.at, true)}
                  </option>
                ))}
              </select>
            </label>
            <DeliveryReview
              key={delivery.version}
              task={task}
              delivery={delivery}
              latest={delivery === versions[0]}
              pending={pending}
              canLaunch={canLaunch}
              respond={respond}
              openFolder={() => openFolder(delivery.version)}
            />
          </>
        ) : (
          <p className="muted padded">小队提交候选版本后，可在这里核对改动和审查记录。</p>
        ))}
    </section>
  )
}
export default function App() {
  const [state, setState] = useState<State>(empty),
    [tab, setTab] = useState<Tab>('overview'),
    [chosen, setChosen] = useState<string | null>(null)
  const [form, setForm] = useState(false),
    [agent, setAgent] = useState<Agent | null>(null),
    [stop, setStop] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState('')
  const [taskView, setTaskView] = useState<TaskView | null>(null)
  const [filter, setFilter] = useState('all'),
    [search, setSearch] = useState('')
  const lock = useRef(false)
  useEffect(() => {
    if (!desktop) return
    let live = true
    const update = (value: State) => {
      if (live) setState((prev) => (value.revision >= prev.revision ? value : prev))
    }
    const off = desktop.listen(update)
    desktop
      .state()
      .then(update)
      .catch((e) => {
        if (live) setError(String(e))
      })
    return () => {
      live = false
      off()
    }
  }, [])
  const tasks = [...state.tasks].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const active = tasks.find((t) => t.phase === 'running')
  const task = tasks.find((t) => t.id === chosen) || active || tasks[0]
  const filtered = tasks.filter(
    (t) =>
      (filter === 'all' || t.phase === filter) &&
      (t.title + ' ' + t.project).toLowerCase().includes(search.toLowerCase()),
  )
  async function act(work: () => Promise<void>, ok?: () => void) {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setError('')
    try {
      await work()
      ok?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      lock.current = false
      setPending(false)
    }
  }
  function create(brief: Brief) {
    if (desktop)
      void act(
        () => desktop.create(brief),
        () => {
          setForm(false)
          setTab('overview')
          setChosen(null)
        },
      )
  }
  function openTask(id: string) {
    setChosen(id)
    setTab('overview')
  }
  const agentEvents =
    task?.events
      .filter((e) => e.role === agent?.id && e.attempt === task.attempt)
      .slice()
      .reverse() || []
  const doneRoles = agents.filter((a) => roleState(task, a.id) === 'done').length
  const lastDelivery = task?.deliveries.at(-1)
  const newButton = (
    <button
      className="primary new-task"
      onClick={() => {
        setForm(true)
        setError('')
      }}
      disabled={Boolean(active) || pending}
    >
      <b>＋</b> 发布委托
    </button>
  )
  return (
    <div className="app">
      <header className="appbar">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <b>
            STARK<span>AGENCY</span>
          </b>
        </div>
        <nav aria-label="主导航">
          {(
            [
              ['overview', '工作台'],
              ['archive', '委托档案'],
            ] as const
          ).map(([id, name]) => (
            <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
              {name}
            </button>
          ))}
        </nav>
        <span className="runtime">
          <i className={desktop ? 'green-dot' : 'neutral-dot'} />
          {desktop ? '本机工作室' : '浏览器预览'}
        </span>
      </header>
      <main className={'screen ' + tab}>
        <div className="page-heading">
          <h1>{tab === 'overview' ? '小队指挥中心' : '委托档案'}</h1>
          {newButton}
        </div>
        {error && !form && !taskView && (
          <p role="alert" className="warning global-error">
            {error}
            <button aria-label="关闭错误" onClick={() => setError('')}>
              ×
            </button>
          </p>
        )}
        {tab === 'overview' ? (
          <>
            <div className="dashboard">
              <section className="base" aria-labelledby="base-title">
                <header className="base-head">
                  <h2 id="base-title">
                    <span className="map-glyph" aria-hidden="true">
                      ⌖
                    </span>{' '}
                    小队基地
                  </h2>
                  <span className="crew-total">
                    <strong>07</strong> 名成员
                  </span>
                </header>
                <CommandRoom task={task} selectAgent={setAgent} />
                <div className="roster" aria-label="小队成员">
                  {agents.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => setAgent(a)}
                      title={a.name + ' · ' + a.role + ' · ' + roleLabels[roleState(task, a.id)]}
                      aria-label={a.name + '，' + a.role + '，' + roleLabels[roleState(task, a.id)]}
                    >
                      <span className="roster-id">
                        <i style={{ background: a.color }} />
                        {a.name}
                      </span>
                      <span className="roster-job">{a.role}</span>
                    </button>
                  ))}
                </div>
              </section>
              <CrewChat task={task} />
            </div>
            <section className={'mission-dock ' + (task?.phase || 'idle')} aria-label="当前委托">
              <div className="dock-info">
                <div className="dock-caption">
                  {chosen ? '所选委托' : '当前委托'}{' '}
                  {task && <span className={'phase ' + task.phase}>{phases[task.phase]}</span>}
                </div>
                <h2 className="dock-title" title={task?.title}>
                  {task?.title || '等待第一份委托'}
                </h2>
                <p className="dock-meta">
                  {task ? (
                    <>
                      {projectName(task.project)} <span>／</span> 第 {task.attempt} 轮 <span>／</span>{' '}
                      {task.criteria.length} 项验收条件
                    </>
                  ) : (
                    '选择本地仓库，写下目标与验收条件。'
                  )}
                </p>
              </div>
              {task && (
                <>
                  <div className="handoff-meter" aria-label={'已交接 ' + doneRoles + ' 名成员，共七名'}>
                    <div>
                      <span>本轮交接</span>
                      <b>
                        {doneRoles}
                        <em> / 7</em>
                      </b>
                    </div>
                    <div className="meter-bars" aria-hidden="true">
                      {['lead', 'architect', 'backend', 'frontend', 'qa', 'review', 'delivery'].map((id) => (
                        <i key={id} className={roleState(task, id)} />
                      ))}
                    </div>
                  </div>
                  <div className="dock-actions">
                    <button className="link-btn records-btn" onClick={() => setTaskView('events')}>
                      执行记录
                    </button>
                    <button
                      className="dock-open"
                      onClick={() => setTaskView(lastDelivery ? 'review' : 'brief')}
                    >
                      {task.phase === 'awaiting_review' ? '验收成果' : lastDelivery ? '查看交付' : '委托详情'}{' '}
                      <span aria-hidden="true">↗</span>
                    </button>
                  </div>
                </>
              )}
            </section>
          </>
        ) : (
          <section className="panel archive">
            <div className="archive-tools">
              <h2>
                所有委托 <span className="count">{tasks.length}</span>
              </h2>
              <input
                aria-label="搜索委托"
                placeholder="搜索目标或项目"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select aria-label="按状态筛选" value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="all">所有状态</option>
                {Object.entries(phases).map(([v, l]) => (
                  <option value={v} key={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            {filtered.length ? (
              filtered.map((t) => (
                <button className="archive-row" key={t.id} onClick={() => openTask(t.id)}>
                  <span className={'phase ' + t.phase}>{phases[t.phase]}</span>
                  <span>
                    <strong>{t.title}</strong>
                    <small>
                      {projectName(t.project)} · 第 {t.attempt} 轮
                    </small>
                  </span>
                  <time>{stamp(t.createdAt, true)}</time>
                  <b>↗</b>
                </button>
              ))
            ) : (
              <div className="archive-empty">
                <h3>{tasks.length ? '没有匹配的委托' : '尚无委托记录'}</h3>
                <p>
                  {tasks.length ? '调整搜索或筛选条件。' : '发布第一张委托后，可在这里追溯执行和验收记录。'}
                </p>
              </div>
            )}
          </section>
        )}
      </main>
      {task && taskView && (
        <Dialog
          wide
          title="委托工作单"
          close={() => {
            if (!pending) setTaskView(null)
          }}
        >
          {error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
          <TaskPanel
            key={task.id + '-' + taskView}
            task={task}
            initialView={taskView}
            pending={pending}
            canLaunch={!active}
            stop={() => setStop(true)}
            retry={() => desktop && void act(() => desktop.retry({ id: task.id }))}
            openFolder={(version) => desktop && void act(() => desktop.folder({ id: task.id, version }))}
            respond={(decision, version, feedback) =>
              desktop && void act(() => desktop.review({ id: task.id, version, decision, feedback }))
            }
          />
        </Dialog>
      )}
      {form && (
        <NewTask
          submit={create}
          close={() => {
            if (!pending) setForm(false)
          }}
          busy={pending}
          error={error}
        />
      )}
      {agent && (
        <Dialog title={agent.name + ' · ' + agent.role} close={() => setAgent(null)}>
          <div className="agent-bio">
            <span className="agent-large">
              <Portrait agent={agent} />
            </span>
            <p>{agent.job}</p>
          </div>
          <h4>本轮交接记录</h4>
          {agentEvents.length ? (
            agentEvents.map((e, i) => (
              <div key={i} className="agent-entry">
                <b>
                  {roleLabels[e.status]}　<time>{stamp(e.at)}</time>
                </b>
                <pre>{e.message}</pre>
              </div>
            ))
          ) : (
            <p className="muted">此成员尚无本轮记录。</p>
          )}
        </Dialog>
      )}
      {stop && task && (
        <Dialog title="停止当前执行？" close={() => setStop(false)}>
          <p>已产生的交接记录将保留，可在委托详情中重新派单。</p>
          <div className="actions end">
            <button onClick={() => setStop(false)}>继续执行</button>
            <button
              className="destructive"
              onClick={() => {
                setStop(false)
                if (desktop) void act(() => desktop.cancel(task.id))
              }}
            >
              停止执行
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
