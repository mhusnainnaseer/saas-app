import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAppContext } from '../context/AppContext';
import { Category } from '../types';
import { Plus, Trash2, Tag } from 'lucide-react';

export default function CategoryManager() {
    const { activeOrgId } = useAppContext();
    const [categories, setCategories] = useState<Category[]>([]);
    const [loading, setLoading] = useState(true);
    const [newName, setNewName] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = async () => {
        if (!activeOrgId) return;
        setLoading(true);
        const { data } = await supabase
            .from('categories')
            .select('*')
            .eq('org_id', activeOrgId)
            .order('name');
        if (data) setCategories(data);
        setLoading(false);
    };

    useEffect(() => { load(); }, [activeOrgId]);

    const handleAdd = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newName.trim() || !activeOrgId) return;
        setSubmitting(true);
        setError(null);
        try {
            const { error: err } = await supabase.from('categories').insert({
                org_id: activeOrgId,
                name: newName.trim(),
            });
            if (err) throw err;
            setNewName('');
            load();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setSubmitting(false);
        }
    };

    const deleteCategory = async (id: string) => {
        if (!window.confirm('Delete this category? Listings using it will lose their category.')) return;
        await supabase.from('categories').delete().eq('id', id);
        setCategories(prev => prev.filter(c => c.id !== id));
    };

    return (
        <div className="max-w-2xl mx-auto space-y-6">
            {/* Header card */}
            <div className="rounded-2xl border border-white/10 overflow-hidden" style={{ background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(16px)' }}>
                <div style={{ height: '1px', background: 'linear-gradient(to right, #6366f1, #a855f7, #ec4899)' }} />
                <div className="p-6">
                    <div className="flex items-center gap-3 mb-5">
                        <div className="p-2 bg-indigo-500/20 rounded-xl border border-indigo-500/30">
                            <Tag size={18} className="text-indigo-300" />
                        </div>
                        <div>
                            <h3 className="text-lg font-bold text-white">Payload Categories</h3>
                            <p className="text-xs text-slate-400 mt-0.5">Manage categories used to classify vendor listings</p>
                        </div>
                    </div>
                    {error && <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-sm text-red-400">{error}</div>}
                    <form onSubmit={handleAdd} className="flex gap-3">
                        <div style={{ flex: '1 1 0%', minWidth: 0 }}>
                            <input type="text" value={newName} onChange={e => setNewName(e.target.value)} required
                                className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/50 text-sm"
                                placeholder="e.g. Electronics, Services, Raw Materials..." />
                        </div>
                        <button type="submit" disabled={submitting || !newName.trim()}
                            className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-500 font-semibold text-sm transition-all disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap">
                            <Plus size={15} /> Add
                        </button>
                    </form>
                </div>
            </div>

            {/* Category List */}
            {loading ? (
                <div className="text-center py-12 text-slate-500 animate-pulse">Loading categories...</div>
            ) : categories.length === 0 ? (
                <div className="text-center py-16 rounded-2xl border border-dashed border-white/10">
                    <Tag size={40} className="mx-auto mb-3 text-slate-600 opacity-30" />
                    <p className="text-sm text-slate-500">No categories yet. Add one above.</p>
                </div>
            ) : (
                <div className="rounded-2xl border border-white/8 overflow-hidden">
                    <div className="px-5 py-3 border-b border-white/5 bg-white/3 flex items-center justify-between">
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Categories</p>
                        <span className="text-xs bg-indigo-500/15 text-indigo-300 border border-indigo-500/20 px-2 py-0.5 rounded-full">{categories.length}</span>
                    </div>
                    <ul className="divide-y divide-white/5">
                        {categories.map(cat => (
                            <li key={cat.id} className="flex items-center gap-3 px-5 py-3.5 hover:bg-white/4 transition-colors group">
                                <div className="w-7 h-7 rounded-lg bg-indigo-500/15 border border-indigo-500/20 flex items-center justify-center shrink-0">
                                    <Tag size={13} className="text-indigo-300" />
                                </div>
                                <span className="flex-1 text-slate-200 font-medium">{cat.name}</span>
                                <button onClick={() => deleteCategory(cat.id)}
                                    className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-red-500/15 text-slate-500 hover:text-red-400 transition-all">
                                    <Trash2 size={14} />
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}
