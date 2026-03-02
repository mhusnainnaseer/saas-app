import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { Category, Listing } from '../types';
import { Plus, Trash2, Package, Tag, DollarSign, ToggleLeft, ToggleRight, Edit2, Check, X } from 'lucide-react';

export default function VendorListings() {
    const { activeOrgId, activeRole } = useAppContext();
    const { user } = useAuth();
    const [listings, setListings] = useState<Listing[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [loading, setLoading] = useState(true);

    // Add form state
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [price, setPrice] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Edit state
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editTitle, setEditTitle] = useState('');
    const [editDescription, setEditDescription] = useState('');
    const [editPrice, setEditPrice] = useState('');
    const [editCategoryId, setEditCategoryId] = useState('');
    const [editSaving, setEditSaving] = useState(false);

    const canManage = activeRole === 'vendor';
    const canView = ['admin', 'owner', 'super_admin', 'staff_internal', 'vendor'].includes(activeRole ?? '');

    const load = async () => {
        if (!activeOrgId) return;
        setLoading(true);

        const query = supabase
            .from('listings')
            .select('*')
            .eq('org_id', activeOrgId)
            .order('created_at', { ascending: false });

        if (activeRole === 'vendor' && user) {
            query.eq('vendor_id', user.id);
        }

        const [{ data: listData }, { data: catData }] = await Promise.all([
            query,
            supabase.from('categories').select('*').eq('org_id', activeOrgId).order('name'),
        ]);

        if (listData) setListings(listData);
        if (catData) setCategories(catData);
        setLoading(false);
    };

    useEffect(() => { load(); }, [activeOrgId, activeRole]);

    // ── Add ──────────────────────────────────────────────────
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim() || !price || !activeOrgId || !user) return;
        setSubmitting(true);
        setError(null);
        try {
            const { error: err } = await supabase.from('listings').insert({
                org_id: activeOrgId,
                vendor_id: user.id,
                title: title.trim(),
                description: description.trim(),
                price: parseFloat(price),
                category_id: categoryId || null,
                status: 'active',
            });
            if (err) throw err;
            setTitle(''); setDescription(''); setPrice(''); setCategoryId('');
            load();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setSubmitting(false);
        }
    };

    // ── Edit ─────────────────────────────────────────────────
    const startEdit = (listing: Listing) => {
        setEditingId(listing.id);
        setEditTitle(listing.title);
        setEditDescription(listing.description);
        setEditPrice(String(listing.price));
        setEditCategoryId(listing.category_id ?? '');
    };

    const cancelEdit = () => { setEditingId(null); };

    const saveEdit = async (id: string) => {
        if (!editTitle.trim() || !editPrice) return;
        setEditSaving(true);
        try {
            const { error: err } = await supabase.from('listings').update({
                title: editTitle.trim(),
                description: editDescription.trim(),
                price: parseFloat(editPrice),
                category_id: editCategoryId || null,
            }).eq('id', id);
            if (err) throw err;
            setListings(prev => prev.map(l => l.id === id ? {
                ...l,
                title: editTitle.trim(),
                description: editDescription.trim(),
                price: parseFloat(editPrice),
                category_id: editCategoryId || null,
            } : l));
            setEditingId(null);
        } catch (err: any) {
            alert('Failed to save: ' + err.message);
        } finally {
            setEditSaving(false);
        }
    };

    // ── Toggle / Delete ───────────────────────────────────────
    const toggleStatus = async (listing: Listing) => {
        const newStatus = listing.status === 'active' ? 'inactive' : 'active';
        await supabase.from('listings').update({ status: newStatus }).eq('id', listing.id);
        setListings(prev => prev.map(l => l.id === listing.id ? { ...l, status: newStatus } : l));
    };

    const deleteListing = async (id: string) => {
        if (!window.confirm('Delete this listing?')) return;
        await supabase.from('listings').delete().eq('id', id);
        setListings(prev => prev.filter(l => l.id !== id));
    };

    if (!canView) return (
        <div className="flex items-center justify-center h-64 text-slate-500">You don't have access to listings.</div>
    );

    return (
        <div className="max-w-4xl mx-auto space-y-6">
            {/* ── Add Form (vendor only) ── */}
            {canManage && (
                <div className="rounded-2xl border border-white/10 overflow-hidden" style={{ background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(16px)' }}>
                    <div style={{ height: '1px', background: 'linear-gradient(to right, #6366f1, #a855f7, #ec4899)' }} />
                    <div className="p-6">
                        <div className="flex items-center gap-3 mb-5">
                            <div className="p-2 bg-indigo-500/20 rounded-xl border border-indigo-500/30">
                                <Plus size={18} className="text-indigo-300" />
                            </div>
                            <h3 className="text-lg font-bold text-white">Add New Listing</h3>
                        </div>
                        {error && <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-sm text-red-400">{error}</div>}
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div className="grid gap-4" style={{ gridTemplateColumns: '1fr 1fr' }}>
                                <div>
                                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Title *</label>
                                    <input type="text" value={title} onChange={e => setTitle(e.target.value)} required
                                        className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/50 text-sm"
                                        placeholder="Product or service name" />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Price (PKR) *</label>
                                    <div className="relative">
                                        <DollarSign size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                                        <input type="number" value={price} onChange={e => setPrice(e.target.value)} required min="0" step="0.01"
                                            className="w-full pl-8 pr-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/50 text-sm"
                                            placeholder="0.00" />
                                    </div>
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Category</label>
                                <select value={categoryId} onChange={e => setCategoryId(e.target.value)}
                                    className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-indigo-500/50 text-sm appearance-none">
                                    <option value="" className="bg-slate-800">No category</option>
                                    {categories.map(c => <option key={c.id} value={c.id} className="bg-slate-800">{c.name}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Description</label>
                                <textarea value={description} onChange={e => setDescription(e.target.value)} rows={2}
                                    className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/50 text-sm resize-none"
                                    placeholder="Brief description of your listing..." />
                            </div>
                            <div className="flex justify-end">
                                <button type="submit" disabled={submitting}
                                    className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-500 font-semibold text-sm transition-all disabled:opacity-50 flex items-center gap-2">
                                    <Plus size={15} />
                                    {submitting ? 'Adding...' : 'Add Listing'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ── Listings Grid ── */}
            <div>
                <h3 className="text-base font-bold text-slate-300 mb-4 flex items-center gap-2">
                    <Package size={16} className="text-indigo-300" />
                    {canManage ? 'My Listings' : 'All Vendor Listings'}
                    <span className="text-xs bg-white/8 border border-white/10 px-2 py-0.5 rounded-full text-slate-400 font-normal">{listings.length}</span>
                </h3>
                {loading ? (
                    <div className="text-center py-12 text-slate-500 animate-pulse">Loading listings...</div>
                ) : listings.length === 0 ? (
                    <div className="text-center py-16 rounded-2xl border border-dashed border-white/10 text-slate-500">
                        <Package size={40} className="mx-auto mb-3 opacity-20" />
                        <p className="text-sm">{canManage ? 'You have no listings yet. Add your first one above.' : 'No listings available.'}</p>
                    </div>
                ) : (
                    <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
                        {listings.map(listing => {
                            const cat = categories.find(c => c.id === listing.category_id);
                            const isOwner = listing.vendor_id === user?.id;
                            const canEdit = isOwner || ['admin', 'owner', 'super_admin'].includes(activeRole ?? '');
                            const isEditing = editingId === listing.id;

                            return (
                                <div key={listing.id}
                                    className={`rounded-2xl border transition-all ${isEditing ? 'border-indigo-500/40 bg-slate-900/80' : 'border-white/8 bg-white/3 hover:bg-white/5'}`}
                                    style={{ backdropFilter: 'blur(8px)' }}>

                                    {isEditing ? (
                                        /* ── Inline Edit Form ── */
                                        <div className="p-5 space-y-3">
                                            <div className="flex items-center justify-between mb-1">
                                                <p className="text-xs font-bold text-indigo-300 uppercase tracking-wider">Editing Listing</p>
                                                <button onClick={cancelEdit} className="p-1 rounded-lg hover:bg-white/10 text-slate-500 hover:text-slate-300 transition-all">
                                                    <X size={14} />
                                                </button>
                                            </div>
                                            <div>
                                                <label className="block text-xs text-slate-500 mb-1">Title</label>
                                                <input type="text" value={editTitle} onChange={e => setEditTitle(e.target.value)}
                                                    className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white text-sm focus:outline-none focus:border-indigo-500/50"
                                                    autoFocus />
                                            </div>
                                            <div className="grid gap-3" style={{ gridTemplateColumns: '1fr 1fr' }}>
                                                <div>
                                                    <label className="block text-xs text-slate-500 mb-1">Price (PKR)</label>
                                                    <div className="relative">
                                                        <DollarSign size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                                                        <input type="number" value={editPrice} onChange={e => setEditPrice(e.target.value)} min="0" step="0.01"
                                                            className="w-full pl-7 pr-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white text-sm focus:outline-none focus:border-indigo-500/50" />
                                                    </div>
                                                </div>
                                                <div>
                                                    <label className="block text-xs text-slate-500 mb-1">Category</label>
                                                    <select value={editCategoryId} onChange={e => setEditCategoryId(e.target.value)}
                                                        className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white text-sm focus:outline-none appearance-none">
                                                        <option value="" className="bg-slate-800">None</option>
                                                        {categories.map(c => <option key={c.id} value={c.id} className="bg-slate-800">{c.name}</option>)}
                                                    </select>
                                                </div>
                                            </div>
                                            <div>
                                                <label className="block text-xs text-slate-500 mb-1">Description</label>
                                                <textarea value={editDescription} onChange={e => setEditDescription(e.target.value)} rows={2}
                                                    className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white text-sm focus:outline-none resize-none" />
                                            </div>
                                            <div className="flex justify-end gap-2 pt-1">
                                                <button onClick={cancelEdit}
                                                    className="px-4 py-2 text-xs text-slate-400 hover:text-white font-medium rounded-xl hover:bg-white/8 transition-all flex items-center gap-1.5">
                                                    <X size={13} /> Cancel
                                                </button>
                                                <button onClick={() => saveEdit(listing.id)} disabled={editSaving}
                                                    className="px-4 py-2 text-xs bg-indigo-600 text-white font-semibold rounded-xl hover:bg-indigo-500 transition-all disabled:opacity-50 flex items-center gap-1.5">
                                                    <Check size={13} /> {editSaving ? 'Saving...' : 'Save'}
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        /* ── Display Card ── */
                                        <div className="p-5">
                                            <div className="flex items-start justify-between gap-2 mb-3">
                                                <h4 className="font-semibold text-white text-base leading-snug">{listing.title}</h4>
                                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${listing.status === 'active' ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/20' : 'bg-slate-500/15 text-slate-400 border border-slate-500/20'}`}>
                                                    {listing.status}
                                                </span>
                                            </div>
                                            {listing.description && (
                                                <p className="text-sm text-slate-400 mb-3 leading-relaxed line-clamp-2">{listing.description}</p>
                                            )}
                                            <div className="flex items-center justify-between mt-auto">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="text-lg font-bold text-indigo-300">PKR {listing.price.toFixed(2)}</span>
                                                    {cat && (
                                                        <span className="text-xs flex items-center gap-1 bg-indigo-500/10 text-indigo-400 px-2 py-0.5 rounded-full border border-indigo-500/15">
                                                            <Tag size={10} /> {cat.name}
                                                        </span>
                                                    )}
                                                </div>
                                                {canEdit && (
                                                    <div className="flex items-center gap-1 shrink-0">
                                                        <button onClick={() => startEdit(listing)} title="Edit"
                                                            className="p-1.5 rounded-lg hover:bg-indigo-500/15 text-slate-500 hover:text-indigo-300 transition-all">
                                                            <Edit2 size={14} />
                                                        </button>
                                                        <button onClick={() => toggleStatus(listing)} title="Toggle status"
                                                            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition-all">
                                                            {listing.status === 'active' ? <ToggleRight size={18} className="text-emerald-400" /> : <ToggleLeft size={18} />}
                                                        </button>
                                                        <button onClick={() => deleteListing(listing.id)} title="Delete"
                                                            className="p-1.5 rounded-lg hover:bg-red-500/15 text-slate-500 hover:text-red-400 transition-all">
                                                            <Trash2 size={15} />
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
