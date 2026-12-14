import config from '../../../config.js'
import { fetchRaw } from '../../utils/downloads.js'
import { card } from '../../utils/soft.js'

const TIMEOUT_MS = 8000
const SLOW_MS = 3000

const collectApis = () => {
  const downloads = config.downloads ?? {}
  const found = new Map()

  for (const [name, value] of Object.entries(downloads)) {
    if (typeof value === 'string' && /^https?:\/\//i.test(value)) found.set(name, value.replace(/\/+$/, ''))
  }

  if (/^https?:\/\//i.test(downloads.ytdl?.url ?? '')) found.set('ytdl', downloads.ytdl.url.replace(/\/+$/, ''))
  if (!found.has('anabot')) found.set('anabot', 'https://anabot.my.id')

  return [...found].map(([name, url]) => ({ name, url }))
}

const probe = async ({ name, url }) => {
  const start = Date.now()
  try {
    const response = await fetchRaw(url, { timeout: TIMEOUT_MS })
    const ms = Date.now() - start
    await response.body?.cancel?.().catch(() => {})
    if (response.status >= 500) return { name, state: 'error', ms, detail: `HTTP ${response.status}` }
    if (ms >= SLOW_MS) return { name, state: 'slow', ms, detail: `HTTP ${response.status}` }
    return { name, state: 'online', ms, detail: `HTTP ${response.status}` }
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError'
    return { name, state: 'offline', ms: Date.now() - start, detail: timedOut ? 'Sin respuesta' : error?.cause?.code || error?.message || 'Error' }
  }
}

const ICONS = { online: '🟢', slow: '🟡', error: '🟠', offline: '🔴' }
const ORDER = { online: 0, slow: 1, error: 2, offline: 3 }

export default {
  name: 'apistatus',
  aliases: ['apis', 'estadoapis'],
  description: 'Muestra el estado de las APIs que usa el bot',
  run: async ctx => {
    const apis = collectApis()
    const sent = await ctx.reply(`🕒 Comprobando ${apis.length} APIs...`)

    const results = (await Promise.all(apis.map(probe))).sort(
      (a, b) => ORDER[a.state] - ORDER[b.state] || a.name.localeCompare(b.name)
    )

    const count = state => results.filter(result => result.state === state).length
    const rows = results.map(result => [
      `${ICONS[result.state]} ${result.name}`,
      result.state === 'offline' ? result.detail : `${result.ms}ms · ${result.detail}`
    ])

    const text = [
      card('Estado de las APIs', rows),
      card('Resumen', [
        ['Online', count('online')],
        ['Lentas', count('slow')],
        ['Con error', count('error')],
        ['Caídas', count('offline')]
      ])
    ].join('\n\n')

    if (sent?.key) return ctx.send({ text, edit: sent.key })
    return ctx.reply(text)
  }
}
