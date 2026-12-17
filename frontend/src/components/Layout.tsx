import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3, Bell, BookOpenCheck, Building2, ChevronDown, ChevronLeft, ChevronsLeft, ChevronsRight, ClipboardList,
  FileSpreadsheet, FileText, FolderTree, LayoutDashboard, LogOut, Menu, Moon, PlusCircle, Radio, Search, Settings,
  ShieldCheck, Sun, Users, X, Sparkles, ScrollText, UserCheck,
} from 'lucide-react';
import { useAuth } from '../state/AuthContext';
import { session } from '../services/api';
import { analyticsApi, companiesApi, sessionsApi } from '../services/endpoints';
import type { CompanyMembership } from '../types';
import { BrandLogo, BrandMark } from './BrandLogo';

interface NavItem { to: string; label: string; icon: React.ReactNode; show: boolean; end?: boolean }
interface NavGroup { key: string; label: string; items: NavItem[] }
interface Notice { id: string; title: string; text: string; meta: string; tone: 'amber' | 'teal' | 'red' }

const ROUTE_LABELS: { prefix: string; title: string }[] = [
  { prefix: '/my-stats', title: 'إحصائيات النموذج' },
  { prefix: '/dashboard', title: 'لوحة التحكم' },
  { prefix: '/companies', title: 'الشركات' },
  { prefix: '/users', title: 'المستخدمون والصلاحيات' },
  { prefix: '/forms/new', title: 'نموذج جديد' },
  { prefix: '/forms/', title: 'منشئ النموذج' },
  { prefix: '/forms', title: 'المكتبة' },
  { prefix: '/questions', title: 'بنك الأسئلة' },
  { prefix: '/categories', title: 'التصنيفات والإدارات' },
  { prefix: '/ai-import', title: 'الاستيراد الذكي' },
  { prefix: '/live', title: 'الجلسات المباشرة' },
  { prefix: '/responses', title: 'الردود' },
  { prefix: '/sessions/', title: 'تفاصيل الجلسة' },
  { prefix: '/analytics', title: 'التحليلات' },
  { prefix: '/reports', title: 'التقارير' },
  { prefix: '/audit', title: 'سجل التدقيق' },
  { prefix: '/settings', title: 'الإعدادات' },
];

function crumbFor(path: string) {
  const p = path.startsWith('/sessions/') ? '/sessions/' : path;
  return [...ROUTE_LABELS].sort((a, b) => b.prefix.length - a.prefix.length).find(t => p === t.prefix || p.startsWith(t.prefix + '/') || p === t.prefix.replace(/\/$/, ''))?.title || 'UniAsk';
}

function groupOfPath(path: string) {
  if (path.startsWith('/live') || path.startsWith('/responses') || path.startsWith('/sessions') || path.startsWith('/analytics') || path.startsWith('/reports')) return 'data';
  if (path.startsWith('/companies') || path.startsWith('/users') || path.startsWith('/audit') || path.startsWith('/settings')) return 'platform';
  return 'work';
}

export default function Layout() {
  const { user, logout, theme, toggleTheme, switchCompany, isSuperAdmin, hasPerm, hasAnyPerm, loading } = useAuth();
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('uniask-sidebar') === '1'; } catch { return false; }
  });
  const [drawer, setDrawer] = useState(false);
  const [openGroup, setOpenGroup] = useState<string>(() => groupOfPath(window.location.pathname));
  const [menu, setMenu] = useState<'none' | 'company' | 'user'>('none');
  const [notifOpen, setNotifOpen] = useState(false);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [allCompanies, setAllCompanies] = useState<CompanyMembership[]>([]);
  const [q, setQ] = useState('');
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const popRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const notifLoaded = useRef(false);

  useEffect(() => {
    try { localStorage.setItem('uniask-sidebar', collapsed ? '1' : '0'); } catch { /* ignore */ }
  }, [collapsed]);

  // Lock the document while the app shell owns the scroll area.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.scrollTo(0, 0);
    return () => { document.body.style.overflow = prev; };
  }, []);

  useEffect(() => {
    if (!isSuperAdmin) return;
    const reload = () => companiesApi.list().then(list => {
      setAllCompanies(list.map(c => ({
        companyId: c.id, companyName: c.name, companyCode: c.code, logoUrl: c.logoUrl,
        roleKey: 'SuperAdmin', roleName: 'مدير المنصة', status: c.status,
      })));
    }).catch(() => {});
    reload();
    window.addEventListener('uniask:companies-changed', reload);
    return () => window.removeEventListener('uniask:companies-changed', reload);
  }, [isSuperAdmin]);

  const companyOptions = useMemo(() => {
    if (isSuperAdmin) {
      const map = new Map<string, CompanyMembership>();
      allCompanies.forEach(c => map.set(c.companyId, c));
      (user?.companies || []).forEach(c => { if (!map.has(c.companyId)) map.set(c.companyId, c); });
      return Array.from(map.values()).filter(c => c.status !== 'Archived');
    }
    return (user?.companies || []).filter(c => c.status !== 'Archived');
  }, [isSuperAdmin, allCompanies, user]);

  useEffect(() => {
    if (isSuperAdmin && companyOptions.length > 0 && !session.company) {
      switchCompany(companyOptions[0].companyId).catch(() => {});
    }
  }, [isSuperAdmin, companyOptions, switchCompany]);

  useEffect(() => {
    setDrawer(false);
    setMenu('none');
    setNotifOpen(false);
    setTip(null);
    setOpenGroup(groupOfPath(location.pathname));
    contentRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);


  useEffect(() => {
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current && !popRef.current.contains(t)) setMenu('none');
      if (notifRef.current && !notifRef.current.contains(t)) setNotifOpen(false);
      setTip(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const loadNotices = async () => {
    if (notifLoaded.current) return;
    notifLoaded.current = true;
    setNotifLoading(true);
    const list: Notice[] = [];
    try {
      if (hasPerm('analytics.view')) {
        const emerging = await analyticsApi.emerging().catch(() => []);
        emerging.slice(0, 3).forEach((e, i) => {
          list.push({
            id: `em-${i}`, tone: 'amber',
            title: `ارتفاع الردود السلبية · ${e.categoryName}`,
            text: `${e.recentNegative} ردًا سلبيًا حديثًا مقابل ${e.previousNegative} سابقًا (+${Math.round(e.growthPercent)}%)`,
            meta: 'تحليل حديث',
          });
        });
      }
      if (hasPerm('sessions.live')) {
        const live = await sessionsApi.live().catch(() => null);
        if (live) {
          if (live.activeSessions > 0) {
            list.unshift({
              id: 'live-active', tone: 'teal',
              title: `${live.activeSessions} جلسة نشطة الآن`,
              text: 'يوجد مشاركون يكملون نماذجهم حاليًا. يمكنك متابعتهم من شاشة الجلسات المباشرة.',
              meta: 'الآن',
            });
          }
          live.recent.slice(0, 3).forEach((a, i) => {
            list.push({
              id: `act-${i}`, tone: 'teal',
              title: `${a.eventType} · ${a.formTitle}`,
              text: `${a.participantLabel}${a.questionTitle ? ` — ${a.questionTitle}` : ''}`,
              meta: new Date(a.at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
            });
          });
        }
      }
    } catch { /* notifications are optional */ }
    setNotices(list.slice(0, 7));
    setNotifLoading(false);
  };

  useEffect(() => {
    if (!loading && user) void loadNotices();
  }, [loading, user]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return null;
  if (!user) return null;

  const activeCompany = companyOptions.find(c => c.companyId === session.company) || null;
  const crumb = crumbFor(location.pathname);
  const pageTitle = crumb;
  const restricted = !!user.restrictedFormId;

  const groups: NavGroup[] = restricted ? [
    {
      key: 'work', label: 'مساحة العمل',
      items: [{ to: '/my-stats', label: 'إحصائيات النموذج', icon: <BarChart3 />, show: true }],
    },
  ] : [
    {
      key: 'work', label: 'مساحة العمل',
      items: [
        { to: '/dashboard', label: 'لوحة التحكم', icon: <LayoutDashboard />, show: true, end: true },
        { to: '/forms', label: 'مكتبة النماذج', icon: <FileText />, show: hasAnyPerm('forms.view') },
        { to: '/forms/new', label: 'نموذج جديد', icon: <PlusCircle />, show: hasPerm('forms.edit') },
        { to: '/questions', label: 'بنك الأسئلة', icon: <BookOpenCheck />, show: hasAnyPerm('forms.view', 'questions.manage') },
        { to: '/categories', label: 'التصنيفات', icon: <FolderTree />, show: hasAnyPerm('categories.manage', 'departments.manage', 'forms.view') },
        { to: '/ai-import', label: 'الاستيراد الذكي', icon: <Sparkles />, show: hasPerm('aiimport.run') },
      ].filter(n => n.show),
    },
    {
      key: 'data', label: 'البيانات والتحليلات',
      items: [
        { to: '/live', label: 'الجلسات المباشرة', icon: <Radio />, show: hasPerm('sessions.live') },
        { to: '/responses', label: 'الردود والمشاركون', icon: <ClipboardList />, show: hasAnyPerm('responses.view', 'participants.view') },
        { to: '/analytics', label: 'التحليلات', icon: <BarChart3 />, show: hasPerm('analytics.view') },
        { to: '/reports', label: 'التقارير والتصدير', icon: <FileSpreadsheet />, show: hasPerm('reports.export') },
      ].filter(n => n.show),
    },
    {
      key: 'platform', label: 'إدارة المنصة',
      items: [
        ...(isSuperAdmin ? [
          { to: '/companies', label: 'الشركات', icon: <Building2 />, show: true } as NavItem,
          { to: '/users', label: 'المستخدمون والصلاحيات', icon: <Users />, show: true } as NavItem,
        ] : []),
        { to: '/audit', label: 'سجل التدقيق', icon: <ScrollText />, show: hasPerm('audit.view') },
        { to: '/settings', label: 'الإعدادات', icon: <Settings />, show: hasPerm('settings.manage') },
      ].filter(n => n.show),
    },
  ].filter(g => g.items.length > 0);

  const canCreate = !restricted && hasPerm('forms.edit');
  const mobileBottom: NavItem[] = (restricted ? [] : [
    { to: '/dashboard', label: 'الرئيسية', icon: <LayoutDashboard />, show: true, end: true },
    { to: '/forms', label: 'المكتبة', icon: <FileText />, show: hasAnyPerm('forms.view') },
    { to: '/responses', label: 'الردود', icon: <ClipboardList />, show: hasAnyPerm('responses.view', 'participants.view') },
    { to: '/analytics', label: 'التحليلات', icon: <BarChart3 />, show: hasPerm('analytics.view') },
  ]).filter(n => n.show).slice(0, 4);

  const showTip = (text: string, e: React.MouseEvent<HTMLElement>) => {
    if (!collapsed) return;
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ text, x: r.left, y: r.top + r.height / 2 });
  };

  const linkClass = ({ isActive }: { isActive: boolean }) => `side-link ${isActive ? 'active' : ''}`;

  return (
    <>
      <div className="backdrop" aria-hidden="true" />
      <div className={`app-shell app-shell-v2 ${collapsed ? 'is-collapsed' : ''}`}>
        <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="التنقل الرئيسي">
          <div className="side-head">
            <NavLink to="/dashboard" className="side-brand" onMouseEnter={e => showTip('UniAsk', e)} onMouseLeave={() => setTip(null)} aria-label="UniAsk — لوحة التحكم">
              {collapsed
                ? <span className="side-logo-tile"><BrandMark /></span>
                : <span className="side-logo-plate"><BrandLogo /></span>}
            </NavLink>
            <button className="side-collapse" onClick={() => setCollapsed(c => !c)} title={collapsed ? 'توسيع القائمة' : 'طي القائمة'} aria-label={collapsed ? 'توسيع القائمة' : 'طي القائمة'}>
              {collapsed ? <ChevronsLeft size={17} /> : <ChevronsRight size={17} />}
            </button>
          </div>

          <nav className="side-nav">
            {groups.map(g => (
              <div className="side-group" key={g.key}>
                <div className="side-section"><span>{g.label}</span><i /></div>
                {g.items.map(n => (
                  <NavLink key={n.to} to={n.to} end={n.end} className={linkClass} data-label={n.label}
                    onMouseEnter={e => showTip(n.label, e)} onMouseLeave={() => setTip(null)} onFocus={e => showTip(n.label, e as any)} onBlur={() => setTip(null)}>
                    <span className="side-ico">{n.icon}</span>
                    <span className="side-label">{n.label}</span>
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>

          <div className="side-foot">
            <div className="side-trust">
              <span className="side-ico"><ShieldCheck /></span>
              <span className="side-brand-text"><strong>مساحة عمل آمنة</strong><small>عزل كامل لبيانات كل شركة</small></span>
            </div>
            <div className="side-version"><span className="live-dot" /> UniAsk Enterprise · v1.0</div>
          </div>
        </aside>

        <div className="main-pane">
          <header className="tophead">
            <div className="tophead-start">
              <button className="icon-btn mobile-only" onClick={() => setDrawer(true)} aria-label="فتح القائمة"><Menu size={20} /></button>
              <NavLink to="/dashboard" className="mobile-brand" aria-label="UniAsk"><BrandLogo /></NavLink>
              <div className="top-context">
                <div className="top-crumb">
                  <span>UniAsk</span><ChevronLeft size={12} /><b>{pageTitle}</b>
                </div>
              </div>
            </div>

            <div className="tophead-actions" ref={popRef}>
              <div className="workspace-slot pos-rel">
                {activeCompany ? (
                  <button className="workspace-btn" onClick={() => setMenu(menu === 'company' ? 'none' : 'company')} title="تبديل مساحة العمل">
                    <span className="workspace-avatar">{activeCompany.logoUrl ? <img src={activeCompany.logoUrl} alt="" /> : activeCompany.companyName.slice(0, 1)}</span>
                    <span className="workspace-copy"><small>مساحة العمل</small><b className="clip">{activeCompany.companyName}</b></span>
                    {isSuperAdmin && <ChevronDown size={14} />}
                  </button>
                ) : isSuperAdmin ? (
                  <button className="workspace-btn" onClick={() => setMenu(menu === 'company' ? 'none' : 'company')}>
                    <span className="workspace-avatar"><Building2 size={14} /></span>
                    <span className="workspace-copy"><small>مساحة العمل</small><b>اختر شركة</b></span>
                    <ChevronDown size={14} />
                  </button>
                ) : null}
                {menu === 'company' && (
                  <div className="menu workspace-menu">
                    <div className="menu-label">مساحات العمل {isSuperAdmin ? '— كل الشركات' : ''}</div>
                    {companyOptions.length === 0 && <div className="menu-item muted">لا توجد شركات متاحة</div>}
                    {companyOptions.map(c => (
                      <button key={c.companyId} className={`menu-item ${session.company === c.companyId ? 'is-current' : ''}`}
                        onClick={async () => { setMenu('none'); if (session.company !== c.companyId) { await switchCompany(c.companyId); navigate('/dashboard'); } }}>
                        <span className="workspace-avatar sm">{c.logoUrl ? <img src={c.logoUrl} alt="" /> : c.companyName.slice(0, 1)}</span>
                        <span className="grow clip">{c.companyName}</span>
                        {session.company === c.companyId && <span className="dot green" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!restricted && (
                <form className="topbar-search-v2" onSubmit={e => { e.preventDefault(); if (q.trim()) navigate(`/forms?q=${encodeURIComponent(q.trim())}`); }}>
                  <Search size={15} />
                  <input value={q} onChange={e => setQ(e.target.value)} placeholder="ابحث في مكتبة النماذج…" aria-label="بحث" />
                  <kbd>⌘K</kbd>
                </form>
              )}

              {canCreate && (
                <button className="btn btn-primary btn-sm quick-create" onClick={() => navigate('/forms/new')}><PlusCircle size={15} /><span>إنشاء نموذج</span></button>
              )}

              <div className="notif-wrap pos-rel" ref={notifRef}>
                <button className={`icon-btn ${notifOpen ? 'is-active' : ''}`} onClick={() => setNotifOpen(o => !o)} aria-label="الإشعارات" title="الإشعارات">
                  <Bell size={18} />
                  {notices.length > 0 && <span className="notif-dot">{notices.length > 9 ? '9+' : notices.length}</span>}
                </button>
                {notifOpen && (
                  <div className="notif-panel">
                    <div className="notif-head">
                      <div><b>الإشعارات</b><span>{notices.length > 0 ? `${notices.length} تحديث حديث` : 'مركز التحديثات'}</span></div>
                      <button className="icon-btn" onClick={() => setNotifOpen(false)} aria-label="إغلاق"><X size={15} /></button>
                    </div>
                    <div className="notif-list">
                      {notifLoading && <div className="notif-empty"><span className="spinner" style={{ width: 18, height: 18 }} />جارٍ تحميل التحديثات…</div>}
                      {!notifLoading && notices.length === 0 && (
                        <div className="notif-empty"><Bell size={18} /><b>لا توجد إشعارات جديدة</b><span>ستظهر هنا النشاطات المباشرة والتنبيهات التحليلية.</span></div>
                      )}
                      {!notifLoading && notices.map(n => (
                        <button key={n.id} className="notif-item" onClick={() => { setNotifOpen(false); navigate(n.tone === 'amber' ? '/analytics' : '/live'); }}>
                          <span className={`notif-ico ${n.tone}`}><span className="dot" /></span>
                          <span className="notif-copy"><b>{n.title}</b><small>{n.text}</small></span>
                          <span className="notif-meta">{n.meta}</span>
                        </button>
                      ))}
                    </div>
                    <div className="notif-foot">
                      <button className="link-btn text-sm" onClick={() => { setNotifOpen(false); navigate('/live'); }}>فتح الجلسات المباشرة</button>
                      <button className="link-btn text-sm" onClick={() => { setNotifOpen(false); navigate('/analytics'); }}>عرض التحليلات</button>
                    </div>
                  </div>
                )}
              </div>

              <button className="icon-btn theme-btn" onClick={toggleTheme} aria-label="تبديل الوضع" title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}>
                {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </button>

              <span className="tophead-divider" />

              <div className="pos-rel">
                <button className="user-btn v2" onClick={() => setMenu(menu === 'user' ? 'none' : 'user')} aria-label="حساب المستخدم">
                  <span className="user-avatar">{user.fullName.slice(0, 1)}</span>
                  <span className="user-meta"><b>{user.fullName}</b><span>{isSuperAdmin ? 'مدير المنصة' : (user.activeRoleKey || activeCompany?.roleName || '')}</span></span>
                  <ChevronDown size={14} className="user-chev" />
                </button>
                {menu === 'user' && (
                  <div className="menu user-menu-v2">
                    <div className="user-menu-head">
                      <span className="user-avatar">{user.fullName.slice(0, 1)}</span>
                      <div><b>{user.fullName}</b><small dir="ltr">{user.email}</small></div>
                    </div>
                    <div className="menu-sep" />
                    {isSuperAdmin && (
                      <>
                        <button className="menu-item" onClick={() => { setMenu('none'); navigate('/users'); }}><UserCheck size={16} />إدارة المستخدمين</button>
                        <button className="menu-item" onClick={() => { setMenu('none'); navigate('/companies'); }}><Building2 size={16} />إدارة الشركات</button>
                        <div className="menu-sep" />
                      </>
                    )}
                    <button className="menu-item" onClick={() => { setMenu('none'); navigate('/settings'); }}><Settings size={16} />الإعدادات</button>
                    <div className="menu-sep" />
                    <button className="menu-item danger" onClick={async () => { await logout(); navigate('/login'); }}><LogOut size={16} />تسجيل الخروج</button>
                  </div>
                )}
              </div>
            </div>
          </header>

          <div className="content-scroll" ref={contentRef}>
            <main className="content-area">
              <Outlet />
            </main>
          </div>
        </div>
      </div>

      {mobileBottom.length > 0 && (
        <nav className="bottom-nav" aria-label="تنقل سريع">
          {mobileBottom.map(n => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `bn-item ${isActive ? 'active' : ''}`}>
              {n.icon}<span>{n.label}</span>
            </NavLink>
          ))}
          <button className={`bn-item ${drawer ? 'active' : ''}`} onClick={() => setDrawer(true)}>
            <Menu size={19} /><span>المزيد</span>
          </button>
        </nav>
      )}

      {drawer && (
        <div className="drawer-overlay" onClick={() => setDrawer(false)}>
          <aside className="drawer" onClick={e => e.stopPropagation()} aria-label="قائمة التنقل">
            <div className="drawer-head">
              <span className="side-brand"><span className="side-logo-plate"><BrandLogo /></span></span>
              <button className="icon-btn" onClick={() => setDrawer(false)} aria-label="إغلاق القائمة"><X size={19} /></button>
            </div>

            {activeCompany && (
              <div className="drawer-workspace">
                <span className="workspace-avatar">{activeCompany.logoUrl ? <img src={activeCompany.logoUrl} alt="" /> : activeCompany.companyName.slice(0, 1)}</span>
                <div className="grow"><small>مساحة العمل الحالية</small><b className="clip">{activeCompany.companyName}</b></div>
                {isSuperAdmin && <button className="link-btn text-xs" onClick={() => { setDrawer(false); navigate('/companies'); }}>تبديل</button>}
              </div>
            )}

            <div className="drawer-scroll">
              {groups.map(g => {
                const open = openGroup === g.key;
                return (
                  <div className={`drawer-section ${open ? 'open' : ''}`} key={g.key}>
                    <button className="drawer-section-head" onClick={() => setOpenGroup(open ? '' : g.key)} aria-expanded={open}>
                      <span>{g.label}</span>
                      <ChevronDown size={16} />
                    </button>
                    {open && (
                      <div className="drawer-items">
                        {g.items.map(n => (
                          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `drawer-link ${isActive ? 'active' : ''}`} onClick={() => setDrawer(false)}>
                            <span className="side-ico">{n.icon}</span><span>{n.label}</span>
                          </NavLink>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="drawer-foot">
              <div className="drawer-user">
                <span className="user-avatar">{user.fullName.slice(0, 1)}</span>
                <div className="grow"><b className="clip">{user.fullName}</b><small className="clip" dir="ltr">{user.email}</small></div>
                <button className="icon-btn" onClick={toggleTheme} aria-label="تبديل الوضع">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
              </div>
              <button className="btn btn-outline w-100" onClick={async () => { await logout(); navigate('/login'); }}><LogOut size={16} />تسجيل الخروج</button>
              <div className="drawer-version"><ShieldCheck size={13} /> UniAsk Enterprise · v1.0</div>
            </div>
          </aside>
        </div>
      )}

      {tip && <div className="side-tooltip" style={{ left: tip.x - 12, top: tip.y }} role="tooltip">{tip.text}</div>}
    </>
  );
}
