import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAppContext } from '../context/AppContext';
import { Team } from '../types';
import { useAuth } from '../context/AuthContext';
import { Users, ChevronRight, X, Plus, UserPlus, Trash2 } from 'lucide-react';

type TeamMember = {
    user_id: string;
    role: string;
    users: { display_name: string; email: string } | null;
};

const ROLE_COLORS: Record<string, string> = {
    owner: 'text-amber-300 bg-amber-500/10 border-amber-500/20',
    admin: 'text-indigo-300 bg-indigo-500/10 border-indigo-500/20',
    super_admin: 'text-purple-300 bg-purple-500/10 border-purple-500/20',
    staff_internal: 'text-sky-300 bg-sky-500/10 border-sky-500/20',
    staff_external: 'text-teal-300 bg-teal-500/10 border-teal-500/20',
    vendor: 'text-orange-300 bg-orange-500/10 border-orange-500/20',
    user: 'text-slate-300 bg-slate-500/10 border-slate-500/20',
};

export default function TeamsList() {
    const { activeOrgId } = useAppContext();
    const { user } = useAuth();
    const [teams, setTeams] = useState<Team[]>([]);
    const [loading, setLoading] = useState(true);
    const [newTeamName, setNewTeamName] = useState('');

    // Selected team panel
    const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);
    const [members, setMembers] = useState<TeamMember[]>([]);
    const [membersLoading, setMembersLoading] = useState(false);

    // Add Member form state
    const [showAddMember, setShowAddMember] = useState(false);
    const [inviteEmail, setInviteEmail] = useState('');
    const [selectedRole, setSelectedRole] = useState('user');
    const [addingMember, setAddingMember] = useState(false);

    useEffect(() => {
        if (activeOrgId) loadTeams();
    }, [activeOrgId]);

    const loadTeams = async () => {
        setLoading(true);
        const { data } = await supabase
            .from('teams')
            .select('*')
            .eq('org_id', activeOrgId)
            .order('name');
        if (data) setTeams(data);
        setLoading(false);
    };

    const loadMembers = async (team: Team) => {
        setSelectedTeam(team);
        setMembersLoading(true);
        setMembers([]);
        setShowAddMember(false);
        setInviteEmail('');

        const { data } = await supabase
            .from('team_memberships')
            .select('user_id, role, users!team_memberships_user_id_fkey(display_name, email)')
            .eq('team_id', team.id)
            .order('role');

        if (data) setMembers(data as unknown as TeamMember[]);

        setMembersLoading(false);
    };

    const addTeamMember = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedTeam || !inviteEmail.trim() || !user || !activeOrgId) return;
        setAddingMember(true);
        try {
            const { error } = await supabase.rpc('mvr_invite_to_team', {
                p_org_id: activeOrgId,
                p_team_id: selectedTeam.id,
                p_email: inviteEmail.trim(),
                p_team_role: selectedRole
            });

            if (error) throw error;

            setShowAddMember(false);
            setInviteEmail('');
            setSelectedRole('user');
            loadMembers(selectedTeam);
        } catch (err: any) {
            alert('Failed to add member: ' + err.message);
        } finally {
            setAddingMember(false);
        }
    };

    const removeTeamMember = async (userId: string) => {
        if (!selectedTeam) return;
        if (!confirm('Are you sure you want to remove this user?')) return;
        try {
            const { error } = await supabase
                .from('team_memberships')
                .delete()
                .eq('team_id', selectedTeam.id)
                .eq('user_id', userId);
            if (error) throw error;
            loadMembers(selectedTeam);
        } catch (err: any) {
            alert('Failed to remove member: ' + err.message);
        }
    };

    const createTeam = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newTeamName.trim() || !activeOrgId || !user) return;
        try {
            const { error } = await supabase.rpc('create_team_with_thread', {
                p_org_id: activeOrgId,
                p_name: newTeamName,
                p_user_id: user.id
            });
            if (error) throw error;
            setNewTeamName('');
            loadTeams();
        } catch (err: any) {
            alert('Failed to create team: ' + err.message);
        }
    };

    const deleteTeam = async (teamId: string, teamName: string) => {
        if (!confirm(`Are you sure you want to delete the team "${teamName}"? This action cannot be undone.`)) return;
        try {
            const { error } = await supabase
                .from('teams')
                .delete()
                .eq('id', teamId);
            if (error) throw error;
            if (selectedTeam?.id === teamId) setSelectedTeam(null);
            loadTeams();
        } catch (err: any) {
            alert('Failed to delete team: ' + err.message);
        }
    };

    return (
        <div className="space-y-6">
            {/* Create Team */}
            <div className="rounded-2xl border border-white/10 p-5" style={{ background: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(16px)' }}>
                <div className="flex items-center gap-3 mb-4">
                    <div className="p-2 bg-indigo-500/20 rounded-xl border border-indigo-500/30">
                        <Plus size={16} className="text-indigo-300" />
                    </div>
                    <h3 className="font-bold text-white">Create Team</h3>
                </div>
                <form onSubmit={createTeam} className="flex gap-3">
                    <input
                        type="text"
                        value={newTeamName}
                        onChange={e => setNewTeamName(e.target.value)}
                        placeholder="Team name..."
                        className="flex-1 px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/50 text-sm"
                        required
                    />
                    <button type="submit"
                        className="px-6 py-2.5 bg-indigo-600 text-white font-semibold rounded-xl hover:bg-indigo-500 transition-all text-sm whitespace-nowrap">
                        Create
                    </button>
                </form>
            </div>

            {/* Teams list + member panel side by side */}
            <div className="flex gap-4 items-start">
                {/* Teams List */}
                <div className={`rounded-2xl border border-white/10 overflow-hidden transition-all duration-300 ${selectedTeam ? 'w-64 shrink-0' : 'flex-1'}`}
                    style={{ background: 'rgba(15,23,42,0.4)', backdropFilter: 'blur(12px)' }}>
                    <div className="px-5 py-3.5 border-b border-white/5 flex items-center gap-2">
                        <Users size={15} className="text-indigo-300" />
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Teams</p>
                        <span className="ml-auto text-xs bg-white/8 border border-white/10 px-2 py-0.5 rounded-full text-slate-400">{teams.length}</span>
                    </div>

                    {loading ? (
                        <div className="p-8 text-center text-slate-500 text-sm animate-pulse">Loading...</div>
                    ) : teams.length === 0 ? (
                        <div className="p-8 text-center text-slate-500 text-sm">No teams yet. Create one above.</div>
                    ) : (
                        <ul className="divide-y divide-white/5">
                            {teams.map(team => {
                                const isActive = selectedTeam?.id === team.id;
                                return (
                                    <li key={team.id} className="flex items-center group">
                                        <button
                                            onClick={() => isActive ? setSelectedTeam(null) : loadMembers(team)}
                                            className={`flex-1 flex items-center gap-3 px-4 py-3.5 text-left transition-all ${isActive ? 'bg-indigo-500/15 border-l-2 border-indigo-400' : 'hover:bg-white/5 border-l-2 border-transparent'} group-hover/btn`}
                                        >
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm font-bold border transition-all ${isActive ? 'bg-indigo-500/30 text-indigo-200 border-indigo-500/40' : 'bg-indigo-500/10 text-indigo-300 border-indigo-500/20'}`}>
                                                {team.name.charAt(0).toUpperCase()}
                                            </div>
                                            <div className="flex-1 flex items-center justify-between">
                                                <span className={`font-semibold text-sm ${isActive ? 'text-white' : 'text-slate-300'}`}>{team.name}</span>
                                                <ChevronRight size={14} className={`text-slate-500 transition-transform ${isActive ? 'rotate-90' : 'group-hover/btn:translate-x-1'}`} />
                                            </div>
                                        </button>
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                deleteTeam(team.id, team.name);
                                            }}
                                            className="p-3 text-slate-500 hover:text-red-400 hover:bg-white/5 transition-colors opacity-0 group-hover:opacity-100"
                                            title="Delete Team"
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>

                {/* Member Panel */}
                {selectedTeam && (
                    <div className="flex-1 rounded-2xl border border-indigo-500/20 overflow-hidden animate-fade-in"
                        style={{ background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(16px)' }}>
                        {/* Panel header */}
                        <div className="px-5 py-4 border-b border-white/8 flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-500/40 flex items-center justify-center font-bold text-indigo-200 text-sm">
                                {selectedTeam.name.charAt(0).toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="font-bold text-white truncate">{selectedTeam.name}</p>
                                <p className="text-xs text-slate-500 mt-0.5">Team members</p>
                            </div>
                            <button onClick={() => setShowAddMember(true)}
                                className="p-1.5 rounded-lg hover:bg-white/10 text-indigo-400 hover:text-indigo-300 transition-all flex items-center gap-1 text-xs font-semibold mr-1"
                                title="Add Member">
                                <UserPlus size={15} /> Add
                            </button>
                            <button onClick={() => setSelectedTeam(null)}
                                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-500 hover:text-slate-300 transition-all">
                                <X size={15} />
                            </button>
                        </div>

                        {showAddMember && (
                            <form onSubmit={addTeamMember} className="p-5 border-b border-white/5 bg-indigo-500/5 flex flex-col gap-4 animate-fade-in">
                                <div className="flex items-center gap-2 mb-1">
                                    <div className="w-6 h-6 rounded-lg bg-indigo-500/20 flex items-center justify-center">
                                        <UserPlus size={13} className="text-indigo-400" />
                                    </div>
                                    <h4 className="text-sm font-semibold text-white">Add new member</h4>
                                </div>
                                <div className="flex gap-3 items-start">
                                    <div className="flex-1">
                                        <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 ml-1">Email Address</label>
                                        <div className="relative">
                                            <input
                                                type="email"
                                                value={inviteEmail}
                                                onChange={e => setInviteEmail(e.target.value)}
                                                className="w-full px-3 py-2.5 bg-slate-900/50 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-indigo-500/50"
                                                placeholder="colleague@example.com"
                                                required
                                            />
                                        </div>
                                    </div>
                                    <div className="w-40">
                                        <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 ml-1">Team Role</label>
                                        <div className="relative">
                                            <select
                                                value={selectedRole}
                                                onChange={e => setSelectedRole(e.target.value)}
                                                className="w-full pl-3 pr-8 py-2.5 bg-slate-900/50 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-indigo-500/50 appearance-none bg-no-repeat bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M6%209L12%2015L18%209%22%20stroke%3D%22%2394A3B8%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E')] bg-[position:right_8px_center] bg-[length:16px]"
                                            >
                                                <option value="user" className="bg-slate-800">User</option>
                                                <option value="vendor" className="bg-slate-800">Vendor</option>
                                                <option value="staff_internal" className="bg-slate-800">Staff Internal</option>
                                                <option value="staff_external" className="bg-slate-800">Staff External</option>
                                                <option value="admin" className="bg-slate-800">Admin</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex gap-2 justify-end mt-1">
                                    <button type="button" onClick={() => setShowAddMember(false)} className="px-4 py-2 text-sm font-medium text-slate-400 hover:text-white hover:bg-white/5 rounded-xl transition-all">Cancel</button>
                                    <button type="submit" disabled={addingMember || !inviteEmail.trim()}
                                        className="px-4 py-2 text-sm font-semibold bg-indigo-600 text-white rounded-xl hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-indigo-500/20">
                                        {addingMember ? 'Adding...' : 'Add Member'}
                                    </button>
                                </div>
                            </form>
                        )}

                        {/* Member list */}
                        {membersLoading ? (
                            <div className="p-8 text-center text-slate-500 text-sm animate-pulse">Loading members...</div>
                        ) : members.length === 0 ? (
                            <div className="p-8 text-center text-slate-500 text-sm">No members found.</div>
                        ) : (
                            <ul className="divide-y divide-white/5 max-h-96 overflow-y-auto scroller">
                                {members.map((member, idx) => {
                                    const name = member.users?.display_name || member.users?.email || 'Unknown';
                                    const email = member.users?.email || '';
                                    const initials = name.charAt(0).toUpperCase();
                                    const roleColor = ROLE_COLORS[member.role] ?? ROLE_COLORS['user'];
                                    const isCurrentUser = member.user_id === user?.id;

                                    return (
                                        <li key={member.user_id ?? idx} className="flex items-center gap-3 px-5 py-3.5 hover:bg-white/4 transition-colors group">
                                            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-slate-700 to-slate-800 border border-slate-600 flex items-center justify-center text-sm font-bold text-white shrink-0">
                                                {initials}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <p className="font-semibold text-slate-200 text-sm truncate">{name}</p>
                                                    {isCurrentUser && (
                                                        <span className="text-[10px] bg-indigo-500/20 text-indigo-300 border border-indigo-500/20 px-1.5 py-0.5 rounded-full font-medium">you</span>
                                                    )}
                                                </div>
                                                <p className="text-xs text-slate-500 truncate">{email}</p>
                                            </div>
                                            <span className={`text-xs px-2.5 py-1 rounded-full font-medium border ${roleColor} capitalize`}>
                                                {member.role.replace(/_/g, ' ')}
                                            </span>
                                            <button
                                                onClick={() => removeTeamMember(member.user_id)}
                                                className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-md transition-colors opacity-0 group-hover:opacity-100"
                                                title="Remove member"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}

                        <div className="px-5 py-3 border-t border-white/5 bg-white/2">
                            <p className="text-xs text-slate-500">
                                {members.length} member{members.length !== 1 ? 's' : ''} in this team
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
