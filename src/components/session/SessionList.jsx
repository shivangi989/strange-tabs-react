import React from 'react';
import SessionItem from './SessionItem';

export default function SessionList({
    sessions,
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
    onDismissDrift,
    onRevertDrift,
    onOpenTab
}) {

    if (sessions.length === 0) {
        return (
            <div className="text-center py-12 bg-slate-900/10 border border-dashed border-slate-900 rounded-2xl">

                <p className="text-slate-600 text-[11px] uppercase font-mono tracking-widest mb-1">
                    No Portals Active
                </p>

                <p className="text-slate-700 text-[9px] px-6 leading-relaxed">
                    No custom anchors have been configured in this segment of the timeline matrix.
                </p>

            </div>
        );
    }

    return (
        <div className="space-y-3 pr-0.5">

            {sessions.map(session => (

                <SessionItem
                    key={session.id}

                    session={session}
                    restoreCount={session.restoreCount}

                    onDelete={onDelete}
                    onRestore={onRestore}
                    onRename={onRename}
                    onRemoveTab={onRemoveTab}
                    onUngroup={onUngroup}
                    onCloseGroup={onCloseGroup}
                    onAppendTab={onAppendTab}
                    onColorChange={onColorChange}

                    // NEW: Pass status for this specific session
                    groupStatus={groupStatus?.[session.id]}

                    // NEW: Pass group synchronization handlers
                    onApplyDrift={onApplyDrift}
                    onDismissDrift={onDismissDrift}
                    onRevertDrift={onRevertDrift}  
                    onOpenTab={onOpenTab}
                />

            ))}

        </div>
    );
}