import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import sitemap from '@astrojs/sitemap';
import svelte from '@astrojs/svelte';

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
    sitemap({
      filter: (page) =>
        !page.startsWith('https://keogan.ca/her') &&
        !page.startsWith('https://keogan.ca/chips'),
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
