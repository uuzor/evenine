// Composite sim RGBA screenshot onto black so text is visible to reviewers.
const { PNG } = require('pngjs')
const fs = require('fs')
const [src, dst] = process.argv.slice(2)
const png = PNG.sync.read(fs.readFileSync(src))
const out = new PNG({ width: png.width, height: png.height })
for (let i = 0; i < png.data.length; i += 4) {
  const lit = png.data[i + 3] > 0
  out.data[i] = lit ? 60 : 10
  out.data[i + 1] = lit ? 255 : 20
  out.data[i + 2] = lit ? 120 : 15
  out.data[i + 3] = 255
}
// 2x upscale for readability
const big = new PNG({ width: png.width * 2, height: png.height * 2 })
for (let y = 0; y < big.height; y++) for (let x = 0; x < big.width; x++) {
  const s = ((y >> 1) * png.width + (x >> 1)) * 4, d = (y * big.width + x) * 4
  big.data[d] = out.data[s]; big.data[d + 1] = out.data[s + 1]; big.data[d + 2] = out.data[s + 2]; big.data[d + 3] = 255
}
fs.writeFileSync(dst, PNG.sync.write(big))
console.log('wrote', dst, png.width + 'x' + png.height)
