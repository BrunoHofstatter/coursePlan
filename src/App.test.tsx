// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { STORAGE_KEY } from './storage/storage'

// Smoke tests for the main flows. The rules themselves are tested in src/engine.

const DEC_3_2026 = new Date('2026-12-03T12:00:00')

beforeEach(() => {
  localStorage.clear()
  window.location.hash = ''
  window.scrollTo = vi.fn()
})
afterEach(cleanup)

const nav = () => within(screen.getByRole('navigation', { name: 'Telas' }))

async function markEtapas(user: ReturnType<typeof userEvent.setup>, count: number) {
  for (let k = 0; k < count; k++) {
    await user.click(screen.getAllByRole('button', { name: 'Marcar etapa inteira' })[0])
  }
}

describe('App', () => {
  it('starts a new user on Feitas, collapses completed etapas, and hands off to Semestre', async () => {
    const user = userEvent.setup()
    render(<App today={DEC_3_2026} />)
    expect(nav().getByRole('button', { name: /Feitas/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText('0 cr feitos')).toBeInTheDocument()
    await markEtapas(user, 2)
    expect(screen.getByText('56 cr feitos')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).done).toHaveLength(12)
    // Completed etapas collapse into summary rows.
    expect(screen.getByRole('button', { name: /Etapa 1.*6 de 6 feitas/ })).toBeInTheDocument()
    // Handoff CTA jumps straight to Semestre.
    await user.click(screen.getByRole('button', { name: /Pronto, planejar 2026\/2/ }))
    expect(nav().getByRole('button', { name: /Semestre/ })).toHaveAttribute('aria-current', 'page')
  })

  it('supports Undo (Desfazer) on planning and done changes', async () => {
    const user = userEvent.setup()
    render(<App today={DEC_3_2026} />)
    await markEtapas(user, 2)
    await user.click(nav().getByRole('button', { name: /Semestre/ }))

    await user.click(screen.getByRole('button', { name: 'Planejar Equações Diferenciais II em 2026/2' }))
    expect(screen.getByRole('status')).toHaveTextContent('Eq. Diferenciais II no plano de 2026/2')
    await user.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(screen.getByRole('button', { name: 'Planejar Equações Diferenciais II em 2026/2' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('plans a course in the current semester and shows it in the hero and the overview', async () => {
    const user = userEvent.setup()
    render(<App today={DEC_3_2026} />)
    await markEtapas(user, 2)
    await user.click(nav().getByRole('button', { name: /Semestre/ }))

    expect(screen.getByRole('region', { name: 'Semestre 2026/2' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Planejar Equações Diferenciais II em 2026/2' }))
    expect(screen.getByRole('status')).toHaveTextContent('Eq. Diferenciais II no plano de 2026/2')
    expect(screen.getByRole('button', { name: 'Tirar Equações Diferenciais II de 2026/2' })).toHaveAttribute('aria-pressed', 'true')

    // Matemática Aplicada II needs Eq. Diferenciais II in an earlier semester: locked here, available next.
    await user.click(screen.getByRole('button', { name: 'Mostrar todas' }))
    expect(screen.getByRole('button', { name: 'Matemática Aplicada II está bloqueada em 2026/2' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /Próximo semestre: 2027\/1/ }))
    expect(screen.getByRole('button', { name: 'Planejar Matemática Aplicada II em 2027/1' })).toBeEnabled()

    await user.click(nav().getByRole('button', { name: /Caminho/ }))
    expect(screen.getByRole('button', { name: /Abrir 2026\/2/ })).toBeInTheDocument()
    expect(screen.getByText('Plano incompleto')).toBeInTheDocument()
  })

  it('opens the course sheet with prerequisites, hides normal status banner and always-offered Oferta, supports drill-down back stack, and closes with Esc', async () => {
    const user = userEvent.setup()
    render(<App today={DEC_3_2026} />)
    await markEtapas(user, 2)
    await user.click(nav().getByRole('button', { name: /Semestre/ }))
    await user.click(screen.getByText('Termodinâmica A'))

    const dialog = screen.getByRole('dialog', { name: 'Disciplina' })
    expect(within(dialog).getByRole('heading', { name: 'Termodinâmica A' })).toBeInTheDocument()
    expect(within(dialog).getByText('Física III-C')).toBeInTheDocument()
    expect(within(dialog).queryByText('Disponível em 2026/2')).toBeNull()
    expect(within(dialog).queryByText('Oferta')).toBeNull()
    expect(within(dialog).queryByText(/em cadeia/i)).toBeNull()

    // Drill into a prerequisite and return via the in-sheet Back button.
    await user.click(within(dialog).getByRole('button', { name: /Física III-C/ }))
    expect(within(dialog).getByRole('heading', { name: 'Física III-C' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /Voltar para Termodinâmica A/ }))
    expect(within(dialog).getByRole('heading', { name: 'Termodinâmica A' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Disciplina', hidden: true })).toHaveAttribute('inert')
  })

  it('flags a planned course when a done prerequisite is unmarked', async () => {
    const user = userEvent.setup()
    render(<App today={DEC_3_2026} />)
    await markEtapas(user, 2)
    await user.click(nav().getByRole('button', { name: /Semestre/ }))
    await user.click(screen.getByRole('button', { name: 'Planejar Equações Diferenciais II em 2026/2' }))

    await user.click(nav().getByRole('button', { name: /Feitas/ }))
    // Expand collapsed Etapa 2 first.
    await user.click(screen.getByRole('button', { name: /Etapa 2.*6 de 6 feitas/ }))
    await user.click(screen.getByRole('button', { name: /Cálculo e Geometria Analítica II-A/ }))
    expect(nav().getByLabelText('1 aviso')).toBeInTheDocument()

    await user.click(nav().getByRole('button', { name: /Avisos/ }))
    expect(screen.getByText('1 coisa para ajeitar')).toBeInTheDocument()
    expect(screen.getByText('Falta: Cálculo e Geometria Analítica II-A')).toBeInTheDocument()
  })

  it('creates, duplicates, renames plans and sets semester numbering from the plan pill', async () => {
    const user = userEvent.setup()
    render(<App today={DEC_3_2026} />)
    await user.click(screen.getByRole('button', { name: /Trocar ou gerenciar planos/ }))
    const sheet = within(screen.getByRole('dialog', { name: 'Seus planos' }))

    await user.click(sheet.getByRole('button', { name: 'Novo plano' }))
    await user.click(sheet.getByRole('button', { name: '2027/1' }))
    await user.click(sheet.getByRole('button', { name: 'Criar plano' }))
    expect(screen.getByRole('button', { name: /Plano: Plano 2\./ })).toBeInTheDocument()

    await user.click(sheet.getByRole('button', { name: 'Opções de Plano 2' }))
    await user.click(sheet.getByRole('button', { name: 'Duplicar Plano 2' }))
    expect(screen.getByRole('button', { name: /Plano: Plano 2 \(cópia\)\./ })).toBeInTheDocument()

    await user.click(sheet.getByRole('button', { name: 'Opções de Plano principal' }))
    await user.click(sheet.getByRole('button', { name: 'Renomear Plano principal' }))
    const input = sheet.getByRole('textbox', { name: 'Nome do plano' })
    await user.clear(input)
    await user.type(input, 'Com pesquisa{Enter}')
    expect(sheet.getByText('Com pesquisa')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).plans).toHaveLength(3)

    // Configure student-level semester numbering (2026/2 = 4º semestre).
    for (let k = 0; k < 4; k++) {
      await user.click(sheet.getByRole('button', { name: 'Aumentar semestre do curso' }))
    }
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).entrySemester).toBe('2025/1')
  })

  it('never marks both Segurança courses with "Marcar etapa inteira"', async () => {
    const user = userEvent.setup()
    render(<App today={DEC_3_2026} />)
    const etapa10 = screen.getByRole('region', { name: 'Etapa 10' })
    await user.click(within(etapa10).getByRole('button', { name: 'Marcar etapa inteira' }))
    const done = JSON.parse(localStorage.getItem(STORAGE_KEY)!).done
    expect(done).toEqual(expect.arrayContaining(['ESTAGIO', 'TCC']))
    expect(done).not.toContain('ENG03055')
    expect(done).not.toContain('MED05011')
    expect(within(etapa10).getByText('2 de 3 feitas')).toBeInTheDocument()
    expect(within(etapa10).getByText(/Toque na que você fez/)).toBeInTheDocument()

    await user.click(within(etapa10).getByRole('button', { name: /Higiene e Segurança do Trabalho/ }))
    // Completed Etapa 10 collapses to a summary row showing 3 de 3 feitas.
    expect(screen.getByRole('button', { name: /Etapa 10.*3 de 3 feitas/ })).toBeInTheDocument()
  })

  it('lets the semester view step into a few empty semesters ahead', async () => {
    const user = userEvent.setup()
    render(<App today={DEC_3_2026} />)
    await user.click(nav().getByRole('button', { name: /Semestre/ }))
    for (const next of ['2027/1', '2027/2', '2028/1']) {
      await user.click(screen.getByRole('button', { name: `Próximo semestre: ${next}` }))
    }
    expect(screen.getByRole('region', { name: 'Semestre 2028/1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Próximo semestre' })).toBeDisabled()
  })

  it('takes changes saved by another tab instead of overwriting them', async () => {
    render(<App today={DEC_3_2026} />)
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!)
    const fromOtherTab = JSON.stringify({ ...saved, done: ['MAT01353'] })
    localStorage.setItem(STORAGE_KEY, fromOtherTab)
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: fromOtherTab }))
    expect(await screen.findByText('6 cr feitos')).toBeInTheDocument()
    expect(localStorage.getItem(STORAGE_KEY)).toBe(fromOtherTab)
  })

  it('shows slack on course cards: the head of the longest chain is crítica', async () => {
    const user = userEvent.setup()
    render(<App today={DEC_3_2026} />)
    await markEtapas(user, 2)
    await user.click(nav().getByRole('button', { name: /Semestre/ }))
    const cardOf = (name: string) =>
      screen.getByRole('button', { name: `Planejar ${name} em 2026/2` }).closest('.card') as HTMLElement
    const card = cardOf('Equações Diferenciais II')
    expect(await within(card).findByText('Crítica')).toBeInTheDocument()
    const mecanica = cardOf('Mecânica Aplicada I')
    expect(await within(mecanica).findByText(/pode adiar 4\+ sem\./)).toBeInTheDocument()
  })

  it('shows no Folga for a locked course (it can’t be taken where it was opened)', async () => {
    const user = userEvent.setup()
    render(<App today={DEC_3_2026} />)
    await markEtapas(user, 2)
    await user.click(nav().getByRole('button', { name: /Semestre/ }))
    await user.click(screen.getByRole('button', { name: 'Mostrar todas' }))
    const tcc = screen.getByRole('button', { name: /Trabalho de Conclusão de Curso/, pressed: false })
    await user.click(tcc.closest('.card')!.querySelector('.body') as HTMLElement)
    const dialog = within(screen.getByRole('dialog', { name: 'Disciplina' }))
    expect(dialog.getByRole('button', { name: 'Bloqueada em 2026/2' })).toBeDisabled()
    expect(dialog.queryByRole('heading', { name: 'Folga' })).toBeNull()
  })

  it('builds an auto-plan from Caminho with collapsible settings and saves or applies it', async () => {
    const user = userEvent.setup()
    render(<App today={DEC_3_2026} />)
    await markEtapas(user, 2)
    await user.click(nav().getByRole('button', { name: /Caminho/ }))
    await user.click(screen.getByRole('button', { name: /Plano automático/ }))

    const sheet = within(screen.getByRole('dialog', { name: 'Plano automático' }))
    await user.click(sheet.getByRole('button', { name: 'Ajustar' }))
    await user.click(sheet.getByRole('button', { name: 'Aumentar créditos por semestre' }))
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).plans[0].settings).toMatchObject({ cap: 29, reserveEtapa10: true })

    await user.click((await sheet.findByText('Mais rápido')).closest('button')!)
    expect(sheet.getByRole('heading', { name: 'Mais rápido' })).toBeInTheDocument()
    await user.click(sheet.getByRole('button', { name: 'Salvar como plano novo' }))

    expect(screen.getByRole('button', { name: /Plano: Plano principal · Mais rápido\./ })).toBeInTheDocument()
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!)
    expect(saved.plans).toHaveLength(2)
    expect(saved.plans[1].semesters.flat()).toContain('TCC')
    expect(saved.plans[1].autoAdded?.length).toBeGreaterThan(0)
    expect(saved.plans[0].semesters).toEqual([]) // the original plan is untouched
    expect(screen.getByText('Formatura prevista')).toBeInTheDocument()
  })

  it('shows a non-blocking banner when a semester ends and confirms passed courses in the sheet', async () => {
    const user = userEvent.setup()
    render(<App today={DEC_3_2026} />)
    await markEtapas(user, 2)
    await user.click(nav().getByRole('button', { name: /Semestre/ }))
    await user.click(screen.getByRole('button', { name: 'Planejar Equações Diferenciais II em 2026/2' }))
    await user.click(screen.getByRole('button', { name: 'Planejar Termodinâmica A em 2026/2' }))
    cleanup()

    render(<App today={new Date('2027-01-05T12:00:00')} />)
    // Non-blocking banner on Semestre instead of ambushing modal.
    await user.click(screen.getByRole('button', { name: /2026\/2 terminou/ }))
    const dialog = within(screen.getByRole('dialog', { name: 'Semestre terminou' }))
    expect(dialog.getByRole('heading', { name: '2026/2 terminou' })).toBeInTheDocument()
    expect(dialog.getByText(/No plano “Plano principal”/)).toBeInTheDocument()
    await user.click(dialog.getByRole('button', { name: /Termodinâmica A/ })) // failed it
    await user.click(dialog.getByRole('button', { name: 'Marcar 1 como feita' }))

    expect(screen.getByText('62 cr feitos')).toBeInTheDocument()
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!)
    expect(saved.done).toContain('MAT01167')
    expect(saved.done).not.toContain('ENG03367')
    expect(saved.plans[0]).toMatchObject({ start: '2027/1', semesters: [] })
  })
})
