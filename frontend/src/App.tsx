import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import SprintTwo from './SprintTwo'
import { ApiError, SESSION_EXPIRED_EVENT, apiRequest } from './services/api'
import {
  createClientRateLimiter,
  sanitizeSingleLineInput,
  validateEmailInput,
  validateNimInput,
  validatePasswordInput,
} from './utils/security'
import './App.css'

type IconName = 'user' | 'lock' | 'eye' | 'eyeOff' | 'arrow' | 'check' | 'mail' | 'building'
type FacultyOption = { id: string; nama: string }
type ProgramOption = { id: string; nama: string; fakultasId?: string }
type AuthResponse = {
  accessToken: string
  refreshToken: string
  user: { namaLengkap: string; role: string }
}

const authRateLimiter = createClientRateLimiter({
  maxAttempts: 5,
  windowMs: 60_000,
  cooldownMs: 30_000,
})

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    user: <><circle cx="12" cy="8" r="4" /><path d="M5 21v-2a7 7 0 0 1 14 0v2" /></>,
    lock: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3" /></>,
    eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></>,
    eyeOff: <><path d="M9.9 4.24A10.9 10.9 0 0 1 12 4c6.5 0 10 8 10 8a17.6 17.6 0 0 1-3.17 4.49" /><path d="M14.12 14.12a2.5 2.5 0 0 1-3.54-3.54" /><path d="M6.61 6.61A17.7 17.7 0 0 0 2 12s3.5 8 10 8a10.7 10.7 0 0 0 5.39-1.61" /><path d="m2 2 20 20" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
    building: <><path d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-7h6v7M8 10h.01M16 10h.01" /></>,
  }

  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

function App() {
  const [signedInUser, setSignedInUser] = useState<{ namaLengkap: string; role: string } | null>(() => {
    try {
      const raw = sessionStorage.getItem('baum.user')
      const user: unknown = raw ? JSON.parse(raw) : null
      if (typeof user === 'object' && user !== null && 'namaLengkap' in user && 'role' in user
        && typeof user.namaLengkap === 'string' && typeof user.role === 'string') {
        return { namaLengkap: user.namaLengkap, role: user.role }
      }
    } catch { /* Sesi yang tidak valid akan meminta pengguna masuk kembali. */ }
    return null
  })
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [notice, setNotice] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [faculties, setFaculties] = useState<FacultyOption[]>([])
  const [isLoadingFaculties, setIsLoadingFaculties] = useState(false)
  const [facultyError, setFacultyError] = useState('')
  const [selectedFacultyId, setSelectedFacultyId] = useState('')
  const [programs, setPrograms] = useState<ProgramOption[]>([])
  const [selectedProgramId, setSelectedProgramId] = useState('')
  const [isLoadingPrograms, setIsLoadingPrograms] = useState(false)
  const [programError, setProgramError] = useState('')
  const [programRequestVersion, setProgramRequestVersion] = useState(0)
  const [cooldownSeconds, setCooldownSeconds] = useState(0)
  const isLogin = mode === 'login'

  useEffect(() => {
    const handleSessionExpired = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail
      setSignedInUser(null)
      setMode('login')
      setNotice(
        detail?.message
          ?? 'Sesi Anda telah berakhir. Silakan masuk kembali.',
      )
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired)
  }, [])

  useEffect(() => {
    if (cooldownSeconds <= 0) return
    const timer = window.setInterval(() => {
      const remaining = authRateLimiter.check().retryAfterSeconds
      setCooldownSeconds(remaining)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldownSeconds])

  useEffect(() => {
    if (isLogin) return

    const controller = new AbortController()
    async function loadFaculties() {
      setIsLoadingFaculties(true)
      setFacultyError('')
      try {
        // GET /faculties mengembalikan array Faculty dengan field { id, nama }.
        const data = await apiRequest<unknown>('/faculties', { signal: controller.signal })
        if (!Array.isArray(data) || !data.every((item) =>
          typeof item?.id === 'string' && typeof item?.nama === 'string'
        )) {
          throw new Error('Format data fakultas dari server belum sesuai.')
        }
        setFaculties(data as FacultyOption[])
        if (data.length === 0) setFacultyError('Belum ada fakultas yang tersedia.')
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setFacultyError(error instanceof Error ? error.message : 'Gagal memuat daftar fakultas.')
      } finally {
        if (!controller.signal.aborted) setIsLoadingFaculties(false)
      }
    }

    void loadFaculties()
    return () => controller.abort()
  }, [isLogin])

  useEffect(() => {
    if (isLogin || !selectedFacultyId) return

    const controller = new AbortController()
    async function loadPrograms() {
      setIsLoadingPrograms(true)
      setProgramError('')
      try {
        const data = await apiRequest<unknown>(
          `/faculties/${encodeURIComponent(selectedFacultyId)}/programs`,
          { signal: controller.signal },
        )
        if (!Array.isArray(data) || !data.every((item) =>
          typeof item?.id === 'string' && typeof item?.nama === 'string'
        )) {
          throw new Error('Format data program studi dari server belum sesuai.')
        }
        setPrograms(data as ProgramOption[])
        if (data.length === 0) setProgramError('Belum ada program studi untuk fakultas ini.')
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setProgramError(error instanceof Error ? error.message : 'Gagal memuat program studi.')
      } finally {
        if (!controller.signal.aborted) setIsLoadingPrograms(false)
      }
    }

    void loadPrograms()
    return () => controller.abort()
  }, [isLogin, programRequestVersion, selectedFacultyId])

  function changeMode(next: 'login' | 'register') {
    setMode(next)
    setNotice('')
    setShowPassword(false)
    setShowConfirmPassword(false)
    setSelectedFacultyId('')
    setSelectedProgramId('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')

    const limitStatus = authRateLimiter.check()
    if (!limitStatus.allowed) {
      setCooldownSeconds(limitStatus.retryAfterSeconds)
      setNotice(`Terlalu banyak percobaan. Tunggu ${limitStatus.retryAfterSeconds} detik sebelum mencoba lagi.`)
      return
    }

    const formData = new FormData(event.currentTarget)
    const email = sanitizeSingleLineInput(String(formData.get('email') ?? ''), 254).toLowerCase()
    const password = String(formData.get('password') ?? '')

    const emailError = validateEmailInput(email)
    if (emailError) {
      setNotice(emailError)
      return
    }
    const passwordError = validatePasswordInput(password, !isLogin)
    if (passwordError) {
      setNotice(passwordError)
      return
    }

    let payload: Record<string, string> = { email, password }
    if (!isLogin) {
      const namaLengkap = sanitizeSingleLineInput(String(formData.get('namaLengkap') ?? ''), 120)
      const nim = sanitizeSingleLineInput(String(formData.get('nim') ?? ''), 30)
      const fakultasId = sanitizeSingleLineInput(String(formData.get('fakultasId') ?? ''), 120)
      const programId = sanitizeSingleLineInput(String(formData.get('programId') ?? ''), 120)
      const confirmPassword = String(formData.get('confirmPassword') ?? '')

      if (!namaLengkap) {
        setNotice('Nama lengkap wajib diisi.')
        return
      }
      const nimError = validateNimInput(nim)
      if (nimError) {
        setNotice(nimError)
        return
      }
      if (!fakultasId || !programId) {
        setNotice('Pilih fakultas dan program studi terlebih dahulu.')
        return
      }
      if (password !== confirmPassword) {
        setNotice('Konfirmasi kata sandi belum sama.')
        return
      }

      payload = { email, password, namaLengkap, nim, fakultasId, programId }
    }

    setIsSubmitting(true)
    try {
      const result = await apiRequest<AuthResponse>(`/auth/${isLogin ? 'login' : 'register'}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      if (
        !result
        || typeof result.accessToken !== 'string'
        || typeof result.refreshToken !== 'string'
        || typeof result.user?.namaLengkap !== 'string'
        || typeof result.user?.role !== 'string'
      ) {
        throw new Error('Respons autentikasi dari server tidak valid.')
      }

      authRateLimiter.reset()
      setCooldownSeconds(0)
      sessionStorage.setItem('baum.accessToken', result.accessToken)
      sessionStorage.setItem('baum.refreshToken', result.refreshToken)
      sessionStorage.setItem('baum.user', JSON.stringify(result.user))
      setSignedInUser({ namaLengkap: result.user.namaLengkap, role: result.user.role })
      setNotice(`${isLogin ? 'Berhasil masuk' : 'Pendaftaran berhasil'}, ${result.user.namaLengkap}.`)
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        const lockState = authRateLimiter.lockFor(error.retryAfterSeconds ?? 30)
        setCooldownSeconds(lockState.retryAfterSeconds)
      } else {
        const attemptState = authRateLimiter.record()
        if (!attemptState.allowed) {
          setCooldownSeconds(attemptState.retryAfterSeconds)
        }
      }
      setNotice(error instanceof Error ? error.message : 'Terjadi kesalahan saat login.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function signOut() {
    const token = sessionStorage.getItem('baum.accessToken')
    try {
      if (token) await apiRequest('/auth/logout', { method: 'POST' })
    } catch {
      // Sesi lokal tetap dihapus meskipun server logout sedang tidak terjangkau.
    } finally {
      sessionStorage.removeItem('baum.accessToken')
      sessionStorage.removeItem('baum.refreshToken')
      sessionStorage.removeItem('baum.user')
      setSignedInUser(null)
    }
  }

  if (signedInUser) return <SprintTwo user={signedInUser} onLogout={() => void signOut()} />

  return (
    <main className="auth-layout">
      <section className="welcome-panel" aria-label="Informasi Sistem BAUM UKRI">
        <header className="brand">
          <div className="brand-mark" aria-hidden="true">U</div>
          <div><strong>UKRI</strong><span>Sarana &amp; Prasarana</span></div>
        </header>

        <div className="welcome-copy">
          <p className="eyebrow">PORTAL LAYANAN KAMPUS</p>
          <h1>Peminjaman sarana,<br />lebih tertib dan transparan.</h1>
          <p className="welcome-description">Ajukan kebutuhan ruang dan inventaris, pantau proses verifikasi, dan kelola jadwal dalam satu sistem.</p>
        </div>

        <div className="campus-art" aria-hidden="true">
          <div className="campus-shadow" />
          <div className="campus-building">
            <div className="campus-roof" />
            <div className="campus-windows"><i /><i /><i /><i /></div>
            <div className="campus-door" />
          </div>
          <div className="tracking-card"><span className="tracking-check"><Icon name="check" /></span><span><b>Alur terpantau</b><small>Dari pengajuan hingga selesai</small></span></div>
        </div>
        <div className="panel-footer"><Icon name="building" size={16} /><span>Universitas Kebangsaan Republik Indonesia</span></div>
      </section>

      <section className="form-panel">
        <div className="auth-card">
          <p className="eyebrow form-eyebrow">{isLogin ? 'SELAMAT DATANG' : 'MULAI BERSAMA KAMI'}</p>
          <h2>{isLogin ? 'Masuk ke akun Anda' : 'Buat akun Anda'}</h2>
          <p className="form-subtitle">{isLogin ? 'Gunakan akun institusi UKRI untuk melanjutkan.' : 'Daftar sebagai Mahasiswa dengan identitas institusi UKRI Anda.'}</p>

          <form onSubmit={handleSubmit}>
            {!isLogin && <label className="field-label" htmlFor="full-name">Nama lengkap<div className="input-wrap"><span className="input-icon"><Icon name="user" /></span><input id="full-name" name="namaLengkap" autoComplete="name" maxLength={120} placeholder="Nama lengkap" required /></div></label>}

            {!isLogin && <label className="field-label" htmlFor="nim">NIM<div className="input-wrap"><span className="input-icon"><Icon name="user" /></span><input id="nim" name="nim" autoComplete="off" maxLength={30} placeholder="Nomor Induk Mahasiswa" required /></div></label>}

            {!isLogin && <>
              <label className="field-label" htmlFor="faculty-id">Fakultas<div className="input-wrap"><span className="input-icon"><Icon name="building" /></span><select id="faculty-id" name="fakultasId" value={selectedFacultyId} onChange={(event) => { setSelectedFacultyId(event.target.value); setSelectedProgramId(''); setPrograms([]); setProgramError('') }} required disabled={isLoadingFaculties || faculties.length === 0}><option value="" disabled>{isLoadingFaculties ? 'Memuat fakultas…' : 'Pilih fakultas'}</option>{faculties.map((faculty) => <option key={faculty.id} value={faculty.id}>{faculty.nama}</option>)}</select></div><small className={`field-hint${facultyError ? ' field-error' : ''}`} role={facultyError ? 'status' : undefined}>{facultyError || 'Pilih fakultas sesuai data akademik Anda.'}</small></label>

              <label className="field-label" htmlFor="program-id">Program studi<div className="input-wrap"><span className="input-icon"><Icon name="building" /></span><select id="program-id" name="programId" value={selectedProgramId} onChange={(event) => setSelectedProgramId(event.target.value)} required disabled={!selectedFacultyId || isLoadingPrograms || programs.length === 0}><option value="" disabled>{!selectedFacultyId ? 'Pilih fakultas terlebih dahulu' : isLoadingPrograms ? 'Memuat program studi…' : 'Pilih program studi'}</option>{programs.map((program) => <option key={program.id} value={program.id}>{program.nama}</option>)}</select></div><small className={`field-hint${programError ? ' field-error' : ''}`} role={programError ? 'status' : undefined}>{programError || 'Pilih program studi sesuai data akademik Anda.'}</small>{programError && selectedFacultyId && <button className="text-button field-retry" type="button" onClick={() => setProgramRequestVersion((version) => version + 1)}>Coba muat ulang</button>}</label>
            </>}

            <label className="field-label" htmlFor="email">Email institusi<div className="input-wrap"><span className="input-icon"><Icon name="mail" /></span><input id="email" name="email" type="email" autoComplete="email" maxLength={254} placeholder="nama@ukri.ac.id" required /></div></label>

            <label className="field-label" htmlFor="password">Kata sandi<div className="input-wrap"><span className="input-icon"><Icon name="lock" /></span><input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete={isLogin ? 'current-password' : 'new-password'} placeholder="Masukkan kata sandi" minLength={8} maxLength={128} pattern={isLogin ? undefined : '(?=.*[A-Za-z])(?=.*\\d).+'} title="Minimal 8 karakter dan mengandung huruf serta angka." required /><button className="icon-button password-toggle" type="button" onClick={() => setShowPassword(!showPassword)} aria-pressed={showPassword} aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}><Icon name={showPassword ? 'eyeOff' : 'eye'} /></button></div></label>

            {!isLogin && <label className="field-label" htmlFor="confirm-password">Konfirmasi kata sandi<div className="input-wrap"><span className="input-icon"><Icon name="lock" /></span><input id="confirm-password" name="confirmPassword" type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Ulangi kata sandi" minLength={8} maxLength={128} required /><button className="icon-button password-toggle" type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} aria-pressed={showConfirmPassword} aria-label={showConfirmPassword ? 'Sembunyikan konfirmasi kata sandi' : 'Tampilkan konfirmasi kata sandi'}><Icon name={showConfirmPassword ? 'eyeOff' : 'eye'} /></button></div></label>}

            {isLogin && <div className="form-options"><label className="remember"><input type="checkbox" name="remember" /><span>Ingat saya</span></label><button className="text-button" type="button" onClick={() => setNotice('Silakan hubungi administrator untuk bantuan pemulihan kata sandi.')}>Lupa kata sandi?</button></div>}

            {notice && <p className="notice" role="status">{notice}</p>}
            <button className="submit-button" type="submit" disabled={isSubmitting || cooldownSeconds > 0}><Icon name="arrow" /><span>{cooldownSeconds > 0 ? `Tunggu ${cooldownSeconds} detik…` : isSubmitting ? 'Memeriksa akun…' : isLogin ? 'Masuk ke sistem' : 'Daftar akun'}</span></button>
          </form>

          <p className="switch-mode">{isLogin ? 'Belum memiliki akun?' : 'Sudah memiliki akun?'} <button className="text-button" type="button" onClick={() => changeMode(isLogin ? 'register' : 'login')}>{isLogin ? 'Daftar sekarang' : 'Masuk'}</button></p>
          <div className="secure-note"><Icon name="check" size={17} /><span>Koneksi aman · Akses sesuai kewenangan pengguna</span></div>
        </div>
      </section>
    </main>
  )
}

export default App
