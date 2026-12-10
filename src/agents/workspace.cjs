const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { execFile, spawn } = require('node:child_process')
const { promisify } = require('node:util')

const exec = promisify(execFile)
const gitOptions = [
  '-c',
  'core.hooksPath=' + os.devNull,
  '-c',
  'core.fsmonitor=false',
  '-c',
  'core.quotePath=false',
  '-c',
  'gc.auto=0',
  '-c',
  'user.name=Stark Agency',
  '-c',
  'user.email=local@stark.invalid',
]

function options(cwd) {
  // Repository selection, identities and transport must not inherit the launching shell's Git overrides.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)))
  return {
    cwd,
    windowsHide: true,
    env: {
      ...env,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: os.devNull,
      GIT_ATTR_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
      GIT_ALLOW_PROTOCOL: 'file',
      GIT_LFS_SKIP_SMUDGE: '1',
    },
  }
}

async function git(cwd, ...args) {
  try {
    const { stdout } = await exec('git', [...gitOptions, ...args], options(cwd))
    return stdout.trimEnd()
  } catch (error) {
    throw new Error(error.stderr?.trim() || error.message)
  }
}

function commitId(value) {
  if (typeof value !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value))
    throw new Error('候选版本缺少有效的 Git 提交编号。')
  return value
}

function contains(parent, child) {
  const rel = path.relative(parent, child)
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel))
}

// This repository belongs to the task service. It never uses the agent checkout's index, hooks or config.
const candidateStore = (dir) => path.join(dir, 'candidate.git')
const candidateRef = 'refs/heads/candidate'

async function prepare({ project, dir, previous = null }) {
  const destination = await fs.realpath(dir)
  const cwd = path.join(destination, 'workspace')
  let source, head, base
  if (previous) {
    source = candidateStore(path.dirname(previous.cwd))
    head = commitId(previous.head)
    base = commitId(previous.base)
    if (!(await fs.lstat(source)).isDirectory()) throw new Error('缺少上一轮候选版本。')
  } else {
    source = await fs.realpath(await git(project, 'rev-parse', '--show-toplevel'))
    head = commitId(await git(source, 'rev-parse', '--verify', 'HEAD^{commit}'))
    base = head
  }
  if (contains(source, destination) || contains(destination, source))
    throw new Error('项目目录与任务产物目录重叠，请选择独立的 Git 仓库。')

  const store = candidateStore(destination)
  await fs.mkdir(store, { mode: 0o700 })
  const format = head.length === 64 ? 'sha256' : 'sha1'
  await git(
    destination,
    'init',
    '--bare',
    '--template=',
    '--initial-branch=candidate',
    '--object-format=' + format,
    store,
  )
  await git(
    store,
    'fetch',
    '--no-tags',
    '--no-recurse-submodules',
    '--no-write-fetch-head',
    '--',
    source,
    head,
  )
  await git(store, 'update-ref', candidateRef, head)
  await git(store, 'rev-parse', '--verify', base + '^{commit}')
  // Transport copies objects (including the base), without source config, alternates or hard links.
  await git(
    destination,
    'clone',
    '--no-local',
    '--no-tags',
    '--single-branch',
    '--no-checkout',
    '--template=',
    '--',
    store,
    cwd,
  )
  await git(cwd, 'remote', 'remove', 'origin')
  await git(cwd, 'checkout', '--detach', head)
  return { cwd, base }
}

async function gitToFile(cwd, args, file) {
  // Exclusive creation also prevents a pre-existing symlink from redirecting the evidence.
  const handle = await fs.open(file, 'wx', 0o600)
  try {
    await new Promise((resolve, reject) => {
      const child = spawn('git', [...gitOptions, ...args], {
        ...options(cwd),
        stdio: ['ignore', handle.fd, 'pipe'],
      })
      let stderr = ''
      child.stderr.setEncoding('utf8')
      child.stderr.on('data', (chunk) => {
        stderr = (stderr + chunk).slice(-8192)
      })
      child.once('error', reject)
      child.once('close', (code) =>
        code === 0 ? resolve() : reject(new Error(stderr.trim() || '导出 Git 差异失败。')),
      )
    })
  } finally {
    await handle.close()
  }
}

async function preview(file, maxBytes) {
  const handle = await fs.open(file, 'r')
  try {
    const size = (await handle.stat()).size
    const buffer = Buffer.alloc(Math.min(size, maxBytes))
    const { bytesRead } = await handle.read(buffer)
    return { text: buffer.toString('utf8', 0, bytesRead), truncated: size > bytesRead }
  } finally {
    await handle.close()
  }
}

async function capture({ cwd, base, dir }) {
  commitId(base)
  const destination = await fs.realpath(dir)
  const store = candidateStore(destination)
  if (
    (await fs.realpath(cwd)) !== path.join(destination, 'workspace') ||
    !(await fs.lstat(store)).isDirectory()
  )
    throw new Error('任务工作区位置已变化。')

  const storeArgs = ['--git-dir=' + store, '--work-tree=' + cwd]
  const snapshot = (...args) => git(cwd, ...storeArgs, ...args)
  let head = commitId(await snapshot('rev-parse', candidateRef))
  await snapshot('read-tree', head)
  await snapshot('add', '--all', '--', '.')
  const tree = await snapshot('write-tree')
  if (tree !== (await snapshot('rev-parse', head + '^{tree}'))) {
    const next = commitId(await snapshot('commit-tree', tree, '-p', head, '-m', 'Stark Agency delivery'))
    await snapshot('update-ref', candidateRef, next, head)
    head = next
  }

  const diffArgs = ['--git-dir=' + store, 'diff', '--no-ext-diff', '--no-textconv', '--no-color']
  const patchFile = path.join(destination, 'changes.patch')
  const listFile = path.join(destination, 'files.txt')
  await gitToFile(destination, [...diffArgs, '--binary', '--full-index', base, head, '--'], patchFile)
  await gitToFile(destination, [...diffArgs, '--name-only', base, head, '--'], listFile)
  const patch = await preview(patchFile, 96 * 1024)
  const list = await preview(listFile, 64 * 1024)
  const paths = list.text.split('\n')
  paths.pop() // Last entry is empty or cut short. Git quotes filenames containing embedded newlines.
  const files = paths.slice(0, 500)
  let diff = patch.text
  if (patch.truncated) diff += '\n… 界面仅显示部分差异，完整补丁见 changes.patch。'
  if (list.truncated || paths.length > files.length) diff += '\n… 界面仅显示部分路径，完整清单见 files.txt。'
  return { base, head, diff, files }
}

module.exports = { prepare, capture }
