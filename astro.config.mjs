import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import sitemap from '@astrojs/sitemap';
import svelte from '@astrojs/svelte';
import mdx from '@astrojs/mdx';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

export default defineConfig({
  output: 'static',
  adapter: vercel({
    webAnalytics: {
      enabled: true,
    },
  }),
  site: 'https://keogan.ca',
  // "How I Record" and "How I Draw" used to be their own project pages; they
  // are now the closing sections of the pages they describe.
  redirects: {
    '/projects/how-i-record': '/projects/piano-covers#how-i-record',
    '/projects/how-i-draw': '/projects/graphite-cars#how-i-draw',
  },
  integrations: [
    svelte(),
    // MDX is only used by the SC1 course (src/content/sc1). Math is rendered
    // to HTML at build time, so no KaTeX script ships to the browser; the
    // course layout loads KaTeX's stylesheet and fonts.
    mdx({
      remarkPlugins: [remarkMath],
      rehypePlugins: [[rehypeKatex, { output: 'html' }]],
    }),
    sitemap({
      filter: (page) =>
        !page.startsWith('https://keogan.ca/her') &&
        !page.startsWith('https://keogan.ca/chips') &&
        // The course is in progress and not linked from the site yet.
        !page.startsWith('https://keogan.ca/sc1'),
    }),
  ],
  build: {
    inlineStylesheets: 'always',
  },
  // Markdown images (and any <Image> without its own widths) get a srcset and
  // sizes, so a phone downloads a phone-sized drawing. Styling stays ours:
  // responsiveStyles is off, and .article-body img already sets width: 100%.
  image: {
    layout: 'constrained',
  },
});
