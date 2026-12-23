import { useState } from 'react'
import { formatDateTimeId } from '../utils/loanApproval'
import {
  POLL_STATE_META,
  REALTIME_INTERVAL_OPTIONS,
  SPIKE_COMPARISON_MATRIX,
  SPRINT_4_DECISION_SUMMARY,
  computeAverageLatencyMs,
  evaluateNfr02Latency,
  type RealtimePollState,
  type RealtimeTelemetrySample,
} from '../utils/realtimeSpike'

export default function RealtimeDashboardPrototype({
  pollState,
  isEnabled,
  intervalMs,
  nextDelayMs,
  consecutiveErrors,
  samples,
  lastUpdatedAt,
  tickCount,
  changeCount,
  onToggleEnabled,
  onChangeInterval,
  onManualSync,
}: {
  pollState: RealtimePollState
  isEnabled: boolean
  intervalMs: number
  nextDelayMs: number | null
  consecutiveErrors: number
  samples: RealtimeTelemetrySample[]
  lastUpdatedAt: string | null
  tickCount: number
  changeCount: number
  onToggleEnabled: () => void
  onChangeInterval: (nextMs: number) => void
  onManualSync: () => void
}) {
  const [showDecision, setShowDecision] = useState(false)

  const stateMeta = POLL_STATE_META[pollState]
  const latestSample = samples[0] ?? null
  const avgLatencyMs = computeAverageLatencyMs(samples)
  const nfr02 = evaluateNfr02Latency(latestSample?.latencyMs ?? avgLatencyMs, intervalMs)

  return (
    <section
      className="st-spike-panel"
      aria-label="Prototipe real-time dashboard dan keputusan Sprint 4"
    >
      <div className="st-spike-head">
        <div className="st-spike-title-group">
          <span className={`st-spike-state is-${stateMeta.tone}`} role="status">
            <span aria-hidden="true">{stateMeta.icon}</span>
            <span>{stateMeta.label}</span>
          </span>
          <span
            className={`st-spike-nfr is-${nfr02.status.toLowerCase()}`}
            title="Estimasi waktu maksimum pembaruan = interval + latensi fetch terakhir"
          >
            <span aria-hidden="true">{nfr02.icon}</span>
            <span>{nfr02.label}</span>
          </span>
        </div>

        <div className="st-spike-controls">
          <label className="st-spike-interval-label" htmlFor="spike-interval-select">
            <span>Interval</span>
            <select
              id="spike-interval-select"
              value={intervalMs}
              onChange={(event) => onChangeInterval(Number(event.target.value))}
            >
              {REALTIME_INTERVAL_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="st-button st-button-secondary st-spike-btn"
            onClick={onToggleEnabled}
          >
            {isEnabled ? 'Jeda live' : 'Aktifkan live'}
          </button>
          <button
            type="button"
            className="st-button st-button-secondary st-spike-btn"
            onClick={onManualSync}
            disabled={pollState === 'SYNCING'}
          >
            {pollState === 'SYNCING' ? 'Menyinkronkan…' : 'Sinkron sekarang'}
          </button>
          <button
            type="button"
            className="st-button st-spike-btn"
            aria-expanded={showDecision}
            aria-controls="sprint4-decision-panel"
            onClick={() => setShowDecision((current) => !current)}
          >
            {showDecision ? 'Tutup keputusan S4' : 'Lihat keputusan Sprint 4'}
          </button>
        </div>
      </div>

      <div className="st-spike-metrics" aria-label="Telemetri prototipe polling adaptif">
        <div className="st-spike-metric">
          <span className="st-spike-metric-label">Latensi terakhir</span>
          <strong>{latestSample ? `${latestSample.latencyMs} ms` : '—'}</strong>
        </div>
        <div className="st-spike-metric">
          <span className="st-spike-metric-label">Rata-rata latensi</span>
          <strong>{avgLatencyMs !== null ? `${avgLatencyMs} ms` : '—'}</strong>
        </div>
        <div className="st-spike-metric">
          <span className="st-spike-metric-label">Estimasi maks. update</span>
          <strong>{(nfr02.estimatedMaxMs / 1000).toFixed(2)} dtk</strong>
        </div>
        <div className="st-spike-metric">
          <span className="st-spike-metric-label">Siklus / Perubahan</span>
          <strong>
            {tickCount} cek · {changeCount} berubah
          </strong>
        </div>
        <div className="st-spike-metric">
          <span className="st-spike-metric-label">Jadwal berikutnya</span>
          <strong>
            {nextDelayMs !== null
              ? `${(nextDelayMs / 1000).toFixed(1)} dtk`
              : 'Dijeda'}
            {consecutiveErrors > 0 ? ` (${consecutiveErrors} error)` : ''}
          </strong>
        </div>
        <div className="st-spike-metric">
          <span className="st-spike-metric-label">Sinkron terakhir</span>
          <strong>{lastUpdatedAt ? formatDateTimeId(lastUpdatedAt) : 'Belum ada'}</strong>
        </div>
      </div>

      {showDecision && (
        <div id="sprint4-decision-panel" className="st-spike-decision" role="region" aria-label="Keputusan teknis Sprint 4">
          <div className="st-spike-decision-banner">
            <div>
              <p className="st-kicker">
                {SPRINT_4_DECISION_SUMMARY.spikeId} · {SPRINT_4_DECISION_SUMMARY.wbsRef} ·{' '}
                {SPRINT_4_DECISION_SUMMARY.srsRef}
              </p>
              <h3>{SPRINT_4_DECISION_SUMMARY.status}</h3>
              <p>{SPRINT_4_DECISION_SUMMARY.rationale}</p>
              <p className="st-spike-revisit">
                <strong>Kriteria evaluasi ulang:</strong> {SPRINT_4_DECISION_SUMMARY.revisitTrigger}
              </p>
            </div>
          </div>

          <div className="st-table-wrap">
            <table className="st-table st-spike-table">
              <caption className="st-sr-only">
                Perbandingan pendekatan real-time dashboard untuk keputusan Sprint 4
              </caption>
              <thead>
                <tr>
                  <th scope="col">Pendekatan</th>
                  <th scope="col">Target NFR-02 (&lt; 5 dtk)</th>
                  <th scope="col">Kesiapan Backend</th>
                  <th scope="col">Dampak Dependency</th>
                  <th scope="col">Kompleksitas Proxy/CORS</th>
                  <th scope="col">Risiko Sprint 4</th>
                </tr>
              </thead>
              <tbody>
                {SPIKE_COMPARISON_MATRIX.map((option) => (
                  <tr key={option.key} className={option.recommended ? 'is-recommended' : ''}>
                    <td>
                      <strong className="st-spike-option-name">{option.label}</strong>
                      <span
                        className={`st-spike-decision-pill${option.recommended ? ' is-chosen' : ''}`}
                      >
                        {option.recommended ? '✓ ' : ''}
                        {option.decisionBadge}
                      </span>
                      <p className="st-muted st-spike-option-desc">{option.summary}</p>
                    </td>
                    <td>{option.nfr02Target}</td>
                    <td>{option.backendReady}</td>
                    <td>{option.dependencyImpact}</td>
                    <td>{option.proxyAndCorsComplexity}</td>
                    <td>{option.sprint4Risk}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
