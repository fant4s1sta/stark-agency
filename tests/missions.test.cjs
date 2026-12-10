const { test } = require('node:test')
const assert = require('node:assert/strict')
const { tmpdir } = require('node:os')
const { mkdtemp, writeFile, readFile, rm } = require('node:fs/promises')
const path = require('node:path')
const git = require('node:util').promisify(require('node:child_process').execFile)
const { openMissions } = require('../src/desktop/missions.cjs')
const workspaces = require('../src/agents/workspace.cjs')

test('publish, request changes, review the exact revision and reopen the board', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'stark-missions-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const project = path.join(root, 'repo')
  await git('git', ['init', '--quiet', project])
  await writeFile(path.join(project, 'feature.txt'), 'before\n')
  await git('git', ['-C', project, 'add', 'feature.txt'])
  await git('git', [
    '-C',
    project,
    '-c',
    'user.name=test',
    '-c',
    'user.email=test@local',
    '-c',
    'commit.gpgsign=false',
    '-c',
    'core.hooksPath=/dev/null',
    'commit',
    '--quiet',
    '-m',
    'base',
  ])
  const deps = {
    ...workspaces,
    async execute({ workspace, feedback, previousDelivery, report }) {
      if (previousDelivery) assert.equal(await readFile(path.join(workspace, 'feature.txt'), 'utf8'), 'first')
      await writeFile(path.join(workspace, 'feature.txt'), feedback || 'first')
      await report({ role: 'delivery', status: 'done', message: '已交付' })
    },
  }
  const boardPath = path.join(root, 'state')
  const board = openMissions(boardPath, deps)
  const brief = { project, title: '一项任务', criteria: ['条件'] }
  board.create(brief)
  assert.throws(() => board.create(brief), /正在执行/)
  await board.idle()
  const [first] = board.state().tasks
  assert.equal(first.phase, 'awaiting_review')
  board.review({ id: first.id, version: 1, decision: 'rework', feedback: 'revised' })
  await board.idle()
  const [second] = board.state().tasks
  assert.equal(second.deliveries[0].decision, 'rework')
  assert.equal(second.deliveries[0].feedback, 'revised')
  assert.equal(second.deliveries.length, 2)
  assert.match(second.deliveries[1].diff, /\+revised/)
  assert.throws(() => board.review({ id: first.id, version: 1, decision: 'accept' }), /待审版本/)
  board.review({ id: first.id, version: 2, decision: 'accept' })
  await board.close()
  const reopened = openMissions(boardPath, deps)
  assert.equal(reopened.state().tasks[0].phase, 'accepted')
  assert.equal(reopened.state().tasks[0].deliveries[1].decision, 'accept')
  assert.equal(await readFile(path.join(project, 'feature.txt'), 'utf8'), 'before\n')
  await reopened.close()
})

test('cancel an executing role and retry it in a new attempt', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'stark-cancel-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const started = Promise.withResolvers()
  const deps = {
    prepare: async () => ({ cwd: root, base: 'base' }),
    execute: async ({ signal }) => {
      started.resolve()
      await new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
      )
    },
  }
  const board = openMissions(root, deps)
  board.create({ title: '取消', criteria: ['停止'], project: root })
  await started.promise
  const id = board.state().tasks[0].id
  await board.cancel(id)
  assert.equal(board.state().tasks[0].phase, 'cancelled')
  board.retry({ id })
  assert.equal(board.state().tasks[0].attempt, 2)
  await board.close()
})
