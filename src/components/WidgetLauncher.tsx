import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { App, Button, Dropdown, Space } from 'antd'
import { AppWindow, ChevronDown, PictureInPicture2 } from 'lucide-react'
import type { Settings } from '../domain/types'
import type { Monitor } from '../hooks/useMonitor'
import { ExperienceWidget } from './ExperienceWidget'
import styles from './ExperienceWidget.css?inline'

type Mode = 'pip' | 'popup'
type Size = { width: number; height: number }
type PipApi = { requestWindow(options: Size & { preferInitialWindowPlacement: boolean }): Promise<Window> }
const pip = (window as Window & { documentPictureInPicture?: PipApi }).documentPictureInPicture
const sizeKey = 'mxd-tip:widget-size'
function windowSize(): Size {
  const [width, height] = localStorage.getItem(sizeKey)?.split('x').map(Number) ?? []
  return width > 0 && height > 0 ? { width, height } : { width: 360, height: 524 }
}

export function WidgetLauncher({ monitor, settings }: { monitor: Monitor; settings: Settings }) {
  const { message } = App.useApp()
  const [mode, setMode] = useState<Mode>(() => pip && localStorage.getItem('mxd-tip:widget-mode') !== 'popup' ? 'pip' : 'popup')
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [opening, setOpening] = useState(false)
  const child = useRef<Window | null>(null)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    const close = () => child.current?.close()
    window.addEventListener('pagehide', close)
    return () => { mounted.current = false; window.removeEventListener('pagehide', close); close() }
  }, [])

  async function open(next: Mode) {
    if (opening) return
    const previous = child.current
    if (previous && !previous.closed && next === mode) { previous.focus(); return }
    setOpening(true)
    try {
      const size = windowSize()
      const target = next === 'pip'
        ? await pip!.requestWindow({ ...size, preferInitialWindowPlacement: true })
        : window.open('', '_blank', `popup=yes,width=${size.width},height=${size.height}`)
      if (!target) throw new Error('请允许此网站打开弹出窗口。')
      if (!mounted.current) { target.close(); return }
      const doc = target.document
      doc.title = '枫记 · 经验统计'
      doc.documentElement.lang = 'zh-CN'
      const sheet = doc.createElement('style')
      sheet.textContent = styles
      doc.head.append(sheet)
      child.current = target
      previous?.close()
      setMode(next)
      setHost(doc.body)
      target.addEventListener('pagehide', () => {
        if (child.current !== target) return
        child.current = null
        if (mounted.current) setHost(null)
      }, { once: true })
      target.addEventListener('resize', () => {
        if (target.innerWidth && target.innerHeight) localStorage.setItem(sizeKey, `${target.innerWidth}x${target.innerHeight}`)
      })
      localStorage.setItem('mxd-tip:widget-mode', next)
    } catch (cause) {
      void message.error(next === 'pip' ? '无法打开置顶画中画，请检查浏览器权限或从下拉菜单选择独立窗口。' : (cause as Error).message)
    } finally { setOpening(false) }
  }
  const Icon = mode === 'pip' ? PictureInPicture2 : AppWindow
  const items = [
    { key: 'pip', icon: <PictureInPicture2 size={16} />, label: <>画中画窗口<small>置顶显示，占用浏览器画中画。</small></>, disabled: !pip },
    { key: 'popup', icon: <AppWindow size={16} />, label: <>独立窗口<small>不占用画中画，不会自动置顶。</small></> },
  ]
  return <>
    <Space.Compact className="widget-launcher">
      <Button loading={opening} onClick={() => void open(mode)} icon={<Icon size={16} />} title={mode === 'pip' ? '置顶显示' : '独立窗口，不自动置顶'}>打开小组件</Button>
      <Dropdown trigger={['click']} placement="bottomLeft" disabled={opening} menu={{
        items, selectedKeys: [mode], className: 'widget-modes', onClick: ({ key }) => void open(key as Mode),
      }}>
        <Button aria-label="选择小组件打开方式" icon={<ChevronDown size={14} />} />
      </Dropdown>
    </Space.Compact>
    {host && createPortal(<ExperienceWidget monitor={monitor} settings={settings} />, host)}
  </>
}
