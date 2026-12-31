#!/usr/bin/env node
// 11-language README sync gate: README.md (zh-CN) is the source of truth.
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const LANGUAGES = [
  ['README.md', 'zh-CN'],
  ['README-en.md', 'en'],
  ['README-zh-TW.md', 'zh-TW'],
  ['README-ja.md', 'ja'],
  ['README-ko.md', 'ko'],
  ['README-hi.md', 'hi'],
  ['README-es.md', 'es'],
  ['README-pt.md', 'pt'],
  ['README-fr.md', 'fr'],
  ['README-de.md', 'de'],
  ['README-ru.md', 'ru'],
]

const INSTALL_CMD = 'dsh plugin --profile <name> add dsh-observe'
const CONFIG_HEADING_RE = /^##\s+(Configuration|配置|設定|配置說明|設定と構成|설정|कॉन्फ़िगरेशन|Configuración|Configuração|Konfiguration|Конфигурация)(?=\s|$)/iu

const sectionCountOf = (text) => text.split(/\r?\n/u)
  .filter(line => /^##\s+.+$/u.test(line))
  .length

const configKeysOf = (text) => {
  const lines = text.split(/\r?\n/u)
  const start = lines.findIndex(line => CONFIG_HEADING_RE.test(line))
  if (start === -1) return []
  const end = lines.findIndex((line, index) => index > start && /^##\s+/u.test(line))
  const section = lines.slice(start, end === -1 ? undefined : end)
  const keys = []
  for (const line of section) {
    if (!line.startsWith('|')) continue
    const cells = line.split('|').map(cell => cell.trim())
    if (cells.length < 2) continue
    const cell = cells[1]
    if (cell === undefined || !cell.startsWith('`')) continue
    const match = /^`([^`]+)`/u.exec(cell)
    if (match?.[1]) keys.push(match[1])
  }
  return keys
}

const failures = []
const reference = LANGUAGES[0]
if (reference === undefined) process.exit(1)
const refPath = path.join(root, reference[0])
if (!existsSync(refPath)) {
  console.error(`${reference[0]} is missing`)
  process.exit(1)
}
const refText = readFileSync(refPath, 'utf8')
const refSections = sectionCountOf(refText)
const refKeys = configKeysOf(refText)

for (const [file, label] of LANGUAGES) {
  const filePath = path.join(root, file)
  if (!existsSync(filePath)) {
    failures.push(`${file}: missing (${label})`)
    continue
  }
  const text = readFileSync(filePath, 'utf8')
  const sections = sectionCountOf(text)
  if (sections !== refSections || sections !== 6) {
    failures.push(`${file}: ${sections} sections, expected ${refSections}`)
  }
  if (!text.includes(INSTALL_CMD)) {
    failures.push(`${file}: missing install command`)
  }
  for (const [other] of LANGUAGES) {
    if (other !== file && !text.includes(`(${other})`)) {
      failures.push(`${file}: missing language link to ${other}`)
    }
  }
  const keys = configKeysOf(text)
  if (keys.length !== refKeys.length) {
    failures.push(`${file}: ${keys.length} config keys, expected ${refKeys.length}`)
    continue
  }
  for (let index = 0; index < refKeys.length; index++) {
    if (keys[index] !== refKeys[index]) {
      failures.push(`${file}: config key ${index + 1} is ${JSON.stringify(keys[index])}, expected ${JSON.stringify(refKeys[index])}`)
    }
  }
}

if (failures.length > 0) {
  console.error('readme-sync failed:')
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}
console.log(`readme-sync: all ${LANGUAGES.length} READMEs share ${refSections} sections, install command, and ${refKeys.length} config keys`)
