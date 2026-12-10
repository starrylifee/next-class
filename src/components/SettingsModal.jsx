import React, { useEffect, useRef, useState } from 'react';
import { Modal } from './ui.jsx';
import { MAX_CLASSES, METHOD_LABELS, METHOD_DESCS } from './constants.js';

const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

const SettingsModal = ({ config, years, firstRun = false, onSave, onClose }) => {
    const [draft, setDraft] = useState(config);
    const firstRef = useRef(null);
    useEffect(() => { firstRef.current?.focus(); }, []);

    const set = (key, value) => setDraft(d => ({ ...d, [key]: value }));
    const submit = (e) => { e?.preventDefault(); onSave(draft); };

    // 엔터는 다음 칸으로. 마지막 칸이나 저장 버튼에서만 저장한다.
    const onKeyDown = (e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        const t = e.target;
        if (t.tagName === 'BUTTON' || t.tagName === 'TEXTAREA') return;
        e.preventDefault();
        const fields = Array.from(e.currentTarget.querySelectorAll('input:not([type="radio"]), select, input[type="radio"]:checked'));
        const i = fields.indexOf(t.type === 'radio' ? fields.find(f => f.type === 'radio') : t);
        if (i < 0 || i === fields.length - 1) submit();
        else fields[i + 1].focus();
    };

    return (
        <Modal
            title="설정"
            onClose={onClose}
            width={640}
            footer={
                <>
                    <button type="button" className="btn btn-ghost" onClick={onClose}>취소</button>
                    <button type="submit" form="settings-form" className="btn btn-primary">저장하기</button>
                </>
            }
        >
            <form id="settings-form" onSubmit={submit} onKeyDown={onKeyDown} className="settings-form">
                {firstRun && (
                    <div className="notice" style={{ marginBottom: '1rem' }}>
                        처음 오셨네요. 학교 이름·학년·반 수부터 정해 주세요.
                    </div>
                )}
                <p className="muted" style={{ marginBottom: '1rem' }}>
                    학년도는 한국 시간으로 자동 계산해요. 지금은 {years.currentYear}학년도이고, 새 학년은 {years.nextYear}학년도예요.
                </p>
                <div className="settings-grid">
                    <div className="form-field">
                        <label className="field-label" htmlFor="set-school">학교 이름</label>
                        <input
                            id="set-school"
                            ref={firstRef}
                            className="input"
                            value={draft.schoolName}
                            placeholder="예: ○○초등학교"
                            onChange={(e) => set('schoolName', e.target.value)}
                        />
                    </div>
                    <div className="form-field">
                        <label className="field-label" htmlFor="set-writer">작성자(학년 부장) 이름</label>
                        <input
                            id="set-writer"
                            className="input"
                            value={draft.teacherName}
                            onChange={(e) => set('teacherName', e.target.value)}
                        />
                    </div>
                    <div className="form-field">
                        <label className="field-label" htmlFor="set-grade">현재 학년</label>
                        <select
                            id="set-grade"
                            className="select"
                            value={draft.grade}
                            onChange={(e) => set('grade', parseInt(e.target.value, 10))}
                        >
                            {range(6).map(g => <option key={g} value={g}>{g}학년</option>)}
                        </select>
                    </div>
                    <div className="form-field">
                        <label className="field-label" htmlFor="set-cur">현재 반 수</label>
                        <select
                            id="set-cur"
                            className="select"
                            value={draft.totalCurrentClasses}
                            onChange={(e) => set('totalCurrentClasses', parseInt(e.target.value, 10))}
                        >
                            {range(MAX_CLASSES).map(n => <option key={n} value={n}>{n}개 반</option>)}
                        </select>
                    </div>
                    <div className="form-field">
                        <label className="field-label" htmlFor="set-new">새 학년 반 수</label>
                        <select
                            id="set-new"
                            className="select"
                            value={draft.totalNewClasses}
                            onChange={(e) => set('totalNewClasses', parseInt(e.target.value, 10))}
                        >
                            {range(MAX_CLASSES).map(n => <option key={n} value={n}>{n}개 반</option>)}
                        </select>
                    </div>
                </div>

                <fieldset className="teacher-group">
                    <legend className="field-label">반별 담임 이름 (서식 2 담임 칸에 들어가요)</legend>
                    <div className="teacher-grid">
                        {range(draft.totalCurrentClasses).map(c => (
                            <label key={c} className="inline-field">
                                <span>{c}반</span>
                                <input
                                    className="input input-sm"
                                    value={draft.classTeachers?.[c] || ''}
                                    onChange={(e) => setDraft(d => ({
                                        ...d,
                                        classTeachers: { ...(d.classTeachers || {}), [c]: e.target.value },
                                    }))}
                                />
                            </label>
                        ))}
                    </div>
                </fieldset>

                <fieldset className="method-group">
                    <legend className="field-label">배정 방식</legend>
                    {Object.keys(METHOD_LABELS).map(key => (
                        <label key={key} className={`method-option ${draft.assignmentMethod === key ? 'is-active' : ''}`}>
                            <input
                                type="radio"
                                name="method"
                                value={key}
                                checked={draft.assignmentMethod === key}
                                onChange={() => set('assignmentMethod', key)}
                            />
                            <span>
                                <strong>{METHOD_LABELS[key]}</strong>
                                <span className="muted">{METHOD_DESCS[key]}</span>
                            </span>
                        </label>
                    ))}
                </fieldset>
            </form>
        </Modal>
    );
};

export default SettingsModal;
