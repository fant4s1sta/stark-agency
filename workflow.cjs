const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const original = 'export function filterOrders(orders, status) {\n  return orders.filter(order => order.status === status);\n}\n'
const task = '修复订单筛选：status 为空字符串时返回全部订单，其他情况保持原有筛选行为。'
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
async function run({key,developer,reviewer},root,notify,call=modelCall) {
  if (![key,developer,reviewer].every(v=>typeof v==='string' && v.trim())) throw new Error('请填写密钥及两个模型名。')
  const dir=path.join(root,randomUUID())
  await fs.mkdir(dir,{recursive:true})
  const save=async(name,value)=>fs.writeFile(path.join(dir,name),value,'utf8')
  await save('before.mjs',original)
  notify({phase:'develop',before:original,dir})
  const result=await call(key,developer,'你是全栈开发 DUM-E。仅返回修改后的完整 JavaScript 模块，保留导出函数签名。',task+'\n'+original)
  const after=result.replace(/^\x60{3}(?:javascript|js)?\s*\n/i,'').replace(/\n\x60{3}$/,'').trim()+'\n'
  if(after===original) throw new Error('开发成员没有产生改动。')
  await save('after.mjs',after)
  const artifact=await fs.readFile(path.join(dir,'after.mjs'),'utf8')
  notify({phase:'review',before:original,after:artifact,dir})
  const review=await call(key,reviewer,'你是独立评审官 Jarvis。按需求审查实际变更，指出证据、边界行为和结论（通过或需修改）。不要声称运行过测试。',task+'\n原文件：\n'+original+'\n修改后：\n'+artifact)
  await save('review.txt',review)
  return {phase:'done',before:original,after:artifact,review,dir}
}
module.exports={run}
