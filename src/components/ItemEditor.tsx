import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { Alert, Button, Empty, Input, InputNumber, Popover, Select, Spin } from 'antd'
import { Check, ChevronLeft, ChevronRight, Clipboard, FolderOpen, ImagePlus, Plus, Search, X } from 'lucide-react'
import { imageDataUrl, loadCatalog, type CatalogEntry, type CatalogKind } from '../services/catalog'
import type { TrackedItem } from '../domain/types'
import './ItemEditor.css'

export function ItemEditor({ kind, items, onAdd, children }: { kind: 'buff' | 'consumable'; items: TrackedItem[]; onAdd: (item: TrackedItem) => Promise<void>; children: ReactElement }) {
  const [open, setOpen] = useState(false)
  return <Popover open={open} onOpenChange={setOpen} destroyOnHidden trigger="click" placement="bottomLeft" align={{ overflow: { shiftX: true, adjustX: true, adjustY: true } }} arrow={false} classNames={{ root: 'item-picker-popover' }} content={<Picker kind={kind} items={items} onAdd={onAdd} onClose={() => setOpen(false)} />}>{children}</Popover>
}

function Picker({ kind, items, onAdd, onClose }: { kind: 'buff' | 'consumable'; items: TrackedItem[]; onAdd: (item: TrackedItem) => Promise<void>; onClose: () => void }) {
  const [category, setCategory] = useState<CatalogKind>(kind === 'buff' ? 'skills' : 'items')
  const [query, setQuery] = useState(''), [job, setJob] = useState(''), [page, setPage] = useState(1)
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]), [loading, setLoading] = useState(false), [busy, setBusy] = useState(false)
  const [catalogError, setCatalogError] = useState(''), [error, setError] = useState('')
  const [local, setLocal] = useState<{ image: string; name: string } | null>(null), [threshold, setThreshold] = useState(10)
  const input = useRef<HTMLInputElement>(null), results = useRef<HTMLDivElement>(null), generation = useRef(0)
  const title = kind === 'buff' ? '添加 BUFF 提醒' : '添加消耗品'
  useEffect(() => {
    let active = true
    setLoading(true); setCatalog([]); setCatalogError('')
    loadCatalog(category).then(data => { if (active) setCatalog(data) }).catch(cause => { if (active) setCatalogError(cause.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [category])
  useEffect(() => () => { generation.current++ }, [])
  useEffect(() => { results.current?.scrollTo(0, 0) }, [page, query, job, category])
  const jobs = useMemo(() => [...new Map(catalog.filter(item => item.jobId).map(item => [item.jobId!, item.jobName!])).entries()], [catalog])
  const searchKeys = useMemo(() => catalog.map(item => `${item.name} ${item.id}`.toLocaleLowerCase()), [catalog])
  const found = useMemo(() => {
    const text = query.trim().toLocaleLowerCase()
    return catalog.filter((item, i) => (!job || item.jobId === job) && (!text || searchKeys[i].includes(text)))
  }, [catalog, searchKeys, query, job])
  const totalPages = Math.max(1, Math.ceil(found.length / 20)), entries = found.slice((page - 1) * 20, page * 20)

  async function importImage(blob: Blob, name: string) {
    const version = ++generation.current
    setBusy(true); setError('')
    try { const image = await imageDataUrl(blob); if (version === generation.current) setLocal({ image, name }) }
    catch (cause) { if (version === generation.current) setError((cause as Error).message) }
    finally { if (version === generation.current) setBusy(false) }
  }
  async function paste() {
    setError('')
    try {
      const clipboard = await navigator.clipboard.read()
      const item = clipboard.find(value => value.types.includes('image/png'))
      if (!item) throw new Error('剪贴板中没有图片')
      await importImage(await item.getType('image/png'), '粘贴图片')
    } catch (cause) { setError((cause as Error).message) }
  }
  async function select(item: CatalogEntry) {
    if (!item.icon) return
    setBusy(true); setError('')
    try {
      const url = new URL(item.icon, location.origin)
      if (url.origin !== location.origin) throw new Error('目录图标必须由本站提供')
      const response = await fetch(url)
      if (!response.ok) throw new Error('图标读取失败')
      await onAdd({ id: `${category}-${item.key}`, name: item.name, image: await imageDataUrl(await response.blob()), catalog: { kind: category, id: item.id }, threshold: 10 })
      if (kind === 'consumable') onClose()
    } catch (cause) { setError((cause as Error).message) }
    finally { setBusy(false) }
  }
  async function addLocal() {
    if (!local?.name.trim()) { setError('请输入图标名称'); return }
    setBusy(true)
    try { await onAdd({ id: crypto.randomUUID(), name: local.name.trim(), image: local.image, threshold }); onClose() }
    catch (cause) { setError((cause as Error).message) }
    finally { setBusy(false) }
  }
  return <section className="item-picker" role="dialog" aria-label={title} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }} onPaste={event => { const file = event.clipboardData.files[0]; if (file) { event.preventDefault(); void importImage(file, file.name.replace(/\.[^.]+$/, '')) } }}>
    <header className="item-picker-heading"><strong><Plus size={16} />{title}</strong><Button type="text" aria-label="关闭图标选择器" icon={<X size={16} />} onClick={onClose} />{kind === 'consumable' && <p>请将要统计的消耗品放到游戏画面右下角的快捷栏中。</p>}</header>
    <div className="item-picker-body">
      {local ? <div className="local-icon-details"><img src={local.image} alt="已选图标" /><Input aria-label="图标名称" maxLength={40} value={local.name} onChange={event => setLocal({ ...local, name: event.target.value })} /><label>{kind === 'buff' ? '剩余秒数提醒' : '余量不高于此值时提醒'}<InputNumber min={kind === 'buff' ? 1 : 0} max={kind === 'buff' ? 59 : 999999} value={threshold} onChange={value => value !== null && setThreshold(value)} /></label><div><Button onClick={() => setLocal(null)}>返回</Button><Button type="primary" loading={busy} onClick={() => void addLocal()}>添加</Button></div></div> : <>
        {kind === 'buff' && <div className="picker-categories" role="group" aria-label="在线搜索类别">{(['skills', 'items'] as const).map(value => <Button key={value} type="text" aria-pressed={category === value} className={category === value ? 'selected' : ''} onClick={() => { setCategory(value); setJob(''); setPage(1) }}>{value === 'skills' ? '技能' : '道具'}</Button>)}</div>}
        <div className="picker-search"><Input prefix={<Search size={15} />} aria-label={category === 'skills' ? '搜索技能名称或编号' : '搜索道具关键词'} placeholder={category === 'skills' ? '搜索技能名称或编号' : '搜索道具关键词'} value={query} onChange={event => { setQuery(event.target.value); setPage(1) }} allowClear />{category === 'skills' && <Select aria-label="职业筛选" showSearch optionFilterProp="label" value={job} onChange={value => { setJob(value); setPage(1) }} options={[{ value: '', label: '全部职业' }, ...jobs.map(([value, label]) => ({ value, label }))]} />}</div>
        <div className="picker-sources"><section className="picker-local" aria-label="本地图片" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file) void importImage(file, file.name.replace(/\.[^.]+$/, '')) }}><span className="picker-upload-mark"><ImagePlus size={20} /></span><strong>本地图片</strong><small>也可拖入图片</small><input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void importImage(file, file.name.replace(/\.[^.]+$/, '')); event.target.value = '' }} /><Button type="text" size="small" icon={<FolderOpen size={14} />} disabled={busy} onClick={() => input.current?.click()}>选择图片</Button><Button type="text" size="small" icon={<Clipboard size={14} />} disabled={busy} onClick={() => void paste()}>粘贴图片</Button></section>
          <section className="picker-online" aria-label="在线图标" aria-busy={loading}>
            <header><div className="picker-catalog-heading"><strong>在线图标</strong>{kind === 'buff' && <small className="picker-catalog-note">{category === 'skills' ? '技能' : '道具'}目录 · 包含非 BUFF 项</small>}</div><div className="picker-pages"><Button type="text" size="small" aria-label="上一页" icon={<ChevronLeft size={15} />} disabled={page === 1 || busy || loading} onClick={() => setPage(page - 1)} /><span>{page} / {totalPages}</span><Button type="text" size="small" aria-label="下一页" icon={<ChevronRight size={15} />} disabled={page >= totalPages || busy || loading} onClick={() => setPage(page + 1)} /></div></header>
            <div className="picker-results" ref={results}>{loading ? <div className="picker-status"><Spin size="small" /><span>正在加载</span></div> : catalogError ? <div className="picker-status" role="status"><ImagePlus size={23} /><span>{catalogError}</span></div> : !entries.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的图标" /> : <div className="picker-result-grid">{entries.map(item => {
              const added = items.some(value => value.id === `${category}-${item.key}`)
              const subtitle = category === 'skills' ? item.jobName : `${item.category} · ${item.id}`
              return <button key={item.key} className={added ? 'added' : undefined} disabled={busy || added || !item.icon} title={item.icon ? item.description || item.name : `${item.name} · 目录未提供图标`} onClick={() => void select(item)} aria-label={`${item.name} · ${subtitle} · ${added ? '已添加' : title}`}>
                <span className="picker-catalog-icon">{item.icon ? <img src={item.icon} alt="" loading="lazy" /> : <ImagePlus size={18} />}{added && <Check className="picker-catalog-mark" size={11} />}</span>
                <span className="picker-catalog-copy"><strong>{item.name}</strong><small>{added ? '已添加' : subtitle}</small>{category === 'items' && item.description && <span className="picker-description">{item.description}</span>}</span>
              </button>
            })}</div>}</div>
          </section></div>
      </>}
      {error && <Alert className="picker-error" type="error" title={error} showIcon />}
    </div>
  </section>
}
