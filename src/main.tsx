import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Alert, Button, ConfigProvider } from 'antd'
import App from './App'
import { defaults } from './domain/types'
import { readSettings, saveSettings } from './services/storage'
import './styles.css'

const root = createRoot(document.getElementById('root')!)
readSettings().then(settings => root.render(<StrictMode><App initialSettings={settings} /></StrictMode>)).catch(error => {
  root.render(<ConfigProvider><div className="startup-error"><Alert type="error" showIcon title="无法读取本机设置" description={error instanceof Error ? error.message : String(error)} /><Button onClick={async () => { await saveSettings(defaults); location.reload() }}>重置本机设置</Button></div></ConfigProvider>)
})
