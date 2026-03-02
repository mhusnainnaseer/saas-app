import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { Thread, Message } from '../types';
import { Send, Hash, Edit2, Trash2, X, Check } from 'lucide-react';
import { format } from 'date-fns';

// ─── Long Press Hook ──────────────────────────────────────────────
function useLongPress(callback: () => void, ms = 500) {
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const start = useCallback((e: React.MouseEvent | React.TouchEvent) => {
        // Don't trigger on right-click
        if ('button' in e && e.button !== 0) return;
        e.preventDefault();
        timerRef.current = setTimeout(callback, ms);
    }, [callback, ms]);

    const cancel = useCallback(() => {
        if (timerRef.current) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
        }
    }, []);

    return {
        onMouseDown: start,
        onMouseUp: cancel,
        onMouseLeave: cancel,
        onTouchStart: start,
        onTouchEnd: cancel,
    };
}

// ─── Component ────────────────────────────────────────────────────
export default function ChatView() {
    const { activeOrgId, activeRole, activeTeamId } = useAppContext();
    const { user } = useAuth();

    const [threads, setThreads] = useState<Thread[]>([]);
    const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
    const [messages, setMessages] = useState<Message[]>([]);
    const [newMessage, setNewMessage] = useState('');
    const [loading, setLoading] = useState(true);
    const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
    const [editContent, setEditContent] = useState('');
    const [contextMenuMsgId, setContextMenuMsgId] = useState<string | null>(null);

    const messagesEndRef = useRef<HTMLDivElement>(null);

    // Close context menu on outside click
    useEffect(() => {
        const handler = () => setContextMenuMsgId(null);
        document.addEventListener('click', handler);
        return () => document.removeEventListener('click', handler);
    }, []);

    // Reset active thread when team changes
    useEffect(() => {
        setActiveThreadId(null);
        setThreads([]);
    }, [activeTeamId]);

    // Load threads for the active team (or all org threads if no team selected)
    useEffect(() => {
        if (!activeOrgId) return;
        const loadThreads = async () => {
            let query = supabase
                .from('threads')
                .select('*')
                .eq('org_id', activeOrgId)
                .order('created_at', { ascending: false });

            // Filter by team if one is selected
            if (activeTeamId) {
                query = query.eq('team_id', activeTeamId);
            }

            const { data } = await query;

            if (data) {
                setThreads(data);
                if (data.length > 0) {
                    setActiveThreadId(data[0].id);
                }
            }
            setLoading(false);
        };
        loadThreads();
    }, [activeOrgId, activeTeamId]);

    // Load messages & realtime
    useEffect(() => {
        if (!activeThreadId || !activeOrgId) return;

        const loadMessages = async () => {
            const { data } = await supabase
                .from('messages')
                .select(`*, users!messages_sender_id_fkey ( display_name, email )`)
                .eq('thread_id', activeThreadId)
                .order('created_at', { ascending: true });

            if (data) setMessages(data);
            scrollToBottom();
        };

        loadMessages();

        const channel = supabase
            .channel(`room:${activeThreadId}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `thread_id=eq.${activeThreadId}` },
                (payload) => {
                    supabase.from('messages').select('*, users!messages_sender_id_fkey(display_name, email)').eq('id', payload.new.id).single()
                        .then(({ data }) => { if (data) { setMessages(prev => [...prev, data as Message]); scrollToBottom(); } });
                })
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `thread_id=eq.${activeThreadId}` },
                (payload) => {
                    setMessages(prev => prev.map(msg => msg.id === payload.new.id ? { ...msg, ...payload.new } as Message : msg));
                })
            .subscribe();

        return () => { supabase.removeChannel(channel); };
    }, [activeThreadId, activeOrgId]);

    const scrollToBottom = () => {
        setTimeout(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, 100);
    };

    const startEditing = (msg: Message) => {
        setContextMenuMsgId(null);
        setEditingMsgId(msg.id);
        setEditContent(msg.content);
    };

    const cancelEditing = () => { setEditingMsgId(null); setEditContent(''); };

    const submitEdit = async (msgId: string) => {
        if (!editContent.trim()) return;
        try {
            const { error } = await supabase.rpc('edit_message', { p_message_id: msgId, p_content: editContent.trim() });
            if (error) throw error;
            cancelEditing();
        } catch (err: any) { alert('Failed to edit: ' + err.message); }
    };

    const deleteMessage = async (msgId: string) => {
        setContextMenuMsgId(null);
        if (!window.confirm('Delete this message?')) return;
        try {
            const { error } = await supabase.rpc('delete_message', { p_message_id: msgId });
            if (error) throw error;
        } catch (err: any) { alert('Failed to delete: ' + err.message); }
    };

    const sendMessage = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newMessage.trim() || !activeThreadId || !activeOrgId || !user) return;
        const content = newMessage.trim();
        setNewMessage('');
        try {
            const { error } = await supabase.from('messages').insert({ thread_id: activeThreadId, org_id: activeOrgId, sender_id: user.id, content });
            if (error) throw error;
        } catch (err: any) { alert('Failed to send: ' + err.message); }
    };

    if (loading) return <div className="p-8 text-center text-slate-400">Loading chat...</div>;

    return (
        <div className="flex h-full glass-panel rounded-2xl border border-white/10 shadow-xl overflow-hidden shadow-indigo-500/10">
            {/* ── Channels Sidebar ── */}
            <div className="w-60 border-r border-white/5 bg-black/10 flex flex-col shrink-0">
                <div className="px-5 py-4 border-b border-white/5">
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Channels</p>
                </div>
                <div className="flex-1 overflow-y-auto p-2 space-y-0.5 scroller">
                    {threads.map(thread => (
                        <button
                            key={thread.id}
                            onClick={() => setActiveThreadId(thread.id)}
                            className={`w-full text-left px-3 py-2.5 rounded-lg flex items-center gap-2.5 text-sm transition-all duration-150 ${activeThreadId === thread.id
                                ? 'bg-indigo-500/20 text-white font-semibold border border-indigo-500/20'
                                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'}`}
                        >
                            <Hash size={15} className={activeThreadId === thread.id ? 'text-indigo-300' : 'text-slate-600'} />
                            <span className="truncate">{thread.title}</span>
                        </button>
                    ))}
                    {threads.length === 0 && (
                        <p className="p-4 text-xs text-slate-500 text-center italic">No channels yet. Create a team first.</p>
                    )}
                </div>
            </div>

            {/* ── Main Chat Area ── */}
            <div className="flex-1 flex flex-col min-w-0">
                {/* Header */}
                <div className="px-5 py-3.5 border-b border-white/5 bg-black/20 backdrop-blur-sm flex items-center gap-3 shrink-0">
                    <div className="p-1.5 bg-indigo-500/20 rounded-md border border-indigo-500/20">
                        <Hash size={16} className="text-indigo-300" />
                    </div>
                    <span className="font-bold text-white text-base">
                        {threads.find(t => t.id === activeThreadId)?.title || 'Select a channel'}
                    </span>
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto px-4 py-5 space-y-1 scroller">
                    {messages.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-500">
                            <Hash size={40} className="opacity-20" />
                            <p className="text-sm italic">No messages yet — say hello!</p>
                        </div>
                    ) : (
                        messages.map((msg, index) => {
                            const isMe = msg.sender_id === user?.id;
                            const prevMsg = messages[index - 1];
                            const nextMsg = messages[index + 1];
                            const showHeader = index === 0 || prevMsg.sender_id !== msg.sender_id || (new Date(msg.created_at).getTime() - new Date(prevMsg.created_at).getTime()) > 5 * 60 * 1000;
                            const isLast = !nextMsg || nextMsg.sender_id !== msg.sender_id;
                            const canEdit = isMe && !msg.deleted_at;
                            const canDelete = (isMe || activeRole === 'admin' || activeRole === 'owner' || activeRole === 'super_admin') && !msg.deleted_at;
                            const showContextMenu = contextMenuMsgId === msg.id;

                            return (
                                <MessageBubble
                                    key={msg.id}
                                    msg={msg}
                                    isMe={isMe}
                                    showHeader={showHeader}
                                    isLast={isLast}
                                    canEdit={canEdit}
                                    canDelete={canDelete}
                                    showContextMenu={showContextMenu}
                                    editingMsgId={editingMsgId}
                                    editContent={editContent}
                                    onLongPress={() => { if (canEdit || canDelete) setContextMenuMsgId(msg.id); }}
                                    onContextMenuClose={() => setContextMenuMsgId(null)}
                                    onStartEdit={() => startEditing(msg)}
                                    onDelete={() => deleteMessage(msg.id)}
                                    onEditChange={setEditContent}
                                    onEditSubmit={() => submitEdit(msg.id)}
                                    onEditCancel={cancelEditing}
                                />
                            );
                        })
                    )}
                    <div ref={messagesEndRef} />
                </div>

                {/* Input */}
                <div className="px-4 py-3 bg-black/20 border-t border-white/5 shrink-0">
                    <form onSubmit={sendMessage} className="flex items-center gap-2 max-w-4xl mx-auto">
                        <div className="flex-1 relative">
                            <input
                                type="text"
                                value={newMessage}
                                onChange={e => setNewMessage(e.target.value)}
                                placeholder={activeThreadId ? 'Message the channel...' : 'Select a channel to start messaging'}
                                className="w-full pl-5 pr-14 py-3 bg-white/5 border border-white/10 rounded-2xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/50 focus:bg-white/8 transition-all text-sm"
                                disabled={!activeThreadId}
                            />
                            <button
                                type="submit"
                                disabled={!newMessage.trim() || !activeThreadId}
                                className="absolute right-2 top-1.5 bottom-1.5 px-3 bg-indigo-600 text-white rounded-xl hover:bg-indigo-500 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center justify-center"
                            >
                                <Send size={16} />
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}

// ─── Message Bubble Sub-Component ─────────────────────────────────
interface BubbleProps {
    msg: Message;
    isMe: boolean;
    showHeader: boolean;
    isLast: boolean;
    canEdit: boolean;
    canDelete: boolean;
    showContextMenu: boolean;
    editingMsgId: string | null;
    editContent: string;
    onLongPress: () => void;
    onContextMenuClose: () => void;
    onStartEdit: () => void;
    onDelete: () => void;
    onEditChange: (v: string) => void;
    onEditSubmit: () => void;
    onEditCancel: () => void;
}

function MessageBubble({ msg, isMe, showHeader, isLast, canEdit, canDelete, showContextMenu, editingMsgId, editContent, onLongPress, onContextMenuClose, onStartEdit, onDelete, onEditChange, onEditSubmit, onEditCancel }: BubbleProps) {
    const longPressHandlers = useLongPress(onLongPress, 500);
    const isEditing = editingMsgId === msg.id;

    // Get initials for avatar
    const name = msg.users?.display_name || msg.users?.email || '?';
    const initials = name.charAt(0).toUpperCase();

    // Bubble border radius based on position in group
    const myRadius = `rounded-2xl ${isLast ? 'rounded-br-sm' : ''}`;
    const otherRadius = `rounded-2xl ${isLast ? 'rounded-bl-sm' : ''}`;

    return (
        <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} ${showHeader ? 'mt-4' : 'mt-0.5'}`}>
            {/* Sender name + time */}
            {showHeader && (
                <div className={`flex items-center gap-2 mb-1.5 px-1 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                    {/* Avatar */}
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${isMe ? 'bg-indigo-600' : 'bg-slate-700'} text-white`}>
                        {initials}
                    </div>
                    <span className="font-semibold text-sm text-slate-300">{name}</span>
                    <span className="text-xs text-slate-500">{format(new Date(msg.created_at), 'h:mm a')}</span>
                </div>
            )}

            {/* Bubble area */}
            <div className={`relative flex items-end gap-1.5 max-w-[75%] ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                {/* Small avatar placeholder for non-first messages to keep alignment */}
                <div className="w-7 shrink-0" />

                {/* Bubble */}
                <div className="relative">
                    {msg.deleted_at ? (
                        <div className="px-4 py-2.5 rounded-2xl bg-white/5 border border-white/5 text-slate-500 italic text-sm">
                            Message removed
                        </div>
                    ) : isEditing ? (
                        <div
                            className="bg-slate-900 border border-white/15 rounded-2xl p-3 shadow-xl"
                            style={{ minWidth: '260px' }}
                            onClick={e => e.stopPropagation()}
                        >
                            <input
                                type="text"
                                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white text-sm focus:outline-none focus:border-indigo-500 transition-all"
                                value={editContent}
                                onChange={e => onEditChange(e.target.value)}
                                autoFocus
                                onKeyDown={e => { if (e.key === 'Enter') onEditSubmit(); if (e.key === 'Escape') onEditCancel(); }}
                            />
                            <div className="flex justify-end gap-2 mt-2">
                                <button onClick={onEditCancel} className="text-xs text-slate-400 hover:text-white font-medium px-3 py-1.5 rounded-lg hover:bg-white/10 transition-colors flex items-center gap-1">
                                    <X size={12} /> Cancel
                                </button>
                                <button onClick={onEditSubmit} className="text-xs bg-indigo-600 text-white px-3 py-1.5 rounded-lg hover:bg-indigo-500 font-medium transition-colors flex items-center gap-1">
                                    <Check size={12} /> Save
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div
                            {...longPressHandlers}
                            onClick={e => e.stopPropagation()}
                            className={`px-4 py-2.5 text-[14.5px] leading-relaxed select-none cursor-pointer active:scale-[0.98] transition-transform
                                ${isMe
                                    ? `bg-indigo-600 text-white ${myRadius}`
                                    : `bg-white/8 border border-white/8 text-slate-100 ${otherRadius}`
                                }`}
                            style={{ backdropFilter: 'blur(8px)', userSelect: 'none', WebkitUserSelect: 'none' }}
                        >
                            {msg.content}
                            {msg.edited_at && <span className="text-[10px] opacity-50 ml-2">(edited)</span>}
                        </div>
                    )}

                    {/* Context menu (appears on long press) */}
                    {showContextMenu && !isEditing && !msg.deleted_at && (
                        <div
                            className={`absolute z-50 bottom-full mb-2 ${isMe ? 'right-0' : 'left-0'} bg-slate-900 border border-white/15 rounded-xl shadow-2xl shadow-black/50 overflow-hidden flex`}
                            onClick={e => e.stopPropagation()}
                        >
                            {canEdit && (
                                <button
                                    onClick={onStartEdit}
                                    className="flex items-center gap-2 px-4 py-2.5 text-sm text-slate-200 hover:bg-indigo-600/80 hover:text-white transition-colors"
                                >
                                    <Edit2 size={14} />
                                    Edit
                                </button>
                            )}
                            {canDelete && (
                                <button
                                    onClick={onDelete}
                                    className="flex items-center gap-2 px-4 py-2.5 text-sm text-red-400 hover:bg-red-500/20 hover:text-red-300 transition-colors"
                                >
                                    <Trash2 size={14} />
                                    Delete
                                </button>
                            )}
                            <button
                                onClick={onContextMenuClose}
                                className="flex items-center px-3 py-2.5 text-slate-500 hover:text-slate-300 hover:bg-white/5 transition-colors border-l border-white/10"
                            >
                                <X size={14} />
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Timestamp on my messages (shown below, subtle) */}
            {isMe && isLast && !isEditing && (
                <span className="text-[10px] text-slate-600 mt-1 pr-8">{format(new Date(msg.created_at), 'h:mm a')}</span>
            )}
        </div>
    );
}
