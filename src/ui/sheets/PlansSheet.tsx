import { Check, Copy, Download, Pencil, Trash2, Upload } from 'lucide-react'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import type { CurriculumIndex } from '../../engine/curriculum'
import type { AppData } from '../../engine/model'
import { nextPlanName } from '../../engine/plans'
import { createContext, planSummary } from '../../engine/rules'
import { startSemesterOptions, type SemesterId } from '../../engine/semesters'
import { exportFile, importFile } from '../../storage/storage'
import { plural } from '../text'

interface PlansSheetProps {
  data: AppData
  curriculum: CurriculumIndex
  today: Date
  onSelect: (id: string) => void
  onCreate: (name: string, start: SemesterId) => void
  onRename: (id: string, name: string) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
  onImport: (data: AppData) => void
}

type Mode =
  | { kind: 'idle' }
  | { kind: 'rename'; id: string; name: string }
  | { kind: 'delete'; id: string }
  | { kind: 'new'; name: string; start: SemesterId }
  | { kind: 'import'; data: AppData; dropped: string[] }

/** Plans list (docs/design-decisions.md → Plans list): switch, manage, compare, back up. */
export function PlansSheet(props: PlansSheetProps) {
  const { data, curriculum, today } = props
  const [mode, setMode] = useState<Mode>({ kind: 'idle' })
  const [importError, setImportError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const startOptions = startSemesterOptions(today)

  const summaries = useMemo(
    () => new Map(data.plans.map((p) => [p.id, planSummary(createContext(curriculum, data.done, p))])),
    [data, curriculum],
  )

  const download = () => {
    const file = exportFile(data, curriculum, new Date())
    const url = URL.createObjectURL(new Blob([file.text], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = file.filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const readImport = async (file: File | undefined) => {
    if (!file) return
    setImportError(null)
    const result = importFile(await file.text(), curriculum)
    if (fileInput.current) fileInput.current.value = ''
    if (result.ok) setMode({ kind: 'import', data: result.data, dropped: result.dropped })
    else setImportError(result.error)
  }

  const submitRename = (e: FormEvent) => {
    e.preventDefault()
    if (mode.kind !== 'rename' || !mode.name.trim()) return
    props.onRename(mode.id, mode.name.trim())
    setMode({ kind: 'idle' })
  }

  const submitNew = (e: FormEvent) => {
    e.preventDefault()
    if (mode.kind !== 'new' || !mode.name.trim()) return
    props.onCreate(mode.name.trim(), mode.start)
    setMode({ kind: 'idle' })
  }

  return (
    <>
      <h1 className="sh-title">Seus planos</h1>
      <p className="lead" style={{ marginTop: 6 }}>
        As disciplinas feitas valem para todos. Cada plano é um futuro diferente.
      </p>

      <div className="plist">
        {data.plans.map((p) => {
          const s = summaries.get(p.id)!
          const active = p.id === data.activePlanId
          return (
            <article key={p.id} className={`pcard ${active ? 'active' : ''}`}>
              {mode.kind === 'rename' && mode.id === p.id ? (
                <form onSubmit={submitRename}>
                  <label className="field" style={{ marginTop: 0 }}>
                    <span>Nome do plano</span>
                    <input
                      autoFocus
                      value={mode.name}
                      maxLength={40}
                      onChange={(e) => setMode({ ...mode, name: e.target.value })}
                    />
                  </label>
                  <div className="pacts">
                    <button type="submit" className="mini" disabled={!mode.name.trim()}>
                      <Check aria-hidden /> Salvar
                    </button>
                    <button type="button" className="mini" onClick={() => setMode({ kind: 'idle' })}>
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  className="pick"
                  aria-current={active ? 'true' : undefined}
                  onClick={() => props.onSelect(p.id)}
                >
                  <div className="ptop">
                    <span className="pname">{p.name}</span>
                    {active && (
                      <span className="lbl">
                        <Check size={12} strokeWidth={3} aria-hidden /> Aberto
                      </span>
                    )}
                  </div>
                  <div className="psub">
                    Começa em {p.start}
                    {s.warnings > 0 && ` · ⚠ ${s.warnings} ${plural(s.warnings, 'aviso', 'avisos')}`}
                  </div>
                  <div className="pstats">
                    <div>
                      <div className="k">Formatura*</div>
                      <div className="v">
                        {s.graduation ?? (s.allDone ? 'concluída' : `faltam ${s.remaining}`)}
                      </div>
                    </div>
                    <div>
                      <div className="k">Semestres</div>
                      <div className="v">{s.semesterCount}</div>
                    </div>
                    <div>
                      <div className="k">Média</div>
                      <div className="v">{s.averageCredits} cr</div>
                    </div>
                  </div>
                </button>
              )}

              {mode.kind === 'delete' && mode.id === p.id ? (
                <div className="confirm" role="alert">
                  Excluir “{p.name}”? Não dá para desfazer.
                  <div className="row">
                    <button
                      type="button"
                      className="mini danger"
                      onClick={() => {
                        props.onDelete(p.id)
                        setMode({ kind: 'idle' })
                      }}
                    >
                      <Trash2 aria-hidden /> Excluir
                    </button>
                    <button type="button" className="mini" onClick={() => setMode({ kind: 'idle' })}>
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                !(mode.kind === 'rename' && mode.id === p.id) && (
                  <div className="pacts">
                    <button
                      type="button"
                      className="mini"
                      onClick={() => setMode({ kind: 'rename', id: p.id, name: p.name })}
                      aria-label={`Renomear ${p.name}`}
                    >
                      <Pencil aria-hidden /> Renomear
                    </button>
                    <button
                      type="button"
                      className="mini"
                      onClick={() => props.onDuplicate(p.id)}
                      aria-label={`Duplicar ${p.name}`}
                    >
                      <Copy aria-hidden /> Duplicar
                    </button>
                    <button
                      type="button"
                      className="mini danger"
                      disabled={data.plans.length <= 1}
                      onClick={() => setMode({ kind: 'delete', id: p.id })}
                      aria-label={`Excluir ${p.name}`}
                    >
                      <Trash2 aria-hidden /> Excluir
                    </button>
                  </div>
                )
              )}
            </article>
          )
        })}
      </div>
      <p className="foot left">* Estimativa que conta só as disciplinas obrigatórias. Eletivas não entram na conta.</p>

      {mode.kind === 'new' ? (
        <form className="formcard" onSubmit={submitNew}>
          <h2 className="sec" style={{ marginTop: 0 }}>
            Novo plano
          </h2>
          <label className="field">
            <span>Nome</span>
            <input autoFocus value={mode.name} maxLength={40} onChange={(e) => setMode({ ...mode, name: e.target.value })} />
          </label>
          <div className="field">
            <span id="start-label">Começa em</span>
            <div className="seg" role="group" aria-labelledby="start-label">
              {startOptions.map((s) => (
                <button
                  type="button"
                  key={s}
                  aria-pressed={mode.start === s}
                  onClick={() => setMode({ ...mode, start: s })}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div className="cta">
            <button type="button" onClick={() => setMode({ kind: 'idle' })}>
              Cancelar
            </button>
            <button type="submit" className="p" disabled={!mode.name.trim()}>
              Criar plano
            </button>
          </div>
        </form>
      ) : (
        <div className="cta" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="p"
            onClick={() => setMode({ kind: 'new', name: nextPlanName(data.plans), start: startOptions[0] })}
          >
            Novo plano
          </button>
        </div>
      )}

      <h2 className="sec">Backup</h2>
      <p className="lead">
        Tudo fica salvo só neste aparelho. Exporte um arquivo para guardar ou levar para outro aparelho.
      </p>
      {mode.kind === 'import' ? (
        <div className="confirm" role="alert" style={{ background: 'var(--color-sun-soft)', color: 'var(--color-sun-ink)' }}>
          Substituir tudo pelo backup? Ele tem {mode.data.done.length}{' '}
          {plural(mode.data.done.length, 'disciplina feita', 'disciplinas feitas')} e {mode.data.plans.length}{' '}
          {plural(mode.data.plans.length, 'plano', 'planos')}. O que está aqui agora será apagado.
          {mode.dropped.length > 0 && ` ${mode.dropped.length} código(s) desconhecido(s) serão ignorados.`}
          <div className="row">
            <button
              type="button"
              className="mini"
              style={{ color: 'var(--color-on-cta)', background: 'var(--color-cta)', borderColor: 'var(--color-cta)' }}
              onClick={() => {
                props.onImport(mode.data)
                setMode({ kind: 'idle' })
              }}
            >
              Substituir
            </button>
            <button type="button" className="mini" onClick={() => setMode({ kind: 'idle' })}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="rowbtns" style={{ marginTop: 10 }}>
          <button type="button" className="pill" onClick={download}>
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              <Download size={16} aria-hidden /> Exportar backup
            </span>
          </button>
          <button type="button" className="pill" onClick={() => fileInput.current?.click()}>
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              <Upload size={16} aria-hidden /> Importar backup
            </span>
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            aria-label="Arquivo de backup"
            onChange={(e) => readImport(e.target.files?.[0])}
          />
        </div>
      )}
      {importError && (
        <p className="err" role="alert">
          {importError}
        </p>
      )}
    </>
  )
}
