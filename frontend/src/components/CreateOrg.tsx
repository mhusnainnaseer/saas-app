import React, { useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useAppContext } from '../context/AppContext';

export default function CreateOrg() {
    const [name, setName] = useState('');
    const [loading, setLoading] = useState(false);
    const { user } = useAuth();
    const { refreshMemberships } = useAppContext();

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim() || !user) return;

        setLoading(true);

        try {
            const { error } = await supabase.rpc('create_organization', { org_name: name });

            if (error) throw error;

            // Ensure view is updated
            await refreshMemberships();

        } catch (error: any) {
            alert("Error creating org: " + error.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen relative flex items-center justify-center overflow-hidden">
            <div className="relative w-full max-w-md p-6 animate-fade-in z-10">
                <div className="glass rounded-3xl overflow-hidden">
                    <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500"></div>

                    <div className="p-8 md:p-10">
                        <div className="mb-8">
                            <h2 className="text-3xl font-display font-bold text-white tracking-tight mb-3">Create Organization</h2>
                            <p className="text-slate-400 text-sm leading-relaxed">
                                You don't belong to any organizations yet. Start by creating a workspace for your team.
                            </p>
                        </div>

                        <form onSubmit={handleCreate} className="space-y-6">
                            <div>
                                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Organization Name</label>
                                <input
                                    type="text"
                                    className="glass-input w-full px-4 py-3.5 rounded-xl"
                                    placeholder="Acme Corp"
                                    value={name}
                                    onChange={e => setName(e.target.value)}
                                    required
                                    autoFocus
                                />
                            </div>
                            <button
                                type="submit"
                                className="w-full py-3.5 bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white rounded-xl font-bold text-sm shadow-lg shadow-indigo-500/25 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                disabled={loading}
                            >
                                {loading ? 'Creating Workspace...' : 'Create Organization'}
                            </button>
                        </form>
                    </div>
                </div>
            </div>
        </div>
    );
}
