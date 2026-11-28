// Module 0, Tour of the finished circuits: pre-test, checks and quiz.
import type { QuestionBank } from '../lib/questions';

const tour: QuestionBank = {
  pretest: [
    {
      id: 'pre-resistance',
      kind: 'choice',
      prompt: 'Below its critical temperature, what is the DC resistance of a superconducting wire carrying a small current?',
      options: ['Exactly zero, as far as anyone can measure', 'Small but measurable', 'About the same as copper at 4 K'],
      answer: 0,
      explain:
        'Zero. Currents set going in superconducting rings have circulated for years with no measurable decay. Module 2 shows why, and module 5 shows where "small current" runs out.',
    },
    {
      id: 'pre-flux',
      kind: 'choice',
      prompt: 'A closed superconducting ring traps magnetic flux. How much can it hold?',
      options: ['Any amount', 'Only whole multiples of one fixed flux quantum', 'None: a superconductor always pushes the field out'],
      answer: 1,
      explain:
        'Whole multiples of $\\Phi_0 = h/2e \\approx 2.07 \\times 10^{-15}$ Wb. That one number runs through the entire course. Module 2 derives it.',
    },
    {
      id: 'pre-pulse',
      kind: 'choice',
      prompt: 'A single-flux-quantum logic pulse lasts about 2 ps. Roughly how big is its voltage?',
      options: ['About 1 µV', 'About 1 mV', 'About 1 V'],
      answer: 1,
      explain:
        'About 1 mV. The area under the pulse is fixed at $\\int V\\,dt = \\Phi_0 \\approx 2.07$ mV·ps, so a 2 ps pulse is about a millivolt tall.',
    },
  ],

  checks: [
    {
      id: 'c-phi0',
      kind: 'number',
      prompt: 'Work out $\\Phi_0 = h/2e$, with $h = 6.626 \\times 10^{-34}$ J·s and $e = 1.602 \\times 10^{-19}$ C.',
      answer: 2.068,
      tol: 0.01,
      unit: '$\\times 10^{-15}$ Wb',
      explain: '$6.626 \\times 10^{-34} / (2 \\times 1.602 \\times 10^{-19}) = 2.068 \\times 10^{-15}$ Wb. The 2 is there because the charge carriers are pairs of electrons.',
    },
    {
      id: 'c-lj',
      kind: 'number',
      prompt: 'A junction with $I_c = 100\\ \\mu$A sits at rest, so $\\varphi \\approx 0$. What is its Josephson inductance?',
      answer: 3.291,
      tol: 0.02,
      unit: 'pH',
      explain:
        '$L_J = \\Phi_0 / 2\\pi I_c = 2.068 \\times 10^{-15} / (2\\pi \\times 10^{-4}) = 3.29$ pH. That is the size of a few microns of on-chip wiring, which is why junction circuits are compact.',
    },
    {
      id: 'c-squid-period',
      kind: 'choice',
      prompt: 'As you slowly raise the flux through a dc SQUID, its critical current rises and falls. What is the period?',
      options: ['$\\Phi_0 / 2$', '$\\Phi_0$', '$2\\Phi_0$'],
      answer: 1,
      explain: 'One flux quantum. Flux quantization in the loop is what sets it, and module 7 works through the derivation.',
    },
    {
      id: 'c-jtl-bias',
      kind: 'choice',
      prompt: 'Why are the junctions in a JTL biased fairly close to their critical current, at about 70%, rather than well below it?',
      options: [
        'So the small extra current from a neighbour switching is enough to tip them over',
        'So they switch on their own and keep the line busy',
        'To keep the bias power as low as possible',
      ],
      answer: 0,
      explain:
        'Each junction is primed. When the one before it slips, current shifts through the coupling inductor, and that extra push is enough to switch it. Below about $0.1\\,I_c$ in the simulator, it isn\'t.',
    },
    {
      id: 'c-qubit',
      kind: 'choice',
      prompt: 'Which SC1 circuit is the direct classical ancestor of D-Wave\'s qubits?',
      options: ['The dc SQUID', 'The rf SQUID', 'The JTL'],
      answer: 1,
      explain: 'The rf SQUID. Its two circulating-current states become the qubit\'s two basis states once the circuit is small, cold and quiet enough. SC2 picks it up from there.',
    },
    {
      id: 'f-josephson',
      kind: 'number',
      prompt: 'So at $V = 100\\ \\mu$V, what is $f$?',
      answer: 48.36,
      tol: 0.01,
      unit: 'GHz',
      explain: '$f = V/\\Phi_0 = 10^{-4} / 2.068 \\times 10^{-15} = 4.836 \\times 10^{10}$ Hz, or 48.4 GHz.',
    },
    {
      id: 's-energy',
      kind: 'number',
      prompt: 'How many times bigger is $I_c\\Phi_0$ than $k_B T$ at 4.2 K, for $I_c = 100\\ \\mu$A? ($k_B = 1.381 \\times 10^{-23}$ J/K.)',
      answer: 3567,
      tol: 0.03,
      unit: '',
      explain:
        '$I_c\\Phi_0 = 10^{-4} \\times 2.068 \\times 10^{-15} = 2.07 \\times 10^{-19}$ J. $k_B T = 1.381 \\times 10^{-23} \\times 4.2 = 5.80 \\times 10^{-23}$ J. The ratio is about 3,600, so heat almost never flips the junction by accident. Module 6 makes "almost never" exact.',
    },
  ],

  quiz: [
    {
      id: 'q-phi0',
      kind: 'number',
      spaced: true,
      prompt: 'What is the flux quantum $\\Phi_0$?',
      answer: 2.068,
      tol: 0.02,
      unit: '$\\times 10^{-15}$ Wb',
      explain: '$\\Phi_0 = h/2e = 2.068 \\times 10^{-15}$ Wb.',
    },
    {
      id: 'q-pulse-area',
      kind: 'choice',
      spaced: true,
      prompt: 'During one SFQ pulse, the time integral of the voltage across the junction, $\\int V\\,dt$, equals',
      options: ['$e$', '$\\Phi_0$', '$h$', 'Something that depends on the junction\'s $I_c$'],
      answer: 1,
      explain: 'One flux quantum, whatever the junction. The phase slips by $2\\pi$ and $V = (\\Phi_0/2\\pi)\\,d\\varphi/dt$, so the integral is $\\Phi_0$.',
    },
    {
      id: 'q-josephson-f',
      kind: 'number',
      spaced: true,
      prompt: 'A junction is held at a steady 1.0 mV. At what frequency does its supercurrent oscillate?',
      answer: 483.6,
      tol: 0.02,
      unit: 'GHz',
      explain: '$f = V / \\Phi_0 = 10^{-3} / 2.068 \\times 10^{-15} = 483.6$ GHz.',
    },
    {
      id: 'q-squid',
      kind: 'choice',
      spaced: true,
      prompt: 'What makes a dc SQUID a good magnetometer?',
      options: [
        'Its critical current varies periodically with flux, one period per $\\Phi_0$, so a tiny flux change shifts it measurably',
        'It expels all flux, so any field it detects must be external',
        'Its resistance is zero, so it adds no noise',
      ],
      answer: 0,
      explain: 'The periodic $I_c(\\Phi)$, with period $\\Phi_0$. Bias it on the steep part of that curve and a fraction of a flux quantum gives a clear voltage change.',
    },
    {
      id: 'q-rf-wells',
      kind: 'choice',
      spaced: true,
      prompt: 'An rf SQUID with $\\beta_L > 1$, biased at half a flux quantum. Its potential has',
      options: ['One minimum', 'Two minima: current circulating one way or the other', 'No minimum at all'],
      answer: 1,
      explain: 'Two minima. That double well is what lets it store a bit, and later a qubit.',
    },
    {
      id: 'q-jtl-bias',
      kind: 'choice',
      prompt: 'In a working JTL, each junction is biased at about',
      options: ['10% of $I_c$', '70% of $I_c$', '130% of $I_c$'],
      answer: 1,
      explain: 'About 70%. Close enough to $I_c$ that a neighbour can tip it over, far enough below that it never switches on its own.',
    },
    {
      id: 'q-jtl-betac',
      kind: 'choice',
      prompt: 'In the simulator, you raised every junction\'s $\\beta_c$ a long way and kept the rest at the defaults. What happened?',
      options: [
        'The pulse went faster and cleaner',
        'The junctions overshot: extra pulses came out, or the line latched in the voltage state',
        'Nothing: capacitance doesn\'t affect switching',
      ],
      answer: 1,
      explain:
        'With too little damping a switched junction swings past $2\\pi$ and keeps going. That is why SFQ junctions are shunted with a resistor to bring $\\beta_c$ down to about 1 (module 6).',
    },
    {
      id: 'q-capstone',
      kind: 'choice',
      prompt: 'In the capstone cell, which element turns the rf SQUID\'s state into a clean, latched 0 or 1?',
      options: ['The flux bias line', 'The QFP', 'The readout resonator'],
      answer: 1,
      explain: 'The QFP, a clocked parametron that amplifies a small circulating current into a full-sized state (module 9).',
    },
  ],
};

export default tour;
