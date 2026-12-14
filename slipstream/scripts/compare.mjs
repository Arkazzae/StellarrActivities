import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { build } from 'vite'

const read = (path) => readFileSync(path, 'utf8')
const result = await build({
  configFile: false,
  build: {
    target: 'es2022',
    write: false,
    lib: { entry: 'benchmarks/viewer.js', formats: ['iife'], name: 'SlipstreamComparison' },
  },
})
const output = result[0].output
const js = output.find((part) => part.type === 'chunk').code
const css = output.find((part) => part.fileName.endsWith('.css')).source
const licenses = ['zorzajs', '@fontsource/barlow', '@fontsource/barlow-condensed']
  .map((name) => read('node_modules/' + name + '/LICENSE'))
  .concat(read('public/licenses/RocketSim.txt'))
  .join('\n\n')
const page = read('benchmarks/index.html')
  .replace(
    '/mark.svg',
    () => 'data:image/svg+xml;base64,' + Buffer.from(read('public/mark.svg')).toString('base64'),
  )
  .replace('/*STYLE*/', () => css)
  .replace(
    '<script type="module" src="./viewer.js"></script>',
    () => '<script>' + js.replaceAll('</script', '<\\/script') + '</script>',
  )
mkdirSync('dist', { recursive: true })
writeFileSync('dist/Porownanie.html', page + '\n<!--\n' + licenses + '\n-->\n')
