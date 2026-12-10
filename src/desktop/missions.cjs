const { randomUUID } = require('node:crypto')
const { mkdirSync } = require('node:fs')
const { mkdir } = require('node:fs/promises')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')

function field(value, name, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`请填写${name}（最多 ${max} 个字符）。`)
  }
  return value.trim()
}

function openMissions(root, { execute, prepare, capture, notify = () => {} }) {
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path.join(root, 'missions.sqlite'))
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS missions (id TEXT PRIMARY KEY, data TEXT NOT NULL)`)
  const upsert = db.prepare('INSERT OR REPLACE INTO missions (id, data) VALUES (?, ?)')
  const records = new Map()
  let revision = 0
  let active = null
  for (const row of db.prepare('SELECT data FROM missions ORDER BY rowid').all()) {
    const task = JSON.parse(row.data)
    if (task.phase === 'running') {
      task.phase = 'failed'
      task.error = '上次运行被中断。已保留交接记录，可以重新派单。'
      task.updatedAt = new Date().toISOString()
      upsert.run(task.id, JSON.stringify(task))
    }
    records.set(task.id, task)
  }

  function state() {
    return {
      revision,
      tasks: Array.from(records.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    }
  }
  function save(task) {
    task.updatedAt = new Date().toISOString()
    upsert.run(task.id, JSON.stringify(task))
    records.set(task.id, task)
    revision++
    notify(state())
  }
  function get(id) {
    const task = records.get(id)
    if (!task) throw new Error('找不到该委托。')
    return task
  }
  function ensureAvailable() {
    if (active) throw new Error('小队正在执行另一项委托，请等本轮结束。')
  }
  function versionDir(id, version) {
    return path.join(root, 'deliveries', id, String(version))
  }
  function folder({ id, version }) {
    const task = get(id)
    if (!task.deliveries.some((delivery) => delivery.version === version))
      throw new Error('找不到该交付版本。')
    return versionDir(task.id, version)
  }
  function launch(task) {
    ensureAvailable()
    const controller = new AbortController()
    const { signal } = controller
    const attempt = task.attempt + 1
    const next = { ...task, attempt, phase: 'running', error: undefined }
    const handle = { id: task.id, controller, finished: null }
    active = handle
    try {
      save(next)
    } catch (error) {
      active = null
      throw error
    }
    async function perform() {
      const dir = versionDir(task.id, attempt)
      const last = task.deliveries.at(-1)
      const previous = last && {
        cwd: path.join(versionDir(task.id, last.version), 'workspace'),
        head: last.head,
        base: last.base,
      }
      await mkdir(dir, { recursive: true, mode: 0o700 })
      const { cwd, base } = await prepare({ project: task.project, dir, previous })
      signal.throwIfAborted()
      await execute({
        title: task.title,
        project: task.project,
        criteria: task.criteria,
        feedback: task.feedback || '',
        previousDelivery: last,
        workspace: cwd,
        signal,
        report(event) {
          signal.throwIfAborted()
          const current = get(task.id)
          save({
            ...current,
            events: [...current.events, { ...event, attempt, at: new Date().toISOString() }],
          })
        },
      })
      signal.throwIfAborted()
      const evidence = await capture({ cwd, base, dir })
      signal.throwIfAborted()
      const current = get(task.id)
      const delivery = { ...evidence, version: attempt, at: new Date().toISOString() }
      save({ ...current, phase: 'awaiting_review', deliveries: [...current.deliveries, delivery] })
    }
    handle.finished = perform()
      .catch((error) => {
        const current = get(task.id)
        save({
          ...current,
          phase: signal.aborted ? 'cancelled' : 'failed',
          error: signal.aborted ? '本轮已取消。' : String(error.message || error),
        })
      })
      .finally(() => {
        if (active === handle) active = null
      })
    return handle
  }

  function create({ project, title, criteria }) {
    ensureAvailable()
    if (typeof project !== 'string' || !path.isAbsolute(project)) throw new Error('请选择本地 Git 项目。')
    if (!Array.isArray(criteria) || !criteria.length || criteria.length > 24)
      throw new Error('请填写 1 至 24 项验收条件。')
    const task = {
      id: randomUUID(),
      project,
      title: field(title, '任务目标', 4000),
      criteria: criteria.map((value) => field(value, '验收条件', 1000)),
      createdAt: new Date().toISOString(),
      attempt: 0,
      events: [],
      deliveries: [],
    }
    launch(task)
  }
  function review({ id, version, decision, feedback }) {
    const task = get(id)
    const last = task.deliveries.at(-1)
    if (task.phase !== 'awaiting_review' || !last || last.version !== version)
      throw new Error('请刷新后验收当前待审版本。')
    if (!['accept', 'rework'].includes(decision)) throw new Error('验收操作无效。')
    const note = decision === 'rework' ? field(feedback, '返工意见', 4000) : ''
    const reviewed = { ...last, decision, feedback: note, reviewedAt: new Date().toISOString() }
    const next = { ...task, feedback: note, deliveries: [...task.deliveries.slice(0, -1), reviewed] }
    if (decision === 'accept') save({ ...next, phase: 'accepted' })
    else launch(next)
  }
  function retry({ id }) {
    const task = get(id)
    if (!['failed', 'cancelled'].includes(task.phase)) throw new Error('只能重试中断的委托。')
    launch(task)
  }
  async function cancel(id) {
    if (!active || active.id !== id) throw new Error('该委托当前没有执行中的轮次。')
    const current = active
    current.controller.abort()
    await current.finished
  }
  return {
    state,
    create,
    review,
    retry,
    cancel,
    folder,
    get busy() {
      return Boolean(active)
    },
    async idle() {
      await active?.finished
    },
    async close() {
      if (active) await cancel(active.id)
      db.close()
    },
  }
}
module.exports = { openMissions }
