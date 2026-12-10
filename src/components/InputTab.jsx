import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, ClipboardPaste } from 'lucide-react';
import BulkPasteModal from './BulkPasteModal.jsx';
import FormPanel from './FormPanel.jsx';
import { classDot, nextStudentId } from './constants.js';

// 엔터로 옮겨 가는 칸 순서 (번호 칸에서 엔터 → 이름 칸)
const FIELD_ORDER = ['number', 'name', 'gender', 'rank', 'note'];

const focusCell = (id, field) => {
    const el = document.querySelector(`[data-sid="${id}"][data-field="${field}"]`);
    if (el) {
        el.focus();
        if (el.select && el.tagName === 'INPUT') el.select();
    }
};

const InputTab = ({
    config, setConfig, students, activeClass, setActiveClass,
    commit, updateStudent, beginEdit, toast, setConfirm, currentYear,
}) => {
    const [showBulk, setShowBulk] = useState(false);
    const [focusTarget, setFocusTarget] = useState(null);

    const classNums = Array.from({ length: config.totalCurrentClasses }, (_, i) => i + 1);
    const rows = useMemo(
        () => students.filter(s => s.originalClass === activeClass),
        [students, activeClass],
    );
    const boys = rows.filter(s => s.gender === 'M').length;

    useEffect(() => {
        if (!focusTarget) return;
        focusCell(focusTarget.id, focusTarget.field);
        setFocusTarget(null);
    }, [focusTarget, students]);

    const addStudent = () => {
        const id = nextStudentId(students);
        const maxNum = Math.max(0, ...rows.map(s => parseInt(s.number, 10) || 0));
        commit(prev => [...prev, {
            id,
            number: String(maxNum + 1),
            name: '',
            gender: 'M',
            rank: 0,
            note: '',
            isTransfer: false,
            manualClass: null,
            originalClass: activeClass,
        }]);
        setFocusTarget({ id, field: 'name' });
    };

    const removeStudent = (s) => {
        commit(prev => prev.filter(x => x.id !== s.id));
        toast(`${s.name || '이름 없는 학생'}을 명단에서 뺐어요.`, { undo: true });
    };

    const onCellKeyDown = (e, s, field) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        const idx = FIELD_ORDER.indexOf(field);
        if (idx < FIELD_ORDER.length - 1) {
            focusCell(s.id, FIELD_ORDER[idx + 1]);
            return;
        }
        const pos = rows.findIndex(r => r.id === s.id);
        const next = rows[pos + 1];
        if (next) focusCell(next.id, 'name');
        else addStudent();
    };

    const handleBulk = ({ target, rows: parsed, replace }) => {
        commit(prev => {
            const base = replace ? prev.filter(s => s.originalClass !== target) : prev;
            let id = nextStudentId(prev);
            return [...base, ...parsed.map(r => ({
                id: id++,
                number: r.number,
                name: r.name,
                gender: r.gender,
                rank: r.rank,
                note: r.note,
                isTransfer: /전출/.test(r.note),
                manualClass: null,
                originalClass: target,
            }))];
        });
        setShowBulk(false);
        setActiveClass(target);
        toast(`${target}반에 ${parsed.length}명을 넣었어요.`, { undo: true });
    };

    const teacher = config.classTeachers?.[activeClass] || '';

    return (
        <div className="input-layout">
            <section className="panel input-main">
                <div className="class-tabs" role="tablist" aria-label="원래 반">
                    {classNums.map(c => {
                        const count = students.filter(s => s.originalClass === c).length;
                        return (
                            <button
                                key={c}
                                type="button"
                                role="tab"
                                aria-selected={activeClass === c}
                                className={`class-tab ${activeClass === c ? 'is-active' : ''}`}
                                onClick={() => setActiveClass(c)}
                            >
                                <i className="dot" style={{ background: classDot(c) }} />
                                {c}반
                                <span className="count">{count}</span>
                            </button>
                        );
                    })}
                </div>

                <div className="toolbar">
                    <div className="toolbar-left">
                        <h2 className="section-title">{config.grade}학년 {activeClass}반 명단</h2>
                        <span className="muted">남 {boys} · 여 {rows.length - boys} · 모두 {rows.length}명</span>
                    </div>
                    <div className="toolbar-right">
                        <label className="inline-field">
                            <span>담임</span>
                            <input
                                className="input input-sm"
                                value={teacher}
                                placeholder="담임 이름"
                                onChange={(e) => setConfig(c => ({
                                    ...c,
                                    classTeachers: { ...(c.classTeachers || {}), [activeClass]: e.target.value },
                                }))}
                            />
                        </label>
                        <button type="button" className="btn btn-secondary" onClick={() => setShowBulk(true)}>
                            <ClipboardPaste size={16} /> 엑셀 붙여넣기
                        </button>
                        <button type="button" className="btn btn-primary" onClick={addStudent}>
                            <Plus size={16} /> 학생 추가
                        </button>
                    </div>
                </div>

                <div className="table-scroll">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th style={{ width: 80 }}>번호</th>
                                <th style={{ width: 180 }}>이름</th>
                                <th style={{ width: 96 }}>성별</th>
                                <th style={{ width: 96 }}>석차</th>
                                <th>비고</th>
                                <th style={{ width: 96 }}>전출 예정</th>
                                <th style={{ width: 56 }}><span className="sr-only">빼기</span></th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="empty-cell">
                                        아직 명단이 없어요. [학생 추가]나 [엑셀 붙여넣기]로 넣거나, 오른쪽에서 담임 선생님이 채운 양식을 불러와요.
                                    </td>
                                </tr>
                            ) : rows.map(s => (
                                <tr key={s.id}>
                                    <td>
                                        <input
                                            className="cell-input num"
                                            inputMode="numeric"
                                            data-sid={s.id}
                                            data-field="number"
                                            onFocus={beginEdit}
                                            value={s.number}
                                            onChange={(e) => updateStudent(s.id, 'number', e.target.value.replace(/[^0-9]/g, ''))}
                                            onKeyDown={(e) => onCellKeyDown(e, s, 'number')}
                                            aria-label="번호"
                                        />
                                    </td>
                                    <td>
                                        <input
                                            className="cell-input"
                                            data-sid={s.id}
                                            data-field="name"
                                            onFocus={beginEdit}
                                            value={s.name}
                                            placeholder="이름"
                                            onChange={(e) => updateStudent(s.id, 'name', e.target.value)}
                                            onKeyDown={(e) => onCellKeyDown(e, s, 'name')}
                                            aria-label="이름"
                                        />
                                    </td>
                                    <td>
                                        <select
                                            className="cell-input"
                                            data-sid={s.id}
                                            data-field="gender"
                                            onFocus={beginEdit}
                                            value={s.gender}
                                            onChange={(e) => updateStudent(s.id, 'gender', e.target.value)}
                                            onKeyDown={(e) => onCellKeyDown(e, s, 'gender')}
                                            aria-label="성별"
                                        >
                                            <option value="M">남</option>
                                            <option value="F">여</option>
                                        </select>
                                    </td>
                                    <td>
                                        <input
                                            className="cell-input num"
                                            inputMode="numeric"
                                            data-sid={s.id}
                                            data-field="rank"
                                            onFocus={beginEdit}
                                            value={s.rank || ''}
                                            onChange={(e) => updateStudent(s.id, 'rank', parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0)}
                                            onKeyDown={(e) => onCellKeyDown(e, s, 'rank')}
                                            aria-label="석차"
                                        />
                                    </td>
                                    <td>
                                        <input
                                            className="cell-input"
                                            data-sid={s.id}
                                            data-field="note"
                                            onFocus={beginEdit}
                                            value={s.note}
                                            placeholder="배정에 꼭 필요한 내용만 짧게 적어 주세요"
                                            onChange={(e) => updateStudent(s.id, 'note', e.target.value)}
                                            onKeyDown={(e) => onCellKeyDown(e, s, 'note')}
                                            aria-label="비고"
                                        />
                                    </td>
                                    <td className="center">
                                        <input
                                            type="checkbox"
                                            className="checkbox"
                                            checked={s.isTransfer}
                                            onFocus={beginEdit}
                                            onChange={(e) => updateStudent(s.id, 'isTransfer', e.target.checked)}
                                            aria-label="전출 예정"
                                        />
                                    </td>
                                    <td className="center">
                                        <button type="button" className="icon-btn danger" aria-label={`${s.name} 빼기`} onClick={() => removeStudent(s)}>
                                            <Trash2 size={16} />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <p className="muted table-hint">엔터를 누르면 다음 칸으로, 마지막 칸에서 누르면 다음 학생으로 넘어가요.</p>
            </section>

            <FormPanel
                config={config}
                setConfig={setConfig}
                students={students}
                commit={commit}
                toast={toast}
                setConfirm={setConfirm}
                defaultClass={Math.min(activeClass, config.totalCurrentClasses)}
                currentYear={currentYear}
            />

            {showBulk && (
                <BulkPasteModal
                    config={config}
                    defaultClass={activeClass}
                    students={students}
                    onSubmit={handleBulk}
                    onClose={() => setShowBulk(false)}
                />
            )}
        </div>
    );
};

export default InputTab;
