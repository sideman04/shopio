import { readFile, writeFile } from 'node:fs/promises'
import { deflateSync, inflateSync } from 'node:zlib'

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const sourcePath = new URL('../public/logo.png', import.meta.url)
const iconDirectory = new URL('../public/icons/', import.meta.url)

function readPng(buffer) {
  if (!buffer.subarray(0, 8).equals(signature)) {
    throw new Error('public/logo.png is not a PNG image.')
  }

  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  let interlace = 0
  const imageData = []

  for (let offset = 8; offset < buffer.length;) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString('ascii', offset + 4, offset + 8)
    const data = buffer.subarray(offset + 8, offset + 8 + length)

    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
      interlace = data[12]
    } else if (type === 'IDAT') {
      imageData.push(data)
    } else if (type === 'IEND') {
      break
    }
    offset += length + 12
  }

  if (bitDepth !== 8 || colorType !== 6 || interlace !== 0) {
    throw new Error('public/logo.png must be a non-interlaced 8-bit RGBA PNG.')
  }

  const bytesPerRow = width * 4
  const compressed = inflateSync(Buffer.concat(imageData))
  const pixels = Buffer.alloc(height * bytesPerRow)

  for (let y = 0; y < height; y += 1) {
    const filter = compressed[y * (bytesPerRow + 1)]
    const sourceRow = y * (bytesPerRow + 1) + 1
    const targetRow = y * bytesPerRow

    for (let x = 0; x < bytesPerRow; x += 1) {
      const raw = compressed[sourceRow + x]
      const left = x >= 4 ? pixels[targetRow + x - 4] : 0
      const above = y > 0 ? pixels[targetRow + x - bytesPerRow] : 0
      const upperLeft =
        y > 0 && x >= 4 ? pixels[targetRow + x - bytesPerRow - 4] : 0

      let predictor = 0
      if (filter === 1) predictor = left
      else if (filter === 2) predictor = above
      else if (filter === 3) predictor = Math.floor((left + above) / 2)
      else if (filter === 4) {
        const estimate = left + above - upperLeft
        const leftDistance = Math.abs(estimate - left)
        const aboveDistance = Math.abs(estimate - above)
        const upperLeftDistance = Math.abs(estimate - upperLeft)
        predictor =
          leftDistance <= aboveDistance && leftDistance <= upperLeftDistance
            ? left
            : aboveDistance <= upperLeftDistance
              ? above
              : upperLeft
      } else if (filter !== 0) {
        throw new Error(`Unsupported PNG filter: ${filter}`)
      }

      pixels[targetRow + x] = (raw + predictor) & 0xff
    }
  }

  return { width, height, pixels }
}

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc & 1) ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
  }
  return crc >>> 0
})

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const name = Buffer.from(type, 'ascii')
  const output = Buffer.alloc(data.length + 12)
  output.writeUInt32BE(data.length, 0)
  name.copy(output, 4)
  data.copy(output, 8)
  output.writeUInt32BE(crc32(Buffer.concat([name, data])), data.length + 8)
  return output
}

function sample(image, x, y, channel) {
  const clampedX = Math.max(0, Math.min(image.width - 1, x))
  const clampedY = Math.max(0, Math.min(image.height - 1, y))
  const x0 = Math.floor(clampedX)
  const y0 = Math.floor(clampedY)
  const x1 = Math.min(image.width - 1, x0 + 1)
  const y1 = Math.min(image.height - 1, y0 + 1)
  const xWeight = clampedX - x0
  const yWeight = clampedY - y0
  const topLeft = image.pixels[(y0 * image.width + x0) * 4 + channel]
  const topRight = image.pixels[(y0 * image.width + x1) * 4 + channel]
  const bottomLeft = image.pixels[(y1 * image.width + x0) * 4 + channel]
  const bottomRight = image.pixels[(y1 * image.width + x1) * 4 + channel]

  return (
    topLeft * (1 - xWeight) * (1 - yWeight) +
    topRight * xWeight * (1 - yWeight) +
    bottomLeft * (1 - xWeight) * yWeight +
    bottomRight * xWeight * yWeight
  )
}

function resizeToSquare(image, size) {
  const scale = size / Math.max(image.width, image.height)
  const drawWidth = Math.round(image.width * scale)
  const drawHeight = Math.round(image.height * scale)
  const left = Math.floor((size - drawWidth) / 2)
  const top = Math.floor((size - drawHeight) / 2)
  const pixels = Buffer.alloc(size * size * 4)

  for (let y = 0; y < drawHeight; y += 1) {
    for (let x = 0; x < drawWidth; x += 1) {
      const sourceX = (x + 0.5) / scale - 0.5
      const sourceY = (y + 0.5) / scale - 0.5
      const target = ((top + y) * size + left + x) * 4
      const alpha = sample(image, sourceX, sourceY, 3)

      pixels[target + 3] = Math.round(alpha)
      for (let channel = 0; channel < 3; channel += 1) {
        let premultiplied = 0
        for (const [offsetX, offsetY, weight] of [
          [0, 0, (1 - (sourceX - Math.floor(sourceX))) * (1 - (sourceY - Math.floor(sourceY)))],
          [1, 0, (sourceX - Math.floor(sourceX)) * (1 - (sourceY - Math.floor(sourceY)))],
          [0, 1, (1 - (sourceX - Math.floor(sourceX))) * (sourceY - Math.floor(sourceY))],
          [1, 1, (sourceX - Math.floor(sourceX)) * (sourceY - Math.floor(sourceY))],
        ]) {
          const sampleX = Math.max(0, Math.min(image.width - 1, Math.floor(sourceX) + offsetX))
          const sampleY = Math.max(0, Math.min(image.height - 1, Math.floor(sourceY) + offsetY))
          const sourceOffset = (sampleY * image.width + sampleX) * 4
          premultiplied +=
            image.pixels[sourceOffset + channel] *
            image.pixels[sourceOffset + 3] /
            255 *
            weight
        }
        pixels[target + channel] = alpha > 0 ? Math.round(premultiplied * 255 / alpha) : 0
      }
    }
  }

  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8
  header[9] = 6

  const scanlines = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1)
    scanlines[row] = 0
    pixels.copy(scanlines, row + 1, y * size * 4, (y + 1) * size * 4)
  }

  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(scanlines)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const logo = readPng(await readFile(sourcePath))
const outputs = [
  ['icon-192x192.png', 192],
  ['icon-512x512.png', 512],
  ['icon-maskable-512x512.png', 512],
  ['apple-touch-icon.png', 180],
]

for (const [filename, size] of outputs) {
  await writeFile(new URL(filename, iconDirectory), resizeToSquare(logo, size))
}

console.info(`Generated ${outputs.length} PWA icons from public/logo.png.`)
