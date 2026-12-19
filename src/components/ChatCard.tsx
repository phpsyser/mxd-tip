import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button, Input, Select } from 'antd'
import { ArrowDown, MessageSquareText, Search, Settings } from 'lucide-react'
import type { ChatMessage, ChatStage } from '../domain/types'
import { compareChatMessages } from '../domain/chat-history'
import { assetUrl } from '../services/assets'
import './ChatCard.css'

const channels = [{ value: 'all', label: '全部' }, { value: 'normal', label: '普通' }, { value: 'megaphone', label: '喇叭' }, { value: 'notice', label: '公告' }, { value: 'other', label: '其他' }]
const stages: Record<ChatStage, string> = { waiting: '等待共享画面', locating: '正在定位聊天框', compact: '正常', expanded: '正常', history: '正在翻阅游戏内旧消息', reading: '新消息正在识别', ocrError: '聊天文字识别失败' }
const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const ChatCard = memo(function ChatCard({ rows, stage, connected, enabled, onSettings, onCalibrate }: { rows: ChatMessage[]; stage: ChatStage; connected: boolean; enabled: boolean; onSettings: () => void; onCalibrate: () => void }) {
  const [query, setQuery] = useState(''), [channel, setChannel] = useState('all'), [limit, setLimit] = useState(60)
  const [following, setFollowing] = useState(true), [cursor, setCursor] = useState<ChatMessage>()
  const list = useRef<HTMLDivElement>(null)
  const scrollAnchor = useRef<{ id: string; top: number } | null>(null)
  const keyword = query.trim().toLowerCase()
  const matched = useMemo(() => rows.filter(row => (channel === 'all' || (row.type === 'event' || row.type === 'unknown' ? 'other' : row.type) === channel) && (!keyword || row.text.toLowerCase().includes(keyword) || row.author?.toLowerCase().includes(keyword))), [rows, channel, keyword])
  const eligible = useMemo(() => cursor === undefined ? matched : matched.filter(row => compareChatMessages(row, cursor) < 0), [matched, cursor])
  const visible = useMemo(() => eligible.slice(-limit), [eligible, limit])
  const idle = !connected && !rows.length && !keyword
  useLayoutEffect(() => {
    if (!list.current) return
    if (following) list.current.scrollTop = list.current.scrollHeight
    else if (scrollAnchor.current) {
      const anchor = [...list.current.querySelectorAll<HTMLElement>('[data-message]')].find(node => node.dataset.message === scrollAnchor.current!.id)
      if (anchor) list.current.scrollTop += anchor.getBoundingClientRect().top - scrollAnchor.current.top
    }
    scrollAnchor.current = null
  }, [visible, following])
  function latest() { setFollowing(true); setCursor(undefined); setLimit(60) }
  function earlier() {
    const newest = visible.at(-1)
    if (!newest) return
    const container = list.current!
    const anchor = [...container.querySelectorAll<HTMLElement>('[data-message]')].find(node => node.getBoundingClientRect().bottom > container.getBoundingClientRect().top)
    if (anchor) scrollAnchor.current = { id: anchor.dataset.message!, top: anchor.getBoundingClientRect().top }
    setFollowing(false)
    if (limit < 600) { setCursor(cursor ?? { ...newest, id: newest.id + '\u0000' }); setLimit(value => Math.min(value + 60, 600)) }
    else setCursor(visible.at(-61) ?? visible[0])
  }
  return <section className="panel chat-card"><header><h2><img src={assetUrl('/images/chat-megaphone.png')} width="17" height="17" alt="" />聊天记录</h2>{!idle && <span className="chat-stage">{!enabled ? '识别已关闭' : !connected ? '等待共享画面' : stages[stage]}</span>}<Button className="gear" type="text" aria-label="聊天记录设置" icon={<Settings size={16} />} onClick={onSettings} /></header>
    {idle ? <div className="chat-idle"><span><MessageSquareText size={24} /></span><strong>聊天记录</strong><p>共享窗口后读取新消息</p></div> : <><div className="chat-toolbar"><Input size="small" aria-label="搜索聊天记录" placeholder="搜索聊天记录" prefix={<Search size={14} />} value={query} onChange={event => { setQuery(event.target.value); latest() }} allowClear /><Select size="small" aria-label="聊天频道" value={channel} options={channels} onChange={value => { setChannel(value); latest() }} /></div>{keyword && <span className="chat-match-count">{matched.length} 条匹配记录</span>}<div ref={list} className="chat-lines" tabIndex={0} aria-label="聊天记录" onScroll={() => {
      const element = list.current!
      if (!cursor && element.scrollHeight - element.clientHeight - element.scrollTop >= 8) { const newest = visible.at(-1); setFollowing(false); if (newest) setCursor({ ...newest, id: newest.id + '\u0000' }) }
    }}>
      {eligible.length > visible.length && <button className="chat-earlier" onClick={earlier}>↑ 较早 60 条</button>}
      {!visible.length && <div className="chat-empty">{keyword ? '没有匹配的聊天记录' : !enabled ? '识别已关闭' : '等候新消息'}{enabled && connected && stage === 'locating' && <Button type="link" size="small" onClick={onCalibrate}>校准聊天框</Button>}</div>}
      {visible.map(row => <p className={`chat-message ${row.type}`} data-message={row.id} key={row.id}><time>{clock.format(row.at)}</time>{row.type !== 'normal' && <small>{channels.find(option => option.value === row.type)?.label ?? '其他'}</small>}{row.author && <b>{row.author}：</b>}<span>{row.text}</span></p>)}
    </div>{!following && <Button className="chat-latest" size="small" icon={<ArrowDown size={13} />} onClick={latest}>回到最新</Button>}</>}
  </section>
})
