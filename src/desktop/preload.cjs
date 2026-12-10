const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('studio', {
  state: () => ipcRenderer.invoke('state'),
  chooseProject: () => ipcRenderer.invoke('choose-project'),
  create: (config) => ipcRenderer.invoke('create', config),
  review: (decision) => ipcRenderer.invoke('review', decision),
  retry: (task) => ipcRenderer.invoke('retry', task),
  cancel: (id) => ipcRenderer.invoke('cancel', id),
  folder: (delivery) => ipcRenderer.invoke('folder', delivery),
  listen(callback) {
    const listener = (_, snapshot) => callback(snapshot)
    ipcRenderer.on('progress', listener)
    return () => ipcRenderer.removeListener('progress', listener)
  },
})
