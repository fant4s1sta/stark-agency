const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron')
const { realpath } = require('node:fs/promises')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { execute } = require('../agents/workflow.cjs')
const { prepare, capture } = require('../agents/workspace.cjs')
const { openMissions } = require('./missions.cjs')

const git = promisify(execFile)
const selectedProjects = new Set()
let windowRef
let missions
let closing = false

function createWindow() {
  windowRef = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 860,
    minHeight: 620,
    title: 'Stark Agency',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  windowRef.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  windowRef.webContents.on('will-navigate', (event) => event.preventDefault())
  windowRef.on('closed', () => {
    windowRef = undefined
  })
  windowRef.loadFile(path.join(app.getAppPath(), 'dist/index.html'))
}

function handle(channel, action) {
  ipcMain.handle(channel, (event, ...args) => {
    if (
      !windowRef ||
      event.sender !== windowRef.webContents ||
      event.senderFrame !== windowRef.webContents.mainFrame ||
      closing
    ) {
      throw new Error('桌面窗口未连接。')
    }
    return action(...args)
  })
}

async function chooseProject() {
  const { canceled, filePaths } = await dialog.showOpenDialog(windowRef, {
    title: '选择含有已提交版本的 Git 项目',
    properties: ['openDirectory'],
  })
  if (canceled) return null
  try {
    const { stdout } = await git('git', ['-C', filePaths[0], 'rev-parse', '--show-toplevel'], {
      timeout: 10000,
    })
    const project = await realpath(stdout.trimEnd())
    await git('git', ['-C', project, 'rev-parse', '--verify', 'HEAD^{commit}'], { timeout: 10000 })
    selectedProjects.add(project)
    return project
  } catch {
    throw new Error('请选择已有至少一个提交的 Git 工作目录，并确认已安装 Git。')
  }
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (!app.isReady()) return
    if (!windowRef) createWindow()
    if (windowRef.isMinimized()) windowRef.restore()
    windowRef.focus()
  })
  app.whenReady().then(() => {
    missions = openMissions(path.join(app.getPath('userData'), 'mission-board'), {
      execute,
      prepare,
      capture,
      notify(snapshot) {
        if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send('progress', snapshot)
      },
    })
    handle('state', () => missions.state())
    handle('choose-project', chooseProject)
    handle('create', (config) => {
      if (!selectedProjects.has(config?.project)) throw new Error('请先在桌面窗口选择项目目录。')
      missions.create(config)
    })
    handle('review', (decision) => missions.review(decision))
    handle('retry', (task) => missions.retry(task))
    handle('cancel', (id) => missions.cancel(id))
    handle('folder', async (delivery) => {
      const error = await shell.openPath(missions.folder(delivery))
      if (error) throw new Error(error)
    })
    createWindow()
    app.on('activate', () => {
      if (!windowRef) createWindow()
    })
  })
  app.on('window-all-closed', async () => {
    if (process.platform === 'darwin') return
    await missions?.idle()
    if (!windowRef) app.quit()
  })
  app.on('before-quit', (event) => {
    if (closing || !missions) return
    event.preventDefault()
    closing = true
    missions.close().finally(() => app.quit())
  })
}
