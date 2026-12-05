import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import config from '../../config.js'
import { jidNumber } from './jid.js'
import { getUser as getProfile, targetRaw } from './profiles.js'
import { isEnabled } from './settings.js'

const file = fileURLToPath(new URL('../../data/economy.json', import.meta.url))
const backupFile = `${file}.pre-global.bak`
const saveDelayMs = 5000

const cooldownFields = [
  'lastwork',
  'lastslut',
  'lastcrime',
  'lastmine',
  'lastinvoke',
  'lastfish',
  'lasthunt',
  'lastdungeon',
  'lastadventure',
  'laststeal',
  'lastdaily',
  'lastweekly',
  'lastmonthly',
  'lastcoffer',
  'lastslot',
  'lastroulette',
  'lastppt',
  'lastcoinflip',
  'lastApuesta'
]

const latestFields = ['lastCmd', ...cooldownFields]
const statFields = ['health', 'stamina', 'magic']

const blankWallet = () => ({
  coins: 0,
  bank: 0,
  health: 100,
  stamina: 100,
  magic: 100,
  lastCmd: 0,
  inventory: {},
  weapons: {},
  tools: {},
  ...Object.fromEntries(cooldownFields.map(field => [field, 0]))
})

const blankGlobal = () => ({
  streak: 0,
  lastDailyGlobal: 0,
  weeklyStreak: 0,
  lastWeeklyGlobal: 0,
  monthlyStreak: 0,
  lastMonthlyGlobal: 0
})

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const mergeWallets = list => {
  const merged = blankWallet()
  const newest = list.reduce((best, wallet) => ((Number(wallet.lastCmd) || 0) >= (Number(best.lastCmd) || 0) ? wallet : best))

  for (const wallet of list) {
    merged.coins += Number(wallet.coins) || 0
    merged.bank += Number(wallet.bank) || 0

    for (const field of latestFields) merged[field] = Math.max(merged[field], Number(wallet[field]) || 0)

    if (isObject(wallet.inventory)) {
      for (const [id, qty] of Object.entries(wallet.inventory)) {
        merged.inventory[id] = (merged.inventory[id] || 0) + (Number(qty) || 0)
      }
    }

    for (const kind of ['weapons', 'tools']) {
      if (!isObject(wallet[kind])) continue
      for (const [id, item] of Object.entries(wallet[kind])) {
        const current = merged[kind][id]
        if (!current || (Number(item?.durability) || 0) > (Number(current.durability) || 0)) {
          merged[kind][id] = structuredClone(item)
        }
      }
    }
  }

  for (const field of statFields) {
    if (newest[field] !== undefined) merged[field] = newest[field]
  }

  return merged
}

const buildWallets = chats => {
  const grouped = new Map()
  for (const wallets of Object.values(chats)) {
    if (!isObject(wallets)) continue
    for (const [number, wallet] of Object.entries(wallets)) {
      if (!isObject(wallet)) continue
      if (!grouped.has(number)) grouped.set(number, [])
      grouped.get(number).push(wallet)
    }
  }
  return Object.fromEntries([...grouped].map(([number, list]) => [number, mergeWallets(list)]))
}

const readFileData = () => {
  try {
    if (!existsSync(file)) return null
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    return isObject(parsed) ? parsed : null
  } catch {
    return null
  }
}

const parsed = readFileData()
const needsMigration = Boolean(parsed) && !isObject(parsed.wallets)

const data = {
  chats: isObject(parsed?.chats) ? parsed.chats : {},
  users: isObject(parsed?.users) ? parsed.users : {},
  wallets: isObject(parsed?.wallets) ? parsed.wallets : {}
}

if (needsMigration) data.wallets = buildWallets(data.chats)

let timer = null

const flush = () => {
  clearTimeout(timer)
  timer = null
  mkdirSync(dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  writeFileSync(temp, JSON.stringify(data))
  renameSync(temp, file)
}

const schedule = () => {
  if (timer) return
  timer = setTimeout(() => {
    try {
      flush()
    } catch {
      timer = null
    }
  }, saveDelayMs)
  timer.unref?.()
}

process.on('exit', () => {
  if (!timer) return
  try {
    flush()
  } catch {}
})

if (needsMigration) {
  try {
    if (!existsSync(backupFile)) copyFileSync(file, backupFile)
  } catch {}
  try {
    flush()
  } catch {}
}

const walletOf = (_chat, number) => {
  const current = data.wallets[number]
  if (!current) {
    data.wallets[number] = blankWallet()
    schedule()
    return data.wallets[number]
  }
  for (const [field, value] of Object.entries(blankWallet())) {
    if (current[field] === undefined) current[field] = value
  }
  return current
}

const globalOf = number => {
  const current = data.users[number]
  if (!current) {
    data.users[number] = blankGlobal()
    schedule()
    return data.users[number]
  }
  for (const [field, value] of Object.entries(blankGlobal())) {
    if (current[field] === undefined) current[field] = value
  }
  return current
}

export const currency = config.currency || 'Yenes'

export const getChatUser = (chat, number) => structuredClone(walletOf(chat, number))

export const setChatUser = (chat, number, field, value) => {
  walletOf(chat, number)[field] = structuredClone(value)
  schedule()
}

export const getChatUsers = (_chat, numbers = null) => {
  const allowed = numbers ? new Set(numbers) : null
  return Object.keys(data.wallets)
    .filter(number => !allowed || allowed.has(number))
    .map(number => ({ number, ...structuredClone(walletOf(null, number)) }))
}

export const getGlobal = number => structuredClone(globalOf(number))

export const setGlobal = (number, field, value) => {
  globalOf(number)[field] = value
  schedule()
}

export const touch = (chat, number) => {
  walletOf(chat, number).lastCmd = Date.now()
  schedule()
}

export const nameOf = number => getProfile(number)?.name || number

export const pickTarget = async ctx => {
  const raw = targetRaw(ctx)
  if (!raw) return null
  const jid = await ctx.resolve(raw)
  return { jid, number: jidNumber(jid) }
}

export const economyGate = async ctx => {
  if (isEnabled(ctx.chat, 'economy')) return true
  await ctx.reply(
    `ꕥ Los comandos de *Economía* están desactivados en este grupo.\n\nUn *administrador* puede activarlos con el comando:\n» *${ctx.prefix}on economy*`
  )
  return false
  }
