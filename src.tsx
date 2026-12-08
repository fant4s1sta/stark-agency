import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {studioScene,type Member} from './scene'
import './style.css'
type Run={phase:string,before?:string,after?:string,review?:string,dir?:string,error?:string}
const modelOptions = [
  ['gpt-6.2-sol', 'GPT-6.2 Sol'],
  ['gpt-6.2-astra', 'GPT-6.2 Astra'],
  ['gpt-6.1-terra', 'GPT-6.1 Terra'],
  ['gpt-6.1-sol', 'GPT-6.1 Sol'],
  ['gpt-6-astra', 'GPT-6 Astra'],
  ['gpt-6-sol', 'GPT-6 Sol'],
  ['gpt-6-luna', 'GPT-6 Luna'],
] as const
type Config={key:string,developer:string,reviewer:string}
declare global{interface Window{studio?:{state:()=>Promise<Run>,run:(c:Config)=>Promise<void>,listen:(f:(s:Run)=>void)=>()=>void,folder:()=>Promise<string>}}}
const phases:Record<string,string>={idle:'待命',develop:'开发中',review:'评审中',done:'评审完成',error:'执行中断'}
const before='export function filterOrders(orders, status) {\n  return orders.filter(order => order.status === status);\n}'
const after=before.replace('  return orders.filter','  if (status === "") return orders;\n  return orders.filter')
function App(){
  const host=useRef<HTMLDivElement>(null),world=useRef<ReturnType<typeof studioScene>|null>(null)
  const [member,setMember]=useState<Member>('Jarvis'),[panel,setPanel]=useState(false),[settings,setSettings]=useState(false)
  const [run,setRun]=useState<Run>({phase:'idle'}),[mode,setMode]=useState(''),[error,setError]=useState(''),[detail,setDetail]=useState(false)
  const [config,setConfig]=useState<Config>({key:'',developer:'gpt-6.2-sol',reviewer:'gpt-6.2-sol'})
  const timers=useRef<number[]>([]),pending=useRef(false)
  const busy=['develop','review'].includes(run.phase)
  function choose(m:Member){setMember(m);setPanel(true)}
  useEffect(()=>{
    try{world.current=studioScene(host.current!,choose)}catch{setError('3D 场景启动失败，请检查图形加速。')}
    const apply=(s:Run)=>{setRun(s);if(s.phase!=='idle')setMode('模型任务')}
    const off=window.studio?.listen(apply)
    window.studio?.state().then(apply)
    return ()=>{world.current?.dispose();off?.();timers.current.forEach(clearTimeout)}
  },[])
  useEffect(()=>{world.current?.setState(member,run.phase)},[member,run.phase])
  function demonstrate(){
    setMode('演示回放');setRun({phase:'develop',before});choose('DUM-E');setDetail(false)
    timers.current=[window.setTimeout(()=>{setRun({phase:'review',before,after});choose('Jarvis')},1900),window.setTimeout(()=>setRun({phase:'done',before,after,review:'示例结论：空字符串分支返回全部订单，非空状态沿用原有筛选条件。'}),4900)]
  }
  async function execute(e:React.FormEvent){
    e.preventDefault();if(!window.studio||pending.current||busy)return
    pending.current=true;setSettings(false);setMode('模型任务');choose('DUM-E');setDetail(false)
    try{await window.studio.run(config)}catch{setError('桌面运行时连接失败。')}finally{pending.current=false}
  }
  return <main>
    <header><span className="brandmark">S</span><strong>Stark Agency</strong><span className="separator">/</span><span>工作室</span><button className="config" disabled={busy} onClick={()=>setSettings(true)}>模型设置</button></header>
    <section className="viewport"><div ref={host} className="canvas"/><div className="title"><small>ENGINEERING STUDIO</small><h1>协作工作室</h1><span>开发与评审 · 双成员工位</span></div>
    <div className="members">{(['Jarvis','DUM-E'] as Member[]).map(m=><button key={m} onClick={()=>choose(m)}><i className={m==='Jarvis'?'green':'amber'}/>{m}</button>)}</div>
    <button className="reset" onClick={()=>world.current?.reset()}>⌖　回到全景</button>
    <div className="hint">拖动旋转　·　滚动或双指缩放</div>
    {panel&&<aside><button className="close" onClick={()=>setPanel(false)} aria-label="关闭成员详情">×</button><small>团队成员</small><h2>{member}</h2><p>{member==='Jarvis'?'代码评审官':'全栈开发'}</p><hr/><strong>订单筛选</strong><p>{member==='Jarvis'?(run.review|| (run.phase==='review'?'已收到修改后的模块，正在审查。':'负责核对修改前后的筛选行为。')):'修复空状态筛选，保留原有订单顺序。'}</p>{run.after&&<button onClick={()=>setDetail(true)}>查看交接内容 ↗</button>}</aside>}
    </section>
    <footer><div><small>{mode||'当前任务'}　·　{phases[run.phase]}</small><h3>修复订单状态筛选</h3></div><div className="buttons"><button disabled={busy} onClick={demonstrate}>播放演示</button><button className="primary" disabled={busy} onClick={()=>setSettings(true)}>运行模型任务 ↗</button></div></footer>
    {(run.error||error)&&<div role="alert" className="alert">{run.error||error}</div>}
    {(settings||detail)&&<div className="veil"><section className="dialog"><button className="close" onClick={()=>{setSettings(false);setDetail(false)}} aria-label="关闭">×</button>{settings?<form onSubmit={execute}><small>成员配置</small><h2>运行模型任务</h2><p>使用 OpenAI API 完成一次真实开发与评审。密钥仅在当前窗口会话中使用。</p>
    <label>API 密钥<input required type="password" placeholder="输入密钥" value={config.key} onChange={e=>setConfig({...config,key:e.target.value})}/></label>
    {(['developer','reviewer'] as const).map(k=><React.Fragment key={k}>
      <label>{k==='developer'?'DUM-E · 开发模型':'Jarvis · 评审模型'}
        <select value={config[k]} onChange={e=>setConfig({...config,[k]:e.target.value})}>
          {modelOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
    </React.Fragment>)}
    <button className="primary" disabled={!window.studio||busy}>开始开发与评审</button>{!window.studio&&<p>请在桌面应用中运行真实任务。浏览器支持场景和演示回放。</p>}</form>:<><small>{mode}</small><h2>交接记录</h2><h4>原文件</h4><pre>{run.before}</pre><h4>DUM-E 的修改</h4><pre>{run.after}</pre><h4>Jarvis 的评审</h4><p>{run.review||'评审中…'}</p>{run.dir&&<button onClick={()=>window.studio?.folder()}>打开产物目录 ↗</button>}</>}</section></div>}
  </main>
}
createRoot(document.getElementById('root')!).render(<App/>)
