<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { encodePush, fetchReceipt, fetchStatus, pushMessage } from './api'

const defaultApi = 'https://message-push-worker.shanxuns.workers.dev'
const apiBase = ref(localStorage.getItem('message-push-api') || defaultApi)
const apiDraft = ref(apiBase.value)
const settingsOpen = ref(false)
const status = ref(null)
const statusError = ref('')
const refreshing = ref(false)
const lastStatusAt = ref(null)
const targetType = ref('device')
const deviceId = ref('')
const topic = ref(1)
const text = ref('')
const ttl = ref(60)
const acknowledge = ref(false)
const collapseKey = ref('')
const sending = ref(false)
const sendError = ref('')
const receipts = ref([])
const querying = ref('')
const messageBytes = computed(() => new TextEncoder().encode(text.value).length)
const quotaItems = computed(() => [
  { name: 'Workers 请求', metric: status.value?.quota?.workers, unit: '次' },
  { name: 'Durable Objects 请求', metric: status.value?.quota?.durableObjects?.requests, unit: '次' },
  { name: 'Durable Objects 活跃时长', metric: status.value?.quota?.durableObjects?.duration, unit: 'GB-s' },
])

const receiptLabels = ['等待发送', '已写入 WSS', '设备已确认', '已过期', '离线已抛弃', '缓存已满', '推送失败', '未知']
const receiptClass = computed(() => (value) => ['pending', 'sent', 'delivered', 'expired', 'dropped', 'dropped', 'failed', 'unknown'][value] || 'unknown')

function formatTime(value) {
  if (!value) return '尚未同步'
  return new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(value))
}

function formatBytes(value) {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`
  return `${(value / 1024 / 1024).toFixed(2)} MiB`
}

async function refreshStatus() {
  if (refreshing.value) return
  refreshing.value = true
  statusError.value = ''
  try {
    status.value = await fetchStatus(apiBase.value)
    lastStatusAt.value = new Date()
  } catch (error) {
    statusError.value = error.name === 'AbortError'
      ? '服务响应超时，可能正在冷启动，也可能因额度或平台状态不可用。'
      : '无法连接服务，可能正在唤醒、网络异常或免费额度已受限。'
  } finally {
    refreshing.value = false
  }
}

function saveApi() {
  if (!/^https?:\/\//.test(apiDraft.value)) {
    statusError.value = 'API 地址必须以 http:// 或 https:// 开头'
    return
  }
  apiBase.value = apiDraft.value.trim().replace(/\/+$/, '')
  localStorage.setItem('message-push-api', apiBase.value)
  settingsOpen.value = false
  refreshStatus()
}

async function send() {
  sending.value = true
  sendError.value = ''
  try {
    const body = encodePush({
      targetType: targetType.value,
      deviceId: deviceId.value,
      topic: topic.value,
      text: text.value,
      ttl: ttl.value,
      acknowledge: acknowledge.value,
      collapseKey: collapseKey.value,
    })
    const result = await pushMessage(apiBase.value, body)
    receipts.value.unshift({ ...result, preview: text.value.slice(0, 80), createdAt: new Date() })
    receipts.value = receipts.value.slice(0, 20)
    text.value = ''
    refreshStatus()
  } catch (error) {
    sendError.value = error.message
  } finally {
    sending.value = false
  }
}

async function query(receipt) {
  querying.value = receipt.receiptId
  try {
    receipt.status = await fetchReceipt(apiBase.value, receipt.receiptId)
  } catch (error) {
    sendError.value = error.message
  } finally {
    querying.value = ''
  }
}

let timer
onMounted(() => {
  refreshStatus()
  timer = setInterval(() => {
    if (!document.hidden) refreshStatus()
  }, 60_000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <div class="app-shell">
    <header class="topbar">
      <a class="brand" href="#">PUSH<span>.</span></a>
      <div class="topbar-meta"><span class="live-dot"></span><span>CLOUDFLARE / PAGES</span><button class="text-button" @click="settingsOpen = !settingsOpen">API 设置</button></div>
    </header>

    <main>
      <section v-if="settingsOpen" class="settings panel">
        <label for="api-base">Cloudflare Worker 地址</label>
        <div class="inline-form"><input id="api-base" v-model="apiDraft" type="url" placeholder="https://message-push-worker.shanxuns.workers.dev" /><button class="button primary" @click="saveApi">保存并连接</button></div>
        <p>仅保存服务地址。页面不会保存 Render API Key、设备主密钥或设备证明。</p>
      </section>

      <section class="hero">
        <div><p class="eyebrow">LIGHTWEIGHT MESSAGE DELIVERY</p><h1>消息推送控制台<span>.</span></h1><p class="hero-copy">低频、短缓存、尽力送达。服务与设备均使用最小二进制消息，静态控制台由 Cloudflare Pages 提供。</p></div>
        <div class="connection-card"><div class="connection-top"><span>当前服务</span><span class="status-pill" :class="statusError ? 'bad' : status ? 'good' : 'pending'">{{ refreshing ? '连接中' : statusError ? '不可用' : status ? '正常' : '等待' }}</span></div><code>{{ apiBase }}</code><button class="button secondary full" :disabled="refreshing" @click="refreshStatus">{{ refreshing ? '等待服务响应…' : '刷新状态' }}</button></div>
      </section>

      <div v-if="statusError" class="alert error">{{ statusError }}<span v-if="lastStatusAt">以下数据更新于 {{ formatTime(lastStatusAt) }}。</span></div>

      <section class="metrics-grid">
        <article class="metric panel"><p>在线设备</p><strong>{{ status?.stats.onlineDevices ?? '—' }}</strong><span>当前 WSS 连接</span></article>
        <article class="metric panel"><p>短期缓存</p><strong>{{ status?.stats.queuedMessages ?? '—' }}</strong><span>超时自动抛弃</span></article>
        <article class="metric panel"><p>累计发送</p><strong>{{ status?.stats.counters.sent ?? '—' }}</strong><span>本次服务进程</span></article>
        <article class="metric panel"><p>今日出站估算</p><strong class="small-value">{{ status ? formatBytes(status.stats.dailyOutboundBytes) : '—' }}</strong><span>按 UTC 日期累计</span></article>
      </section>

      <section class="dashboard-grid">
        <div class="main-column">
          <section class="panel composer">
            <div class="section-heading"><div><p class="eyebrow">NEW MESSAGE</p><h2>发送一条消息</h2></div><span class="limit-badge">低频 API</span></div>
            <div class="segmented"><button :class="{ active: targetType === 'device' }" @click="targetType = 'device'">指定设备</button><button :class="{ active: targetType === 'topic' }" @click="targetType = 'topic'">数字主题</button></div>
            <label v-if="targetType === 'device'">设备 ID <span>64 位十六进制，对应 32 字节</span><input v-model="deviceId" class="mono" placeholder="输入完整的 256 位设备 ID" /></label>
            <label v-else>主题 ID <span>使用数字主题，避免长名称开销</span><input v-model.number="topic" type="number" min="0" /></label>
            <label>消息内容 <span>UTF-8 原始文本，不使用 JSON 或 Base64</span><textarea v-model="text" rows="5" maxlength="16384" placeholder="输入需要推送的内容"></textarea></label>
            <div class="form-row"><label>离线有效期 <span>0–300 秒</span><input v-model.number="ttl" type="number" min="0" max="300" /></label><label>覆盖键 <span>可选，保留最新状态</span><input v-model="collapseKey" type="number" min="0" placeholder="不设置" /></label></div>
            <label class="checkbox"><input v-model="acknowledge" type="checkbox" /><span>请求设备 ACK，仅用于状态观测，不保证可靠到达</span></label>
            <div v-if="sendError" class="alert error">{{ sendError }}</div>
            <div class="composer-footer"><span>{{ messageBytes }} bytes</span><button class="button primary" :disabled="sending || !text" @click="send">{{ sending ? '发送中…' : '发送消息 →' }}</button></div>
          </section>

          <section class="panel receipts">
            <div class="section-heading"><div><p class="eyebrow">RECEIPTS</p><h2>短期回执</h2></div><span>{{ receipts.length }} 条</span></div>
            <div v-if="!receipts.length" class="empty">尚未发送消息。回执只用于短期观测，服务重启后可能丢失。</div>
            <article v-for="receipt in receipts" :key="receipt.receiptId" class="receipt"><div><span class="receipt-status" :class="receiptClass(receipt.status)">{{ receiptLabels[receipt.status] }}</span><p>{{ receipt.preview }}</p><code>{{ receipt.receiptId }}</code></div><button class="text-button" :disabled="querying === receipt.receiptId" @click="query(receipt)">{{ querying === receipt.receiptId ? '查询中…' : '刷新回执' }}</button></article>
          </section>
        </div>

        <aside class="side-column">
          <section class="panel usage">
            <p class="eyebrow">CLOUDFLARE FREE</p><h2>额度状态</h2>
            <div v-if="status?.quota?.stale" class="alert error">额度数据已过期，当前显示最后一次成功查询结果。</div>
            <div v-if="status?.quota?.reason" class="empty">Analytics 尚未配置或查询失败。固定额度已列出，配置 CF_ANALYTICS_TOKEN 后显示准实时用量。</div>
            <div v-for="item in quotaItems" :key="item.name" class="quota-item">
              <div class="quota-meta"><span>{{ item.name }}</span><strong>{{ item.metric?.available ? item.metric.used : '—' }} / {{ item.metric?.limit }}</strong></div>
              <div class="progress"><span :style="{ width: `${item.metric?.available ? item.metric.percent : 0}%` }"></span></div>
              <p class="muted">{{ item.metric?.available ? `剩余 ${item.metric.remaining} ${item.unit}` : '用量数据不可用' }}</p>
            </div>
            <div class="quota-row"><span>Pages 构建</span><strong>{{ status?.quota?.pages.used ?? '—' }} / {{ status?.quota?.pages.buildLimit ?? 500 }}</strong></div>
            <p class="muted">静态资源请求免费且不限量。Workers 与 DO 每日 UTC 00:00 重置。</p>
            <p v-if="status?.quota?.updatedAt" class="muted">同步：{{ formatTime(status.quota.updatedAt) }}<br />下次重置：{{ formatTime(status.quota.nextReset) }}</p>
            <a class="button secondary full" href="https://dash.cloudflare.com/" target="_blank" rel="noopener noreferrer">打开 Cloudflare 控制台 ↗</a>
          </section>

          <section class="panel service-details"><p class="eyebrow">SERVICE DETAILS</p><h2>运行信息</h2><dl><div><dt>服务版本</dt><dd>{{ status?.service.version ?? '—' }}</dd></div><div><dt>服务运行</dt><dd>{{ status ? '随实例休眠' : '—' }}</dd></div><div><dt>活动连接</dt><dd>{{ status?.stats.activeSockets ?? '—' }}</dd></div><div><dt>过期消息</dt><dd>{{ status?.stats.counters.expired ?? '—' }}</dd></div><div><dt>抛弃消息</dt><dd>{{ status?.stats.counters.dropped ?? '—' }}</dd></div><div><dt>最后同步</dt><dd>{{ formatTime(lastStatusAt) }}</dd></div></dl></section>

          <section class="panel principles"><p class="eyebrow">DELIVERY POLICY</p><h2>投递原则</h2><ul><li>在线即发</li><li>离线短存，默认 60 秒</li><li>超时即弃，允许丢失</li><li>无数据库，无厂商推送</li><li>单实例 Render 部署</li></ul></section>
        </aside>
      </section>
    </main>

    <footer><span>MESSAGE PUSH / BINARY OVER WSS</span><div><a href="https://github.com/open-null-hk/message-push-worker" target="_blank" rel="noopener noreferrer">后端</a><a href="https://github.com/open-null-hk/message-push-web" target="_blank" rel="noopener noreferrer">前端</a><a href="https://github.com/open-null-hk/message-push-android" target="_blank" rel="noopener noreferrer">Android</a></div></footer>
  </div>
</template>
