const {app,BrowserWindow,ipcMain,shell}=require('electron')
const path=require('node:path')
const {run}=require('../agents/workflow.cjs')
let windowRef, busy=false, state={phase:'idle'}
function publish(next){
  state=next
  if(windowRef && !windowRef.isDestroyed()) windowRef.webContents.send('progress',next)
}
function createWindow(){
  windowRef=new BrowserWindow({width:1300,height:850,minWidth:820,minHeight:540,title:'Stark Agency',webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
  windowRef.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  windowRef.webContents.on('will-navigate',event=>event.preventDefault())
  windowRef.loadFile(path.join(app.getAppPath(),'dist/index.html'))
}
app.whenReady().then(()=>{
  createWindow()
  app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length) createWindow()})
})
app.on('window-all-closed',()=>{if(process.platform!=='darwin' && !busy) app.quit()})
ipcMain.handle('state',()=>state)
ipcMain.handle('folder',async()=>{if(state.dir) return shell.openPath(state.dir)})
ipcMain.handle('run',async(_,config)=>{
  if(busy) throw new Error('任务正在执行')
  busy=true
  try{publish(await run(config,path.join(app.getPath('userData'),'deliveries'),publish))}
  catch(error){publish({...state,phase:'error',error:error.message})}
  finally{busy=false;if(process.platform!=='darwin'&&!BrowserWindow.getAllWindows().length)app.quit()}
})
