import config from '../../../config.js'
import { fetchRaw } from '../../utils/downloads.js'
import { card } from '../../utils/soft.js'

const TIMEOUT_MS = 8000
const SLOW_MS = 3000

const cfg = name => String(config.downloads?.[name] ?? '').replace(/\/+$/, '')

const SOURCES = {
  lempi: () => cfg('lempi') || 'https://api.lempi.lat',
  anabot: () => 'https://anabot.my.id',
  njabulo: () => 'https://njabulo-ai.vercel.app',
  ytdl: () => String(config.downloads?.ytdl?.url ?? '').replace(/\/+$/, ''),
  ootaizumi: () => cfg('ootaizumi') || 'https://api.ootaizumi.web.id',
  delirius: () => cfg('delirius') || 'https://api.delirius.online',
  zenzxz: () => cfg('zenzxz') || 'https://api.zenzxz.my.id',
  siputzx: () => cfg('siputzx') || 'https://api.siputzx.my.id',
  vreden: () => cfg('vreden') || 'https://api.vreden.web.id',
  fare: () => cfg('fare') || 'https://fare.ink',
  tikwm: () => cfg('tikwm') || 'https://www.tikwm.com',
  pinterest: () => 'https://www.pinterest.com',
  bing: () => 'https://www.bing.com',
  aptoide: () => 'https://ws75.aptoide.com',
  gdrive: () => 'https://drive.google.com',
  mediafire: () => 'https://www.mediafire.com'
}

const COMMANDS = [
  { label: 'YouTube', cmds: ['play', 'play2', 'ytmp3', 'ytmp4'], sources: ['njabulo', 'lempi', 'anabot', 'ytdl'] },
  { label: 'Instagram', cmds: ['instagram', 'ig', 'reel'], sources: ['ootaizumi', 'delirius', 'zenzxz', 'siputzx'] },
  { label: 'Facebook', cmds: ['facebook', 'fb'], sources: ['delirius', 'zenzxz', 'siputzx'] },
  { label: 'Twitter/X', cmds: ['twitter', 'x', 'tw'], sources: ['delirius', 'zenzxz', 'siputzx'] },
  { label: 'TikTok', cmds: ['tiktok', 'tt'], sources: ['tikwm'] },
  { label: 'Pinterest', cmds: ['pinterest', 'pin'], sources: ['fare', 'delirius', 'pinterest', 'bing'] },
  { label: 'Imagen', cmds: ['imagen', 'img', 'image'], sources: ['delirius', 'siputzx', 'vreden'] },
  { label: 'APK', cmds: ['apk', 'aptoide', 'apkdl'], sources: ['aptoide'] },
  { label: 'Google Drive', cmds: ['gdrive', 'drive'], sources: ['gdrive'] },
  { label: 'MediaFire', cmds: ['mediafire', 'mf'], sources: ['mediafire'] }
]

const ICONS = { online: '🟢', slow: '🟡', error: '🟠', offline: '🔴' }

const probe = async name => {
  const url = SOURCES[name]()
  if (!url) return { name, state: 'skip' }
  const start = Date.now()
  try {
    const response = await fetchRaw(url, { timeout: TIMEOUT_MS })
    const ms = Date.now() - start
    await response.body?.cancel?.().catch(() => {})
    if (response.status >= 500) return { name, state: 'error', ms, detail: `HTTP ${response.status}` }
    return { name, state: ms >= SLOW_MS ? 'slow' : 'online', ms, detail: `${ms}ms` }
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError'
    return { name, state: 'offline', ms: Date.now() - start, detail: timedOut ? 'Sin respuesta' : error?.cause?.code || error?.message || 'Error' }
  }
}

const overall = list => {
  const alive = list.filter(item => item.state === 'online' || item.state === 'slow')
  if (!alive.length) return '🔴'
  return alive.length === list.length && alive.every(item => item.state === 'online') ? '🟢' : '🟡'
}

export default {
  name: 'apistatus',
  aliases: ['apis', 'estadoapis'],
  description: 'Muestra el estado de las APIs agrupado por comando (YouTube, Instagram...)',
  run: async ctx => {
    const filter = String(ctx.text ?? '').trim().toLowerCase()
    const groups = filter
      ? COMMANDS.filter(group => group.label.toLowerCase().includes(filter) || group.cmds.includes(filter))
      : COMMANDS

    if (!groups.length) {
      return ctx.reply(
        card('Comando no encontrado', [
          `Usa ${ctx.prefix}${ctx.command} sin texto para ver todos`,
          `Disponibles: ${COMMANDS.map(group => group.label).join(', ')}`
        ])
      )
    }

    const sent = await ctx.reply('🕒 Comprobando APIs...')

    const names = [...new Set(groups.flatMap(group => group.sources))]
    const probes = new Map((await Promise.all(names.map(probe))).map(result => [result.name, result]))

    const blocks = groups.map(group => {
      const list = group.sources.map(name => probes.get(name)).filter(result => result.state !== 'skip')
      const rows = list.map(result => [`${ICONS[result.state]} ${result.name}`, result.detail])
      return card(`${overall(list)} ${group.label} (${ctx.prefix}${group.cmds[0]})`, rows)
    })

    const text = blocks.join('\n\n')
    if (sent?.key) return ctx.send({ text, edit: sent.key })
    return ctx.reply(text)
  }
}
