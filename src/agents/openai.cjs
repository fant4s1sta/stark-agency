async function modelCall(key, model, system, input) {
  const body = { model, instructions: system, input, store: false }
  const response = await fetch('https://api.openai.com/v1/responses', {
    method:'POST', signal:AbortSignal.timeout(90000),
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify(body)
  })
  if (!response.ok) throw new Error('模型请求失败（HTTP '+response.status+'），请检查密钥、模型名与网络。')
  const data = await response.json()
  if (data.status !== 'completed') {
    throw new Error('模型 '+model+' 未完成响应（'+(data.incomplete_details?.reason || data.status || '未知状态')+'）。')
  }
  // An alias may resolve to a dated snapshot of the same model.
  const reported = data.model
  const datedSnapshot = typeof reported === 'string' && reported.startsWith(model + '-') &&
    /^\d{4}-\d{2}-\d{2}$/.test(reported.slice(model.length + 1))
  if (reported !== model && !datedSnapshot) {
    throw new Error('请求模型为 '+model+'，API 返回 '+(reported || '未知模型')+'。任务已停止。')
  }
  const result = data.output?.filter(item => item.type === 'message').flatMap(item => item.content)
      .filter(part => part.type === 'output_text').map(part => part.text).join('').trim()
  if (!result) throw new Error('模型没有返回可交接的文本。')
  return result
}
module.exports = { modelCall }
