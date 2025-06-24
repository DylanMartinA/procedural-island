import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSync } from 'esbuild'
import type { IslandReport } from './cross-engine-probe'

// the shell that ships with macOS. JavaScriptCore is the engine behind Safari
// and iOS web views
const JSC_PATH =
  '/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc'
const PROBE_PATH = join(import.meta.dirname, 'cross-engine-probe.ts')
// the probe prints about 9 MB, well past execFileSync's 1 MB default
const OUTPUT_LIMIT = 64 * 1024 * 1024

function main() {
  if (!existsSync(JSC_PATH)) {
    console.log(`needs macOS, for the JavaScriptCore shell at ${JSC_PATH}`)
    process.exitCode = 1
    return
  }
  // one bundle for both, so the only difference is the engine
  const [bundle] = buildSync({
    entryPoints: [PROBE_PATH],
    bundle: true,
    format: 'iife',
    write: false,
    logLevel: 'warning',
  }).outputFiles
  const folder = mkdtempSync(join(tmpdir(), 'cross-engine-'))
  try {
    const bundlePath = join(folder, 'probe.js')
    writeFileSync(bundlePath, bundle.text)
    const fromJsc = runProbe(JSC_PATH, bundlePath)
    const fromNode = runProbe(process.execPath, bundlePath)
    console.log(
      `${fromJsc.length} islands under JavaScriptCore and Node ${process.version}`,
    )
    compareReports(fromJsc, fromNode)
  } finally {
    rmSync(folder, { recursive: true })
  }
}

function runProbe(engine: string, bundlePath: string): IslandReport[] {
  const output = execFileSync(engine, [bundlePath], {
    encoding: 'utf8',
    maxBuffer: OUTPUT_LIMIT,
  })
  return output
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
}

function compareReports(fromJsc: IslandReport[], fromNode: IslandReport[]) {
  const islandsDiffering = new Map<string, number>()
  let labelMismatches = 0
  let valueCount = 0
  let valuesDiffering = 0
  let largestDifference = 0
  fromJsc.forEach((jsc, index) => {
    const node = fromNode[index]
    for (const name of Object.keys(jsc.arrays)) {
      if (jsc.arrays[name] === node.arrays[name]) continue
      islandsDiffering.set(name, (islandsDiffering.get(name) ?? 0) + 1)
    }
    // a different count or order would line the values up wrong
    if (jsc.labels.join() !== node.labels.join()) {
      labelMismatches++
      return
    }
    valueCount += jsc.values.length
    jsc.values.forEach((value, valueIndex) => {
      const difference = Math.abs(value - node.values[valueIndex])
      if (difference === 0) return
      valuesDiffering++
      largestDifference = Math.max(largestDifference, difference)
    })
  })

  if (islandsDiffering.size === 0) {
    console.log('island and prop mesh arrays: bit for bit the same')
  }
  for (const [name, islands] of islandsDiffering) {
    console.log(`${name}: differ on ${islands} of ${fromJsc.length} islands`)
  }
  console.log(
    labelMismatches === 0
      ? 'zones, prop kinds and variants: all the same'
      : `zones, prop kinds or variants: differ on ${labelMismatches} of ` +
          `${fromJsc.length} islands`,
  )
  const share = ((valuesDiffering / valueCount) * 100).toFixed(1)
  console.log(
    `placement and prop values: ${valuesDiffering} of ${valueCount} ` +
      `(${share}%) differ, by at most ${largestDifference.toExponential(1)}`,
  )
  // last bit differences in the doubles are expected, anything else isn't
  if (islandsDiffering.size > 0 || labelMismatches > 0) process.exitCode = 1
}

main()
