import { CircuitBoard, Zap, FlaskConical, Sigma, BrainCircuit, IndianRupee, Scale, Code } from 'lucide-react'

// The eight fields ProofPath can prove today, with one real task each.
// English text here is a fallback; the UI shows land.f.<id>.name/short/task from lib/i18n/public.js.
export const FIELDS = [
  { id: 'ece', name: 'Electronics and communication', short: 'Circuits', Icon: CircuitBoard, task: 'Find the faulty stage in an amplifier' },
  { id: 'ee', name: 'Electrical', short: 'Power', Icon: Zap, task: 'Size a cable for a 40 metre run' },
  { id: 'chem', name: 'Chemical', short: 'Titration', Icon: FlaskConical, task: 'Hit the equivalence point of a titration' },
  { id: 'math', name: 'Mathematics', short: 'Proof', Icon: Sigma, task: 'Spot the step where a proof breaks' },
  { id: 'ai', name: 'AI engineering', short: 'Models', Icon: BrainCircuit, task: 'Explain why a model overfits' },
  { id: 'fin', name: 'Finance', short: 'Loans', Icon: IndianRupee, task: 'Work out the real cost of a loan' },
  { id: 'law', name: 'Law', short: 'Contracts', Icon: Scale, task: 'Find the clause that will not hold' },
  { id: 'sw', name: 'Software and IT', short: 'Code', Icon: Code, task: 'Fix a function that fails one test' },
]
