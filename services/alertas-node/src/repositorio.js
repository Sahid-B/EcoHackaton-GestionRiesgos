import { randomUUID } from 'node:crypto'
import { ErrorApi } from './errores.js'
import { distanciaMetros, MAX_RADIO, niveles } from './contratos.js'

const comunes = `
local p=ARGV[1]
local function leer(id)
  local raw=redis.call('GET',p..'suscriptor:'..id)
  if raw then return cjson.decode(raw) end
end
local function quitar(id)
  local s=leer(id)
  if s then
    redis.call('ZREM',p..'ciudad:'..s.ciudad,id)
    redis.call('SREM',p..'chat:'..s.chat_id,id)
    if s.usuario_id and s.usuario_id~=cjson.null then redis.call('SREM',p..'usuario:'..s.usuario_id,id) end
    if redis.call('GET',p..'actual:'..s.chat_id)==id then redis.call('DEL',p..'actual:'..s.chat_id) end
    redis.call('DEL',p..'suscriptor:'..id)
  end
end
local function limpiar(indice)
  for _,id in ipairs(redis.call('SMEMBERS',indice)) do
    if redis.call('EXISTS',p..'suscriptor:'..id)==0 then redis.call('SREM',indice,id) end
  end
end
local function guardar(s,ttl)
  local id=s.suscripcion_id
  if ttl then redis.call('SET',p..'suscriptor:'..id,cjson.encode(s),'EX',ttl)
  else redis.call('SET',p..'suscriptor:'..id,cjson.encode(s)) end
  redis.call('SADD',p..'chat:'..s.chat_id,id)
  if s.usuario_id and s.usuario_id~=cjson.null then redis.call('SADD',p..'usuario:'..s.usuario_id,id) end
  if s.activa then
    local vieja=redis.call('GET',p..'actual:'..s.chat_id)
    if vieja and vieja~=id then quitar(vieja) end
    redis.call('GEOADD',p..'ciudad:'..s.ciudad,s.lon,s.lat,id)
    redis.call('SET',p..'actual:'..s.chat_id,id)
  end
  return cjson.encode(s)
end
`

const crear =
  comunes +
  `
local s=cjson.decode(ARGV[2])
local propietario=redis.call('GET',p..'propietario:'..s.chat_id)
if propietario and propietario~=s.usuario_id then return '!propietario' end
local indice=p..'usuario:'..s.usuario_id
limpiar(indice)
if redis.call('SCARD',indice)>=20 then return '!limite' end
limpiar(p..'chat:'..s.chat_id)
if propietario then
  s.activa=true; s.confirmar_antes_de=cjson.null
  return guardar(s,nil)
end
return guardar(s,900)
`

const activar =
  comunes +
  `
local s=leer(ARGV[2])
if not s then return '!ausente' end
if s.chat_id~=ARGV[3] then return '!propietario' end
if not s.usuario_id or s.usuario_id==cjson.null then return '!ausente' end
local propietario=redis.call('GET',p..'propietario:'..s.chat_id)
if propietario and propietario~=s.usuario_id then return '!propietario' end
redis.call('SET',p..'propietario:'..s.chat_id,s.usuario_id)
s.activa=true; s.confirmar_antes_de=cjson.null
return guardar(s,nil)
`

const ubicacionBot =
  comunes +
  `
local s=cjson.decode(ARGV[2])
local propietario=redis.call('GET',p..'propietario:'..s.chat_id)
if propietario then s.usuario_id=propietario end
local vieja=redis.call('GET',p..'actual:'..s.chat_id)
if vieja then
  local anterior=leer(vieja)
  if anterior then s.creado_en=anterior.creado_en end
end
return guardar(s,nil)
`

const eliminar =
  comunes +
  `
local s=leer(ARGV[2])
if not s then return '!ausente' end
if s.usuario_id~=ARGV[3] then return '!propietario' end
quitar(s.suscripcion_id)
return 'ok'
`

const baja =
  comunes +
  `
for _,id in ipairs(redis.call('SMEMBERS',p..'chat:'..ARGV[2])) do quitar(id) end
redis.call('DEL',p..'chat:'..ARGV[2],p..'actual:'..ARGV[2],p..'estado:'..ARGV[2])
if ARGV[3]=='si' then redis.call('DEL',p..'propietario:'..ARGV[2]) end
return 'ok'
`

export class Repositorio {
  constructor(redis, prefijo = 'alertas:', reloj = () => Date.now()) {
    Object.assign(this, { redis, prefijo, reloj })
  }
  clave(sufijo) {
    return this.prefijo + sufijo
  }
  get listo() {
    return this.redis.isReady
  }
  async script(lua, ...args) {
    const valor = await this.redis.eval(lua, {
      keys: [],
      arguments: [this.prefijo, ...args],
    })
    if (valor === '!propietario')
      throw new ErrorApi(
        403,
        'rol_insuficiente',
        'El chat o la suscripción pertenecen a otra cuenta.',
      )
    if (valor === '!ausente')
      throw new ErrorApi(
        404,
        'no_encontrado',
        'No existe la suscripción o su confirmación caducó.',
      )
    if (valor === '!limite')
      throw new ErrorApi(
        422,
        'valor_no_aceptable',
        'Elimina una suscripción pendiente o anterior antes de crear otra.',
      )
    return valor
  }
  nuevo(datos, usuarioId = null) {
    return {
      ...datos,
      suscripcion_id: randomUUID(),
      usuario_id: usuarioId,
      creado_en: new Date(this.reloj()).toISOString(),
      activa: true,
    }
  }
  async crearApi(datos, usuarioId) {
    const s = {
      ...this.nuevo(datos, usuarioId),
      activa: false,
      confirmar_antes_de: new Date(this.reloj() + 900_000).toISOString(),
    }
    return JSON.parse(await this.script(crear, JSON.stringify(s)))
  }
  async activar(id, chatId) {
    return JSON.parse(await this.script(activar, id, chatId))
  }
  async guardarBot(datos) {
    return JSON.parse(
      await this.script(ubicacionBot, JSON.stringify(this.nuevo(datos))),
    )
  }
  async eliminar(id, usuarioId) {
    await this.script(eliminar, id, usuarioId)
  }
  async baja(chatId, desvincular = false) {
    await this.script(baja, chatId, desvincular ? 'si' : 'no')
  }
  async leer(id) {
    const raw = await this.redis.get(this.clave(`suscriptor:${id}`))
    return raw ? JSON.parse(raw) : null
  }
  async actual(chatId) {
    const id = await this.redis.get(this.clave(`actual:${chatId}`))
    return id ? this.leer(id) : null
  }
  async listar(usuarioId) {
    const indice = this.clave(`usuario:${usuarioId}`)
    const ids = await this.redis.sMembers(indice)
    if (!ids.length) return []
    const raw = await this.redis.mGet(
      ids.map((id) => this.clave(`suscriptor:${id}`)),
    )
    const valores = []
    for (let i = 0; i < ids.length; i++) {
      if (raw[i]) valores.push(JSON.parse(raw[i]))
      else await this.redis.sRem(indice, ids[i])
    }
    return valores
      .filter((s) => s.usuario_id === usuarioId)
      .sort((a, b) => b.creado_en.localeCompare(a.creado_en))
  }
  async destinatarios(datos) {
    const centro = datos.alcance === 'ciudad' ? {lon: -79.5, lat: -1} : datos.centroide
    const ids = await this.redis.sendCommand([
      'GEOSEARCH',
      this.clave(`ciudad:${datos.ciudad}`),
      'FROMLONLAT',
      String(centro.lon),
      String(centro.lat),
      'BYRADIUS',
      String(datos.alcance === 'ciudad' ? 20000000 : MAX_RADIO + 5),
      'm',
    ])
    if (!ids.length) return []
    const valores = await this.redis.mGet(
      ids.map((id) => this.clave(`suscriptor:${id}`)),
    )
    const porChat = new Map()
    for (const raw of valores) {
      if (!raw) continue
      const s = JSON.parse(raw)
      if (this.elegible(s, datos)) porChat.set(s.chat_id, s)
    }
    return [...porChat.values()].sort((a, b) =>
      a.chat_id.localeCompare(b.chat_id),
    )
  }
  elegible(s, datos) {
    return (
      s?.activa &&
      s.ciudad === datos.ciudad &&
      niveles[datos.nivel] >= niveles[s.nivel_minimo] &&
      (datos.alcance === 'ciudad' || distanciaMetros(s, datos.centroide) <= s.radio_m)
    )
  }
  async estado(chatId) {
    const raw = await this.redis.get(this.clave(`estado:${chatId}`))
    return raw ? JSON.parse(raw) : ((await this.actual(chatId)) ?? {})
  }
  async guardarEstado(chatId, estado) {
    await this.redis.set(
      this.clave(`estado:${chatId}`),
      JSON.stringify(estado),
      { EX: 900 },
    )
  }
  async visto(eventoId, chatId) {
    return !!(await this.redis.exists(
      this.clave(`entrega:${eventoId}:${chatId}`),
    ))
  }
  async entregado(eventoId, chatId, ttl) {
    await this.redis.set(this.clave(`entrega:${eventoId}:${chatId}`), 'ok', {
      EX: ttl,
    })
  }
  async procesado(eventoId) {
    return !!(await this.redis.exists(this.clave(`evento:${eventoId}`)))
  }
  async finalizar(eventoId, ttl) {
    await this.redis.set(this.clave(`evento:${eventoId}`), 'ok', { EX: ttl })
  }
  async bloquear(eventoId, token) {
    return (
      (await this.redis.set(this.clave(`lock:${eventoId}`), token, {
        NX: true,
        PX: 30_000,
      })) === 'OK'
    )
  }
  async renovar(eventoId, token) {
    return !!(await this.redis.eval(
      "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('PEXPIRE',KEYS[1],30000) else return 0 end",
      { keys: [this.clave(`lock:${eventoId}`)], arguments: [token] },
    ))
  }
  async desbloquear(eventoId, token) {
    await this.redis.eval(
      "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end",
      { keys: [this.clave(`lock:${eventoId}`)], arguments: [token] },
    )
  }
  async offset(botId) {
    return Number(
      (await this.redis.get(this.clave(`bot:${botId}:offset`))) ?? 0,
    )
  }
  async guardarOffset(botId, offset) {
    await this.redis.set(this.clave(`bot:${botId}:offset`), String(offset))
  }
}
