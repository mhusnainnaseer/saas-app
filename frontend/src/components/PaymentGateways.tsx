import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAppContext } from '../context/AppContext';
import { PaymentGateway } from '../types';
import { Plus, Trash2, CreditCard, ToggleLeft, ToggleRight, Zap } from 'lucide-react';

const GATEWAY_TYPES = ['Credit Card', 'Bank Transfer', 'JazzCash', 'EasyPaisa', 'Stripe', 'PayPal', 'Custom'];

export default function PaymentGateways() {
    const { activeOrgId } = useAppContext();
    const [gateways, setGateways] = useState<PaymentGateway[]>([]);
    const [loading, setLoading] = useState(true);
    const [name, setName] = useState('');
    const [type, setType] = useState(GATEWAY_TYPES[0]);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = async () => {
        if (!activeOrgId) return;
        setLoading(true);
        const { data } = await supabase
            .from('payment_gateways')
            .select('*')
            .eq('org_id', activeOrgId)
            .order('created_at', { ascending: false });
        if (data) setGateways(data);
        setLoading(false);
    };

    useEffect(() => { load(); }, [activeOrgId]);

    const handleAdd = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim() || !activeOrgId) return;
        setSubmitting(true);
        setError(null);
        try {
            const { error: err } = await supabase.from('payment_gateways').insert({
                org_id: activeOrgId,
                name: name.trim(),
                type,
                is_active: true,
            });
            if (err) throw err;
            setName('');
            load();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setSubmitting(false);
        }
    };

    const toggleActive = async (gw: PaymentGateway) => {
        await supabase.from('payment_gateways').update({ is_active: !gw.is_active }).eq('id', gw.id);
        setGateways(prev => prev.map(g => g.id === gw.id ? { ...g, is_active: !g.is_active } : g));
    };

    const deleteGateway = async (id: string) => {
        if (!window.confirm('Remove this payment gateway?')) return;
        await supabase.from('payment_gateways').delete().eq('id', id);
        setGateways(prev => prev.filter(g => g.id !== id));
    };

    const activeCount = gateways.filter(g => g.is_active).length;

    return (
        <div className="max-w-3xl mx-auto space-y-6">
            {/* Add Form */}
            <div className="rounded-2xl border border-white/10 overflow-hidden" style={{ background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(16px)' }}>
                <div style={{ height: '1px', background: 'linear-gradient(to right, #6366f1, #a855f7, #ec4899)' }} />
                <div className="p-6">
                    <div className="flex items-center gap-3 mb-5">
                        <div className="p-2 bg-indigo-500/20 rounded-xl border border-indigo-500/30">
                            <Plus size={18} className="text-indigo-300" />
                        </div>
                        <h3 className="text-lg font-bold text-white">Add Payment Gateway</h3>
                    </div>
                    {error && <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-sm text-red-400">{error}</div>}
                    <form onSubmit={handleAdd} className="flex flex-col md:flex-row gap-3">
                        <div style={{ flex: '1 1 0%', minWidth: 0 }}>
                            <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Gateway Name</label>
                            <input type="text" value={name} onChange={e => setName(e.target.value)} required
                                className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/50 text-sm"
                                placeholder="e.g. JazzCash Production" />
                        </div>
                        <div style={{ width: '180px', flexShrink: 0 }}>
                            <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Type</label>
                            <select value={type} onChange={e => setType(e.target.value)}
                                className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-indigo-500/50 text-sm appearance-none">
                                {GATEWAY_TYPES.map(t => <option key={t} value={t} className="bg-slate-800">{t}</option>)}
                            </select>
                        </div>
                        <div className="flex items-end">
                            <button type="submit" disabled={submitting || !name.trim()}
                                className="w-full md:w-auto px-6 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-500 font-semibold text-sm transition-all disabled:opacity-50 flex items-center gap-2 whitespace-nowrap">
                                <Plus size={15} /> Add
                            </button>
                        </div>
                    </form>
                </div>
            </div>

            {/* Stats bar */}
            <div className="flex items-center gap-4 px-1">
                <div className="flex items-center gap-2 text-sm text-slate-400">
                    <CreditCard size={16} className="text-indigo-300" />
                    <span>{gateways.length} gateways configured</span>
                </div>
                <div className="flex items-center gap-2 text-sm text-emerald-400">
                    <Zap size={14} />
                    <span>{activeCount} active</span>
                </div>
            </div>

            {/* Gateway List */}
            {loading ? (
                <div className="text-center py-12 text-slate-500 animate-pulse">Loading gateways...</div>
            ) : gateways.length === 0 ? (
                <div className="text-center py-16 rounded-2xl border border-dashed border-white/10">
                    <CreditCard size={40} className="mx-auto mb-3 text-slate-600 opacity-40" />
                    <p className="text-sm text-slate-500">No payment gateways configured yet.</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {gateways.map(gw => (
                        <div key={gw.id} className="flex items-center gap-4 p-4 rounded-2xl border border-white/8 bg-white/3 hover:bg-white/5 transition-all">
                            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/20 flex items-center justify-center shrink-0">
                                <CreditCard size={18} className="text-indigo-300" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="font-semibold text-white">{gw.name}</p>
                                <p className="text-xs text-slate-500 mt-0.5">{gw.type}</p>
                            </div>
                            <div className="flex items-center gap-3">
                                <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${gw.is_active ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/20' : 'bg-slate-500/15 text-slate-400 border border-slate-600/20'}`}>
                                    {gw.is_active ? 'Active' : 'Inactive'}
                                </span>
                                <button onClick={() => toggleActive(gw)} title="Toggle"
                                    className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition-all">
                                    {gw.is_active
                                        ? <ToggleRight size={22} className="text-emerald-400" />
                                        : <ToggleLeft size={22} />}
                                </button>
                                <button onClick={() => deleteGateway(gw.id)} title="Remove"
                                    className="p-1.5 rounded-lg hover:bg-red-500/15 text-slate-500 hover:text-red-400 transition-all">
                                    <Trash2 size={16} />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
