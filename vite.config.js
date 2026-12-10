import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

// One landing page per artist, e.g. /bonobo/, so a link can be shared with that artist's fans only.
const ENTRIES = {
  'bonobo': ['bonobo', 'Bonobo'],
  'tame-impala': ['tame_impala', 'Tame Impala'],
  'fred-again': ['fred_again', 'Fred again..'],
  'four-tet': ['four_tet', 'Four Tet'],
  'rufus-du-sol': ['rufus_du_sol', 'RÜFÜS DU SOL'],
}
const entryPages = () => ({
  name: 'entry-pages',
  apply: 'build',
  closeBundle() {
    const dist = path.resolve('dist'), base = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
    for (const [slug, [id, name]] of Object.entries(ENTRIES)) {
      const title = `How well do you know ${name}?`, desc = `Short rounds on ${name}. See how you rank against other fans.`
      let h = base.replace(/="\.\//g, '="../')
        .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
        .replace(/(<meta name="description" content=")[^"]*/, `$1${desc}`)
        .replace(/(<meta property="og:title" content=")[^"]*/, `$1${title}`)
        .replace(/(<meta property="og:description" content=")[^"]*/, `$1${desc}`)
        .replace(/\s*<meta property="og:image[^>]*>/g, '')
        .replace(/\s*<meta name="twitter:image"[^>]*>/g, '')
        .replace('content="summary_large_image"', 'content="summary"')
        .replace('<div id="root">', `<script>window.__ENTRY=${JSON.stringify(id)}</script><div id="root">`)
      fs.mkdirSync(path.join(dist, slug), { recursive: true })
      fs.writeFileSync(path.join(dist, slug, 'index.html'), h)
    }
  },
})
export default defineConfig({ plugins: [react(), entryPages()], base: './' })
