const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('studio',{
  run:config=>ipcRenderer.invoke('run',config),
  state:()=>ipcRenderer.invoke('state'),
  folder:()=>ipcRenderer.invoke('folder'),
  listen:callback=>{const listener=(_,s)=>callback(s);ipcRenderer.on('progress',listener);return ()=>ipcRenderer.removeListener('progress',listener)}
})
