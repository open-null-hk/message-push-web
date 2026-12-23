const encoder = new TextEncoder()

function encodeVarint(value) {
  let remaining = BigInt(value)
  if (remaining < 0n) throw new Error('数值不能为负数')
  const bytes = []
  do {
    let byte = Number(remaining & 0x7fn)
    remaining >>= 7n
    if (remaining) byte |= 0x80
    bytes.push(byte)
  } while (remaining)
  return Uint8Array.from(bytes)
}

function decodeVarint(bytes, offset) {
  let value = 0n
  let shift = 0n
  for (let index = offset; index < bytes.length; index += 1) {
    const byte = bytes[index]
    value |= BigInt(byte & 0x7f) << shift
    if ((byte & 0x80) === 0) return { value: Number(value), offset: index + 1 }
    shift += 7n
  }
  throw new Error('无效响应')
}

function concat(parts) {
  const length = parts.reduce((sum, part) => sum + part.length, 0)
  const result = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

export function bytesToHex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function hexToBytes(hex, expectedLength = 16) {
  if (!new RegExp(`^[0-9a-fA-F]{${expectedLength * 2}}$`).test(hex)) {
    throw new Error(`需要 ${expectedLength * 2} 位十六进制字符`)
  }
  return Uint8Array.from(hex.match(/.{2}/g).map((byte) => Number.parseInt(byte, 16)))
}

export function encodePush({ targetType, deviceId, topic, text, ttl, acknowledge, collapseKey }) {
  const targetFlag = targetType === 'device' ? 0 : 1
  const hasCollapse = collapseKey !== '' && collapseKey !== null
  const control = targetFlag | (acknowledge ? 4 : 0) | 8 | (hasCollapse ? 16 : 0) | 32
  const target = targetType === 'device' ? hexToBytes(deviceId.trim(), 32) : encodeVarint(Number(topic))
  const parts = [Uint8Array.of(control), target, encodeVarint(Number(ttl))]
  if (hasCollapse) parts.push(encodeVarint(Number(collapseKey)))
  parts.push(encoder.encode(text))
  return concat(parts)
}

function baseUrl(value) {
  return value.trim().replace(/\/+$/, '')
}

async function responseError(response) {
  if (response.ok) return null
  const message = await response.text()
  return new Error(message || `请求失败 (${response.status})`)
}

export async function pushMessage(apiBase, body) {
  const response = await fetch(`${baseUrl(apiBase)}/v1/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body,
  })
  const error = await responseError(response)
  if (error) throw error
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length < 18 || bytes[0] !== 0) throw new Error('服务返回了无效回执')
  const decoded = decodeVarint(bytes, 17)
  return { receiptId: bytesToHex(bytes.slice(1, 17)), accepted: decoded.value, status: 0 }
}

export async function fetchReceipt(apiBase, receiptId) {
  const response = await fetch(`${baseUrl(apiBase)}/v1/receipts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: hexToBytes(receiptId),
  })
  const error = await responseError(response)
  if (error) throw error
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length !== 2 || bytes[0] !== 0) throw new Error('无效回执响应')
  return bytes[1]
}

export async function fetchStatus(apiBase, timeoutMs = 65_000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${baseUrl(apiBase)}/v1/status`, { signal: controller.signal })
    const error = await responseError(response)
    if (error) throw error
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}
