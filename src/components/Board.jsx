import React, { useEffect, useState } from 'react';
import { Lock, StickyNote, Undo2, Eye, EyeOff, RotateCcw } from 'lucide-react';
import { NEW_CLASS_NAMES } from '../hwpx/index.js';
import { OriginBadge } from './ui.jsx';
import { joinsPair, recordMove } from '../separation.js';

const avgRank = (list) => {
    const ranked = list.filter(s => s.rank > 0);
    if (!ranked.length) return '-';
    return (ranked.reduce((a, s) => a + s.rank, 0) / ranked.length).toFixed(1);
};

const Board = ({
    config, processedData, commit, toast, hideNames, setHideNames,
    undo, canUndo, setConfirm, displayName, openSeparation,
}) => {
    const [selectedId, setSelectedId] = useState(null);
    const [dragId, setDragId] = useState(null);
    const [dragOver, setDragOver] = useState(null);
    const [popover, setPopover] = useState(null); // { id, x, y }

    const classNames = NEW_CLASS_NAMES.slice(0, config.totalNewClasses);
    // 새 반이 9개 이상이면 열을 좁혀 12개 반도 한 화면에 들어오게 한다.
    const dense = classNames.length >= 9;
    const all = processedData.allAssigned;
    const byId = (id) => all.find(s => s.id === id);

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape') {
                setSelectedId(null);
                setPopover(null);
            }
        };
        const close = () => setPopover(null);
        window.addEventListener('keydown', onKey);
        window.addEventListener('resize', close);
        document.addEventListener('scroll', close, true);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', close);
            document.removeEventListener('scroll', close, true);
        };
    }, []);

    useEffect(() => {
        if (!popover) return undefined;
        const onDown = (e) => {
            if (!e.target.closest('.popover') && !e.target.closest('.memo-btn')) setPopover(null);
        };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [popover]);

    const tryMove = (moves) => {
        const destinations = new Map(moves);
        if (joinsPair(processedData.pairChecks, destinations)) {
            toast('분리할 두 학생이 같은 반이 돼요. 다른 반이나 학생을 골라 주세요.', { type: 'error' });
            return false;
        }
        commit(prev => recordMove(prev, all, destinations));
        return true;
    };

    const moveTo = (student, target) => {
        if (!student || student.newClass === target) return;
        if (!tryMove([[student.id, target]])) return;
        toast(`${displayName(student)} 학생을 ${target}반으로 옮겼어요.`, { undo: true });
    };

    const onChipClick = (student) => {
        setPopover(null);
        if (selectedId === null) {
            setSelectedId(student.id);
            return;
        }
        if (selectedId === student.id) {
            setSelectedId(null);
            return;
        }
        const first = byId(selectedId);
        if (!first) {
            setSelectedId(student.id);
            return;
        }
        if (first.newClass === student.newClass) {
            toast('같은 반 학생끼리는 맞바꿀 수 없어요. 다른 반 학생을 골라 주세요.', { type: 'error' });
            setSelectedId(student.id);
            return;
        }
        if (!tryMove([[first.id, student.newClass], [student.id, first.newClass]])) return;
        setSelectedId(null);
        toast(`${displayName(first)} ↔ ${displayName(student)} 맞바꿨어요.`, { undo: true });
    };

    const openMemo = (e, student) => {
        e.stopPropagation();
        if (popover?.id === student.id) {
            setPopover(null);
            return;
        }
        const r = e.currentTarget.getBoundingClientRect();
        const x = Math.min(r.left, window.innerWidth - 300);
        const y = r.bottom + 260 > window.innerHeight ? Math.max(8, r.top - 220) : r.bottom + 6;
        setPopover({ id: student.id, x, y });
    };

    const unpin = (student) => {
        commit(prev => prev.map(s => (s.id === student.id ? { ...s, manualClass: null } : s)));
        setPopover(null);
        toast(`${displayName(student)} 학생의 고정을 풀었어요.`, { undo: true });
    };

    const resetManual = () => {
        setConfirm({
            title: '옮긴 학생을 모두 되돌릴까요?',
            message: '직접 옮기거나 맞바꾼 학생을 모두 자동 배정 자리로 돌려놓아요.',
            confirmLabel: '모두 되돌리기',
            onConfirm: () => {
                setConfirm(null);
                commit(prev => prev.map(s => ({ ...s, manualClass: null })));
                toast('자동 배정으로 되돌렸어요.', { undo: true });
            },
        });
    };

    const totals = classNames.map(c => processedData.stats[c]?.total || 0);
    const boysTotal = all.filter(s => s.gender === 'M').length;
    const manualCount = all.filter(s => s.isManual).length;
    const adjusted = all.filter(s => !s.isManual && s.newClass !== s.autoClass).length;
    const conflicts = processedData.pairChecks.filter(p => p.status === 'conflict').length;
    const gap = totals.length ? Math.max(...totals) - Math.min(...totals) : 0;

    const renderChip = (s) => (
        <div
            key={s.id}
            className={`chip ${selectedId === s.id ? 'is-selected' : ''} ${dragId === s.id ? 'is-dragging' : ''} ${s.isTransfer ? 'is-transfer' : ''}`}
            draggable
            role="button"
            tabIndex={0}
            aria-pressed={selectedId === s.id}
            onDragStart={(e) => { setDragId(s.id); setPopover(null); e.dataTransfer.effectAllowed = 'move'; }}
            onDragEnd={() => { setDragId(null); setDragOver(null); }}
            onClick={() => onChipClick(s)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onChipClick(s); } }}
        >
            <OriginBadge classNum={s.originalClass} />
            <span className="chip-name">{displayName(s)}</span>
            {s.isTransfer && <span className="tag tag-warn">전출</span>}
            {s.isManual && <Lock size={13} className="chip-lock" aria-label="고정됨" />}
            {(s.note || s.isManual) && (
                <button
                    type="button"
                    className="memo-btn"
                    aria-label="자세히 보기"
                    onClick={(e) => openMemo(e, s)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); }}
                >
                    <StickyNote size={14} className={s.note ? '' : 'faint'} />
                </button>
            )}
            <span className="chip-rank">{s.rank || '-'}</span>
        </div>
    );

    const pop = popover ? byId(popover.id) : null;

    return (
        <div className="board-wrap">
            <div className="toolbar">
                <div className="toolbar-left">
                    <h2 className="section-title">전체 조정</h2>
                    <span className="muted">
                        모두 {all.length}명 · 남 {boysTotal} · 여 {all.length - boysTotal} · 옮긴 학생 {manualCount}명 · 반별 인원 차 {gap}명
                        {adjusted > 0 && ` · 자동 조정 ${adjusted}명`}
                    </span>
                </div>
                <div className="toolbar-right">
                    <button type="button" className={`btn btn-ghost ${hideNames ? 'is-on' : ''}`} onClick={() => setHideNames(v => !v)}>
                        {hideNames ? <EyeOff size={16} /> : <Eye size={16} />}
                        {hideNames ? '이름 보이기' : '이름 가리기'}
                    </button>
                    <button type="button" className="btn btn-ghost" disabled={!canUndo} onClick={undo}>
                        <Undo2 size={16} /> 되돌리기
                    </button>
                    <button type="button" className="btn btn-ghost" disabled={!manualCount} onClick={resetManual}>
                        <RotateCcw size={16} /> 옮긴 학생 모두 되돌리기
                    </button>
                </div>
            </div>
            <p className="muted board-hint">
                {selectedId !== null
                    ? `${displayName(byId(selectedId) || {})} 학생을 골랐어요. 맞바꿀 다른 반 학생을 눌러 주세요. (ESC로 취소)`
                    : '학생을 끌어서 다른 반에 놓거나, 두 학생을 차례로 눌러 맞바꿔요. 옮긴 학생은 자물쇠로 표시돼요.'}
            </p>

            {conflicts > 0 && (
                <div className="check-box row-gap" role="alert">
                    <strong>분리할 학생 {conflicts}쌍이 같은 반에 있어요.</strong>
                    새 반 수를 확인하거나 고정한 학생을 옮겨 주세요.
                    <button type="button" className="btn-link" onClick={openSeparation}>분리 배정 확인</button>
                </div>
            )}

            {all.length === 0 ? (
                <div className="panel empty-board">명단을 먼저 넣어 주세요. [1. 명단 입력]에서 넣을 수 있어요.</div>
            ) : (
                <div
                    className={`board ${dense ? 'is-dense' : ''}`}
                    style={{ gridTemplateColumns: `repeat(${classNames.length}, minmax(${dense ? 104 : 150}px, 1fr))` }}
                >
                    {classNames.map(c => {
                        const list = all.filter(s => s.newClass === c);
                        const boys = list.filter(s => s.gender === 'M');
                        const girls = list.filter(s => s.gender === 'F');
                        const st = processedData.stats[c];
                        return (
                            <section
                                key={c}
                                className={`board-col ${dragOver === c ? 'is-over' : ''}`}
                                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDragOver(c); }}
                                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(null); }}
                                onDrop={(e) => {
                                    e.preventDefault();
                                    setDragOver(null);
                                    if (dragId !== null) moveTo(byId(dragId), c);
                                    setDragId(null);
                                }}
                            >
                                <header className="board-col-head">
                                    <div className="board-col-title">
                                        <strong>{c}반</strong>
                                        <span>{st?.total || 0}명</span>
                                    </div>
                                    <div className="board-col-stats">
                                        <span>남 {st?.M || 0} · 여 {st?.F || 0}</span>
                                        <span>평균 석차 {avgRank(list)}</span>
                                    </div>
                                </header>
                                <div className="board-col-body">
                                    <div className="gender-label">남 <span>{boys.length}</span></div>
                                    {boys.map(renderChip)}
                                    <div className="gender-label">여 <span>{girls.length}</span></div>
                                    {girls.map(renderChip)}
                                </div>
                            </section>
                        );
                    })}
                </div>
            )}

            {pop && (
                <div className="popover" style={{ left: popover.x, top: popover.y }} role="dialog" aria-label="학생 정보">
                    <div className="popover-head">
                        <strong>{displayName(pop)}</strong>
                        <OriginBadge classNum={pop.originalClass} />
                    </div>
                    <dl className="popover-list">
                        <dt>번호</dt><dd>{pop.number || '-'}</dd>
                        <dt>석차</dt><dd>{pop.rank || '-'}</dd>
                        <dt>새 반</dt><dd>{pop.newClass}반{pop.isManual ? ' (고정)' : ''}</dd>
                        <dt>비고</dt><dd>{pop.isTransfer ? '전출 예정 ' : ''}{pop.note || (pop.isTransfer ? '' : '-')}</dd>
                    </dl>
                    <div className="popover-actions">
                        {pop.isManual && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => unpin(pop)}>고정 풀기</button>
                        )}
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPopover(null)}>닫기</button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Board;
