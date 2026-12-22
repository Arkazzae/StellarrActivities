import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (file) => readFileSync(file, 'utf8')
function data(file, mime) {
  return 'data:' + mime + ';base64,' + readFileSync(resolve('dist', file)).toString('base64')
}
const licenses = ['zorzajs', '@fontsource/barlow', '@fontsource/barlow-condensed']
  .map((name) => name + '\n' + read('node_modules/' + name + '/LICENSE'))
  .concat('RocketSim (JavaScript adaptation)\n' + read('public/licenses/RocketSim.txt'))
  .join('\n\n')
const html = read('dist/index.html')
  .replace(/<link rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/, (_, path) => {
    const css = read(resolve('dist', path)).replace(
      /url\(\.\/([^)]+\.(woff2?))\)/g,
      (_, name, format) => 'url(' + data('assets/' + name, 'font/' + format) + ')',
    )
    return '<style>' + css + '</style>'
  })
  .replace(/<script type="module"[^>]+src="([^"]+)"[^>]*><\/script>/, (_, path) => {
    const source = read(resolve('dist', path))
      .replaceAll('./solstice.webp', data('solstice.webp', 'image/webp'))
      .replace(
        /\.\/(euphoric-ascent|where-the-colors-change|we-come-alive|ball-shot-alt|ball-shot|ball-touch|ball-turf|car-crash|goal-explosion-alt2|goal-explosion-alt|goal-explosion|ui-click|paint-spray|boost-loop)\.ogg/g,
        (_, name) => data(name + '.ogg', 'audio/ogg'),
      )
    return '<script type="module">' + source.replaceAll('</script', '<\\/script') + '</script>'
  })
  .replaceAll('./icon.png', data('icon.png', 'image/png'))
  .replaceAll('./cover.webp', data('cover.webp', 'image/webp'))
writeFileSync('dist/Slipstream.html', html + '\n<!--\n' + licenses + '\n-->\n')
