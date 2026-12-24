import React, { useState } from 'react';
import { SESSION_COLORS } from '../../components/common/sessionColors';

const SessionItem = ({
    restoreCount,
    session,
    onDelete,
    onRestore,
    onRename,
    onRemoveTab,
    onUngroup,
    onCloseGroup,
    onAppendTab,
    onColorChange,

    // NEW PROPS
    groupStatus,
    onApplyDrift,
    onDismissDrift
}) => {

    const [isExpanded, setIsExpanded] = useState(false);
    const [showColorPicker, setShowColorPicker] = useState(false);

    const currentColor =
        SESSION_COLORS[session.color] || SESSION_COLORS.orange;

    // NEW: Check whether this session's Chrome group is open
    const isOpen = groupStatus?.isOpen;

    return (
        <div
            className={`group bg-slate-900/40 border border-slate-900
            hover:border-orange-500/20 rounded-xl p-3.5
            transition-all shadow-sm
            ${isOpen
                ? 'ring-1 ring-emerald-400/40 shadow-[0_0_12px_rgba(52,211,153,0.15)]'
                : ''
            }`}
        >

            {/* SESSION HEADER */}
            <div className="flex justify-between items-center">

                {/* Color dot trigger */}
                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        setShowColorPicker(!showColorPicker);
                    }}
                    className={`w-2.5 h-2.5 rounded-full ${currentColor.dot} shrink-0 hover:scale-125 transition-transform`}
                    title="Change color"
                />

                {/* Session title */}
                <div
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="cursor-pointer flex-1 min-w-0 pr-2"
                >

                    <div className="flex items-center min-w-0">

                        <h3 className="text-slate-200 font-bold text-xs truncate group-hover:text-orange-400/90 transition-colors tracking-wide">
                            {session?.title}
                        </h3>

                        {/* NEW: OPEN BADGE */}
                        {isOpen && (
                            <span className="text-[8px] text-emerald-400 font-mono ml-2 shrink-0">
                                ● OPEN
                            </span>
                        )}

                    </div>

                    <p className="text-slate-600 font-mono text-[8px] mt-0.5 uppercase tracking-tighter">
                        {session?.date} • {session?.tabCount} Anchors
                    </p>

                </div>

                {/* Rename and Delete */}
                <div className="flex gap-0.5">

                    <button
                        onClick={() => onRename(session.id)}
                        className="text-slate-600 hover:text-orange-400 p-1 transition-colors"
                        title="Rename session"
                    >
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="13"
                            height="13"
                            fill="currentColor"
                            viewBox="0 0 24 24"
                        >
                            <path d="M19.67 2.61c-.81-.81-2.14-.81-2.95 0L3.38 15.95c-.13.13-.22.29-.26.46l-1.09 4.34c-.08.34.01.7.26.95.19.19.45.29.71.29.08 0 .16 0 .24-.03l4.34-1.09c.18-.04.34-.13.46-.26L21.38 7.27c.81-.81.81-2.14 0-2.95L19.66 2.6ZM6.83 19.01l-2.46.61.61-2.46 9.96-9.94 1.84 1.84zM19.98 5.86 18.2 7.64 16.36 5.8l1.78-1.78s.09-.03.12 0l1.72 1.72s.03.09 0 .12" />
                        </svg>
                    </button>

                    <button
                        onClick={() => onDelete(session.id)}
                        className="text-slate-600 hover:text-red-400 p-1 transition-colors"
                        title="Delete session"
                    >
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="13"
                            height="13"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2.5}
                                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                            />
                        </svg>
                    </button>

                </div>
            </div>

            {/* NEW: GROUP DRIFT BANNER */}
            {groupStatus?.drift && (
                <div className="mt-2 p-2 rounded-lg border border-amber-500/30 bg-amber-500/5 text-[10px] text-amber-200">

                    <p>
                        Browser group changed
                        (+{groupStatus.added.length} / −{groupStatus.removed.length}).
                        Update saved version?
                    </p>

                    <div className="flex gap-3 mt-1.5">

                        <button
                            onClick={() => onApplyDrift?.(session)}
                            className="font-bold text-amber-300 hover:text-amber-200"
                        >
                            Update
                        </button>

                        <button
                            onClick={() => onDismissDrift?.(session)}
                            className="text-slate-400 hover:text-slate-200"
                        >
                            Ignore
                        </button>

                    </div>
                </div>
            )}

            {/* COLOR PICKER */}
            {showColorPicker && (
                <div className="flex gap-2 mt-2 p-2 bg-slate-950/60 rounded-lg border border-slate-800/50 animate-fade-in">

                    {Object.entries(SESSION_COLORS).map(([name, { dot }]) => (

                        <button
                            key={name}
                            onClick={(e) => {
                                e.stopPropagation();
                                onColorChange(session.id, name);
                                setShowColorPicker(false);
                            }}
                            className={`w-5 h-5 rounded-full ${dot} hover:scale-125 transition-transform ${
                                session.color === name
                                    ? 'ring-2 ring-white/60'
                                    : ''
                            }`}
                            title={name}
                        />

                    ))}

                </div>
            )}

            {/* EXPANDED SESSION */}
            {isExpanded && (

                <div className="mt-3 pt-3 border-t border-slate-900 space-y-1.5 animate-fade-in">

                    {/* SAVED TABS */}
                    {session?.tabs?.map((tab, i) => (

                        <div
                            key={tab.id || i}
                            className="flex justify-between items-center group/tab bg-slate-950/40 px-2 py-1 rounded-lg border border-transparent hover:border-slate-900"
                        >

                            <span className="text-[10px] text-slate-400 truncate max-w-[78%] font-sans tracking-tight">
                                {tab.title || tab.url}
                            </span>

                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onRemoveTab(session.id, tab.url);
                                }}
                                className="text-red-400/70 hover:text-red-400 text-[9px] uppercase font-mono tracking-tighter opacity-0 group-hover/tab:opacity-100 transition-opacity"
                            >
                                Banish
                            </button>

                        </div>

                    ))}

                    {/* RESTORE COUNT */}
                    {restoreCount > 0 && (

                        <span className="text-[8px] text-amber-500/60 font-mono">
                            ⟳ {restoreCount}x restored
                        </span>

                    )}

                    {/* APPEND ACTIVE TAB */}
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            onAppendTab(session.id);
                        }}
                        className="text-[9px] text-amber-500 border border-amber-500/20 bg-amber-500/5 hover:bg-amber-500 hover:text-white transition-all py-1.5 rounded-lg font-mono font-bold tracking-wider uppercase mb-1"
                    >
                        + Append Active Tab to This Timeline
                    </button>

                    {/* ACTION BUTTONS */}
                    <div className="flex flex-col gap-1.5 mt-4">

                        {/* NEW: DYNAMIC RESTORE LABEL */}
                        <button
                            onClick={() => onRestore(session.id)}
                            className="text-[10px] bg-linear-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 py-2 rounded-xl font-bold uppercase tracking-wider transition-all shadow-sm"
                        >
                            {isOpen
                                ? 'Focus Open Group'
                                : 'Manifest Reality'
                            }
                        </button>

                        <div className="grid grid-cols-2 gap-1.5">

                            <button
                                onClick={() => onUngroup(session.id)}
                                className="text-[9px] bg-slate-900 border border-slate-800 text-slate-300 py-1.5 rounded-xl font-bold uppercase tracking-wider hover:bg-slate-800 transition-colors"
                            >
                                Sever Group
                            </button>

                            <button
                                onClick={() => onCloseGroup(session.id)}
                                className="text-[9px] bg-red-950/20 text-red-400 py-1.5 rounded-xl font-bold uppercase tracking-wider border border-red-900/30 hover:bg-red-950/40 transition-colors"
                            >
                                Collapse Cores
                            </button>

                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default SessionItem;