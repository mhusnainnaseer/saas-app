import { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useAppContext } from '../context/AppContext';
import {
    LogOut, Settings, Users, MessageSquare, Bell,
    LayoutDashboard, Package, CreditCard, Tag,
    MessageCircle, Info, CheckCheck, Inbox
} from 'lucide-react';
import TeamsList from './TeamsList';
import ChatView from './ChatView';
import OrgSettings from './OrgSettings';
import UserDashboard from './UserDashboard';
import VendorListings from './VendorListings';
import PaymentGateways from './PaymentGateways';
import CategoryManager from './CategoryManager';
import { format } from 'date-fns';

type Tab = 'dashboard' | 'chat' | 'teams' | 'settings' | 'listings' | 'gateways' | 'categories';

type AppNotification = {
    id: string;
    type: 'message' | 'system';
    reference_id: string | null;
    read_at: string | null;
    created_at: string;
};

const ROLE_TABS: Record<string, Tab[]> = {
    super_admin: ['chat', 'teams', 'listings', 'categories', 'gateways', 'settings'],
    owner: ['chat', 'teams', 'listings', 'categories', 'gateways', 'settings'],
    admin: ['chat', 'teams', 'listings', 'categories', 'gateways', 'settings'],
    staff_internal: ['chat', 'teams', 'listings', 'gateways'],
    staff_external: ['chat'],
    vendor: ['chat', 'listings'],
    user: ['dashboard', 'chat'],
};

const DEFAULT_TAB: Record<string, Tab> = {
    super_admin: 'chat', owner: 'chat', admin: 'chat',
    staff_internal: 'chat', staff_external: 'chat',
    vendor: 'listings', user: 'dashboard',
};

const TAB_META: Record<Tab, { label: string; icon: React.ReactNode; title: string }> = {
    dashboard: { label: 'Dashboard', icon: <LayoutDashboard size={18} />, title: 'My Dashboard' },
    chat: { label: 'Messages', icon: <MessageSquare size={18} />, title: 'Messages' },
    teams: { label: 'Teams', icon: <Users size={18} />, title: 'Organization Teams' },
    listings: { label: 'Listings', icon: <Package size={18} />, title: 'Vendor Listings' },
    gateways: { label: 'Payments', icon: <CreditCard size={18} />, title: 'Payment Gateways' },
    categories: { label: 'Categories', icon: <Tag size={18} />, title: 'Payload Categories' },
    settings: { label: 'Settings', icon: <Settings size={18} />, title: 'Organization Settings' },
};

export default function Dashboard() {
    const { user, signOut } = useAuth();
    const { memberships, activeOrgId, setActiveOrgId, activeTeamId, setActiveTeamId, teamMemberships, activeRole } = useAppContext();

    const role = (activeRole ?? 'user') as keyof typeof ROLE_TABS;
    const visibleTabs: Tab[] = ROLE_TABS[role] ?? ['chat'];
    const defaultTab = DEFAULT_TAB[role] ?? 'chat';

    const [activeTab, setActiveTab] = useState<Tab>(defaultTab);
    const [unreadCount, setUnreadCount] = useState(0);

    // Notification panel state
    const [notifOpen, setNotifOpen] = useState(false);
    const [notifications, setNotifications] = useState<AppNotification[]>([]);
    const [notifLoading, setNotifLoading] = useState(false);
    const notifRef = useRef<HTMLDivElement>(null);

    const activeOrg = memberships.find(m => m.org_id === activeOrgId)?.organizations;
    const availableTeams = teamMemberships.filter(tm => tm.teams?.org_id === activeOrgId);

    // Reset tab if role changes
    useEffect(() => {
        if (!visibleTabs.includes(activeTab)) setActiveTab(defaultTab);
    }, [activeRole]);

    // Close panel on outside click
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
                setNotifOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    // ── Unread count + realtime ────────────────────────────────
    useEffect(() => {
        if (!activeOrgId || !user) return;

        const fetchCount = async () => {
            const { count } = await supabase
                .from('notifications')
                .select('*', { count: 'exact', head: true })
                .eq('org_id', activeOrgId)
                .eq('user_id', user.id)
                .is('read_at', null);
            setUnreadCount(count || 0);
        };

        fetchCount();

        const channel = supabase
            .channel(`notifications:org_${activeOrgId}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
                () => { setUnreadCount(prev => prev + 1); })
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
                (payload) => { if (payload.new.read_at) setUnreadCount(prev => Math.max(0, prev - 1)); })
            .subscribe();

        return () => { supabase.removeChannel(channel); };
    }, [activeOrgId, user]);

    // ── Fetch notifications for panel ─────────────────────────
    const openPanel = async () => {
        setNotifOpen(prev => !prev);
        if (!activeOrgId || !user) return;
        setNotifLoading(true);
        const { data } = await supabase
            .from('notifications')
            .select('*')
            .eq('org_id', activeOrgId)
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(30);
        if (data) setNotifications(data);
        setNotifLoading(false);
    };

    // ── Click a notification → navigate + mark read ───────────
    const handleNotifClick = async (notif: AppNotification) => {
        // Mark as read
        if (!notif.read_at) {
            await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', notif.id);
            setNotifications(prev => prev.map(n => n.id === notif.id ? { ...n, read_at: new Date().toISOString() } : n));
            setUnreadCount(prev => Math.max(0, prev - 1));
        }
        // Navigate
        if (notif.type === 'message') {
            setActiveTab('chat');
        } else {
            setActiveTab('chat'); // fallback — system notifs go to chat
        }
        setNotifOpen(false);
    };

    // ── Mark all read ─────────────────────────────────────────
    const markAllRead = async () => {
        if (!activeOrgId || !user) return;
        await supabase.rpc('mark_notifications_read', { p_org_id: activeOrgId });
        setNotifications(prev => prev.map(n => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })));
        setUnreadCount(0);
    };

    // ── Clear all notifications ───────────────────────────────
    const clearAll = async () => {
        if (!activeOrgId || !user || notifications.length === 0) return;
        await supabase.from('notifications').delete().eq('org_id', activeOrgId).eq('user_id', user.id);
        setNotifications([]);
        setUnreadCount(0);
    };

    const currentMeta = TAB_META[activeTab];

    return (
        <div className="flex h-screen bg-transparent overflow-hidden font-sans">
            {/* ── Sidebar ── */}
            <aside className="w-16 md:w-64 glass-panel text-white flex flex-col transition-all duration-300 z-20">
                <div className="h-16 flex items-center justify-center md:justify-start md:px-6 border-b border-white/5 shrink-0">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-pink-500 flex items-center justify-center font-bold text-white shadow-lg shadow-indigo-500/20">C</div>
                    <span className="ml-3 font-display font-bold text-lg hidden md:block tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-indigo-200 to-white">SaaS App</span>
                </div>

                <div className="p-3 md:p-4 border-b border-white/10 shrink-0 space-y-3">
                    <div>
                        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 hidden md:block">Organization</label>
                        <div className="relative">
                            <select value={activeOrgId || ''} onChange={e => setActiveOrgId(e.target.value)}
                                className="w-full bg-white/5 text-sm text-white border border-white/10 rounded-lg p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none backdrop-blur-md transition-all shadow-inner appearance-none pr-8">
                                {memberships.map(m => (
                                    <option key={m.org_id} value={m.org_id} className="bg-slate-800 text-white">{m.organizations?.name}</option>
                                ))}
                            </select>
                            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
                                <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z" /></svg>
                            </div>
                        </div>
                    </div>

                    {availableTeams.length > 0 && (
                        <div>
                            <label className="text-[10px] font-bold text-indigo-300/70 uppercase tracking-wider mb-1.5 hidden md:block">Active Team Context</label>
                            <div className="relative">
                                <select value={activeTeamId || ''} onChange={e => setActiveTeamId(e.target.value || null)}
                                    className="w-full bg-indigo-500/10 text-sm text-indigo-200 border border-indigo-500/20 rounded-lg p-2 focus:ring-2 focus:ring-indigo-500 outline-none backdrop-blur-md transition-all shadow-inner appearance-none pr-8">
                                    {availableTeams.map(tm => (
                                        <option key={tm.team_id} value={tm.team_id} className="bg-slate-800 text-white">
                                            👥 {tm.teams?.name}
                                        </option>
                                    ))}
                                </select>
                                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-indigo-400/50">
                                    <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z" /></svg>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="mt-2.5 text-xs text-emerald-300 hidden md:flex items-center gap-1.5 opacity-90 font-medium bg-emerald-500/10 border border-emerald-500/20 py-1.5 px-2 rounded-md">
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Role: <span className="uppercase tracking-wide font-bold">{activeRole?.replace('_', ' ')}</span>
                    </div>
                </div>

                <nav className="flex-1 py-4 space-y-0.5 px-2 md:px-3 overflow-y-auto scroller">
                    {visibleTabs.map(tab => {
                        const meta = TAB_META[tab];
                        const isActive = activeTab === tab;
                        return (
                            <button key={tab} onClick={() => setActiveTab(tab)} title={meta.label}
                                className={`w-full flex items-center justify-center md:justify-start gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150
                                    ${isActive ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/25 shadow-sm' : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'}`}>
                                <span className={isActive ? 'text-indigo-300' : 'text-slate-500'}>{meta.icon}</span>
                                <span className="hidden md:block">{meta.label}</span>
                            </button>
                        );
                    })}
                </nav>

                <div className="p-4 border-t border-white/5 bg-black/10 shrink-0">
                    <div className="hidden md:flex items-center gap-3 mb-3">
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-slate-700 to-slate-800 flex items-center justify-center text-sm font-bold border border-slate-600 shrink-0">
                            {user?.email?.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold truncate text-slate-200">{user?.user_metadata?.display_name || user?.email?.split('@')[0]}</p>
                            <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                        </div>
                    </div>
                    <button onClick={signOut} title="Sign Out"
                        className="w-full flex items-center justify-center md:justify-start gap-2 px-3 py-2 text-sm font-medium rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-400/10 transition-colors border border-transparent hover:border-red-400/20">
                        <LogOut size={16} />
                        <span className="hidden md:block">Sign Out</span>
                    </button>
                </div>
            </aside>

            {/* ── Main ── */}
            <main className="flex-1 flex flex-col min-w-0 bg-transparent relative">
                {/* Header */}
                <header className="h-16 flex items-center justify-between px-6 border-b border-white/10 glass-panel border-x-0 border-t-0 z-30 sticky top-0 shrink-0">
                    <h1 className="text-xl font-display font-bold text-white">{currentMeta.title}</h1>
                    <div className="flex items-center gap-3">
                        <span className="hidden sm:inline-block px-3 py-1 bg-white/5 rounded-full border border-white/10 text-xs text-slate-300">{activeOrg?.name}</span>

                        {/* ── Bell Button + Dropdown ── */}
                        <div className="relative" ref={notifRef}>
                            <button
                                onClick={openPanel}
                                className={`relative p-2.5 rounded-full transition-all focus:outline-none ${notifOpen ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-400 hover:bg-white/10 hover:text-white'}`}
                                title="Notifications"
                            >
                                <Bell size={20} />
                                {unreadCount > 0 && (
                                    <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-gradient-to-r from-pink-500 to-rose-500 text-[10px] font-bold text-white ring-2 ring-slate-950 animate-bounce">
                                        {unreadCount > 9 ? '9+' : unreadCount}
                                    </span>
                                )}
                            </button>

                            {/* Dropdown Panel */}
                            {notifOpen && (
                                <div className="absolute right-0 top-full mt-2 w-80 rounded-2xl border border-white/12 shadow-2xl shadow-black/60 overflow-hidden z-50"
                                    style={{ background: 'rgba(10,15,30,0.95)', backdropFilter: 'blur(24px)' }}>

                                    {/* Panel header */}
                                    <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/8">
                                        <div className="flex items-center gap-2">
                                            <Bell size={15} className="text-indigo-300" />
                                            <span className="font-bold text-white text-sm">Notifications</span>
                                            {unreadCount > 0 && (
                                                <span className="text-xs bg-pink-500/20 text-pink-300 border border-pink-500/20 px-1.5 py-0.5 rounded-full font-medium">{unreadCount} new</span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {unreadCount > 0 && (
                                                <button onClick={markAllRead}
                                                    className="text-xs text-indigo-400 hover:text-indigo-200 flex items-center gap-1 font-medium transition-colors">
                                                    <CheckCheck size={13} /> Mark read
                                                </button>
                                            )}
                                            {notifications.length > 0 && (
                                                <button onClick={clearAll}
                                                    className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1 font-medium transition-colors">
                                                    Clear all
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* Notification list */}
                                    <div className="max-h-80 overflow-y-auto scroller">
                                        {notifLoading ? (
                                            <div className="py-10 text-center text-slate-500 text-sm animate-pulse">Loading...</div>
                                        ) : notifications.length === 0 ? (
                                            <div className="py-10 text-center">
                                                <Inbox size={32} className="mx-auto text-slate-600 mb-2" />
                                                <p className="text-slate-500 text-sm">No notifications yet</p>
                                            </div>
                                        ) : (
                                            <ul className="divide-y divide-white/5">
                                                {notifications.map(notif => {
                                                    const isUnread = !notif.read_at;
                                                    const isMessage = notif.type === 'message';
                                                    return (
                                                        <li key={notif.id}>
                                                            <button
                                                                onClick={() => handleNotifClick(notif)}
                                                                className={`w-full flex items-start gap-3 px-4 py-3.5 text-left transition-all hover:bg-white/5 ${isUnread ? 'bg-indigo-500/5' : ''}`}
                                                            >
                                                                {/* Icon */}
                                                                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${isMessage ? 'bg-indigo-500/20 text-indigo-300' : 'bg-slate-500/20 text-slate-400'}`}>
                                                                    {isMessage ? <MessageCircle size={15} /> : <Info size={15} />}
                                                                </div>
                                                                {/* Text */}
                                                                <div className="flex-1 min-w-0">
                                                                    <p className={`text-sm font-medium leading-snug ${isUnread ? 'text-white' : 'text-slate-300'}`}>
                                                                        {isMessage ? 'New message in a channel' : 'System notification'}
                                                                    </p>
                                                                    <p className="text-xs text-slate-500 mt-0.5">
                                                                        {format(new Date(notif.created_at), 'MMM d, h:mm a')}
                                                                        {isMessage && ' · Click to open chat'}
                                                                    </p>
                                                                </div>
                                                                {/* Unread dot */}
                                                                {isUnread && (
                                                                    <div className="w-2 h-2 rounded-full bg-indigo-400 shrink-0 mt-2" />
                                                                )}
                                                            </button>
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        )}
                                    </div>

                                    {/* Footer */}
                                    {notifications.length > 0 && (
                                        <div className="px-4 py-2.5 border-t border-white/8 bg-white/2">
                                            <p className="text-xs text-slate-500 text-center">{notifications.length} total · {unreadCount} unread</p>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {/* Content */}
                <div className="flex-1 overflow-auto p-4 md:p-6 scroller">
                    <div className="h-full w-full max-w-6xl mx-auto">
                        {activeTab === 'dashboard' && <UserDashboard />}
                        {activeTab === 'chat' && <ChatView />}
                        {activeTab === 'teams' && <div className="max-w-3xl mx-auto"><TeamsList /></div>}
                        {activeTab === 'listings' && <VendorListings />}
                        {activeTab === 'gateways' && <PaymentGateways />}
                        {activeTab === 'categories' && <CategoryManager />}
                        {activeTab === 'settings' && <OrgSettings />}
                    </div>
                </div>
            </main>
        </div>
    );
}
