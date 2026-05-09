import { useEffect, useMemo, useState } from 'react'

const API_BASE =
  import.meta.env.VITE_API_URL || `${window.location.protocol}//${window.location.hostname}:3001`

const defaultPricing = {
  small: { basic: 2000, special: 3500, vip: 9000 },
  medium: { basic: 5000, special: 7000, vip: 12000 },
  'big/long': { basic: 8000, special: 12000, vip: 15000 },
}

const emptyUserForm = { UserName: '', Password: '' }
const emptyPackageForm = { Package_name: '', fee_charged: '' }
const emptyVehicleForm = {
  license_plate: '',
  vehicle_type: 'Private',
  vehicle_size: 'small',
  owner_name: '',
  owner_phone: '',
  package_id: '',
}
const today = new Date().toISOString().slice(0, 10)
const emptyPaymentForm = {
  vehicle_id: '',
  package_id: '',
  payment_date: today,
}
const emptyLoginForm = { username: '', password: '' }
const emptyRecoveryForm = { username: '', password: '', confirmPassword: '' }

const tabs = [
  { id: 'overview', label: 'Overview' },
  { id: 'users', label: 'Users' },
  { id: 'packages', label: 'Packages' },
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'payments', label: 'Payments' },
  { id: 'reports', label: 'Reports' },
]

function money(value) {
  return new Intl.NumberFormat('en-RW', {
    maximumFractionDigits: 0,
  }).format(Number(value || 0))
}

function normalizeSize(value) {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/-/g, '/')

  if (normalized.includes('big') && normalized.includes('long')) return 'big/long'
  if (normalized.includes('small')) return 'small'
  if (normalized.includes('medium')) return 'medium'
  if (normalized.includes('big/long')) return 'big/long'
  return normalized
}

function normalizePackageName(value) {
  return String(value || '').trim().toLowerCase()
}

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  })

  const contentType = response.headers.get('content-type') || ''
  const data = contentType.includes('application/json')
    ? await response.json()
    : await response.text()

  if (!response.ok) {
    const message = data?.message || `Request failed with status ${response.status}`
    throw new Error(message)
  }

  return data
}

function Field({ label, children }) {
  return (
    <label className="block space-y-2">
      <span className="text-sm font-medium text-slate-200">{label}</span>
      {children}
    </label>
  )
}

function inputClassName() {
  return 'w-full rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-3 text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30'
}

function buttonClassName(kind = 'primary') {
  const base =
    'inline-flex items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-slate-950'

  if (kind === 'ghost') {
    return `${base} border border-slate-700 bg-transparent text-slate-200 hover:border-slate-500 hover:bg-slate-900`
  }

  if (kind === 'danger') {
    return `${base} bg-rose-500 text-white hover:bg-rose-400 focus:ring-rose-400`
  }

  return `${base} bg-cyan-500 text-slate-950 hover:bg-cyan-400 focus:ring-cyan-300`
}

function Rect() {
  const [session, setSession] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('overview')
  const [pricing, setPricing] = useState(defaultPricing)
  const [users, setUsers] = useState([])
  const [packages, setPackages] = useState([])
  const [vehicles, setVehicles] = useState([])
  const [payments, setPayments] = useState([])
  const [dailyReport, setDailyReport] = useState(null)
  const [weeklyReport, setWeeklyReport] = useState(null)
  const [dailyDate, setDailyDate] = useState(today)
  const [weeklyDate, setWeeklyDate] = useState(today)
  const [loginForm, setLoginForm] = useState(emptyLoginForm)
  const [recoveryForm, setRecoveryForm] = useState(emptyRecoveryForm)
  const [showRecovery, setShowRecovery] = useState(false)
  const [userForm, setUserForm] = useState(emptyUserForm)
  const [packageForm, setPackageForm] = useState(emptyPackageForm)
  const [vehicleForm, setVehicleForm] = useState(emptyVehicleForm)
  const [paymentForm, setPaymentForm] = useState(emptyPaymentForm)
  const [editingUserId, setEditingUserId] = useState(null)
  const [editingPackageId, setEditingPackageId] = useState(null)
  const [editingVehicleId, setEditingVehicleId] = useState(null)
  const [editingPaymentId, setEditingPaymentId] = useState(null)

  const selectedVehicleForPayment = useMemo(
    () => vehicles.find((vehicle) => String(vehicle.Vehicle_id) === String(paymentForm.vehicle_id)),
    [paymentForm.vehicle_id, vehicles],
  )
  const selectedPackageForPayment = useMemo(
    () => packages.find((item) => String(item.Package_id) === String(paymentForm.package_id)),
    [packages, paymentForm.package_id],
  )
  const previewAmount = useMemo(() => {
    if (!selectedVehicleForPayment || !selectedPackageForPayment) return 0
    const sizeKey = normalizeSize(selectedVehicleForPayment.vehicle_size)
    const packageKey = normalizePackageName(selectedPackageForPayment.Package_name)
    return pricing?.[sizeKey]?.[packageKey] || Number(selectedPackageForPayment.fee_charged) || 0
  }, [pricing, selectedPackageForPayment, selectedVehicleForPayment])

  async function loadPricing() {
    try {
      const data = await api('/pricing')
      setPricing(data)
    } catch {
      setPricing(defaultPricing)
    }
  }

  async function loadSession() {
    const data = await api('/auth/me')
    if (data.authenticated) {
      setSession(data.user)
      return true
    }
    setSession(null)
    return false
  }

  async function loadCollections() {
    const [usersData, packagesData, vehiclesData, paymentsData] = await Promise.all([
      api('/users'),
      api('/packages'),
      api('/vehicles'),
      api('/payments'),
    ])

    setUsers(usersData)
    setPackages(packagesData)
    setVehicles(vehiclesData)
    setPayments(paymentsData)
  }

  async function loadReports(dateForDay = dailyDate, dateForWeek = weeklyDate) {
    const [dailyData, weeklyData] = await Promise.all([
      api(`/reports/daily?date=${encodeURIComponent(dateForDay)}`),
      api(`/reports/weekly?date=${encodeURIComponent(dateForWeek)}`),
    ])
    setDailyReport(dailyData)
    setWeeklyReport(weeklyData)
  }

  async function refreshDashboard() {
    await Promise.all([loadCollections(), loadReports()])
  }

  useEffect(() => {
    let cancelled = false

    async function bootstrap() {
      try {
        setLoading(true)
        await loadPricing()
        const authenticated = await loadSession()
        if (authenticated && !cancelled) {
          await refreshDashboard()
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    bootstrap()
    return () => {
      cancelled = true
    }
  }, [])

  async function handleLogin(event) {
    event.preventDefault()
    setError('')
    setMessage('')

    try {
      const data = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify(loginForm),
      })

      setSession(data.user)
      setLoginForm(emptyLoginForm)
      setRecoveryForm(emptyRecoveryForm)
      setShowRecovery(false)
      await refreshDashboard()
      setActiveTab('overview')
      setMessage('Login successful.')
    } catch (err) {
      setError(err.message)
    }
  }

  async function handlePasswordReset(event) {
    event.preventDefault()
    setError('')
    setMessage('')

    if (!recoveryForm.username || !recoveryForm.password) {
      setError('Username and new password are required.')
      return
    }

    if (recoveryForm.password !== recoveryForm.confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    try {
      const data = await api('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          username: recoveryForm.username,
          password: recoveryForm.password,
        }),
      })

      setRecoveryForm(emptyRecoveryForm)
      setShowRecovery(false)
      setMessage(data.message || 'Password reset successful.')
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleLogout() {
    try {
      await api('/auth/logout', { method: 'POST' })
    } finally {
      setSession(null)
      setRecoveryForm(emptyRecoveryForm)
      setShowRecovery(false)
      setUsers([])
      setPackages([])
      setVehicles([])
      setPayments([])
      setDailyReport(null)
      setWeeklyReport(null)
      setMessage('Signed out.')
    }
  }

  async function handleUserSubmit(event) {
    event.preventDefault()
    setError('')
    setMessage('')

    try {
      if (editingUserId) {
        await api(`/users/${editingUserId}`, {
          method: 'PUT',
          body: JSON.stringify(userForm),
        })
        setMessage('User updated.')
      } else {
        await api('/users', {
          method: 'POST',
          body: JSON.stringify(userForm),
        })
        setMessage('User created.')
      }

      setUserForm(emptyUserForm)
      setEditingUserId(null)
      await loadCollections()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handlePackageSubmit(event) {
    event.preventDefault()
    setError('')
    setMessage('')

    try {
      const payload = {
        ...packageForm,
        fee_charged: Number(packageForm.fee_charged),
      }

      if (editingPackageId) {
        await api(`/packages/${editingPackageId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
        setMessage('Package updated.')
      } else {
        await api('/packages', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        setMessage('Package created.')
      }

      setPackageForm(emptyPackageForm)
      setEditingPackageId(null)
      await loadCollections()
      await loadPricing()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleVehicleSubmit(event) {
    event.preventDefault()
    setError('')
    setMessage('')

    try {
      const payload = {
        ...vehicleForm,
        package_id: Number(vehicleForm.package_id),
      }

      if (editingVehicleId) {
        await api(`/vehicles/${editingVehicleId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
        setMessage('Vehicle updated.')
      } else {
        await api('/vehicles', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        setMessage('Vehicle recorded.')
      }

      setVehicleForm(emptyVehicleForm)
      setEditingVehicleId(null)
      await refreshDashboard()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handlePaymentSubmit(event) {
    event.preventDefault()
    setError('')
    setMessage('')

    try {
      const payload = {
        ...paymentForm,
        vehicle_id: Number(paymentForm.vehicle_id),
        package_id: Number(paymentForm.package_id),
      }

      if (editingPaymentId) {
        await api(`/payments/${editingPaymentId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
        setMessage('Payment updated.')
      } else {
        await api('/payments', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        setMessage('Payment recorded.')
      }

      setPaymentForm({ ...emptyPaymentForm, payment_date: today })
      setEditingPaymentId(null)
      await refreshDashboard()
    } catch (err) {
      setError(err.message)
    }
  }

  async function loadDailyReport() {
    try {
      setError('')
      setDailyReport(await api(`/reports/daily?date=${encodeURIComponent(dailyDate)}`))
    } catch (err) {
      setError(err.message)
    }
  }

  async function loadWeeklyReport() {
    try {
      setError('')
      setWeeklyReport(await api(`/reports/weekly?date=${encodeURIComponent(weeklyDate)}`))
    } catch (err) {
      setError(err.message)
    }
  }

  async function deleteUser(id) {
    try {
      await api(`/users/${id}`, { method: 'DELETE' })
      await loadCollections()
      setMessage('User deleted.')
    } catch (err) {
      setError(err.message)
    }
  }

  async function deletePackage(id) {
    try {
      await api(`/packages/${id}`, { method: 'DELETE' })
      await loadCollections()
      await loadPricing()
      setMessage('Package deleted.')
    } catch (err) {
      setError(err.message)
    }
  }

  async function deleteVehicle(id) {
    try {
      await api(`/vehicles/${id}`, { method: 'DELETE' })
      await refreshDashboard()
      setMessage('Vehicle deleted.')
    } catch (err) {
      setError(err.message)
    }
  }

  async function deletePayment(id) {
    try {
      await api(`/payments/${id}`, { method: 'DELETE' })
      await refreshDashboard()
      setMessage('Payment deleted.')
    } catch (err) {
      setError(err.message)
    }
  }

  function startEditUser(user) {
    setActiveTab('users')
    setEditingUserId(user.UserId)
    setUserForm({ UserName: user.UserName, Password: '' })
  }

  function startEditPackage(item) {
    setActiveTab('packages')
    setEditingPackageId(item.Package_id)
    setPackageForm({
      Package_name: item.Package_name,
      fee_charged: item.fee_charged,
    })
  }

  function startEditVehicle(vehicle) {
    setActiveTab('vehicles')
    setEditingVehicleId(vehicle.Vehicle_id)
    setVehicleForm({
      license_plate: vehicle.license_plate,
      vehicle_type: vehicle.vehicle_type,
      vehicle_size: vehicle.vehicle_size,
      owner_name: vehicle.owner_name,
      owner_phone: vehicle.owner_phone,
      package_id: vehicle.package_id,
    })
  }

  function startEditPayment(payment) {
    setActiveTab('payments')
    setEditingPaymentId(payment.payment_id)
    setPaymentForm({
      vehicle_id: payment.vehicle_id,
      package_id: payment.package_id,
      payment_date: String(payment.payment_date).slice(0, 10),
    })
  }

  const overviewCards = [
    { label: 'Users', value: users.length },
    { label: 'Packages', value: packages.length },
    { label: 'Vehicles', value: vehicles.length },
    { label: 'Payments', value: payments.length },
  ]

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-100">
        <div className="rounded-3xl border border-slate-800 bg-slate-900/80 px-8 py-6 shadow-2xl shadow-cyan-950/40">
          Loading washing bay app...
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="min-h-screen px-4 py-8 text-slate-100 sm:px-6 lg:px-8">
        <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <section className="space-y-6">
            <div className="inline-flex rounded-full border border-cyan-400/30 bg-cyan-400/10 px-4 py-2 text-sm font-medium text-cyan-200">
              Washing Bay Management
            </div>
            <div className="space-y-4">
              <h1 className="max-w-2xl text-4xl font-black tracking-tight text-white sm:text-5xl lg:text-6xl">
                Reception, payments, and reports in one clean workflow.
              </h1>
              <p className="max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
                Create user accounts, record vehicles, calculate payments by package and vehicle
                size, and review daily or weekly revenue without leaving the app.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              {[
                { title: 'Small', text: 'Basic 2000, Special 3500, VIP 9000' },
                { title: 'Medium', text: 'Basic 5000, Special 7000, VIP 12000' },
                { title: 'Big / Long', text: 'Basic 8000, Special 12000, VIP 15000' },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 shadow-lg shadow-cyan-950/20"
                >
                  <p className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">
                    {item.title}
                  </p>
                  <p className="mt-2 text-sm leading-6 text-slate-300">{item.text}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-3xl border border-slate-800 bg-slate-900/85 p-6 shadow-2xl shadow-cyan-950/30 backdrop-blur">
            <h2 className="text-2xl font-bold text-white">Sign in</h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              Use your receptionist account to unlock CRUD forms and reports.
            </p>
            <form className="mt-6 space-y-4" onSubmit={handleLogin}>
              <Field label="Username">
                <input
                  className={inputClassName()}
                  value={loginForm.username}
                  onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })}
                  placeholder="Receptionist name"
                />
              </Field>
              <Field label="Password">
                <input
                  type="password"
                  className={inputClassName()}
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  placeholder="••••••••"
                />
              </Field>
              <button className={`${buttonClassName()} w-full`} type="submit">
                Login to app
              </button>
            </form>

            <div className="mt-4 flex items-center justify-between gap-3 text-sm">
              <p className="text-slate-400">Forgot your password?</p>
              <button
                className="font-semibold text-cyan-300 transition hover:text-cyan-200"
                type="button"
                onClick={() => setShowRecovery((value) => !value)}
              >
                {showRecovery ? 'Hide recovery' : 'Reset password'}
              </button>
            </div>

            {showRecovery ? (
              <form className="mt-4 space-y-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-4" onSubmit={handlePasswordReset}>
                <Field label="Username">
                  <input
                    className={inputClassName()}
                    value={recoveryForm.username}
                    onChange={(e) =>
                      setRecoveryForm({ ...recoveryForm, username: e.target.value })
                    }
                    placeholder="Receptionist name"
                  />
                </Field>
                <Field label="New password">
                  <input
                    type="password"
                    className={inputClassName()}
                    value={recoveryForm.password}
                    onChange={(e) =>
                      setRecoveryForm({ ...recoveryForm, password: e.target.value })
                    }
                    placeholder="Enter a new password"
                  />
                </Field>
                <Field label="Confirm new password">
                  <input
                    type="password"
                    className={inputClassName()}
                    value={recoveryForm.confirmPassword}
                    onChange={(e) =>
                      setRecoveryForm({ ...recoveryForm, confirmPassword: e.target.value })
                    }
                    placeholder="Re-enter the new password"
                  />
                </Field>
                <button className={`${buttonClassName()} w-full`} type="submit">
                  Reset password
                </button>
              </form>
            ) : null}

            {error ? (
              <div className="mt-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {error}
              </div>
            ) : null}

            <div className="mt-6 rounded-2xl border border-cyan-400/20 bg-cyan-400/10 p-4 text-sm text-cyan-100">
              Tailwind-powered React UI connected to MySQL through a session-based Node.js backend.
            </div>
          </section>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen px-4 py-6 text-slate-100 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="rounded-[2rem] border border-slate-800 bg-slate-950/80 p-6 shadow-2xl shadow-cyan-950/20 backdrop-blur">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">
                Reception app
              </p>
              <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">
                Washing Bay Management
              </h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
                Logged in as <span className="font-semibold text-slate-200">{session.UserName}</span>
                . Use the forms below to manage users, packages, vehicles, and payments.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button className={buttonClassName('ghost')} type="button" onClick={refreshDashboard}>
                Refresh data
              </button>
              <button className={buttonClassName('danger')} type="button" onClick={handleLogout}>
                Logout
              </button>
            </div>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {overviewCards.map((card) => (
              <div
                key={card.label}
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4"
              >
                <p className="text-sm text-slate-400">{card.label}</p>
                <p className="mt-2 text-3xl font-black text-white">{card.value}</p>
              </div>
            ))}
          </div>
        </header>

        <div className="mt-6 flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                activeTab === tab.id
                  ? 'bg-cyan-400 text-slate-950'
                  : 'border border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {message ? (
          <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
            {message}
          </div>
        ) : null}
        {error ? (
          <div className="mt-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
            {error}
          </div>
        ) : null}

        {activeTab === 'overview' ? (
          <section className="mt-6 grid gap-6 xl:grid-cols-2">
            <div className="rounded-[1.75rem] border border-slate-800 bg-slate-950/80 p-6 shadow-xl shadow-cyan-950/20">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-white">Quick summary</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Recent records and payment totals.
                  </p>
                </div>
                <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs font-semibold text-cyan-200">
                  Live data
                </span>
              </div>

              <div className="mt-6 overflow-hidden rounded-2xl border border-slate-800">
                <table className="min-w-full divide-y divide-slate-800 text-sm">
                  <thead className="bg-slate-900/80 text-slate-300">
                    <tr>
                      <th className="px-4 py-3 text-left font-semibold">License plate</th>
                      <th className="px-4 py-3 text-left font-semibold">Vehicle size</th>
                      <th className="px-4 py-3 text-left font-semibold">Package</th>
                      <th className="px-4 py-3 text-left font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 bg-slate-950/40 text-slate-200">
                    {payments.slice(0, 6).map((payment) => (
                      <tr key={payment.payment_id}>
                        <td className="px-4 py-3">{payment.license_plate}</td>
                        <td className="px-4 py-3">
                          {payment.Vehicle?.vehicle_size || payment.vehicle?.vehicle_size || '-'}
                        </td>
                        <td className="px-4 py-3">
                          {payment.Package?.Package_name || payment.package?.Package_name || '-'}
                        </td>
                        <td className="px-4 py-3 font-semibold text-cyan-200">
                          {money(payment.amount)} RWF
                        </td>
                      </tr>
                    ))}
                    {!payments.length ? (
                      <tr>
                        <td className="px-4 py-6 text-center text-slate-500" colSpan="4">
                          No payments recorded yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-[1.75rem] border border-slate-800 bg-slate-950/80 p-6 shadow-xl shadow-cyan-950/20">
              <h2 className="text-2xl font-bold text-white">Pricing matrix</h2>
              <p className="mt-1 text-sm text-slate-400">
                Amounts used when recording payments.
              </p>
              <div className="mt-6 grid gap-4 md:grid-cols-3">
                {Object.entries(pricing).map(([size, entries]) => (
                  <div key={size} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                    <p className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">
                      {size}
                    </p>
                    <ul className="mt-3 space-y-2 text-sm text-slate-200">
                      {Object.entries(entries).map(([pack, amount]) => (
                        <li key={pack} className="flex items-center justify-between gap-4">
                          <span className="capitalize">{pack}</span>
                          <span className="font-semibold">{money(amount)} RWF</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {activeTab === 'users' ? (
          <section className="mt-6 grid gap-6 xl:grid-cols-2">
            <form
              onSubmit={handleUserSubmit}
              className="rounded-[1.75rem] border border-slate-800 bg-slate-950/80 p-6 shadow-xl shadow-cyan-950/20"
            >
              <h2 className="text-2xl font-bold text-white">
                {editingUserId ? 'Update user' : 'Create user account'}
              </h2>
              <div className="mt-6 space-y-4">
                <Field label="Username">
                  <input
                    className={inputClassName()}
                    value={userForm.UserName}
                    onChange={(e) => setUserForm({ ...userForm, UserName: e.target.value })}
                    placeholder="Receptionist username"
                  />
                </Field>
                <Field label="Password">
                  <input
                    type="password"
                    className={inputClassName()}
                    value={userForm.Password}
                    onChange={(e) => setUserForm({ ...userForm, Password: e.target.value })}
                    placeholder="Set or change password"
                  />
                </Field>
              </div>
              <div className="mt-6 flex gap-3">
                <button className={buttonClassName()} type="submit">
                  {editingUserId ? 'Save changes' : 'Create user'}
                </button>
                {editingUserId ? (
                  <button
                    className={buttonClassName('ghost')}
                    type="button"
                    onClick={() => {
                      setEditingUserId(null)
                      setUserForm(emptyUserForm)
                    }}
                  >
                    Cancel
                  </button>
                ) : null}
              </div>
            </form>

            <div className="rounded-[1.75rem] border border-slate-800 bg-slate-950/80 p-6 shadow-xl shadow-cyan-950/20">
              <h3 className="text-xl font-bold text-white">User records</h3>
              <div className="mt-4 overflow-hidden rounded-2xl border border-slate-800">
                <table className="min-w-full divide-y divide-slate-800 text-sm">
                  <thead className="bg-slate-900/80 text-slate-300">
                    <tr>
                      <th className="px-4 py-3 text-left">ID</th>
                      <th className="px-4 py-3 text-left">Username</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 bg-slate-950/40 text-slate-200">
                    {users.map((user) => (
                      <tr key={user.UserId}>
                        <td className="px-4 py-3">{user.UserId}</td>
                        <td className="px-4 py-3">{user.UserName}</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            <button
                              className={buttonClassName('ghost')}
                              type="button"
                              onClick={() => startEditUser(user)}
                            >
                              Edit
                            </button>
                            <button
                              className={buttonClassName('danger')}
                              type="button"
                              onClick={() => deleteUser(user.UserId)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!users.length ? (
                      <tr>
                        <td className="px-4 py-6 text-center text-slate-500" colSpan="3">
                          No users yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : null}

        {activeTab === 'packages' ? (
          <section className="mt-6 grid gap-6 xl:grid-cols-2">
            <form
              onSubmit={handlePackageSubmit}
              className="rounded-[1.75rem] border border-slate-800 bg-slate-950/80 p-6 shadow-xl shadow-cyan-950/20"
            >
              <h2 className="text-2xl font-bold text-white">
                {editingPackageId ? 'Update package' : 'Create package'}
              </h2>
              <div className="mt-6 space-y-4">
                <Field label="Package name">
                  <input
                    className={inputClassName()}
                    value={packageForm.Package_name}
                    onChange={(e) =>
                      setPackageForm({ ...packageForm, Package_name: e.target.value })
                    }
                    placeholder="Basic / Special / VIP"
                  />
                </Field>
                <Field label="Fee charged">
                  <input
                    type="number"
                    className={inputClassName()}
                    value={packageForm.fee_charged}
                    onChange={(e) =>
                      setPackageForm({ ...packageForm, fee_charged: e.target.value })
                    }
                    placeholder="2000"
                  />
                </Field>
              </div>
              <div className="mt-6 flex gap-3">
                <button className={buttonClassName()} type="submit">
                  {editingPackageId ? 'Save changes' : 'Create package'}
                </button>
                {editingPackageId ? (
                  <button
                    className={buttonClassName('ghost')}
                    type="button"
                    onClick={() => {
                      setEditingPackageId(null)
                      setPackageForm(emptyPackageForm)
                    }}
                  >
                    Cancel
                  </button>
                ) : null}
              </div>
            </form>

            <div className="rounded-[1.75rem] border border-slate-800 bg-slate-950/80 p-6 shadow-xl shadow-cyan-950/20">
              <h3 className="text-xl font-bold text-white">Package records</h3>
              <div className="mt-4 overflow-hidden rounded-2xl border border-slate-800">
                <table className="min-w-full divide-y divide-slate-800 text-sm">
                  <thead className="bg-slate-900/80 text-slate-300">
                    <tr>
                      <th className="px-4 py-3 text-left">ID</th>
                      <th className="px-4 py-3 text-left">Name</th>
                      <th className="px-4 py-3 text-left">Fee</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 bg-slate-950/40 text-slate-200">
                    {packages.map((item) => (
                      <tr key={item.Package_id}>
                        <td className="px-4 py-3">{item.Package_id}</td>
                        <td className="px-4 py-3">{item.Package_name}</td>
                        <td className="px-4 py-3">{money(item.fee_charged)} RWF</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            <button
                              className={buttonClassName('ghost')}
                              type="button"
                              onClick={() => startEditPackage(item)}
                            >
                              Edit
                            </button>
                            <button
                              className={buttonClassName('danger')}
                              type="button"
                              onClick={() => deletePackage(item.Package_id)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!packages.length ? (
                      <tr>
                        <td className="px-4 py-6 text-center text-slate-500" colSpan="4">
                          No packages yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : null}

        {activeTab === 'vehicles' ? (
          <section className="mt-6 grid gap-6 xl:grid-cols-2">
            <form
              onSubmit={handleVehicleSubmit}
              className="rounded-[1.75rem] border border-slate-800 bg-slate-950/80 p-6 shadow-xl shadow-cyan-950/20"
            >
              <h2 className="text-2xl font-bold text-white">
                {editingVehicleId ? 'Update vehicle' : 'Record vehicle'}
              </h2>
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                <Field label="License plate">
                  <input
                    className={inputClassName()}
                    value={vehicleForm.license_plate}
                    onChange={(e) =>
                      setVehicleForm({ ...vehicleForm, license_plate: e.target.value })
                    }
                    placeholder="RAA 123A"
                  />
                </Field>
                <Field label="Vehicle type">
                  <input
                    className={inputClassName()}
                    value={vehicleForm.vehicle_type}
                    onChange={(e) =>
                      setVehicleForm({ ...vehicleForm, vehicle_type: e.target.value })
                    }
                    placeholder="Private / Truck / Taxi"
                  />
                </Field>
                <Field label="Vehicle size">
                  <select
                    className={inputClassName()}
                    value={vehicleForm.vehicle_size}
                    onChange={(e) =>
                      setVehicleForm({ ...vehicleForm, vehicle_size: e.target.value })
                    }
                  >
                    <option value="small">Small</option>
                    <option value="medium">Medium</option>
                    <option value="big/long">Big / Long</option>
                  </select>
                </Field>
                <Field label="Package">
                  <select
                    className={inputClassName()}
                    value={vehicleForm.package_id}
                    onChange={(e) =>
                      setVehicleForm({ ...vehicleForm, package_id: e.target.value })
                    }
                  >
                    <option value="">Select package</option>
                    {packages.map((item) => (
                      <option key={item.Package_id} value={item.Package_id}>
                        {item.Package_name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Owner name">
                  <input
                    className={inputClassName()}
                    value={vehicleForm.owner_name}
                    onChange={(e) =>
                      setVehicleForm({ ...vehicleForm, owner_name: e.target.value })
                    }
                    placeholder="Owner name"
                  />
                </Field>
                <Field label="Owner phone">
                  <input
                    className={inputClassName()}
                    value={vehicleForm.owner_phone}
                    onChange={(e) =>
                      setVehicleForm({ ...vehicleForm, owner_phone: e.target.value })
                    }
                    placeholder="07xx xxx xxx"
                  />
                </Field>
              </div>
              <div className="mt-6 flex gap-3">
                <button className={buttonClassName()} type="submit">
                  {editingVehicleId ? 'Save changes' : 'Record vehicle'}
                </button>
                {editingVehicleId ? (
                  <button
                    className={buttonClassName('ghost')}
                    type="button"
                    onClick={() => {
                      setEditingVehicleId(null)
                      setVehicleForm(emptyVehicleForm)
                    }}
                  >
                    Cancel
                  </button>
                ) : null}
              </div>
            </form>

            <div className="rounded-[1.75rem] border border-slate-800 bg-slate-950/80 p-6 shadow-xl shadow-cyan-950/20">
              <h3 className="text-xl font-bold text-white">Vehicle records</h3>
              <div className="mt-4 overflow-hidden rounded-2xl border border-slate-800">
                <table className="min-w-full divide-y divide-slate-800 text-sm">
                  <thead className="bg-slate-900/80 text-slate-300">
                    <tr>
                      <th className="px-4 py-3 text-left">Plate</th>
                      <th className="px-4 py-3 text-left">Size</th>
                      <th className="px-4 py-3 text-left">Package</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 bg-slate-950/40 text-slate-200">
                    {vehicles.map((vehicle) => (
                      <tr key={vehicle.Vehicle_id}>
                        <td className="px-4 py-3">{vehicle.license_plate}</td>
                        <td className="px-4 py-3">{vehicle.vehicle_size}</td>
                        <td className="px-4 py-3">{vehicle.Package?.Package_name || '-'}</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            <button
                              className={buttonClassName('ghost')}
                              type="button"
                              onClick={() => startEditVehicle(vehicle)}
                            >
                              Edit
                            </button>
                            <button
                              className={buttonClassName('danger')}
                              type="button"
                              onClick={() => deleteVehicle(vehicle.Vehicle_id)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!vehicles.length ? (
                      <tr>
                        <td className="px-4 py-6 text-center text-slate-500" colSpan="4">
                          No vehicles yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : null}

        {activeTab === 'payments' ? (
          <section className="mt-6 grid gap-6 xl:grid-cols-2">
            <form
              onSubmit={handlePaymentSubmit}
              className="rounded-[1.75rem] border border-slate-800 bg-slate-950/80 p-6 shadow-xl shadow-cyan-950/20"
            >
              <h2 className="text-2xl font-bold text-white">
                {editingPaymentId ? 'Update payment' : 'Record payment'}
              </h2>
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                <Field label="Vehicle">
                  <select
                    className={inputClassName()}
                    value={paymentForm.vehicle_id}
                    onChange={(e) =>
                      setPaymentForm({ ...paymentForm, vehicle_id: e.target.value })
                    }
                  >
                    <option value="">Select vehicle</option>
                    {vehicles.map((vehicle) => (
                      <option key={vehicle.Vehicle_id} value={vehicle.Vehicle_id}>
                        {vehicle.license_plate} - {vehicle.vehicle_size}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Package">
                  <select
                    className={inputClassName()}
                    value={paymentForm.package_id}
                    onChange={(e) =>
                      setPaymentForm({ ...paymentForm, package_id: e.target.value })
                    }
                  >
                    <option value="">Select package</option>
                    {packages.map((item) => (
                      <option key={item.Package_id} value={item.Package_id}>
                        {item.Package_name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Payment date">
                  <input
                    type="date"
                    className={inputClassName()}
                    value={paymentForm.payment_date}
                    onChange={(e) =>
                      setPaymentForm({ ...paymentForm, payment_date: e.target.value })
                    }
                  />
                </Field>
                <div className="rounded-2xl border border-cyan-400/20 bg-cyan-400/10 p-4">
                  <p className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-200">
                    Amount preview
                  </p>
                  <p className="mt-2 text-2xl font-black text-white">
                    {previewAmount ? `${money(previewAmount)} RWF` : 'Select vehicle and package'}
                  </p>
                </div>
              </div>
              <div className="mt-6 flex gap-3">
                <button className={buttonClassName()} type="submit">
                  {editingPaymentId ? 'Save changes' : 'Record payment'}
                </button>
                {editingPaymentId ? (
                  <button
                    className={buttonClassName('ghost')}
                    type="button"
                    onClick={() => {
                      setEditingPaymentId(null)
                      setPaymentForm({ ...emptyPaymentForm, payment_date: today })
                    }}
                  >
                    Cancel
                  </button>
                ) : null}
              </div>
            </form>

            <div className="rounded-[1.75rem] border border-slate-800 bg-slate-950/80 p-6 shadow-xl shadow-cyan-950/20">
              <h3 className="text-xl font-bold text-white">Payment records</h3>
              <div className="mt-4 overflow-hidden rounded-2xl border border-slate-800">
                <table className="min-w-full divide-y divide-slate-800 text-sm">
                  <thead className="bg-slate-900/80 text-slate-300">
                    <tr>
                      <th className="px-4 py-3 text-left">Plate</th>
                      <th className="px-4 py-3 text-left">Amount</th>
                      <th className="px-4 py-3 text-left">Date</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 bg-slate-950/40 text-slate-200">
                    {payments.map((payment) => (
                      <tr key={payment.payment_id}>
                        <td className="px-4 py-3">{payment.license_plate}</td>
                        <td className="px-4 py-3">{money(payment.amount)} RWF</td>
                        <td className="px-4 py-3">
                          {String(payment.payment_date).slice(0, 10)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            <button
                              className={buttonClassName('ghost')}
                              type="button"
                              onClick={() => startEditPayment(payment)}
                            >
                              Edit
                            </button>
                            <button
                              className={buttonClassName('danger')}
                              type="button"
                              onClick={() => deletePayment(payment.payment_id)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!payments.length ? (
                      <tr>
                        <td className="px-4 py-6 text-center text-slate-500" colSpan="4">
                          No payments yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : null}

        {activeTab === 'reports' ? (
          <section className="mt-6 grid gap-6 xl:grid-cols-2">
            <div className="rounded-[1.75rem] border border-slate-800 bg-slate-950/80 p-6 shadow-xl shadow-cyan-950/20">
              <div className="flex flex-wrap items-end gap-4">
                <Field label="Daily report date">
                  <input
                    type="date"
                    className={inputClassName()}
                    value={dailyDate}
                    onChange={(e) => setDailyDate(e.target.value)}
                  />
                </Field>
                <button className={buttonClassName()} type="button" onClick={loadDailyReport}>
                  Load daily report
                </button>
              </div>

              <div className="mt-6 rounded-2xl border border-slate-800">
                <div className="border-b border-slate-800 px-4 py-3">
                  <p className="text-sm text-slate-400">Daily total</p>
                  <p className="text-2xl font-black text-white">
                    {dailyReport ? `${money(dailyReport.totalAmount)} RWF` : 'No report loaded'}
                  </p>
                </div>
                <div className="overflow-hidden">
                  <table className="min-w-full divide-y divide-slate-800 text-sm">
                    <thead className="bg-slate-900/80 text-slate-300">
                      <tr>
                        <th className="px-4 py-3 text-left">Plate</th>
                        <th className="px-4 py-3 text-left">Package</th>
                        <th className="px-4 py-3 text-left">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800 bg-slate-950/40 text-slate-200">
                      {dailyReport?.payments?.map((payment) => (
                        <tr key={payment.payment_id}>
                          <td className="px-4 py-3">{payment.license_plate}</td>
                          <td className="px-4 py-3">
                            {payment.Package?.Package_name || payment.package?.Package_name || '-'}
                          </td>
                          <td className="px-4 py-3">{money(payment.amount)} RWF</td>
                        </tr>
                      ))}
                      {!dailyReport?.payments?.length ? (
                        <tr>
                          <td className="px-4 py-6 text-center text-slate-500" colSpan="3">
                            Select a date to load daily payments.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="rounded-[1.75rem] border border-slate-800 bg-slate-950/80 p-6 shadow-xl shadow-cyan-950/20">
              <div className="flex flex-wrap items-end gap-4">
                <Field label="Weekly reference date">
                  <input
                    type="date"
                    className={inputClassName()}
                    value={weeklyDate}
                    onChange={(e) => setWeeklyDate(e.target.value)}
                  />
                </Field>
                <button className={buttonClassName()} type="button" onClick={loadWeeklyReport}>
                  Load weekly report
                </button>
              </div>

              <div className="mt-6 rounded-2xl border border-slate-800">
                <div className="border-b border-slate-800 px-4 py-3">
                  <p className="text-sm text-slate-400">Weekly total</p>
                  <p className="text-2xl font-black text-white">
                    {weeklyReport ? `${money(weeklyReport.totalAmount)} RWF` : 'No report loaded'}
                  </p>
                  {weeklyReport ? (
                    <p className="mt-1 text-xs uppercase tracking-[0.25em] text-cyan-300">
                      {weeklyReport.range.start} to {weeklyReport.range.end}
                    </p>
                  ) : null}
                </div>

                <div className="overflow-hidden">
                  <table className="min-w-full divide-y divide-slate-800 text-sm">
                    <thead className="bg-slate-900/80 text-slate-300">
                      <tr>
                        <th className="px-4 py-3 text-left">Date</th>
                        <th className="px-4 py-3 text-left">Count</th>
                        <th className="px-4 py-3 text-left">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800 bg-slate-950/40 text-slate-200">
                      {weeklyReport?.dailyTotals?.map((day) => (
                        <tr key={day.date}>
                          <td className="px-4 py-3">{day.date}</td>
                          <td className="px-4 py-3">{day.count}</td>
                          <td className="px-4 py-3">{money(day.totalAmount)} RWF</td>
                        </tr>
                      ))}
                      {!weeklyReport?.dailyTotals?.length ? (
                        <tr>
                          <td className="px-4 py-6 text-center text-slate-500" colSpan="3">
                            Select a date to load weekly payments.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  )
}

export default Rect
