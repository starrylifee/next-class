import React, { useEffect, useRef, useState } from 'react';
import { Modal } from './ui.jsx';
import {
    MAX_CLASSES, METHOD_LABELS, METHOD_DESCS, METHOD_ORDER, METHOD_SHORT, RECOMMENDED_METHOD,
} from './constants.js';
import { MethodDiagram, CompareLine, useMethodComparison } from './MethodInfo.jsx';
import { checkPairs, isBlankPair, studentsForSettings } from '../separation.js';
import SeparationSettings from './SeparationSettings.jsx';

const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

const SettingsModal = ({ config, years, students = [], firstRun = false, onSave, onClose, initialTab = 'basic', hideNames }) => {
    const [draft, setDraft] = useState(config);
    const [tab, setTab] = useState(initialTab);
    const [masked, setMasked] = useState(hideNames);
    const firstRef = useRef(null);
    useEffect(() => { if (tab === 'basic') firstRef.current?.focus(); }, [tab]);

    const comparison = useMethodComparison(tab === 'method' ? students : [], draft);

    const set = (key, value) => setDraft(d => ({ ...d, [key]: value }));
    const pairs = draft.separationPairs.filter(p => !isBlankPair(p));
    const submit = (e) => {
        e?.preventDefault();
        const next = { ...draft, separationPairs: pairs };
        const invalid = checkPairs(students, next).find(p => p.status === 'invalid');
        if (invalid) {
            setTab('separation');
            requestAnimationFrame(() => document.querySelector('#settings-form .pair-feedback.is-invalid')?.focus());
            return;
        }
        onSave(next);
    };

    // 엔터는 다음 칸으로. 마지막 칸이나 저장 버튼에서만 저장한다.
    const onKeyDown = (e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        const t = e.target;
        if (t.tagName !== 'INPUT' && t.tagName !== 'SELECT') return;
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
            width={tab === 'method' ? 1080 : tab === 'separation' ? 800 : 680}
            footer={
                <>
                    <span className="muted footer-hint">
                        {tab === 'separation' ? `분리 배정 ${pairs.length}쌍` : `배정 방식: ${METHOD_SHORT[draft.assignmentMethod]}`}
                    </span>
                    <button type="button" className="btn btn-ghost" onClick={onClose}>취소</button>
                    <button type="submit" form="settings-form" className="btn btn-primary">저장하기</button>
                </>
            }
        >
            <div className="segmented modal-tabs" role="tablist" aria-label="설정 구분">
                <button type="button" role="tab" aria-selected={tab === 'basic'} className={tab === 'basic' ? 'is-active' : ''} onClick={() => setTab('basic')}>
                    기본 설정
                </button>
                <button type="button" role="tab" aria-selected={tab === 'method'} className={tab === 'method' ? 'is-active' : ''} onClick={() => setTab('method')}>
                    배정 방식
                </button>
                <button type="button" role="tab" aria-selected={tab === 'separation'} className={tab === 'separation' ? 'is-active' : ''} onClick={() => setTab('separation')}>
                    분리 배정{pairs.length > 0 && ` (${pairs.length})`}
                </button>
            </div>

            <form id="settings-form" onSubmit={submit} onKeyDown={onKeyDown} className="settings-form">
                {tab === 'separation' && (masked ? (
                    <div className="notice row-gap">
                        이름 가리기가 켜져 있어요.
                        <button type="button" className="btn-link" onClick={() => setMasked(false)}>이 창에서만 이름 보기</button>
                    </div>
                ) : (
                    <SeparationSettings
                        config={draft}
                        students={studentsForSettings(students, config, { ...draft, separationPairs: pairs })}
                        onChange={value => set('separationPairs', value)}
                        onGradeChange={grade => set('grade', grade)}
                    />
                ))}
                {tab === 'basic' && (
                    <>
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
                    </>
                )}

                {tab === 'method' && (
                    <>
                        <p className="muted" style={{ marginBottom: '0.75rem' }}>
                            그림은 원래 1~3반 남학생 석차 1~8등이 새 4개 반(가·나·다·라)에 어떻게 들어가는지 실제 배정 규칙으로 돌려 본 예시예요.
                            {comparison && ' 카드 아래 숫자는 지금 명단으로 각 방식을 돌려 본 결과예요(직접 옮긴 학생은 빼고 계산). 작을수록 고르고, 가장 좋은 값은 굵게 표시해요.'}
                        </p>
                        <fieldset className="method-grid">
                            <legend className="sr-only">배정 방식</legend>
                            {METHOD_ORDER.map(key => (
                                <label key={key} className={`method-card ${draft.assignmentMethod === key ? 'is-active' : ''}`}>
                                    <div className="method-card-head">
                                        <input
                                            type="radio"
                                            name="method"
                                            value={key}
                                            checked={draft.assignmentMethod === key}
                                            onChange={() => set('assignmentMethod', key)}
                                        />
                                        <strong>{METHOD_LABELS[key]}</strong>
                                        {key === RECOMMENDED_METHOD && <span className="tag tag-accent">추천</span>}
                                    </div>
                                    <MethodDiagram method={key} />
                                    <p className="method-desc">{METHOD_DESCS[key]}</p>
                                    {comparison && <CompareLine result={comparison.rows[key]} best={comparison.best} />}
                                </label>
                            ))}
                        </fieldset>
                    </>
                )}
            </form>
        </Modal>
    );
};

export default SettingsModal;
