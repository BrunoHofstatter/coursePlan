import { energia } from './data/energia'

// Placeholder until the core UI is built (phase 3). Shows that the data loads.
export default function App() {
  const totalCredits = energia.courses.reduce((sum, c) => sum + c.credits, 0)
  return (
    <main className="mx-auto max-w-md p-4 font-sans">
      <h1 className="text-xl font-semibold">Planejador de Semestres</h1>
      <p className="mt-2 text-sm text-gray-600">
        {energia.degreeName}: {energia.courses.length} disciplinas obrigatórias,{' '}
        {totalCredits} créditos. Em construção.
      </p>
    </main>
  )
}
