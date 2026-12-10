const { execFile, spawn } = require('node:child_process')
const { accessSync, constants, statSync } = require('node:fs')
const path = require('node:path')

const ROLE_TIMEOUT_MS = 30 * 60 * 1000
const MAX_EVENT_LENGTH = 8 * 1024 * 1024
const ephemeralSupport = new Map()

function excerpt(text, limit) {
  return text.length <= limit ? text : text.slice(0, limit) + '\n…（内容已截短）'
}

// Desktop launchers frequently omit interactive-shell or bundled-app directories from PATH.
function findCodex() {
  const name = process.platform === 'win32' ? 'codex.exe' : 'codex'
  const paths = (process.env.PATH || '')
    .split(path.delimiter)
    .filter((dir) => path.isAbsolute(dir))
    .map((dir) => path.join(dir, name))
  paths.push(
    '/opt/homebrew/bin/codex',
    '/usr/local/bin/codex',
    '/usr/lib/chatgpt/resources/codex',
    '/Applications/Codex.app/Contents/Resources/codex',
    '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex',
  )
  for (const file of paths) {
    try {
      accessSync(file, constants.X_OK)
      if (statSync(file).isFile()) return file
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) throw error
    }
  }
  throw new Error('找不到 Codex CLI。请确认桌面应用的 PATH 可找到已登录的 codex。')
}

function supportsEphemeral(program, env) {
  if (!ephemeralSupport.has(program)) {
    const probe = new Promise((resolve) => {
      const help = execFile(
        program,
        ['exec', '--help'],
        {
          env,
          timeout: 4000,
          windowsHide: true,
        },
        (error, stdout) => resolve(!error && stdout.includes('--ephemeral')),
      )
      help.stdin?.end()
    })
    ephemeralSupport.set(program, probe)
  }
  return ephemeralSupport.get(program)
}

async function runCodex({ workspace, prompt, writable, signal, onProgress }) {
  signal.throwIfAborted()
  const program = findCodex()
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[key]
  const ephemeral = await supportsEphemeral(program, env)
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const group = process.platform !== 'win32'
    const child = spawn(
      program,
      [
        'exec',
        '--json',
        ...(ephemeral ? ['--ephemeral'] : []),
        '--sandbox',
        writable ? 'workspace-write' : 'read-only',
        '-c',
        'approval_policy="never"',
        '--skip-git-repo-check',
        '-',
      ],
      { cwd: workspace, env, stdio: ['pipe', 'pipe', 'pipe'], detached: group, windowsHide: true },
    )

    let stopped = null
    let forceKill
    let stderr = ''
    let buffer = ''
    let text = ''
    let completed = false
    let failure = ''
    let lastError = ''
    let closed = false
    let progressCount = 0
    let progress = Promise.resolve()
    const commands = []

    function terminate(kind) {
      if (!child.pid) return
      try {
        if (group) process.kill(-child.pid, kind)
        else child.kill(kind)
      } catch (error) {
        if (error.code !== 'ESRCH') child.kill(kind)
      }
    }

    function stop(reason) {
      if (stopped) return
      stopped = reason instanceof Error ? reason : new Error('执行已取消')
      if (closed) return
      terminate('SIGTERM')
      forceKill = setTimeout(() => terminate('SIGKILL'), 1500)
    }

    function notify(message) {
      if (!onProgress || progressCount >= 6) return
      progressCount++
      progress = progress
        .then(() => {
          if (!stopped) return onProgress(excerpt(message, 240))
        })
        .catch(stop)
    }

    function readEvent(line) {
      let event
      try {
        event = JSON.parse(line)
      } catch {
        return
      }
      if (!event || typeof event !== 'object') return
      if (event.type === 'error') lastError = String(event.message || '')
      if (event.type === 'turn.failed') failure = String(event.error?.message || 'Codex 轮次执行失败')
      if (event.type === 'turn.completed') completed = true
      const item = event.item
      if (event.type === 'item.started' && item?.type === 'command_execution') {
        notify('开始执行 ' + item.command)
      }
      if (event.type !== 'item.completed') return
      if (item?.type === 'agent_message' && typeof item.text === 'string') text = item.text
      if (item?.type === 'file_change' && Array.isArray(item.changes) && item.changes.length) {
        notify(
          '文件变更：' +
            item.changes
              .slice(0, 3)
              .map((change) => change.path)
              .join('、'),
        )
      }
      if (item?.type === 'command_execution' && Number.isInteger(item.exit_code)) {
        notify(`退出码 ${item.exit_code} · ${item.command}`)
        commands.push({ command: excerpt(String(item.command), 260), code: item.exit_code })
        if (commands.length > 16) commands.shift()
      }
    }

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      if (stopped) return
      buffer += chunk
      let newline
      while ((newline = buffer.indexOf('\n')) !== -1) {
        readEvent(buffer.slice(0, newline))
        buffer = buffer.slice(newline + 1)
      }
      if (buffer.length > MAX_EVENT_LENGTH) stop(new Error('Codex 的单条输出过大，本轮已停止'))
    })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk).slice(-2500)
    })
    // A CLI that exits during startup can close stdin before it consumes the prompt.
    // Its exit status and stderr give a better diagnosis than EPIPE.
    child.stdin.on('error', (error) => {
      if (error.code !== 'EPIPE') stop(error)
    })
    child.on('error', (error) => {
      stopped =
        error.code === 'ENOENT'
          ? new Error('找不到 Codex CLI。请确认桌面应用的 PATH 可找到已登录的 codex。')
          : error
    })
    const abort = () => stop(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    const deadline = setTimeout(() => stop(new Error('Codex 单个角色运行超过 30 分钟')), ROLE_TIMEOUT_MS)

    child.once('close', async (code, exitSignal) => {
      closed = true
      clearTimeout(deadline)
      clearTimeout(forceKill)
      if (stopped && group) terminate('SIGKILL')
      if (buffer && !stopped) readEvent(buffer)
      await progress
      signal.removeEventListener('abort', abort)
      if (stopped) return reject(stopped)
      if (code !== 0 || failure || !completed || !text.trim()) {
        const reason = failure || lastError || stderr.trim() || '缺少完整的轮次结束事件或最终回复'
        return reject(new Error(`Codex 执行失败（${exitSignal || code}）：${excerpt(reason, 1200)}`))
      }
      // The last line carries the member's addressed handoff. Keep it on long reports as well.
      const report = text.trim()
      const bounded = report.length <= 8000
        ? report
        : report.slice(0, 7600) + '\n…（中段已截短）\n' + report.slice(-360)
      resolve({ text: bounded, commands })
    })
    child.stdin.end(prompt)
  })
}

module.exports = { runCodex }
