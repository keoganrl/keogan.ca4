// The SC1 syllabus: every module in course order, written or not.
//
// This is the one list the course index, the module nav and the spaced-review
// picker all read. A module is "written" when src/content/sc1/<id>.mdx exists;
// until then it shows on the index without a link. Nothing here is a lock:
// every written module is open, and `order` only drives the suggested path.

export type ModuleId =
  | 'tour'
  | 'prereq'
  | 'london'
  | 'bcs'
  | 'electrodynamics'
  | 'checkpoint-a'
  | 'josephson'
  | 'dynamics'
  | 'squids'
  | 'ginzburg-landau'
  | 'sfq'
  | 'microwave'
  | 'checkpoint-b'
  | 'capstone';

export interface SyllabusEntry {
  id: ModuleId;
  /** What the learner sees as the module's number: 0-11, or A/B for checkpoints. */
  label: string;
  title: string;
  /** One line, shown on the index. */
  summary: string;
  duration: string;
  kind: 'module' | 'checkpoint';
}

export const SYLLABUS: SyllabusEntry[] = [
  { id: 'tour', label: '0', kind: 'module', title: 'Tour of the finished circuits', duration: '~3 days',
    summary: 'Where the whole course ends up, shown before any of the physics is explained.' },
  { id: 'prereq', label: '1', kind: 'module', title: 'Prerequisite refresh', duration: '~1 week, or skip',
    summary: 'The quantum mechanics, statistical mechanics and E&M the rest of the course assumes.' },
  { id: 'london', label: '2', kind: 'module', title: 'Phenomenology, London theory and flux quantization', duration: '~1.5 weeks',
    summary: 'Zero resistance, the Meissner effect, penetration depth and the flux quantum.' },
  { id: 'bcs', label: '3', kind: 'module', title: 'BCS, briefly', duration: '~1 week',
    summary: 'Cooper pairs, the energy gap, and why the gap matters for loss and junctions.' },
  { id: 'electrodynamics', label: '4', kind: 'module', title: 'Superconducting electrodynamics', duration: '~1.5 weeks',
    summary: 'Kinetic inductance, surface impedance and superconducting transmission lines.' },
  { id: 'checkpoint-a', label: 'A', kind: 'checkpoint', title: 'Checkpoint A', duration: 'one sitting',
    summary: 'A cumulative, timed, closed-book exam on modules 2 to 4.' },
  { id: 'josephson', label: '5', kind: 'module', title: 'The Josephson effect', duration: '~1.5 weeks',
    summary: 'The DC and AC Josephson relations, IcRn, Josephson inductance and the Fraunhofer pattern.' },
  { id: 'dynamics', label: '6', kind: 'module', title: 'Junction dynamics', duration: '~1.5 weeks',
    summary: 'The RCSJ model, the tilted washboard, hysteresis, Shapiro steps and thermal escape.' },
  { id: 'squids', label: '7', kind: 'module', title: 'SQUIDs', duration: '~1.5 weeks',
    summary: 'DC and rf SQUIDs, the double-well potential, and the bridge to flux qubits.' },
  { id: 'ginzburg-landau', label: '8', kind: 'module', title: 'Ginzburg-Landau theory and vortices', duration: '~1 week',
    summary: 'The order parameter, type I vs II, and why trapped vortices add noise to circuits.' },
  { id: 'sfq', label: '9', kind: 'module', title: 'Single-flux-quantum logic', duration: '~1.5 weeks',
    summary: 'RSFQ, ERSFQ, QFP and AQFP: logic where a bit is one flux quantum.' },
  { id: 'microwave', label: '10', kind: 'module', title: 'Microwave circuits', duration: '~1.5 weeks',
    summary: 'S-parameters, resonators, internal vs coupling Q, cryogenic amplifier chains.' },
  { id: 'checkpoint-b', label: 'B', kind: 'checkpoint', title: 'Checkpoint B', duration: 'one sitting',
    summary: 'A cumulative exam on modules 2 to 10, weighted toward 5 to 10.' },
  { id: 'capstone', label: '11', kind: 'module', title: 'Capstone: an rf-SQUID with QFP readout', duration: '~2 weeks',
    summary: 'The four mini-builds put together into one cell, made to work across bias and parameter spread.' },
];

/** The seven steps every module runs through, in order. */
export const STEPS = [
  { id: 'objectives', title: 'Objectives and pre-test' },
  { id: 'notes', title: 'Notes' },
  { id: 'examples', title: 'Worked examples' },
  { id: 'lab', title: 'Simulator lab' },
  { id: 'problems', title: 'Problem set' },
  { id: 'quiz', title: 'Quiz' },
  { id: 'summary', title: 'Summary' },
] as const;

export type StepId = (typeof STEPS)[number]['id'];

/** The suggested score on a module quiz before moving on. A suggestion only. */
export const SUGGESTED_PASS = 0.8;

export function entry(id: ModuleId): SyllabusEntry {
  const e = SYLLABUS.find((m) => m.id === id);
  if (!e) throw new Error(`Unknown SC1 module: ${id}`);
  return e;
}

/** Position in the course, counting checkpoints, from 0. */
export function indexOf(id: ModuleId): number {
  return SYLLABUS.findIndex((m) => m.id === id);
}

/**
 * The modules a quiz draws spaced review from: one and three teaching modules
 * back. Checkpoints are skipped when counting, since they hold no new material.
 */
export function spacedSources(id: ModuleId): ModuleId[] {
  const teaching = SYLLABUS.filter((m) => m.kind === 'module');
  const i = teaching.findIndex((m) => m.id === id);
  if (i < 0) return [];
  return [1, 3]
    .map((back) => teaching[i - back])
    .filter((m): m is SyllabusEntry => Boolean(m))
    .map((m) => m.id);
}
