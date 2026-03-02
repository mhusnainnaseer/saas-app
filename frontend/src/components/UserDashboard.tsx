import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { MessageSquare, Users, ShieldCheck, LayoutDashboard, TrendingUp } from 'lucide-react';

export default function UserDashboard() {
    const { activeOrgId, activeRole, memberships } = useAppContext();
    const { user } = useAuth();
    const [memberCount, setMemberCount] = useState<number | null>(null);
    const [messageCount, setMessageCount] = useState<number | null>(null);

    const activeOrg = memberships.find(m => m.org_id === activeOrgId)?.organizations;
    const displayName = user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'there';

    useEffect(() => {
        if (!activeOrgId) return;
        // Member count
        supabase
            .from('org_memberships')
            .select('*', { count: 'exact', head: true })
            .eq('org_id', activeOrgId)
            .then(({ count }) => setMemberCount(count ?? 0));
        // Message count (threads in org)
        supabase
            .from('messages')
            .select('*', { count: 'exact', head: true })
            .eq('org_id', activeOrgId)
            .is('deleted_at', null)
            .then(({ count }) => setMessageCount(count ?? 0));
    }, [activeOrgId]);

    const roleLabel = (activeRole ?? 'user').replace(/_/g, ' ');

    const stats = [
        {
            icon: <Users size={22} className="text-indigo-300" />,
            label: 'Total Members',
            value: memberCount === null ? '...' : memberCount,
            bg: 'from-indigo-500/15 to-indigo-500/5',
            border: 'border-indigo-500/20',
        },
        {
            icon: <MessageSquare size={22} className="text-purple-300" />,
            label: 'Total Messages',
            value: messageCount === null ? '...' : messageCount,
            bg: 'from-purple-500/15 to-purple-500/5',
            border: 'border-purple-500/20',
        },
        {
            icon: <ShieldCheck size={22} className="text-emerald-300" />,
            label: 'Your Role',
            value: roleLabel,
            bg: 'from-emerald-500/15 to-emerald-500/5',
            border: 'border-emerald-500/20',
        },
    ];

    return (
        <div className="max-w-4xl mx-auto space-y-8 py-2">
            {/* Welcome Banner */}
            <div className="relative rounded-2xl overflow-hidden border border-white/10 p-8"
                style={{ background: 'linear-gradient(135deg, rgba(99,102,241,0.15) 0%, rgba(217,70,239,0.08) 100%)' }}>
                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500" />
                <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-2xl font-bold text-white shadow-lg shadow-indigo-500/20">
                        {displayName.charAt(0).toUpperCase()}
                    </div>
                    <div>
                        <h2 className="text-2xl font-bold text-white">Welcome back, {displayName}!</h2>
                        <p className="text-slate-400 mt-0.5">
                            You're a member of <span className="text-indigo-300 font-semibold">{activeOrg?.name ?? '...'}</span>
                        </p>
                    </div>
                </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-1 gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
                {stats.map(s => (
                    <div key={s.label}
                        className={`rounded-2xl border ${s.border} p-6 bg-gradient-to-br ${s.bg} backdrop-blur-md`}>
                        <div className="flex items-center gap-3 mb-3">
                            <div className="p-2 rounded-xl bg-white/5">{s.icon}</div>
                            <p className="text-sm text-slate-400 font-medium">{s.label}</p>
                        </div>
                        <p className="text-2xl font-bold text-white capitalize">{s.value}</p>
                    </div>
                ))}
            </div>

            {/* Quick tips */}
            <div className="rounded-2xl border border-white/8 p-6 bg-white/3 space-y-3">
                <div className="flex items-center gap-2 mb-4">
                    <TrendingUp size={18} className="text-indigo-300" />
                    <h3 className="font-semibold text-slate-200">Getting Started</h3>
                </div>
                {[
                    { icon: <MessageSquare size={15} />, tip: 'Head to Messages to chat with your team across channels.' },
                    { icon: <LayoutDashboard size={15} />, tip: 'Switch organizations from the sidebar dropdown anytime.' },
                ].map(({ icon, tip }) => (
                    <div key={tip} className="flex items-start gap-3 p-3 rounded-xl bg-white/4 border border-white/6">
                        <span className="text-indigo-300 mt-0.5 shrink-0">{icon}</span>
                        <p className="text-sm text-slate-300">{tip}</p>
                    </div>
                ))}
            </div>
        </div>
    );
}
