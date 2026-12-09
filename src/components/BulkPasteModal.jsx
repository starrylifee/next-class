import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from './ui.jsx';

// 엑셀에서 복사한 [번호][성명][성별][석차][비고] 줄을 읽는다. 번호는 없어도 된다.
export const parseBulk = (text) => text
    .split(/\r?\n/)
    .map((raw, i) => ({ raw, line: i + 1 }))
    .filter(r => r.raw.trim())
    .map(({ raw, line }) => {
        let cols = raw.includes('\t') ? raw.split('\t').map(c => c.trim()) : raw.trim().split(/[\s,]+/);
        while (cols.length && cols[0] === '') cols.shift();
        if (['이름', '성명', '번호'].includes(cols[0])) return null;

        let number = '';
        if (/^\d+$/.test(cols[0]) && cols.length > 1) {
            number = cols[0];
            cols = cols.slice(1);
        }
        const name = cols[0] || '';
        const genderRaw = (cols[1] || '').trim();
        let gender = null;
        if (/^(여|여자|여학생|f|female)$/i.test(genderRaw)) gender = 'F';
        else if (/^(남|남자|남학생|m|male)$/i.test(genderRaw)) gender = 'M';
        const rank = parseInt((cols[2] || '').replace(/[^0-9]/g, ''), 10) || 0;
        const note = cols.slice(3).filter(Boolean).join(' ');

        let error = '';
        let warn = '';
        if (!name) error = '이름이 없어요';
        else if (!gender) error = genderRaw ? `성별 '${genderRaw}'을 알 수 없어요` : '성별이 없어요';
        else if (!rank) warn = '석차가 비어 있어요';
        return { line, number, name, gender, rank, note, error, warn };
    })
    .filter(Boolean);

const BulkPasteModal = ({ config, defaultClass, students, onSubmit, onClose }) => {
    const [target, setTarget] = useState(defaultClass);
    const [text, setText] = useState('');
    const [replace, setReplace] = useState(false);
    const areaRef = useRef(null);
    useEffect(() => { areaRef.current?.focus(); }, []);

    const rows = useMemo(() => parseBulk(text), [text]);
    const good = rows.filter(r => !r.error);
    const bad = rows.length - good.length;
    const existing = students.filter(s => s.originalClass === target).length;

    const submit = () => {
        if (!good.length) return;
        onSubmit({ target, rows: good, replace: replace && existing > 0 });
    };

    const onKeyDown = (e) => {
        const inArea = e.target === areaRef.current;
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !inArea) && e.target.tagName !== 'BUTTON') {
            e.preventDefault();
            submit();
        }
    };

    return (
        <Modal
            title="엑셀 명단 붙여넣기"
            onClose={onClose}
            width={820}
            footer={
                <>
                    <span className="muted footer-hint">Ctrl+Enter로 바로 넣어요</span>
                    <button type="button" className="btn btn-ghost" onClick={onClose}>취소</button>
                    <button type="button" className="btn btn-primary" disabled={!good.length} onClick={submit}>
                        {target}반에 {good.length}명 넣기
                    </button>
                </>
            }
        >
            <div onKeyDown={onKeyDown}>
                <div className="paste-top">
                    <div className="form-field" style={{ width: 160 }}>
                        <label className="field-label" htmlFor="bulk-target">넣을 반</label>
                        <select
                            id="bulk-target"
                            className="select"
                            value={target}
                            onChange={(e) => setTarget(parseInt(e.target.value, 10))}
                        >
                            {Array.from({ length: config.totalCurrentClasses }, (_, i) => (
                                <option key={i + 1} value={i + 1}>{i + 1}반</option>
                            ))}
                        </select>
                    </div>
                    <p className="muted paste-guide">
                        엑셀에서 <strong>번호 · 성명 · 성별 · 석차 · 비고</strong> 순서로 칸을 골라 복사(Ctrl+C)한 뒤
                        아래에 붙여넣어(Ctrl+V) 주세요. 번호는 없어도 되고, 성별은 남/여 또는 M/F로 적어요.
                    </p>
                </div>
                <textarea
                    ref={areaRef}
                    className="textarea"
                    rows={7}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={'예시\n1\t학생1\t남\t1\n2\t학생2\t여\t2'}
                />
                {rows.length > 0 && (
                    <>
                        <div className="paste-summary">
                            <span>읽은 학생 <strong>{good.length}명</strong></span>
                            {bad > 0 && <span className="text-danger">확인이 필요한 {bad}줄은 빼고 넣어요</span>}
                        </div>
                        <div className="preview-scroll">
                            <table className="data-table compact">
                                <thead>
                                    <tr>
                                        <th style={{ width: 48 }}>줄</th>
                                        <th style={{ width: 64 }}>번호</th>
                                        <th>이름</th>
                                        <th style={{ width: 64 }}>성별</th>
                                        <th style={{ width: 64 }}>석차</th>
                                        <th>비고</th>
                                        <th>확인</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map(r => (
                                        <tr key={r.line} className={r.error ? 'row-error' : ''}>
                                            <td className="num">{r.line}</td>
                                            <td className="num">{r.number}</td>
                                            <td>{r.name}</td>
                                            <td>{r.gender === 'M' ? '남' : r.gender === 'F' ? '여' : ''}</td>
                                            <td className="num">{r.rank || ''}</td>
                                            <td>{r.note}</td>
                                            <td className={r.error ? 'text-danger' : r.warn ? 'text-warn' : 'text-ok'}>
                                                {r.error || r.warn || '좋아요'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
                {existing > 0 && (
                    <label className="check-line">
                        <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                        {target}반에 이미 있는 {existing}명을 지우고 새 명단으로 바꿔요
                    </label>
                )}
            </div>
        </Modal>
    );
};

export default BulkPasteModal;
