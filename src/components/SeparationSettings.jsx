import React, { useId, useMemo, useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { emptyPair, isBlankPair } from '../separation.js';
import { assignClasses } from './assign.js';

const StudentFields = ({ label, student, onChange, classCount, students }) => {
    const id = useId();
    const names = students.filter(s => s.originalClass === student.originalClass && s.name.trim());
    return (
        <fieldset className="pair-student">
            <legend className="field-label">{label}</legend>
            <div className="pair-fields">
                <select
                    className="select" aria-label={`${label} 원래 반`} value={student.originalClass}
                    onChange={e => onChange({ ...student, originalClass: Number(e.target.value) })}
                >
                    {student.originalClass > classCount && <option disabled value={student.originalClass}>{student.originalClass}반</option>}
                    {Array.from({ length: classCount }, (_, i) => <option key={i} value={i + 1}>{i + 1}반</option>)}
                </select>
                <input
                    className="input" aria-label={`${label} 이름`} placeholder="이름" value={student.name}
                    list={id} autoComplete="off" onChange={e => onChange({ ...student, name: e.target.value })}
                />
                <datalist id={id}>
                    {names.map(s => <option key={s.id} value={s.name}>{s.number ? `${s.number}번` : ''}</option>)}
                </datalist>
                <input
                    className="input num" aria-label={`${label} 출석번호 (선택)`} placeholder="번호" inputMode="numeric"
                    autoComplete="off" value={student.number}
                    onChange={e => onChange({ ...student, number: e.target.value.replace(/\D/g, '') })}
                />
            </div>
        </fieldset>
    );
};

const SeparationSettings = ({ config, students, onChange, onGradeChange }) => {
    const { grade, totalCurrentClasses, separationPairs } = config;
    const pairs = separationPairs.length ? separationPairs : [emptyPair(grade)];
    const { pairChecks, allAssigned } = useMemo(() => assignClasses(students, config), [students, config]);
    const changes = allAssigned.filter(s => !s.isManual && s.newClass !== s.autoClass);
    const listRef = useRef(null);
    const update = (index, patch) => onChange(pairs.map((p, i) => i === index ? { ...p, ...patch } : p));
    const add = () => {
        onChange([...pairs, emptyPair(grade)]);
        requestAnimationFrame(() => listRef.current?.lastElementChild?.querySelector('select')?.focus());
    };

    return (
        <div className="pair-editor">
            <div className="row-gap">
                <h4>같은 반 배정 금지</h4>
                <label className="inline-field">
                    현재 학년
                    <select className="select select-sm" value={grade} onChange={e => onGradeChange(Number(e.target.value))}>
                        {Array.from({ length: 6 }, (_, i) => <option key={i} value={i + 1}>{i + 1}학년</option>)}
                    </select>
                </label>
            </div>
            <p>원래 반과 이름을 적어 두면 명단이 들어오는 대로 서로 다른 반에 배정해요.
                같은 반에 동명이인이 있을 때만 출석번호도 적어 주세요.</p>
            <div ref={listRef} className="pair-list">
                {pairs.map((pair, i) => {
                    const blank = isBlankPair(pair);
                    const check = pairChecks[i];
                    return (
                        <section key={i} className="pair-row" aria-label={`분리 배정 ${i + 1}번째 쌍`}>
                            <div className="pair-row-head">
                                <strong>{i + 1}번째 쌍 · {blank ? grade : pair.grade}학년</strong>
                                {!blank && pair.grade !== grade && (
                                    <button type="button" className="btn-link small" onClick={() => update(i, { grade })}>{grade}학년으로 변경</button>
                                )}
                                {(!blank || pairs.length > 1) && (
                                    <button type="button" className="icon-btn danger" aria-label={`${i + 1}번째 쌍 삭제`}
                                        onClick={() => onChange(pairs.filter((_, j) => j !== i))}>
                                        <Trash2 size={16} />
                                    </button>
                                )}
                            </div>
                            <div className="pair-students">
                                {['a', 'b'].map((key, k) => (
                                    <StudentFields key={key} label={k ? '두 번째 학생' : '첫 번째 학생'}
                                        student={pair[key]} students={students} classCount={totalCurrentClasses}
                                        onChange={student => update(i, { [key]: student, grade: blank ? grade : pair.grade })} />
                                ))}
                            </div>
                            {!blank && (
                                <p className={`pair-feedback is-${check.status}`} tabIndex={-1} aria-live="polite">{check.message}</p>
                            )}
                        </section>
                    );
                })}
            </div>
            <button type="button" className="btn btn-secondary btn-sm" disabled={pairs.some(isBlankPair)} onClick={add}>
                <Plus size={15} /> 한 쌍 더 추가
            </button>
            {changes.length > 0 && (
                <details className="pair-changes">
                    <summary>자동 조정 미리보기 · {changes.length}명</summary>
                    <ul>
                        {changes.map(s => (
                            <li key={s.id}>
                                <span>{s.originalClass}반 {s.number && `${s.number}번 `}{s.name} {s.rank ? `(${s.rank}등)` : ''}</span>
                                <strong>{s.autoClass}반 → {s.newClass}반</strong>
                            </li>
                        ))}
                    </ul>
                </details>
            )}
            <p className="muted small">
                같은 반이 되면 다른 반에서 석차가 비슷한 학생과 먼저 맞바꿔요. 직접 고정한 학생은 옮기지 않아요.
                분리 조건은 작업 파일에 저장되며 결과 서식에는 표시되지 않아요.
            </p>
        </div>
    );
};

export default SeparationSettings;
