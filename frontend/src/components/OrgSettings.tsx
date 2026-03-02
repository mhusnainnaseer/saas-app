import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAppContext } from '../context/AppContext';
import { OrgMembership } from '../types';
import { Users, Mail, UserPlus, Trash2, Shield } from 'lucide-react';

export default function OrgSettings() {
    const { activeOrgId, activeRole } = useAppContext();
    const [members, setMembers] = useState<(OrgMembership & { users: { email: string, display_name: string | null } })[]>([]);
    const [loading, setLoading] = useState(true);
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviting, setInviting] = useState(false);

    const isAdmin = activeRole === 'admin' || activeRole === 'owner' || activeRole === 'super_admin';

    useEffect(() => {
        if (!activeOrgId) return;
        loadMembers();
    }, [activeOrgId]);

    const loadMembers = async () => {
        setLoading(true);
        const { data, error } = await supabase
            .from('org_memberships')
            .select(`
                *,
                users ( email, display_name )
            `)
            .eq('org_id', activeOrgId)
            .order('created_at', { ascending: true });

        if (data) setMembers(data as any);
        if (error) console.error(error);
        setLoading(false);
    };

    const handleInvite = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!inviteEmail.trim() || !isAdmin || !activeOrgId) return;

        setInviting(true);
        try {
            const { error } = await supabase.rpc('mvr_invite_user', {
                p_org_id: activeOrgId,
                p_email: inviteEmail.trim(),
                p_role: 'user'
            });

            if (error) throw error;

            setInviteEmail('');
            loadMembers();
            alert(`User ${inviteEmail} invited. Tell them to sign up with this exact email!`);
        } catch (error: any) {
            alert("Invitation failed: " + error.message);
        } finally {
            setInviting(false);
        }
    };



    if (loading) return <div className="p-8 text-center text-slate-500">Loading settings...</div>;

    return (
        <div className="max-w-4xl mx-auto p-4 md:p-8 space-y-8 animate-fade-in">
            <div className="glass-panel rounded-2xl shadow-xl overflow-hidden relative">
                <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-indigo-500 to-pink-500"></div>
                <div className="p-6 md:p-8 border-b border-white/10 bg-black/10">
                    <h2 className="text-2xl font-display font-bold text-white flex items-center gap-3">
                        <div className="p-2 bg-indigo-500/20 rounded-lg border border-indigo-500/30">
                            <Users className="text-indigo-300" size={24} />
                        </div>
                        Organization Members
                    </h2>
                    <p className="text-slate-400 mt-2 font-medium">Manage who has access to this organization and what roles they hold.</p>
                </div>

                {/* Member List */}
                <div className="divide-y divide-white/5 bg-white/5">
                    {members.map(member => (
                        <div key={member.id} className="p-4 md:p-6 flex items-center justify-between hover:bg-white/5 transition-all duration-200 group">
                            <div className="flex items-center gap-4">
                                <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center text-slate-300 font-bold border border-white/10 shadow-sm">
                                    {(member.users?.display_name || member.users?.email || 'A').charAt(0).toUpperCase()}
                                </div>
                                <div className="flex flex-col">
                                    <span className="font-semibold text-slate-200 text-sm md:text-base">
                                        {member.users?.display_name || 'Anonymous User'}
                                    </span>
                                    <span className="text-xs md:text-sm text-slate-400 flex items-center gap-1.5 font-medium">
                                        <Mail size={12} className="text-slate-500" />
                                        {member.users?.email}
                                    </span>
                                </div>
                            </div>
                            <div className="flex items-center gap-3 md:gap-4">
                                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider bg-slate-900/50 text-slate-300 border border-white/10 shadow-inner">
                                    <Shield size={12} className={member.role === 'owner' ? 'text-indigo-400' : 'text-slate-500'} />
                                    {member.role}
                                </span>
                                {isAdmin && member.role !== 'owner' && (
                                    <button className="text-red-400 hover:text-red-300 hover:bg-red-500/10 p-2 rounded-lg transition-colors border border-transparent hover:border-red-500/20" title="Remove Member">
                                        <Trash2 size={18} />
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Invite Form */}
            {isAdmin && (
                <div className="glass-panel rounded-2xl shadow-xl overflow-hidden p-6 md:p-8">
                    <h3 className="text-xl font-display font-bold text-white mb-6 flex items-center gap-3">
                        <div className="p-2 bg-indigo-500/20 rounded-lg border border-indigo-500/30">
                            <UserPlus className="text-indigo-300" size={20} />
                        </div>
                        Invite New Member
                    </h3>
                    <form onSubmit={handleInvite} className="bg-white/5 p-5 rounded-xl border border-white/10 shadow-sm">
                        <div className="flex flex-col gap-4">
                            <div className="flex flex-col md:flex-row gap-4">
                                <div style={{ flex: '1 1 0%', minWidth: 0 }}>
                                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Email Address</label>
                                    <div className="relative">
                                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                            <Mail className="h-5 w-5 text-slate-500" />
                                        </div>
                                        <input
                                            type="email"
                                            required
                                            value={inviteEmail}
                                            onChange={(e) => setInviteEmail(e.target.value)}
                                            style={{ display: 'block', width: '100%' }}
                                            className="pl-10 pr-4 py-3 bg-slate-900/60 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-all"
                                            placeholder="colleague@example.com"
                                        />
                                    </div>
                                </div>
                            </div>
                            <div>
                                <button
                                    type="submit"
                                    disabled={inviting || !inviteEmail.trim()}
                                    className="bg-indigo-600 text-white px-8 py-3 rounded-xl hover:bg-indigo-500 hover:shadow-lg hover:shadow-indigo-500/30 transition-all font-bold disabled:opacity-50 disabled:hover:shadow-none"
                                >
                                    {inviting ? 'Sending...' : 'Send Invite'}
                                </button>
                            </div>
                        </div>
                    </form>
                </div>
            )}


        </div>
    );
}
