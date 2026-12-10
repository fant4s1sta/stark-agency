const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { prepare, capture } = require('../src/agents/workspace.cjs')

const exec = promisify(execFile)
async function git(cwd, ...args) {
  const result = await exec('git', ['-c', 'user.name=Test', '-c', 'user.email=t@example.invalid', ...args], {
    cwd,
  })
  return result.stdout.trimEnd()
}

async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agency-workspace-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const project = path.join(root, 'source')
  await fs.mkdir(project)
  await git(project, 'init', '-b', 'original', '--template=')
  await fs.writeFile(path.join(project, 'original.txt'), 'original\n')
  await git(project, 'add', 'original.txt')
  await git(project, 'commit', '-m', 'base')
  const dir = path.join(root, 'v1')
  await fs.mkdir(dir)
  return { root, project, dir }
}

test('isolated deliveries preserve original and rework from frozen candidate', async (t) => {
  const { root, project, dir } = await setup(t)
  await fs.writeFile(path.join(project, 'original.txt'), 'unsaved user change\n')
  const before = await git(project, 'status', '--porcelain=v1')
  const original = await git(project, 'rev-parse', 'HEAD')
  const first = await prepare({ project, dir })
  assert.equal(first.base, original)
  assert.equal(await git(first.cwd, 'remote'), '')
  assert.equal(await fs.readFile(path.join(first.cwd, 'original.txt'), 'utf8'), 'original\n')
  await fs.unlink(path.join(first.cwd, 'original.txt'))
  await fs.writeFile(path.join(first.cwd, 'report.md'), 'done\n')
  await git(first.cwd, 'add', '-A')
  await git(first.cwd, 'commit', '-m', 'agent implementation')
  await fs.writeFile(path.join(first.cwd, '证据.txt'), 'evidence\n')
  const v1 = await capture({ ...first, dir })
  assert.deepEqual(v1.files.sort(), ['original.txt', 'report.md', '证据.txt'].sort())
  assert.equal(await fs.readFile(path.join(dir, 'changes.patch'), 'utf8'), v1.diff)
  assert.notEqual(v1.head, original)
  await fs.writeFile(path.join(first.cwd, 'report.md'), 'changed after delivery')
  const dir2 = path.join(root, 'v2')
  await fs.mkdir(dir2)
  const second = await prepare({ project, dir: dir2, previous: { ...v1, cwd: first.cwd } })
  assert.equal(await git(second.cwd, 'rev-parse', 'HEAD'), v1.head)
  assert.equal(await fs.readFile(path.join(second.cwd, 'report.md'), 'utf8'), 'done\n')
  await fs.writeFile(path.join(second.cwd, 'report.md'), 'reworked\n')
  const v2 = await capture({ ...second, dir: dir2 })
  assert.equal(v2.base, original)
  assert.deepEqual(v2.files.sort(), v1.files.sort())
  assert.match(v2.diff, /reworked/)
  assert.equal(await git(project, 'rev-parse', 'HEAD'), original)
  assert.equal(await git(project, 'branch', '--show-current'), 'original')
  assert.equal(await git(project, 'status', '--porcelain=v1'), before)
})

test('unchanged delivery keeps starting commit and empty evidence', async (t) => {
  const { project, dir } = await setup(t)
  const first = await prepare({ project, dir })
  const delivery = await capture({ ...first, dir })
  assert.equal(delivery.base, delivery.head)
  assert.deepEqual(delivery.files, [])
  assert.equal(delivery.diff, '')
})

test('full binary and large text evidence persists outside of bounded UI preview', async (t) => {
  const { project, dir } = await setup(t)
  const first = await prepare({ project, dir })
  await fs.writeFile(
    path.join(first.cwd, 'large.txt'),
    'content\n'.repeat(22000) + 'final line in the file\n',
  )
  await fs.writeFile(path.join(first.cwd, 'bin'), Buffer.from([0, 1, 255]))
  const delivery = await capture({ ...first, dir })
  assert.ok(delivery.diff.length < 100000)
  assert.match(delivery.diff, /完整补丁/)
  const patch = await fs.readFile(path.join(dir, 'changes.patch'), 'utf8')
  assert.match(patch, /GIT binary patch/)
  assert.match(patch, /final line in the file/)
})

test('rejects artifact directory nested inside the source Git repository', async (t) => {
  const { project } = await setup(t)
  const dir = path.join(project, 'artifacts')
  await fs.mkdir(dir)
  await assert.rejects(prepare({ project, dir }), /目录重叠/)
  assert.deepEqual(await fs.readdir(dir), [])
})
