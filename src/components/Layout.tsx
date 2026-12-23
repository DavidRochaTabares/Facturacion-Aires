import { useEffect, useState } from 'react'
import { NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom'
import { Bell, BellOff, Building, Building2, BedDouble, Bus, HandCoins, LayoutDashboard, ListChecks, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Plane, Sparkles, Sun, BarChart3, Landmark, Utensils, Calculator as CalcIcon, CreditCard, RefreshCw, MessageSquare } from 'lucide-react'
import { refreshAll, useAppUpdate, useAsync, useAuth, useTheme } from '../hooks'
import { dataService } from '../services'
import { enablePush, pushState, syncPush, type PushState } from '../lib/push'
import { companyPortal } from '../services/companyPortal'
import { requestsService } from '../services/requests'
import { CalculatorPanel } from './CalculatorPanel'
import { AgencyLogo, Loading, MobileLogo, PoweredBy, ThemeSwitch } from './ui'

const groups = [
  { title: 'General', items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }, { to: '/registros', label: 'Registros', icon: ListChecks }, { to: '/solicitudes', label: 'Solicitudes de clientes', icon: MessageSquare }] },
  { title: 'Operaciones', items: [{ to: '/vuelos', label: 'Vuelos', icon: Plane }, { to: '/hoteles', label: 'Hoteles', icon: BedDouble }, { to: '/prestamos', label: 'Préstamos', icon: HandCoins }, { to: '/alimentacion', label: 'Alimentación', icon: Utensils }, { to: '/transporte', label: 'Transporte', icon: Bus }, { to: '/otros', label: 'Servicios adicionales', icon: Sparkles }, { to: '/arrendamientos', label: 'Arrendamientos', icon: Building }] },
  { title: 'Administrar', items: [{ to: '/empresas', label: 'Empresas', icon: Building2 }, { to: '/proveedores-tarjetas', label: 'Proveedores y tarjetas', icon: CreditCard }, { to: '/reportes', label: 'Reportes', icon: BarChart3 }, { to: '/movimientos-bancarios', label: 'Banco', icon: Landmark }] },
]

export function ProtectedLayout() {
  const { session, loading, signOut } = useAuth()
  const { theme, toggle } = useTheme()
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('aires.sidebar.collapsed') === 'true')
  useEffect(() => { localStorage.setItem('aires.sidebar.collapsed', String(collapsed)) }, [collapsed])
  const [calcOpen, setCalcOpen] = useState(false)
  // Number of conversations with unread client messages (cheap head-count query; checked every minute while the tab is visible)
  const unread = useAsync(() => requestsService.unreadTotal().catch(() => 0), [])
  // Sidebar badges: incomplete flights/loans and invoice alerts already due.
  const counts = useAsync(async () => {
    const today = new Date().toISOString().slice(0, 10)
    const [f, l, a] = await Promise.all([
      dataService.getOperations({ type: 'flight', incomplete: true }).catch(() => []),
      dataService.getOperations({ type: 'loan', incomplete: true }).catch(() => []),
      dataService.getInvoiceAlerts().catch(() => []),
    ])
    return { flight: f.length, loan: l.length, alerts: a.filter(x => x.due_date <= today).length }
  }, [])
  useEffect(() => {
    // the unread count (a cheap head query) also refreshes while the window is in the background so the app icon badge stays current
    const t = setInterval(() => { unread.reload(); if (document.visibilityState === 'visible') counts.reload() }, 60_000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Installed PWA: show the number of conversations with unread client messages on the app icon (Badging API; ignored where unsupported).
  const unreadCount = unread.data ?? 0
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
    if (!nav.setAppBadge) return
    ;(unreadCount > 0 ? nav.setAppBadge(unreadCount) : nav.clearAppBadge?.())?.catch(() => undefined)
  }, [unreadCount])
  useEffect(() => () => { (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.().catch(() => undefined) }, [])
  const badge = (to: string) =>
    to === '/solicitudes' ? (unread.data ?? 0)
    : to === '/vuelos' ? (counts.data?.flight ?? 0)
    : to === '/prestamos' ? (counts.data?.loan ?? 0)
    : to === '/movimientos-bancarios' ? (counts.data?.alerts ?? 0) : 0
  const [refreshing, setRefreshing] = useState(false)
  const [refreshMsg, setRefreshMsg] = useState('')
  const update = useAppUpdate()
  const refresh = async () => {
    if (refreshing) return
    setRefreshing(true); setRefreshMsg('')
    try {
      const [ok] = await Promise.all([refreshAll(), update.check(), new Promise(r => setTimeout(r, 600))])
      setRefreshMsg(ok ? 'Datos actualizados' : 'No se pudieron actualizar todos los datos. Revisa tu conexión.')
    } finally { setRefreshing(false); setTimeout(() => setRefreshMsg(''), 3500) }
  }
  const nav = useNavigate()
  const [push, setPush] = useState<PushState>(() => pushState())
  const [pushMsg, setPushMsg] = useState('')
  useEffect(() => { if (session) syncPush().catch(() => undefined) }, [!!session])
  const togglePush = async () => {
    setPushMsg('')
    try {
      const r = await enablePush()
      setPush(r)
      if (r === 'denied') setPushMsg('Las notificaciones están bloqueadas. Permítelas en la configuración del navegador o del sistema.')
      else if (r === 'granted') setPushMsg('Notificaciones activadas en este dispositivo.')
    } catch (e) { setPushMsg(e instanceof Error ? e.message : 'No se pudieron activar las notificaciones.') }
    finally { setTimeout(() => setPushMsg(''), 8000) }
  }
  // Enterprise administrators share the Supabase login but never use the agency app: send them to their own portal (RLS blocks the data anyway).
  const enterprise = useAsync(() => (session ? companyPortal.isCompanyAdmin() : Promise.resolve(false)), [!!session])
  if (enterprise.data === true) return <Navigate to="/empresa" replace />
  if (loading) return <div className="min-h-screen grid place-items-center"><Loading /></div>
  if (!session) return <Navigate to="/login" replace />

  const link = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${isActive ? 'bg-brand/10 text-brand font-medium' : 'text-muted hover:bg-surface2 hover:text-fg'}`

  const refreshBtn = (
    <button onClick={refresh} disabled={refreshing} aria-label="Actualizar datos" title="Actualizar datos" className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-surface2 hover:text-fg disabled:opacity-70"><RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} /></button>
  )

  return (
    <div className="min-h-screen lg:flex">
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`agency-sidebar fixed inset-y-0 left-0 z-40 w-64 shrink-0 bg-surface border-r border-line flex flex-col transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'} ${collapsed ? 'agency-sidebar-collapsed' : ''}`}>
        <div className="sidebar-header relative flex shrink-0 items-center gap-3 px-5 h-16 border-b border-line">
          <AgencyLogo />
          <span className="sidebar-header-refresh ml-auto hidden lg:block">{refreshBtn}</span>
          <button type="button" onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? 'Desplegar menú lateral' : 'Plegar menú lateral'} title={collapsed ? 'Desplegar menú lateral' : 'Plegar menú lateral'} aria-expanded={!collapsed} aria-controls="agency-navigation" className="sidebar-toggle hidden h-9 w-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface2 hover:text-fg focus-visible:ring-2 focus-visible:ring-brand lg:grid">
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>
        <nav id="agency-navigation" aria-label="Menú principal" className="sidebar-nav min-h-0 flex-1 overflow-y-auto p-3 space-y-5" onClick={() => setOpen(false)}>
          {groups.map(g => (
            <div key={g.title}>
              <p className="sidebar-group-title px-3 mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">{g.title}</p>
              {g.items.map(i => <NavLink key={i.to} to={i.to} title={i.label} className={({ isActive }) => `sidebar-item relative ${link({ isActive })}`}><i.icon size={18} className="shrink-0" /><span className="sidebar-label">{i.label}</span>{badge(i.to) > 0 && <span aria-label={`${badge(i.to)} pendientes`} className={`sidebar-badge ml-auto rounded-full px-1.5 text-[11px] font-semibold ${i.to === '/solicitudes' ? 'bg-brand text-white dark:text-slate-900' : 'bg-amber-500 text-white dark:text-slate-900'}`}>{badge(i.to)}</span>}</NavLink>)}
            </div>
          ))}
          <div>
            <p className="sidebar-group-title px-3 mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">Herramientas</p>
            <button type="button" title="Calculadora" aria-pressed={calcOpen} onClick={() => setCalcOpen(o => !o)} className={`sidebar-item flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${calcOpen ? 'bg-brand/10 text-brand font-medium' : 'text-muted hover:bg-surface2 hover:text-fg'}`}><CalcIcon size={18} className="shrink-0" /><span className="sidebar-label">Calculadora</span></button>
          </div>
        </nav>
        <div className="sidebar-footer shrink-0 space-y-1 border-t border-line bg-surface2/60 p-3">
          <p className="sidebar-group-title px-3 pb-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted">Sistema</p>
          <div className="sidebar-compact-refresh hidden">{refreshBtn}</div>
          <div className="sidebar-theme-expanded flex items-center justify-between rounded-lg px-3 py-1 text-sm text-muted">
            <span className="flex items-center gap-3">{theme === 'dark' ? <Moon size={18} /> : <Sun size={18} />}{theme === 'dark' ? 'Modo oscuro' : 'Modo claro'}</span>
            <ThemeSwitch dark={theme === 'dark'} onToggle={toggle} />
          </div>
          <button type="button" onClick={toggle} aria-label={theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'} title={theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'} className="sidebar-theme-compact hidden h-9 w-full place-items-center rounded-lg text-muted hover:bg-surface2 hover:text-fg">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {push !== 'unsupported' && (
            <>
              <button type="button" onClick={push === 'needs-install' ? () => setPushMsg('En iPhone: abre el menú Compartir y elige «Añadir a pantalla de inicio»; luego abre la app instalada y activa las notificaciones.') : togglePush} disabled={push === 'denied' || push === 'granted'}
                title={push === 'granted' ? 'Notificaciones activas' : push === 'denied' ? 'Notificaciones bloqueadas' : 'Activar notificaciones'} className="sidebar-item flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted transition hover:bg-surface2 hover:text-fg disabled:opacity-60">
                {push === 'granted' ? <Bell size={18} className="text-brand" /> : <BellOff size={18} />}
                <span className="sidebar-label">{push === 'granted' ? 'Notificaciones activas' : push === 'denied' ? 'Notificaciones bloqueadas' : 'Activar notificaciones'}</span>
              </button>
              {pushMsg && <p role="status" className="sidebar-push-message px-3 pb-1 text-xs text-muted">{pushMsg}</p>}
            </>
          )}
          <button title="Cerrar sesión" className="sidebar-item flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-500/10 dark:text-red-400" onClick={async () => { await signOut(); nav('/login') }}><LogOut size={18} className="shrink-0" /><span className="sidebar-label">Cerrar sesión</span></button>
          <div className="sidebar-brand mt-3 border-t border-line px-3 pt-3"><PoweredBy /></div>
        </div>
      </aside>
      <div className="flex-1 min-w-0">
        <header className="lg:hidden sticky top-0 z-20 grid grid-cols-[2.25rem_1fr_2.25rem] items-center gap-3 h-14 px-4 bg-surface border-b border-line">
          <button onClick={() => setOpen(true)} aria-label="Menú" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-surface2"><Menu size={20} /></button>
          <span className="flex justify-center"><MobileLogo className="h-9" /></span>
          {refreshBtn}
        </header>
        <div aria-live="polite" className="sr-only">{refreshMsg}</div>
        {refreshMsg && <p role="status" className="mx-4 mt-3 rounded-lg border border-line bg-surface2 px-3 py-2 text-sm lg:mx-8 lg:mt-6">{refreshMsg}</p>}
        {update.ready && (
          <div role="status" className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand/40 bg-brand/10 px-3 py-2 text-sm lg:mx-8 lg:mt-6">
            <span>Hay una nueva versión de la aplicación.</span>
            <button className="btn-primary !py-1" onClick={update.apply}>Actualizar ahora</button>
          </div>
        )}
        <main className="p-4 sm:p-6 lg:p-8 w-full"><Outlet /></main>
      </div>
      <CalculatorPanel open={calcOpen} onClose={() => setCalcOpen(false)} />
    </div>
  )
}
