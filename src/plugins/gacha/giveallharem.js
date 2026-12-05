import { makeCache } from '../../utils/cache.js'
import * as gacha from '../../utils/gacha.js'

const CONFIRM_TTL_MS = 60000
const pending = makeCache(500, CONFIRM_TTL_MS)

export default gacha.define({
  name: 'giveallharem',
  aliases: ['giveharem', 'regalarharem'],
  description: 'Regala todo tu harem a otro usuario.',
  run: async ctx => {
    const me = ctx.senderNumber
    const { prefix, command } = ctx

    const to = await gacha.target(ctx)
    if (!to) {
      return ctx.reply(
        `❀ Debes mencionar o citar al usuario que recibirá todo tu harem.\n> Ejemplo » *${prefix}${command} @usuario*`
      )
    }
    if (to.id === me) return ctx.reply('ꕥ No puedes regalarte tu propio harem.')

    const owned = gacha.getUserCharacters(me)
    if (!owned.length) return ctx.reply('ꕥ No tienes personajes reclamados para regalar.')

    const key = `${me}:${to.id}`
    const asked = pending.get(key)

    if (asked !== owned.length) {
      pending.set(key, owned.length)
      const totalValue = owned.reduce((sum, c) => sum + (Number(c.value) || 0), 0)
      return ctx.reply({
        text:
          `❀ Vas a regalar *${owned.length}* personajes (*${gacha.money(totalValue)}*) a *${gacha.displayName(to.id)}*.\n` +
          `> Esta acción no se puede deshacer.\n` +
          `> Para confirmar, repite *${prefix}${command}* con la misma mención en los próximos *60 segundos*.`,
        mentions: [to.jid]
      })
    }

    pending.del(key)
    gacha.touchUser(to.id, to.jid)
    const { moved, totalValue, favoriteKept } = gacha.moveHarem([me], to.id)

    if (!moved.length) return ctx.reply('ꕥ No se pudo transferir el harem, intenta de nuevo.')

    const extra = favoriteKept ? `\n> ★ Tu personaje favorito pasó a ser el favorito de *${gacha.displayName(to.id)}*.` : ''

    return ctx.reply({
      text:
        `❀ *${gacha.displayName(me)}* regaló todo su harem a *${gacha.displayName(to.id)}*.\n` +
        `♡ Personajes » *${moved.length}*\n` +
        `⛁ Valor total » *${gacha.money(totalValue)}*${extra}`,
      mentions: [to.jid]
    })
  }
})
