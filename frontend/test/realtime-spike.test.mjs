import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const source = await readFile(new URL('../src/utils/realtimeSpike.ts', import.meta.url), 'utf8')
const transpiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const moduleUrl = `data:text/javascript;base64,${Buffer.from(transpiled, 'utf8').toString('base64')}`

const {
  REALTIME_DEFAULT_INTERVAL_MS,
  REALTIME_MAX_BACKOFF_MS,
  SPIKE_COMPARISON_MATRIX,
  SPRINT_4_DECISION_SUMMARY,
  buildDashboardSignature,
  computeAverageLatencyMs,
  computeNextPollDelayMs,
  evaluateNfr02Latency,
  resolvePollState,
} = await import(moduleUrl)

test('keputusan Sprint 4 memilih Adaptive Polling 4 detik dan memiliki tepat 3 kandidat', () => {
  assert.equal(SPRINT_4_DECISION_SUMMARY.spikeId, 'S3-7')
  assert.equal(SPRINT_4_DECISION_SUMMARY.chosenKey, 'adaptive-polling')
  assert.equal(REALTIME_DEFAULT_INTERVAL_MS, 4000)
  assert.equal(SPIKE_COMPARISON_MATRIX.length, 3)
  assert.equal(SPIKE_COMPARISON_MATRIX.filter((entry) => entry.recommended).length, 1)
  assert.equal(SPIKE_COMPARISON_MATRIX[0].key, 'adaptive-polling')
})

test('computeNextPollDelayMs menjeda saat hidden/paused dan menerapkan backoff serta Retry-After', () => {
  assert.equal(
    computeNextPollDelayMs({
      baseIntervalMs: 4000,
      consecutiveErrors: 0,
      isTabVisible: false,
      isEnabled: true,
    }),
    null,
  )
  assert.equal(
    computeNextPollDelayMs({
      baseIntervalMs: 4000,
      consecutiveErrors: 0,
      isTabVisible: true,
      isEnabled: false,
    }),
    null,
  )
  assert.equal(
    computeNextPollDelayMs({
      baseIntervalMs: 4000,
      consecutiveErrors: 0,
      isTabVisible: true,
      isEnabled: true,
    }),
    4000,
  )
  assert.equal(
    computeNextPollDelayMs({
      baseIntervalMs: 4000,
      consecutiveErrors: 1,
      isTabVisible: true,
      isEnabled: true,
    }),
    8000,
  )
  assert.equal(
    computeNextPollDelayMs({
      baseIntervalMs: 4000,
      consecutiveErrors: 3,
      isTabVisible: true,
      isEnabled: true,
    }),
    REALTIME_MAX_BACKOFF_MS,
  )
  assert.equal(
    computeNextPollDelayMs({
      baseIntervalMs: 4000,
      consecutiveErrors: 0,
      retryAfterSeconds: 12,
      isTabVisible: true,
      isEnabled: true,
    }),
    12_000,
  )
})

test('evaluateNfr02Latency mengklasifikasikan target 5 detik dengan akurat', () => {
  const ok = evaluateNfr02Latency(250, 4000)
  assert.equal(ok.status, 'MEMENUHI')
  assert.equal(ok.estimatedMaxMs, 4250)

  const near = evaluateNfr02Latency(1500, 4000)
  assert.equal(near.status, 'MENDEKATI')

  const over = evaluateNfr02Latency(300, 10_000)
  assert.equal(over.status, 'MELEBIHI')
})

test('computeAverageLatencyMs mengabaikan sampel error dan buildDashboardSignature mendeteksi perubahan', () => {
  assert.equal(computeAverageLatencyMs([]), null)
  assert.equal(
    computeAverageLatencyMs([
      { latencyMs: 100, hadError: false, timestampIso: '2026-12-19T10:00:00Z', changedCount: 0 },
      { latencyMs: 300, hadError: false, timestampIso: '2026-12-19T10:00:04Z', changedCount: 1 },
      { latencyMs: 5000, hadError: true, timestampIso: '2026-12-19T10:00:08Z', changedCount: 0 },
    ]),
    200,
  )

  const sigA = buildDashboardSignature({
    rooms: [{ id: 'r1', status: 'Tersedia', isActive: true }],
    items: [{ id: 'i1', stokTersedia: 5, jumlahDipinjam: 1 }],
    loans: [{ id: 'l1', status: 'DIPROSES_BAUM' }],
  })
  const sigB = buildDashboardSignature({
    rooms: [{ id: 'r1', status: 'Tersedia', isActive: true }],
    items: [{ id: 'i1', stokTersedia: 5, jumlahDipinjam: 1 }],
    loans: [{ id: 'l1', status: 'DISETUJUI' }],
  })
  assert.notEqual(sigA, sigB)
})

test('resolvePollState memetakan state sinkronisasi secara berurutan', () => {
  assert.equal(
    resolvePollState({ isSyncing: true, isEnabled: true, isTabVisible: true, consecutiveErrors: 0 }),
    'SYNCING',
  )
  assert.equal(
    resolvePollState({ isSyncing: false, isEnabled: false, isTabVisible: true, consecutiveErrors: 0 }),
    'PAUSED',
  )
  assert.equal(
    resolvePollState({ isSyncing: false, isEnabled: true, isTabVisible: false, consecutiveErrors: 0 }),
    'HIDDEN',
  )
  assert.equal(
    resolvePollState({ isSyncing: false, isEnabled: true, isTabVisible: true, consecutiveErrors: 2 }),
    'BACKOFF',
  )
  assert.equal(
    resolvePollState({ isSyncing: false, isEnabled: true, isTabVisible: true, consecutiveErrors: 0 }),
    'LIVE',
  )
})
