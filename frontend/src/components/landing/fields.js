import { CircuitBoard, Zap, FlaskConical, Sigma, BrainCircuit, IndianRupee, Scale, Code, ShieldCheck, HeartPulse } from 'lucide-react'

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

// All ten fields for the landing carousel, with the roles and skills each one is checked against
// (titles and skills come from backend/content: fields.json, roles.json, skills.csv). `track` is the learner track id.
export const ORBIT = [
  { id: 'sw', track: 'software', name: 'Software and IT', short: 'CODE', Icon: Code, task: 'Fix a function that fails one test',
    blurb: 'Coding, web, data, testing and IT support.', roles: ['Junior Software Developer', 'Web Developer (trainee)', 'Data Analyst (junior)', 'QA Tester'], more: 4,
    skills: ['Python', 'Git and version control', 'SQL', 'Debugging', 'Data structures'] },
  { id: 'fin', track: 'finance', name: 'Finance', short: 'LEDGER', Icon: IndianRupee, task: 'Reconcile a bank statement',
    blurb: 'Accounting, statements, GST and banking.', roles: ['Junior Accountant', 'Financial Analyst (trainee)', 'Banking Associate (trainee)'],
    skills: ['Accounting basics', 'Financial statements', 'GST and Indian taxation', 'Excel and spreadsheets', 'Attention to detail'] },
  { id: 'cyber', track: 'cyber', name: 'Cybersecurity', short: 'SOC', Icon: ShieldCheck, task: 'Triage a phishing inbox', isNew: true,
    blurb: 'Phishing, logs, access and incident response.', roles: ['SOC Analyst L1 (trainee)', 'IT Security Support Associate'],
    skills: ['Network security basics', 'Threat and phishing analysis', 'Log analysis and monitoring', 'Incident response'] },
  { id: 'health', track: 'health', name: 'Healthcare', short: 'CLINIC', Icon: HeartPulse, task: 'Audit a set of medical codes', isNew: true,
    blurb: 'Vitals, lab reports, dose maths and coding. Training simulations only.', roles: ['Medical Coder (trainee)', 'Clinical Lab Assistant', 'Pharmacy Assistant'],
    skills: ['Medical terminology', 'Medical records and coding', 'Vitals and lab values', 'Patient care and infection control'] },
  { id: 'law', track: 'law', name: 'Law', short: 'CLAUSE', Icon: Scale, task: 'Find the clause that will not hold',
    blurb: 'Contracts, research, drafting and compliance.', roles: ['Legal Assistant / Paralegal', 'Compliance Associate (trainee)'],
    skills: ['Legal research and citation', 'Legal drafting', 'Indian contract law', 'Criminal law and procedure basics'] },
  { id: 'ece', track: 'ece', name: 'Electronics and communication', short: 'CIRCUIT', Icon: CircuitBoard, task: 'Find the faulty stage in an amplifier',
    blurb: 'Circuits, digital logic, microcontrollers and PCBs.', roles: ['Embedded Systems Trainee', 'Electronics Test Technician', 'PCB Design Associate'],
    skills: ['Circuit analysis', 'Digital logic', 'Microcontrollers and embedded C', 'Measurement instruments'] },
  { id: 'ee', track: 'electrical', name: 'Electrical', short: 'POWER', Icon: Zap, task: 'Size a cable for a 40 metre run',
    blurb: 'AC power, motors, wiring and safe maintenance.', roles: ['Electrical Maintenance Engineer (trainee)'],
    skills: ['AC circuits and power', 'Motors and transformers', 'Electrical safety', 'Wiring and protection'] },
  { id: 'chem', track: 'chemical', name: 'Chemical engineering', short: 'TITRATE', Icon: FlaskConical, task: 'Hit the equivalence point of a titration',
    blurb: 'Mole balances, reactions, unit operations and safety.', roles: ['Process Trainee (chemical plant)', 'Lab Chemist (QC trainee)'],
    skills: ['Stoichiometry and mole balance', 'Unit operations', 'Process safety', 'Reactions and pH'] },
  { id: 'math', track: 'math', name: 'Mathematics', short: 'PROOF', Icon: Sigma, task: 'Spot the step where a proof breaks',
    blurb: 'Algebra, probability, matrices and quick reasoning.', roles: ['Data / Quant Analyst (trainee)'],
    skills: ['Numerical reasoning', 'Probability', 'Algebra and functions', 'Linear algebra basics'] },
  { id: 'ai', track: 'ai', name: 'AI engineering', short: 'MODEL', Icon: BrainCircuit, task: 'Explain why a model overfits',
    blurb: 'Machine learning, metrics, neural nets and LLM apps.', roles: ['ML / AI Engineer (trainee)'],
    skills: ['Machine learning basics', 'Model evaluation metrics', 'Prompt engineering and LLM apps', 'Neural network basics'] },
]
