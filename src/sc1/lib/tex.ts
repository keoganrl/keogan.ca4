// Build-time TeX for strings that don't go through MDX: question banks and
// component props. $$...$$ is display math, $...$ inline; \$ is a literal
// dollar. Everything outside the math is passed through as trusted HTML,
// since only course authors write these strings.
import katex from 'katex';

export function tex(src: string): string {
  const out: string[] = [];
  const re = /\\\$|\$\$([\s\S]+?)\$\$|\$((?:\\.|[^$\\])+?)\$/g;
  let last = 0;
  for (let m: RegExpExecArray | null; (m = re.exec(src)); ) {
    out.push(src.slice(last, m.index));
    if (m[0] === '\\$') out.push('$');
    else
      out.push(
        katex.renderToString(m[1] ?? m[2], {
          displayMode: m[1] !== undefined,
          output: 'html',
          throwOnError: true,
        }),
      );
    last = re.lastIndex;
  }
  out.push(src.slice(last));
  return out.join('');
}

import type { Question } from './questions';

/** The same question with every string field rendered. Answers are untouched. */
export function renderQuestion<Q extends Question>(q: Q): Q {
  const r = { ...q, prompt: tex(q.prompt), explain: q.explain && tex(q.explain) };
  if (q.kind === 'choice') return { ...r, options: q.options.map(tex) } as Q;
  return { ...r, unit: q.unit && tex(q.unit) } as Q;
}
