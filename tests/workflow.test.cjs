const assert = require('node:assert/strict')
const { once } = require('node:events')
const { mkdtemp, rm, writeFile } = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { execute } = require('../src/agents/workflow.cjs')
const { runCodex } = require('../src/agents/codex.cjs')

const task = {
  workspace: '/example',
  title: '修改登录页面',
  criteria: ['登录后记住账号', '未选中时沿用原行为'],
  feedback: '补齐取消勾选的测试',
  previousDelivery: { version: 1, head: 'abc123' },
}

test('seven-role workflow passes actual results forward and reserves writes for implementers', async () => {
  const reports = []
  const calls = []
  await execute({ ...task, report: async (event) => reports.push(event) }, async (input) => {
    calls.push(input)
    return { text: 'handoff-' + calls.length, commands: [{ command: 'node --test', code: 0 }] }
  })
  assert.deepEqual(
    reports.filter((event) => event.status === 'done').map((event) => event.role),
    ['lead', 'architect', 'backend', 'frontend', 'qa', 'review', 'delivery'],
  )
  assert.deepEqual(
    calls.map((input) => input.writable),
    [false, false, true, true, false, false, false],
  )
  assert.ok(
    calls.every(
      (input) => input.prompt.includes(task.criteria.join('\n')) && input.prompt.includes(task.feedback),
    ),
  )
  assert.match(calls[3].prompt, /handoff-3/)
  assert.match(calls[6].prompt, /handoff-6/)
  assert.match(calls[6].prompt, /退出码 0.*node --test/)
  assert.ok(reports.every((event) => !event.chat))
})

test('addressed member messages reach the next stage with both inspection results retained', async () => {
  const done = []
  const calls = {}
  const replies = {
    队长: '请核对登录流程依赖哪些存储接口。',
    方案设计: '请先补齐 storage 的读写接口。',
    后端工程师: '接口已经接好，可以连到复选框了。',
    前端工程师: '勾选和清除都已接好，麻烦核对两条路径。',
    测试工程师: '清除账号的用例通过了。',
    审查员: '恢复登录时的空值还要人工确认。',
    交付员: '请重点验收空值恢复的交互。',
  }
  const report = async (event) => {
    if (event.status === 'done') done.push(event)
    else assert.equal(event.chat, undefined)
  }
  await execute({ ...task, report }, async ({ prompt }) => {
    const name = /^你是 Stark Agency 的(.+?)。/u.exec(prompt)[1]
    calls[name] = prompt
    return {
      text: name + '完整交接。\n群聊：' + replies[name],
      commands: [{ command: 'node --test', code: 0 }],
    }
  })
  assert.deepEqual(Object.fromEntries(done.map((event) => [event.role, event.chat.to])), {
    lead: ['architect'],
    architect: ['backend'],
    backend: ['frontend'],
    frontend: ['qa', 'review'],
    qa: ['delivery'],
    review: ['delivery'],
    delivery: ['user'],
  })
  assert.match(calls['方案设计'], /给你的群聊消息（队长 → 方案设计）：请核对登录/)
  assert.match(calls['后端工程师'], /给你的群聊消息（方案设计 → 后端工程师）：请先补齐/)
  assert.ok(!calls['后端工程师'].includes(replies['队长']))
  for (const role of ['测试工程师', '审查员']) {
    assert.match(calls[role], /给你的群聊消息（前端工程师 → 测试工程师、审查员）：勾选和清除/)
  }
  assert.match(calls['交付员'], /给你的群聊消息（测试工程师 → 交付员）：清除账号/)
  assert.match(calls['交付员'], /给你的群聊消息（审查员 → 交付员）：恢复登录/)
  assert.match(calls['交付员'], /退出码 0.*node --test/)
  assert.deepEqual(done.at(-1), {
    role: 'delivery',
    status: 'done',
    message: '交付员完整交接。',
    chat: { to: ['user'], text: replies['交付员'] },
  })
})

test('missing, misplaced, empty or oversized chat text remains ordinary evidence', async () => {
  const reports = []
  const invalid = ['没写群聊', '群聊：中间引用\n正文。', '正文\n群聊：  ', '正文\n群聊：' + '字'.repeat(91)]
  let turn = 0
  await execute({ ...task, report: async (event) => reports.push(event) }, async () => ({
    text: invalid[turn++ % invalid.length],
    commands: [],
  }))
  const done = reports.filter((event) => event.status === 'done')
  assert.deepEqual(
    done.slice(0, 4).map((event) => event.message),
    invalid,
  )
  assert.ok(done.every((event) => !event.chat))
})

test('failed inspection stops the other inspection before execute returns', async () => {
  const reports = []
  let siblingFinished = false
  const runner = async ({ prompt, signal }) => {
    if (prompt.startsWith('你是 Stark Agency 的测试工程师')) throw new Error('test failed')
    if (prompt.startsWith('你是 Stark Agency 的审查员')) {
      await once(signal, 'abort')
      siblingFinished = true
      signal.throwIfAborted()
    }
    return { text: 'ok', commands: [] }
  }
  await assert.rejects(
    execute({ ...task, report: async (event) => reports.push(event) }, runner),
    /test failed/,
  )
  assert.equal(siblingFinished, true)
  assert.equal(reports.filter((event) => event.status === 'failed').length, 2)
  assert.ok(!reports.some((event) => event.role === 'delivery'))
})

test(
  'CLI adapter sends stdin and requires a completed JSONL turn plus zero exit',
  { skip: process.platform === 'win32' },
  async (t) => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'stark-fake-codex-'))
    const currentPath = process.env.PATH
    process.env.PATH = root + path.delimiter + currentPath
    t.after(async () => {
      process.env.PATH = currentPath
      await rm(root, { force: true, recursive: true })
    })
    const fake = path.join(root, 'codex')
    await writeFile(
      fake,
      `#!/bin/sh
if [ "$2" = --help ]; then echo 'Option: --ephemeral'; exit 0; fi
[ "$3" = --ephemeral ] || exit 2
IFS= read -r prompt
for n in 1 2 3 4 5 6 7 8; do
  printf '{"type":"item.started","item":{"type":"command_execution","command":"step %s"}}\\n' "$n"
done
if [ "$prompt" = wait ]; then sleep 20; exit 0; fi
printf '{"type":"item.completed","item":{"type":"agent_message","text":"%s"}}\\n' "$prompt"
[ "$prompt" = incomplete ] && exit 0
echo '{"type":"item.completed","item":{"type":"command_execution","command":"node --test","exit_code":0}}'
echo '{"type":"turn.completed"}'
[ "$prompt" = error ] && exit 3
exit 0
`,
      { mode: 0o755 },
    )
    const run = (prompt, overrides) =>
      runCodex({
        workspace: root,
        prompt,
        writable: false,
        signal: new AbortController().signal,
        ...overrides,
      })
    assert.deepEqual(await run('hello'), { text: 'hello', commands: [{ command: 'node --test', code: 0 }] })
    await assert.rejects(run('incomplete'), /缺少完整/)
    await assert.rejects(run('error'), /执行失败/)
    const progress = []
    await run('progress', {
      async onProgress(message) {
        await new Promise((resolve) => setImmediate(resolve))
        progress.push(message)
      },
    })
    assert.deepEqual(
      progress,
      [1, 2, 3, 4, 5, 6].map((n) => '开始执行 step ' + n),
    )
    const controller = new AbortController()
    await assert.rejects(
      run('wait', {
        signal: controller.signal,
        onProgress: () => controller.abort(new Error('interrupt now')),
      }),
      /interrupt now/,
    )
  },
)
