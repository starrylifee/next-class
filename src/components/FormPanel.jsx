import React, { useEffect, useRef, useState } from 'react';
import { Download, Upload, X, ShieldCheck, AlertTriangle } from 'lucide-react';
import { downloadClassForm, parseClassForms } from '../hwpx/index.js';
import { nextStudentId } from './constants.js';

let entrySeq = 0;

// 파일 하나의 상태: 막힘 이유(blocked)가 있으면 반영하지 않는다.
const describeEntries = (entries, config, students, currentYear) => {
    const seen = new Set();
    return entries.map(en => {
        let blocked = '';
        const warns = [...(en.warnings || [])];
        if (!en.ok) blocked = en.error || '파일을 읽지 못했어요';
        else if (en.grade && Number(en.grade) !== Number(config.grade)) {
            blocked = `학년이 달라요 (설정 ${config.grade}학년, 파일 ${en.grade}학년)`;
        } else if (!en.classNum) blocked = '몇 반 파일인지 골라 주세요';
        else if (en.classNum > config.totalCurrentClasses) {
            blocked = `설정한 반 수(${config.totalCurrentClasses}개 반)보다 큰 반이에요`;
        } else if (!en.students?.length) blocked = '명단이 비어 있어요';
        else if (seen.has(en.classNum)) blocked = `${en.classNum}반 파일이 이미 위에 있어요`;

        if (!blocked) seen.add(en.classNum);
        if (en.ok && en.year && Number(en.year) !== Number(currentYear)) {
            warns.push(`파일의 학년도(${en.year})가 지금 학년도(${currentYear})와 달라요`);
        }
        const existing = en.classNum ? students.filter(s => s.originalClass === en.classNum).length : 0;
        const boys = (en.students || []).filter(s => s.gender === 'M').length;
        const girls = (en.students || []).length - boys;
        // 이미 명단이 있는 반은 기본으로 건너뛴다.
        const mode = en.mode || (existing > 0 ? 'skip' : 'replace');
        return { ...en, blocked, warns, existing, boys, girls, mode };
    });
};

const FormPanel = ({ config, setConfig, students, commit, toast, setConfirm, defaultClass, currentYear }) => {
    const [formClass, setFormClass] = useState(defaultClass);
    const [entries, setEntries] = useState([]);
    const [busy, setBusy] = useState(false);
    const [dragging, setDragging] = useState(false);
    const [appliedNote, setAppliedNote] = useState(false);
    const fileRef = useRef(null);

    // 입력 탭에서 보고 있는 반을 따라간다.
    useEffect(() => { setFormClass(defaultClass); }, [defaultClass]);

    const classNums = Array.from({ length: config.totalCurrentClasses }, (_, i) => i + 1);
    const described = describeEntries(entries, config, students, currentYear);

    const downloadOne = async (c) => {
        try {
            await downloadClassForm({ config, classNum: c });
            toast(`${c}반 양식을 내려받았어요.`);
            return true;
        } catch (e) {
            toast(`양식을 만들지 못했어요. ${e.message || ''}`, { type: 'error' });
            return false;
        }
    };

    const downloadAll = async () => {
        setBusy(true);
        let done = 0;
        for (const c of classNums) {
            try {
                await downloadClassForm({ config, classNum: c });
                done++;
            } catch (e) {
                toast(`${c}반 양식을 만들지 못했어요. ${e.message || ''}`, { type: 'error' });
                break;
            }
        }
        setBusy(false);
        if (done) toast(`${done}개 반 양식을 내려받았어요.`);
    };

    const handleFiles = async (fileList) => {
        const files = Array.from(fileList || []);
        if (!files.length) return;
        const hwp = files.filter(f => /\.hwp$/i.test(f.name));
        const hwpx = files.filter(f => /\.hwpx$/i.test(f.name));
        const others = files.length - hwp.length - hwpx.length;
        if (hwp.length) {
            toast(`hwp 파일(${hwp.length}개)은 읽을 수 없어요. 한글에서 [다른 이름으로 저장] → hwpx로 저장해 주세요.`, { type: 'error' });
        }
        if (others) toast('hwpx 파일만 올릴 수 있어요.', { type: 'error' });
        if (!hwpx.length) return;

        setBusy(true);
        try {
            const parsed = await parseClassForms(hwpx);
            setEntries(prev => [
                ...prev,
                ...parsed.map(p => ({ ...p, key: ++entrySeq, mode: null })),
            ]);
            setAppliedNote(false);
        } catch (e) {
            toast(`파일을 읽지 못했어요. ${e.message || ''}`, { type: 'error' });
        } finally {
            setBusy(false);
        }
    };

    const updateEntry = (key, patch) => setEntries(prev => prev.map(en => (en.key === key ? { ...en, ...patch } : en)));
    const removeEntry = (key) => setEntries(prev => prev.filter(en => en.key !== key));

    const ready = described.filter(en => !en.blocked && !(en.existing > 0 && en.mode === 'skip'));

    const doApply = () => {
        commit(prev => {
            let next = prev;
            let id = nextStudentId(prev);
            ready.forEach(en => {
                next = next.filter(s => s.originalClass !== en.classNum);
                en.students.forEach(s => {
                    const note = s.note || '';
                    next = [...next, {
                        id: id++,
                        number: s.number ?? '',
                        name: s.name || '',
                        gender: s.gender === 'F' ? 'F' : 'M',
                        rank: Number(s.rank) || 0,
                        note,
                        isTransfer: /전출/.test(note),
                        manualClass: null,
                        originalClass: en.classNum,
                    }];
                });
            });
            return next;
        });
        const teachers = {};
        ready.forEach(en => { if (en.teacherName) teachers[en.classNum] = en.teacherName; });
        if (Object.keys(teachers).length) {
            setConfig(c => ({ ...c, classTeachers: { ...(c.classTeachers || {}), ...teachers } }));
        }
        toast(`${ready.length}개 반 명단을 넣었어요.`, { undo: true });
        setEntries([]);
        setAppliedNote(true);
    };

    const apply = () => {
        if (!ready.length) return;
        const replacing = ready.filter(en => en.existing > 0);
        if (!replacing.length) {
            doApply();
            return;
        }
        const classes = replacing.map(en => en.classNum);
        const lost = students.filter(s => classes.includes(s.originalClass));
        const pins = lost.filter(s => s.manualClass).length;
        setConfirm({
            title: '기존 명단을 바꿀까요?',
            message: `${classes.map(c => `${c}반`).join('·')}에 있던 ${lost.length}명이 사라지고 파일 명단으로 바뀌어요.`
                + (pins ? ` 직접 옮겨 둔 ${pins}명의 고정도 풀려요.` : '')
                + ' 반영한 뒤에도 [되돌리기]로 돌아올 수 있어요.',
            confirmLabel: '바꿔서 반영하기',
            danger: true,
            onConfirm: () => { setConfirm(null); doApply(); },
        });
    };

    // 반별 제출 현황
    const statusFor = (c) => {
        const en = described.find(x => x.classNum === c && !x.blocked);
        const blockedEn = described.find(x => x.classNum === c && x.blocked);
        const have = students.filter(s => s.originalClass === c).length;
        if (en) {
            if (en.existing > 0 && en.mode === 'skip') return { cls: 'st-muted', text: '건너뜀' };
            return { cls: 'st-ok', text: `✓ ${en.students.length}명` };
        }
        if (blockedEn) return { cls: 'st-warn', text: '⚠ 확인' };
        if (have) return { cls: 'st-have', text: `입력됨 ${have}명` };
        return { cls: 'st-muted', text: '미제출' };
    };

    return (
        <aside className="panel form-panel">
            <h3 className="panel-title">반별 양식(hwpx)으로 모으기</h3>

            <div className="panel-step">
                <div className="step-label">1. 담임 선생님께 양식 보내기</div>
                <div className="row-gap">
                    <select
                        className="select"
                        value={Math.min(formClass, config.totalCurrentClasses)}
                        onChange={(e) => setFormClass(parseInt(e.target.value, 10))}
                        aria-label="양식을 받을 반"
                    >
                        {classNums.map(c => <option key={c} value={c}>{c}반</option>)}
                    </select>
                    <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => downloadOne(Math.min(formClass, config.totalCurrentClasses))}>
                        <Download size={16} /> 양식 받기
                    </button>
                </div>
                <button type="button" className="btn btn-link" disabled={busy} onClick={downloadAll}>
                    모든 반 양식 한꺼번에 받기 ({classNums.length}개)
                </button>
            </div>

            <div className="panel-step">
                <div className="step-label">2. 채운 파일 모아서 불러오기</div>
                <div
                    className={`dropzone ${dragging ? 'is-over' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => fileRef.current?.click()}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current?.click(); } }}
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => { e.preventDefault(); setDragging(false); handleFiles(e.dataTransfer.files); }}
                >
                    <Upload size={20} />
                    <span>{busy ? '읽는 중이에요…' : 'hwpx 파일 여러 개를 끌어다 놓거나 눌러서 골라요'}</span>
                    <small><ShieldCheck size={14} /> 파일은 이 브라우저 안에서만 읽어요</small>
                </div>
                <input
                    ref={fileRef}
                    type="file"
                    accept=".hwpx,.hwp"
                    multiple
                    hidden
                    onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }}
                />
            </div>

            <div className="panel-step">
                <div className="step-label">제출 현황</div>
                <div className="status-grid">
                    {classNums.map(c => {
                        const st = statusFor(c);
                        return (
                            <div key={c} className={`status-cell ${st.cls}`}>
                                <span className="status-class">{c}반</span>
                                <span>{st.text}</span>
                            </div>
                        );
                    })}
                </div>
            </div>

            {described.length > 0 && (
                <div className="panel-step">
                    <div className="step-label">불러온 파일</div>
                    <ul className="file-list">
                        {described.map(en => (
                            <li key={en.key} className={en.blocked ? 'is-blocked' : ''}>
                                <div className="file-head">
                                    <span className="file-name" title={en.fileName}>{en.fileName}</span>
                                    <button type="button" className="icon-btn" aria-label="목록에서 빼기" onClick={() => removeEntry(en.key)}>
                                        <X size={16} />
                                    </button>
                                </div>
                                {en.ok && (
                                    <div className="file-meta">
                                        {en.classNum
                                            ? <span>{en.classNum}반</span>
                                            : (
                                                <select
                                                    className="select select-sm"
                                                    value=""
                                                    onChange={(e) => updateEntry(en.key, { classNum: parseInt(e.target.value, 10) })}
                                                >
                                                    <option value="" disabled>반 고르기</option>
                                                    {classNums.map(c => <option key={c} value={c}>{c}반</option>)}
                                                </select>
                                            )}
                                        <span>남 {en.boys} · 여 {en.girls}</span>
                                        {en.teacherName && <span>담임 {en.teacherName}</span>}
                                    </div>
                                )}
                                {en.blocked && <div className="text-danger small"><AlertTriangle size={14} /> {en.blocked}</div>}
                                {en.warns.map((w, i) => <div key={i} className="text-warn small">{w}</div>)}
                                {!en.blocked && en.existing > 0 && (
                                    <div className="row-gap small">
                                        <span>{en.classNum}반에 이미 {en.existing}명이 있어요</span>
                                        <select
                                            className="select select-sm"
                                            value={en.mode}
                                            onChange={(e) => updateEntry(en.key, { mode: e.target.value })}
                                        >
                                            <option value="skip">건너뛰기</option>
                                            <option value="replace">새 명단으로 바꾸기</option>
                                        </select>
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                    <button type="button" className="btn btn-primary btn-block" disabled={!ready.length} onClick={apply}>
                        {ready.length}개 반 명단 반영하기
                    </button>
                </div>
            )}

            {appliedNote && (
                <div className="notice">
                    명단을 넣었어요. 받은 파일은 메신저와 다운로드 폴더에서 지워 주세요.
                </div>
            )}
        </aside>
    );
};

export default FormPanel;
