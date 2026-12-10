const { runCodex } = require('./codex.cjs')

const STAGES = [['lead'], ['architect'], ['backend'], ['frontend'], ['qa', 'review'], ['delivery']]

const ROLES = {
  lead: ['队长', '阅读委托、验收条件与现状，明确职责、依赖、验收证据和最短可行计划。'],
  architect: ['方案设计', '读取队长的计划与实际仓库，确定受影响文件、接口约定和边界行为，并分配实现范围。'],
  backend: [
    '后端工程师',
    '根据计划实际修改数据、服务、核心逻辑及相关测试；保持前端约定。无需后端改动时，核实后说明原因。',
  ],
  frontend: [
    '前端工程师',
    '检查后端已交付的改动，实际完成用户界面、交互或客户端集成及相关测试。无需前端改动时，核实后说明原因。',
  ],
  qa: [
    '测试工程师',
    '检查工作区的最终改动，尽可能运行与验收条件有关的已有检查，逐项给出结果和证据。写明无法运行的检查及原因。',
  ],
  review: [
    '审查员',
    '独立阅读最终工作区的实际改动，包括新增文件；按验收条件查找具体缺陷，给出文件位置与阻塞问题。',
  ],
  delivery: [
    '交付员',
    '结合实际改动、测试结果和审查意见，逐项汇总可验收的证据、已知缺口和复核方式，交给用户作决定。',
  ],
}

function audience(ids) {
  return ids.map((id) => (id === 'user' ? '委托人' : ROLES[id][0])).join('、')
}

function readHandoff(text, recipients) {
  const lastBreak = text.trimEnd().lastIndexOf('\n')
  const lastLine = text.slice(lastBreak + 1).trim()
  const brief = /^群聊[：:][ \t]*(.+)$/u.exec(lastLine)?.[1].trim()
  if (!brief || Array.from(brief).length > 90) return { message: text }
  return { message: text.slice(0, lastBreak + 1).trimEnd() || brief, chat: { to: recipients, text: brief } }
}

function formatPrompt(task, role, handoffs, recipients) {
  const [name, assignment] = ROLES[role]
  const parts = [
    `你是 Stark Agency 的${name}。本轮职责：${assignment}`,
    '请仅在当前任务工作区内处理委托。应用负责保存交付版本。不要提交、更改分支、推送或发布。',
    '把已执行的操作和仍待验证的内容写清楚。结束时用中文给下一位成员留下简短、具体的交接记录。',
    '委托：\n' + task.title,
    '验收条件：\n' + (Array.isArray(task.criteria) ? task.criteria.join('\n') : task.criteria),
  ]
  if (task.feedback) parts.push('本轮返工要求：\n' + task.feedback)
  if (task.previousDelivery) {
    const { version, head } = task.previousDelivery
    parts.push(`此前交付：第 ${version} 版，候选版本 ${head}。请基于当前工作区落实返工要求。`)
  }
  for (const [id, handoff] of handoffs) {
    parts.push(`${ROLES[id][0]}工作记录：\n${handoff.message}`)
    if (handoff.chat?.to.includes(role)) {
      parts.push(`给你的群聊消息（${ROLES[id][0]} → ${audience(handoff.chat.to)}）：${handoff.chat.text}`)
    }
  }
  parts.push(
    `在工作记录之后另起最后一行，以“群聊：”开头，直接对${audience(recipients)}说一句不超过90个字的中文。` +
      '用自己的口吻交代这次的具体结果、需要接手的事或仍待确认的问题；只说有依据的内容。',
  )
  return parts.join('\n\n')
}

async function execute(task, runner = runCodex) {
  const controller = new AbortController()
  const signal = task.signal ? AbortSignal.any([task.signal, controller.signal]) : controller.signal
  const handoffs = new Map()

  async function perform(role, recipients) {
    signal.throwIfAborted()
    const [name] = ROLES[role]
    await task.report({ role, status: 'running', message: `${name}已接单` })
    try {
      signal.throwIfAborted()
      const result = await runner({
        workspace: task.workspace,
        prompt: formatPrompt(task, role, handoffs, recipients),
        writable: role === 'backend' || role === 'frontend',
        signal,
        onProgress: (message) => task.report({ role, status: 'running', message }),
      })
      signal.throwIfAborted()
      const handoff = readHandoff(result.text, recipients)
      if (role === 'qa' && result.commands.length) {
        const evidence = result.commands.map(({ command, code }) => `[退出码 ${code}] ${command}`)
        handoff.message += '\n\nCodex CLI 记录的最近命令：\n' + evidence.join('\n')
      }
      handoffs.set(role, handoff)
      await task.report({ role, status: 'done', ...handoff })
    } catch (error) {
      await task.report({ role, status: 'failed', message: String(error.message || error).slice(0, 1600) })
      throw error
    }
  }

  for (const [index, stage] of STAGES.entries()) {
    const recipients = STAGES[index + 1] || ['user']
    // Wait for all members to stop before advancing or returning a failed stage.
    const members = stage.map((role) =>
      perform(role, recipients).catch((error) => {
        if (!controller.signal.aborted) controller.abort(error)
        throw error
      }),
    )
    const results = await Promise.allSettled(members)
    const failure = results.find((result) => result.status === 'rejected')
    if (failure) throw controller.signal.reason || failure.reason
  }
}

module.exports = { execute }
