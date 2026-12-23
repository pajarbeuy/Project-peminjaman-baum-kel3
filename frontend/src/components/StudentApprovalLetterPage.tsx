import { useMemo, useState } from 'react'
import { ApiError, apiDownload } from '../services/api'
import { STATUS_META } from '../utils/loanApproval'
import {
  SA_LETTER_FIELD_MAPPING,
  SURAT_PDF_STATE_META,
  buildApprovalLetterFileMeta,
  evaluateNfr02aLatency,
  isSuratPdfEligible,
  mapLoanToApprovalLetterData,
  type SuratPdfLifecycleState,
} from '../utils/approvalLetterService'
import type { StudentLoanRequest } from '../utils/studentLoanHistory'

type LetterUser = {
  namaLengkap: string
  role: string
}

type StoredProfile = {
  nim: string
  email: string
}

function readStoredProfile(): StoredProfile {
  try {
    const raw = sessionStorage.getItem('baum.user')
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (typeof parsed === 'object' && parsed !== null) {
      const nim = 'nim' in parsed && typeof parsed.nim === 'string' ? parsed.nim : '—'
      const email = 'email' in parsed && typeof parsed.email === 'string' ? parsed.email : '—'
      return { nim, email }
    }
  } catch {
    // Abaikan bila sesi tidak dapat dibaca.
  }
  return { nim: '—', email: '—' }
}

export default function StudentApprovalLetterPage({
  user,
  loan,
  resourceLabel,
  onBack,
}: {
  user: LetterUser
  loan: StudentLoanRequest
  resourceLabel: string
  onBack: () => void
}) {
  const available = isSuratPdfEligible(loan.status)
  const statusInfo = STATUS_META[loan.status]
  const profile = useMemo(() => readStoredProfile(), [])
  const letterData = useMemo(
    () =>
      mapLoanToApprovalLetterData({
        id: loan.id,
        status: loan.status,
        tanggalMulai: loan.tanggalMulai,
        durasiHari: loan.durasiHari,
        keperluan: loan.keperluan,
        unitKerja: loan.unitKerja,
        penanggungJawab: loan.penanggungJawab,
        kontakPeminjam: loan.kontakPeminjam,
        createdAt: loan.createdAt,
        peminjamNama: user.namaLengkap,
        peminjamNim: profile.nim,
        peminjamEmail: profile.email,
        resourceLabel,
      }),
    [loan, profile.email, profile.nim, resourceLabel, user.namaLengkap],
  )
  const fileMeta = useMemo(
    () => buildApprovalLetterFileMeta(loan.id, loan.tanggalMulai),
    [loan.id, loan.tanggalMulai],
  )

  const [pdfState, setPdfState] = useState<SuratPdfLifecycleState>(available ? 'READY' : 'LOCKED')
  const [lastDurationMs, setLastDurationMs] = useState<number | null>(null)
  const [usedEndpoint, setUsedEndpoint] = useState<string>(fileMeta.primaryEndpoint)
  const [showMapping, setShowMapping] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; message: string } | null>(null)

  const downloading = pdfState === 'REQUESTING'
  const stateMeta = SURAT_PDF_STATE_META[pdfState]
  const nfrResult = lastDurationMs !== null ? evaluateNfr02aLatency(lastDurationMs) : null

  async function tryDownloadEndpoint(endpoint: string) {
    return apiDownload(endpoint, fileMeta.suggestedFilename)
  }

  async function handleDownloadPdf() {
    if (!available) return
    setPdfState('REQUESTING')
    setNotice(null)
    const startedAt = performance.now()
    try {
      let endpointUsed = fileMeta.primaryEndpoint
      let file
      try {
        file = await tryDownloadEndpoint(fileMeta.primaryEndpoint)
      } catch (primaryError) {
        if (
          primaryError instanceof ApiError
          && (primaryError.status === 404 || primaryError.status === 405)
        ) {
          endpointUsed = fileMeta.fallbackEndpoint
          file = await tryDownloadEndpoint(fileMeta.fallbackEndpoint)
        } else {
          throw primaryError
        }
      }

      const elapsedMs = Math.max(1, Math.round(performance.now() - startedAt))
      setLastDurationMs(elapsedMs)
      setUsedEndpoint(endpointUsed)

      const objectUrl = URL.createObjectURL(file.blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = file.filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(objectUrl)

      setPdfState('DOWNLOADED')
      const nfr = evaluateNfr02aLatency(elapsedMs)
      setNotice({
        tone: 'success',
        message: `Surat persetujuan berhasil diunduh (${file.filename}) melalui ${endpointUsed} · ${nfr.label}.`,
      })
    } catch (error) {
      const elapsedMs = Math.max(1, Math.round(performance.now() - startedAt))
      setLastDurationMs(elapsedMs)
      if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
        setPdfState('ENDPOINT_MISSING')
        setNotice({
          tone: 'error',
          message:
            'Endpoint layanan PDF otomatis (GET /loan-requests/{id}/surat-pdf) belum aktif di backend. Gunakan tombol "Cetak / Simpan sebagai PDF" untuk menyimpan salinan PDF sekarang.',
        })
      } else {
        setPdfState('ERROR')
        setNotice({
          tone: 'error',
          message:
            error instanceof Error ? error.message : 'Gagal mengunduh surat persetujuan PDF.',
        })
      }
    }
  }

  if (!available) {
    return (
      <section className="st-page">
        <div className="st-heading st-approval-heading">
          <div>
            <p className="st-kicker">LAYANAN SURAT PDF · NFR-02a</p>
            <h1>Unduh surat persetujuan peminjaman</h1>
            <p className="st-muted">ID pengajuan: {loan.id}</p>
          </div>
          <button type="button" className="st-button st-button-secondary" onClick={onBack}>
            ← Kembali ke riwayat
          </button>
        </div>

        <div className="st-lock-banner" role="status">
          <div className="st-lock-banner-copy">
            <strong>Surat persetujuan belum dibuat</strong>
            <p>
              Sesuai alur otomatis backend, berkas surat PDF hanya dihasilkan dan dapat diunduh
              setelah pengajuan berstatus <strong>DISETUJUI</strong>. Status Anda saat ini:{' '}
              <strong>{statusInfo.label}</strong>.
            </p>
          </div>
          <button type="button" className="st-button" onClick={onBack}>
            Kembali ke riwayat
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="st-page">
      <div className="st-heading st-approval-heading st-no-print">
        <div>
          <p className="st-kicker">LAYANAN SURAT PDF · NFR-02a (&lt; 10 DETIK)</p>
          <h1>Unduh surat persetujuan peminjaman</h1>
          <p>
            Surat dipetakan dari data pengajuan resmi dan diakses melalui endpoint privat
            terautentikasi <code>surat-pdf</code> setelah status <strong>DISETUJUI</strong>.
          </p>
        </div>
        <div className="st-edit-header-actions">
          <span className={`st-loan-badge is-${statusInfo.tone}`}>
            <span aria-hidden="true">{statusInfo.icon}</span>
            <span>{statusInfo.label}</span>
          </span>
          <button
            type="button"
            className="st-button"
            disabled={downloading}
            onClick={() => void handleDownloadPdf()}
          >
            {downloading ? 'Mengunduh PDF…' : 'Unduh surat PDF'}
          </button>
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() => window.print()}
          >
            Cetak / Simpan sebagai PDF
          </button>
          <button type="button" className="st-button st-button-secondary" onClick={onBack}>
            ← Kembali ke riwayat
          </button>
        </div>
      </div>

      {/* Panel Status Layanan PDF, Lokasi File Privat, NFR-02a & Pemetaan SA */}
      <section className="st-pdf-meta-panel st-no-print" aria-label="Status layanan surat PDF dan pemetaan SA">
        <div className="st-pdf-meta-head">
          <div className="st-pdf-meta-badges">
            <span className={`st-spike-state is-${stateMeta.tone}`} role="status">
              <span aria-hidden="true">{stateMeta.icon}</span>
              <span>{stateMeta.label}</span>
            </span>
            {nfrResult ? (
              <span className={`st-spike-nfr is-${nfrResult.status.toLowerCase()}`}>
                <span aria-hidden="true">{nfrResult.icon}</span>
                <span>{nfrResult.label}</span>
              </span>
            ) : (
              <span className="st-spike-nfr is-memenuhi">
                <span aria-hidden="true">⏱</span>
                <span>Target NFR-02a: ≤ 10 detik</span>
              </span>
            )}
          </div>
          <button
            type="button"
            className="st-button st-button-secondary st-spike-btn"
            aria-expanded={showMapping}
            aria-controls="sa-letter-mapping-panel"
            onClick={() => setShowMapping((current) => !current)}
          >
            {showMapping ? 'Tutup pemetaan SA' : 'Lihat pemetaan data SA'}
          </button>
        </div>

        <dl className="st-pdf-meta-grid">
          <div>
            <dt>Endpoint kontrak</dt>
            <dd>
              <code>GET {usedEndpoint}</code>
            </dd>
          </div>
          <div>
            <dt>Nama berkas aman</dt>
            <dd>{fileMeta.suggestedFilename}</dd>
          </div>
          <div>
            <dt>Kebijakan penyimpanan file</dt>
            <dd>{fileMeta.storagePolicyNote}</dd>
          </div>
          <div>
            <dt>Trigger otomatis</dt>
            <dd>Saat status berubah ke DISETUJUI (server-side)</dd>
          </div>
        </dl>

        {showMapping && (
          <div id="sa-letter-mapping-panel" className="st-pdf-mapping-wrap">
            <p className="st-note">
              Acuan pemetaan field surat bersama SA untuk validasi template resmi BR-10.
              Implementasi generator PDF server-side, penyimpanan path privat, dan endpoint{' '}
              <code>/loan-requests/&#123;id&#125;/surat-pdf</code> berada di sisi backend.
            </p>
            <div className="st-table-wrap">
              <table className="st-table st-pdf-mapping-table">
                <caption className="st-sr-only">
                  Tabel pemetaan data surat persetujuan bersama SA
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Field</th>
                    <th scope="col">Sumber Data</th>
                    <th scope="col">Wajib</th>
                    <th scope="col">Status SA</th>
                    <th scope="col">Catatan</th>
                  </tr>
                </thead>
                <tbody>
                  {SA_LETTER_FIELD_MAPPING.map((row) => (
                    <tr key={row.fieldKey}>
                      <td>
                        <strong>{row.label}</strong>
                        <small className="st-muted st-pdf-field-key">{row.fieldKey}</small>
                      </td>
                      <td>
                        <code>{row.sourcePath}</code>
                      </td>
                      <td>{row.required ? 'Ya' : 'Opsional'}</td>
                      <td>
                        <span
                          className={`st-spike-decision-pill${
                            row.validationStatus === 'Tersedia' ? ' is-chosen' : ''
                          }`}
                        >
                          {row.validationStatus}
                        </span>
                      </td>
                      <td>{row.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {notice && (
        <div
          className={`st-notice-banner st-no-print ${notice.tone === 'error' ? 'is-error' : 'is-success'}`}
          role={notice.tone === 'error' ? 'alert' : 'status'}
        >
          <span>{notice.message}</span>
          <button
            type="button"
            className="st-notice-dismiss"
            onClick={() => setNotice(null)}
            aria-label="Tutup notifikasi"
          >
            ×
          </button>
        </div>
      )}

      <article className="st-letter-sheet" aria-label="Pratinjau surat persetujuan peminjaman">
        <header className="st-letter-kop">
          <div className="st-letter-emblem" aria-hidden="true">U</div>
          <div>
            <p className="st-letter-inst">UNIVERSITAS KEBANGSAAN REPUBLIK INDONESIA (UKRI)</p>
            <p className="st-letter-unit">Biro Administrasi Umum &amp; Kepegawaian (BAUM)</p>
            <p className="st-letter-addr">Jl. Terusan Halimun No. 37, Bandung · Layanan Sarana &amp; Prasarana</p>
          </div>
        </header>

        <div className="st-letter-title">
          <h2>SURAT PERSETUJUAN PEMINJAMAN SARANA DAN PRASARANA</h2>
          <p>
            Nomor Referensi Sistem: <strong>{letterData.referenceNumber}</strong>
          </p>
        </div>

        <p className="st-letter-intro">
          Berdasarkan hasil verifikasi Tata Usaha Fakultas dan persetujuan Biro Administrasi Umum
          dan Kepegawaian (BAUM) UKRI, dengan ini dinyatakan bahwa pengajuan peminjaman sarana dan
          prasarana berikut telah <strong>DISETUJUI</strong> dengan rincian:
        </p>

        <table className="st-letter-table">
          <tbody>
            <tr>
              <th>ID Pengajuan</th>
              <td>{letterData.loanId}</td>
            </tr>
            <tr>
              <th>Nama Peminjam</th>
              <td>{letterData.borrowerName}</td>
            </tr>
            <tr>
              <th>NIM</th>
              <td>{letterData.borrowerNim}</td>
            </tr>
            <tr>
              <th>Email Institusi</th>
              <td>{letterData.borrowerEmail}</td>
            </tr>
            <tr>
              <th>Unit Kerja / Organisasi</th>
              <td>{letterData.unitKerja}</td>
            </tr>
            <tr>
              <th>Penanggung Jawab</th>
              <td>{letterData.penanggungJawab}</td>
            </tr>
            <tr>
              <th>Kontak Peminjam</th>
              <td>{letterData.kontakPeminjam}</td>
            </tr>
            <tr>
              <th>Sarana yang Dipinjam</th>
              <td>{letterData.resourceLabel}</td>
            </tr>
            <tr>
              <th>Jadwal Pelaksanaan</th>
              <td>
                {letterData.startDateLabel}
                {letterData.durasiHari > 1 ? ` s.d. ${letterData.endDateLabel}` : ''} (
                {letterData.durasiHari} hari)
              </td>
            </tr>
            <tr>
              <th>Keperluan</th>
              <td className="st-prewrap">{letterData.keperluan}</td>
            </tr>
            <tr>
              <th>Status Pengajuan</th>
              <td>{letterData.statusLabel}</td>
            </tr>
            <tr>
              <th>Waktu Pengajuan</th>
              <td>{letterData.createdAtLabel}</td>
            </tr>
          </tbody>
        </table>

        {letterData.items.length > 0 && (
          <div className="st-letter-items">
            <h3>Daftar barang inventaris yang disetujui</h3>
            <table className="st-letter-table">
              <thead>
                <tr>
                  <th>Nama Barang</th>
                  <th>Kode</th>
                  <th>Jumlah</th>
                </tr>
              </thead>
              <tbody>
                {letterData.items.map((item) => (
                  <tr key={item.itemId}>
                    <td>{item.nama ?? 'Barang inventaris'}</td>
                    <td>{item.kode ?? '—'}</td>
                    <td>{item.jumlah}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="st-letter-note">
          <strong>Ketentuan serah terima:</strong>
          <ul>
            <li>
              Tunjukkan surat persetujuan ini beserta identitas resmi (KTM) kepada staf BAUM saat
              pengambilan sarana/kunci.
            </li>
            <li>
              Persetujuan ini belum mengurangi stok fisik inventaris hingga staf BAUM mencatat
              serah terima barang keluar.
            </li>
            <li>
              Peminjam wajib menjaga kondisi sarana dan melaporkan pengembalian kepada staf BAUM
              setelah kegiatan selesai.
            </li>
          </ul>
        </div>

        <div className="st-letter-signatures">
          <div className="st-letter-sign-box">
            <p>Mengetahui,</p>
            <p className="st-letter-role">{letterData.acknowledgedByTitle}</p>
            <div className="st-letter-sign-space" aria-hidden="true" />
            <p className="st-letter-sign-line">Universitas Kebangsaan Republik Indonesia</p>
          </div>
          <div className="st-letter-sign-box">
            <p>Menyetujui,</p>
            <p className="st-letter-role">{letterData.approverTitle}</p>
            <div className="st-letter-sign-space" aria-hidden="true" />
            <p className="st-letter-sign-line">Universitas Kebangsaan Republik Indonesia</p>
          </div>
        </div>

        <footer className="st-letter-footer">
          Pratinjau surat dihasilkan dari data pengajuan aktif sistem BAUM UKRI. Format template
          surat resmi server-side PDF mengikuti validasi akhir stakeholder (BR-10) dan target
          pembuatan &lt; 10 detik (NFR-02a).
        </footer>
      </article>
    </section>
  )
}
