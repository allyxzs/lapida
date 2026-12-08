import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowRight, Check, ChevronDown, CircleHelp, Code2, Columns3, FileSpreadsheet, FileUp, Filter, GripVertical, Layers3, Plus, RotateCcw, Scissors, Search, ShieldCheck, Sparkles, Trash2, WandSparkles, X } from 'lucide-react'

type Op = 'trim' | 'lower' | 'upper' | 'fill' | 'replace' | 'drop_duplicates' | 'filter' | 'rename'
type Step = { op: Op; column?: string; value?: string; replacement?: string }
type Dataset = { id: string; filename: string; columns: string[]; rows: number; preview: Record<string, string>[]; audit: Audit[] }
type Audit = { step: number; op: Op; changes: number; rows_before: number; rows_after: number }
const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'
const LABEL: Record<Op, string> = { trim: 'Remover espaços', lower: 'Minúsculas', upper: 'Maiúsculas', fill: 'Preencher vazios', replace: 'Substituir valor', drop_duplicates: 'Remover duplicatas', filter: 'Filtrar linhas', rename: 'Renomear coluna' }
const OPS: Op[] = ['trim', 'lower', 'upper', 'fill', 'replace', 'drop_duplicates', 'filter', 'rename']
const EXAMPLE = 'item,sku,categoria,status\n Caderno A4 ,CAD-01,Papelaria,Disponível\nCaneta Azul,CAN-02,Papelaria,Disponível\n Caderno A4 ,CAD-01,Papelaria,Disponível\nPASTA VERDE,PAS-03,Organização,Reservado\nClips,,Organização,Disponível\nBloco de notas,BLO-04,Papelaria,Disponível\n'

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function message(error: unknown) { return error instanceof Error ? error.message : 'Algo deu errado. Tente novamente.' }
async function apiJson(response: Response) {
  const body = await response.json()
  if (!response.ok) throw new Error(typeof body.detail === 'string' ? body.detail : 'Não foi possível processar a solicitação.')
  return body
}

export function App() {
  const [source, setSource] = useState<Dataset | null>(null)
  const [result, setResult] = useState<Dataset | null>(null)
  const [steps, setSteps] = useState<Step[]>([])
  const [active, setActive] = useState<'after' | 'before'>('after')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dragging, setDragging] = useState(false)
  const [search, setSearch] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const recipeRef = useRef<HTMLInputElement>(null)
  const revision = useRef(0)

  async function importFile(file: File) {
    setBusy(true); setError(''); setNotice('')
    try {
      const form = new FormData(); form.append('file', file)
      const data = await apiJson(await fetch(`${API}/api/datasets`, { method: 'POST', body: form })) as Dataset
      setSource(data); setResult(data); setSteps([]); setActive('after')
      setNotice(`${file.name} pronto para transformar.`)
    } catch (err) { setError(message(err)) } finally { setBusy(false) }
  }
  useEffect(() => {
    if (!source) return
    const current = ++revision.current
    const timer = setTimeout(async () => {
      try {
        const data = await apiJson(await fetch(`${API}/api/datasets/${source.id}/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: 1, steps }) })) as Omit<Dataset, 'id' | 'filename'>
        if (current === revision.current) { setResult({ ...data, id: source.id, filename: source.filename }); setError('') }
      } catch (err) { if (current === revision.current) setError(message(err)) }
    }, 250)
    return () => clearTimeout(timer)
  }, [source, steps])
  function addStep(op: Op) { setSteps(old => [...old, { op, ...(op === 'drop_duplicates' ? {} : { column: result?.columns[0] ?? source?.columns[0] }), ...(op === 'fill' || op === 'replace' || op === 'filter' || op === 'rename' ? { value: '' } : {}), ...(op === 'replace' ? { replacement: '' } : {}) }]) }
  function editStep(index: number, change: Partial<Step>) { setSteps(old => old.map((step, i) => i === index ? { ...step, ...change } : step)) }
  async function exportCsv() {
    if (!source) return
    setBusy(true); setError('')
    try {
      const response = await fetch(`${API}/api/datasets/${source.id}/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: 1, steps }) })
      if (!response.ok) { await apiJson(response); return }
      download('lapida-limpo.csv', await response.blob()); setNotice('CSV limpo exportado com sucesso.')
    } catch (err) { setError(message(err)) } finally { setBusy(false) }
  }
  async function importRecipe(file: File) {
    try {
      const data = JSON.parse(await file.text())
      if (data.version !== 1 || !Array.isArray(data.steps) || data.steps.length > 30 || data.steps.some((s: Step) => !OPS.includes(s.op))) throw new Error('Receita inválida ou incompatível.')
      setSteps(data.steps); setNotice('Receita carregada. Confira a prévia antes de exportar.')
    } catch (err) { setError(message(err)) }
  }
  const view = active === 'before' ? source : result
  const filtered = (view?.preview ?? []).filter(row => Object.values(row).some(value => value.toLowerCase().includes(search.toLowerCase())))
  const changed = result?.audit.reduce((sum, item) => sum + item.changes, 0) ?? 0
  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><svg viewBox="0 0 44 44"><path d="M7 33 22 5l15 28H7Z" fill="currentColor"/><path d="M15 32h22" stroke="#171812" strokeWidth="4"/></svg></span><span>Lápida<span className="brand-dot">.</span><small>DATA STUDIO</small></span></div>
      <div className="side-label">WORKSPACE</div>
      <nav><a className="nav-active" href="#estudio"><Layers3 size={18}/> Estúdio <span className="nav-indicator"/></a><a href="#receita"><WandSparkles size={18}/> Receita</a><a href="#dados"><Columns3 size={18}/> Dados</a></nav>
      <div className="side-label side-tools">FERRAMENTAS</div>
      <nav><button onClick={() => recipeRef.current?.click()}><FileUp size={18}/> Importar receita</button><button onClick={() => { if (source) { setSteps([]); setNotice('Transformações removidas.') } }}><RotateCcw size={18}/> Recomeçar</button></nav>
      <div className="side-bottom"><div className="mini-icon"><Sparkles size={17}/></div><strong>Dados melhores,<br/>decisões mais claras.</strong><p>Organize seu CSV sem perder o controle sobre cada mudança.</p><span>v0.1.0 · feito por allyxzs</span></div>
    </aside>
    <main id="estudio" className="workspace">
      <header className="topbar"><div className="crumb">Workspace <span>/</span> <strong>Estúdio de dados</strong></div><div className="top-right"><span className="private-pill"><ShieldCheck size={15}/> processamento local</span><a href="https://github.com/allyxzs/lapida" target="_blank" rel="noreferrer" className="github-link">GitHub <ArrowRight size={15}/></a></div></header>
      <div className="main-content"><div className="heading-row"><div><div className="eyebrow"><span className="eyebrow-line"/> SUA BANCADA DE DADOS</div><h1>Transforme dados.<br/><em>Revele possibilidades.</em></h1><p className="intro">Importe um CSV, monte sua receita e veja a diferença acontecer. Simples, visual e reproduzível.</p></div><div className="heading-art" aria-hidden="true"><span>01</span><div className="art-orbit"><div className="art-shape">L</div></div><span>→ 02</span></div></div>
      <div className="stat-grid"><div className="stat-card"><div className="stat-icon lime"><FileSpreadsheet size={18}/></div><span>LINHAS DE ENTRADA</span><strong>{source?.rows.toLocaleString('pt-BR') ?? '—'}</strong><small>arquivo original</small></div><div className="stat-card"><div className="stat-icon violet"><WandSparkles size={18}/></div><span>TRANSFORMAÇÕES</span><strong>{String(steps.length).padStart(2, '0')}</strong><small>na receita atual</small></div><div className="stat-card"><div className="stat-icon peach"><Scissors size={18}/></div><span>ALTERAÇÕES</span><strong>{changed.toLocaleString('pt-BR')}</strong><small>células e linhas afetadas</small></div><div className="stat-card dark-stat"><span>RESULTADO FINAL <ArrowRight size={16}/></span><strong>{result?.rows.toLocaleString('pt-BR') ?? '—'}</strong><small>linhas prontas para seguir</small></div></div>
      {error && <div className="alert error" role="alert"><CircleHelp size={17}/>{error}<button aria-label="Fechar" onClick={() => setError('')}><X size={16}/></button></div>}
      {notice && <div className="alert success" role="status"><Check size={17}/>{notice}<button aria-label="Fechar" onClick={() => setNotice('')}><X size={16}/></button></div>}
      <div className="content-grid"><section className="panel import-panel"><div className="panel-heading"><div><span className="section-index">01 / FONTE</span><h2>Seu ponto de partida</h2><p>Um bom resultado começa com um arquivo.</p></div><span className="round-icon"><FileUp size={19}/></span></div>
        <input hidden ref={fileRef} type="file" accept=".csv,text/csv" onChange={event => { const file = event.target.files?.[0]; if (file) void importFile(file); event.currentTarget.value = '' }}/>
        <input hidden ref={recipeRef} type="file" accept=".json,application/json" onChange={event => { const file = event.target.files?.[0]; if (file) void importRecipe(file); event.currentTarget.value = '' }}/>
        <div className={`dropzone ${dragging ? 'dragging' : ''}`} onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); const file = event.dataTransfer.files[0]; if (file) void importFile(file) }}><div className="upload-icon"><FileUp size={24}/></div><strong>{source ? source.filename : 'Arraste seu CSV até aqui'}</strong><span>{source ? `${source.rows.toLocaleString('pt-BR')} linhas · ${source.columns.length} colunas carregadas` : 'ou escolha um arquivo do seu computador'}</span><button className="outline-button" disabled={busy} onClick={() => fileRef.current?.click()}>{source ? 'Trocar arquivo' : 'Escolher arquivo'} <ArrowRight size={15}/></button></div>
        <div className="import-footer"><span><ShieldCheck size={15}/> Seus dados ficam na sua máquina</span><button onClick={() => void importFile(new File([EXAMPLE], 'exemplo-estoque.csv', { type: 'text/csv' }))}>Testar com exemplo <ArrowRight size={15}/></button></div></section>
      <section id="receita" className="panel recipe-panel"><div className="panel-heading"><div><span className="section-index">02 / RECEITA</span><h2>Do seu jeito, passo a passo</h2><p>Combine ações e acompanhe o impacto.</p></div><span className="round-icon"><WandSparkles size={19}/></span></div>
        <div className="recipe-list">{steps.length === 0 ? <div className="empty-recipe"><div><WandSparkles size={22}/></div><strong>Sua receita começa aqui</strong><p>Adicione uma transformação para dar forma aos seus dados.</p></div> : steps.map((step, index) => <div className="step" key={index}><div className="step-top"><GripVertical size={16} className="muted"/><span className="step-num">{String(index + 1).padStart(2, '0')}</span><select aria-label={`Ação ${index + 1}`} value={step.op} onChange={event => editStep(index, { op: event.target.value as Op })}>{OPS.map(op => <option value={op} key={op}>{LABEL[op]}</option>)}</select><span className="impact">{result?.audit[index]?.changes ?? 0} alterações</span><button className="icon-button" aria-label={`Remover etapa ${index + 1}`} onClick={() => setSteps(old => old.filter((_, i) => i !== index))}><Trash2 size={15}/></button></div>{step.op !== 'drop_duplicates' && <div className="step-fields"><label>Coluna<select value={step.column ?? ''} onChange={event => editStep(index, { column: event.target.value })}>{(index === 0 ? source?.columns : [...new Set([...(source?.columns ?? []), ...(result?.columns ?? [])])])?.map(column => <option key={column}>{column}</option>)}</select></label>{['fill', 'filter', 'replace', 'rename'].includes(step.op) && <label>{step.op === 'rename' ? 'Novo nome' : step.op === 'filter' ? 'Contém' : step.op === 'replace' ? 'De' : 'Valor'}<input value={step.value ?? ''} placeholder="Digite aqui" onChange={event => editStep(index, { value: event.target.value })}/></label>}{step.op === 'replace' && <label>Para<input value={step.replacement ?? ''} placeholder="Novo valor" onChange={event => editStep(index, { replacement: event.target.value })}/></label>}</div>}</div>)}
        </div><div className="add-actions"><span>ADICIONAR AÇÃO</span><div><button disabled={!source} onClick={() => addStep('trim')}><Plus size={15}/> Limpar espaços</button><button disabled={!source} onClick={() => addStep('drop_duplicates')}><Plus size={15}/> Remover duplicatas</button><div className="action-select"><select disabled={!source} value="" onChange={event => { if (event.target.value) addStep(event.target.value as Op) }} aria-label="Mais ações"><option value="">Mais ações…</option>{OPS.filter(op => !['trim', 'drop_duplicates'].includes(op)).map(op => <option value={op} key={op}>{LABEL[op]}</option>)}</select><ChevronDown size={14}/></div></div></div></section></div>
      <section id="dados" className="panel data-panel"><div className="data-header"><div><span className="section-index">03 / RESULTADO</span><h2>Os dados contam a história.</h2><p>Confira cada detalhe antes de levar seu arquivo.</p></div><div className="export-actions"><button className="ghost-button" disabled={!source} onClick={() => download('lapida-receita.json', new Blob([JSON.stringify({ version: 1, steps }, null, 2)], { type: 'application/json' }))}><Code2 size={16}/> Receita JSON</button><button className="primary-button" disabled={!source || busy || !!error} onClick={() => void exportCsv()}><ArrowDownToLine size={17}/> Exportar CSV <ArrowRight size={16}/></button></div></div><div className="table-toolbar"><div className="tabs"><button className={active === 'after' ? 'selected' : ''} onClick={() => setActive('after')}>Depois <span>{result?.rows ?? 0}</span></button><button className={active === 'before' ? 'selected' : ''} onClick={() => setActive('before')}>Antes <span>{source?.rows ?? 0}</span></button></div><div className="table-tools"><span><Filter size={15}/> Prévia de até 10 linhas</span><div className="search"><Search size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar na prévia" aria-label="Buscar na prévia"/></div></div></div><div className="table-scroll"><table><thead><tr><th>#</th>{(view?.columns ?? ['item', 'sku', 'categoria', 'status']).map(column => <th key={column}>{column}<span>ABC</span></th>)}</tr></thead><tbody>{filtered.length ? filtered.map((row, i) => <tr key={i}><td>{String(i + 1).padStart(2, '0')}</td>{view?.columns.map(column => <td key={column}>{row[column] || <span className="null-value">vazio</span>}</td>)}</tr>) : <tr><td className="table-empty" colSpan={(view?.columns.length ?? 4) + 1}>{source ? 'Nenhuma linha nesta prévia.' : 'Carregue um CSV ou teste com o arquivo de exemplo para visualizar seus dados.'}</td></tr>}</tbody></table></div><div className="table-foot"><span><span className="live-dot"/> {source ? 'PRÉVIA ATUALIZADA' : 'AGUARDANDO ARQUIVO'}</span><span>{view?.columns.length ?? 0} COLUNAS · {view?.rows ?? 0} LINHAS</span></div></section>
      <footer>Feito para transformar o complicado em claro. <span>✳</span> Lápida · allyxzs</footer></div>
    </main>
  </div>
}
