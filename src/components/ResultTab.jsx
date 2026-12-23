import React, { useState } from 'react';
import { Printer, Download, AlertTriangle } from 'lucide-react';
import { NEW_CLASS_NAMES, downloadResultHwpx } from '../hwpx/index.js';
import { sortByRank } from './constants.js';

const countMF = (list) => {
    const m = list.filter(s => s.gender === 'M').length;
    return { m, f: list.length - m, t: list.length };
};

// 서식 2 비고: 원래 비고에서 '전출(예정)' 글자를 빼고, 전출이면 끝에 '전출예정'을 붙인다.
const form2Note = (s) => {
    const cleaned = (s.note || '')
        .replace(/전출\s*예정|전출/g, '')
        .replace(/\s*[,·]\s*[,·]\s*/g, ', ')
        .replace(/^[\s,·]+|[\s,·]+$/g, '')
        .trim();
    return [cleaned, s.isTransfer ? '전출예정' : ''].filter(Boolean).join(', ');
};

// 서식 3은 널리 돌아가는 문서라 자유 비고는 빼고 전출예정만 적는다.
const form3Note = (s) => (s.isTransfer ? '전출예정' : '');

const transferLabel = (n) => (n ? `전출 ${n}` : '');

const FormHeader = ({ label, title, years, schoolName }) => (
    <>
        <div className="form-label">{label}</div>
        <h2 className="form-title">{title}</h2>
        <div className="form-meta">
            <span>{years.dateLabel}</span>
            <span>{schoolName}</span>
        </div>
    </>
);

// 서식 1: 학년별 분반 통계표
const Form1 = ({ config, students, processedData, years }) => {
    const n = config.totalCurrentClasses;
    const newNames = NEW_CLASS_NAMES.slice(0, config.totalNewClasses);
    const rows = Math.max(n, newNames.length);
    const inRange = students.filter(s => s.originalClass <= n);
    const beforeTotal = countMF(inRange);
    const after = newNames.map(c => processedData.stats[c] || { M: 0, F: 0, total: 0, transfer: 0 });
    const afterTotal = after.reduce((a, st) => ({ m: a.m + st.M, f: a.f + st.F, t: a.t + st.total }), { m: 0, f: 0, t: 0 });

    return (
        <article className="sheet">
            <FormHeader
                label="<서식 1> 학년별 분반 통계표"
                title={`${years.currentYear}학년도 학년별 분반 통계표(신 ${config.grade + 1}학년)`}
                years={years}
                schoolName={config.schoolName}
            />
            <div className="form-sign">
                {config.grade}학년(부장, 특수부장) <span className="sign-name">{config.teacherName}</span> (인)
            </div>
            <table className="form-table form1">
                <thead>
                    <tr>
                        <th colSpan={5}>분반 전 재적 ({years.dateLabel} 기준)</th>
                        <th colSpan={5}>분반 후 재적 ({years.dateLabel} 기준)</th>
                    </tr>
                    <tr>
                        <th>반</th><th>남</th><th>여</th><th>계</th><th>비고</th>
                        <th>반</th><th>남</th><th>여</th><th>계</th><th>비고</th>
                    </tr>
                </thead>
                <tbody>
                    {Array.from({ length: rows }, (_, i) => {
                        const c = i + 1;
                        const beforeList = c <= n ? students.filter(s => s.originalClass === c) : null;
                        const before = beforeList ? countMF(beforeList) : null;
                        const name = newNames[i];
                        const st = name ? after[i] : null;
                        return (
                            <tr key={i}>
                                <td>{before ? c : ''}</td>
                                <td>{before ? before.m : ''}</td>
                                <td>{before ? before.f : ''}</td>
                                <td>{before ? before.t : ''}</td>
                                <td className="small">{beforeList ? transferLabel(beforeList.filter(s => s.isTransfer).length) : ''}</td>
                                <td>{name ? `${name}반` : ''}</td>
                                <td>{st ? st.M : ''}</td>
                                <td>{st ? st.F : ''}</td>
                                <td>{st ? st.total : ''}</td>
                                <td className="small">{st ? transferLabel(st.transfer) : ''}</td>
                            </tr>
                        );
                    })}
                    <tr className="total-row">
                        <td>계</td>
                        <td>{beforeTotal.m}</td><td>{beforeTotal.f}</td><td>{beforeTotal.t}</td><td />
                        <td>계</td>
                        <td>{afterTotal.m}</td><td>{afterTotal.f}</td><td>{afterTotal.t}</td><td />
                    </tr>
                </tbody>
            </table>
        </article>
    );
};

// 서식 2: 원래 반별 분반기초자료 (신반 칸에 ○)
const Form2 = ({ config, processedData, years, classNum }) => {
    const newNames = NEW_CLASS_NAMES.slice(0, config.totalNewClasses);
    const list = processedData.allAssigned.filter(s => s.originalClass === classNum);
    const boys = list.filter(s => s.gender === 'M').sort(sortByRank);
    const girls = list.filter(s => s.gender === 'F').sort(sortByRank);
    const rows = Math.max(boys.length, girls.length, 1);
    const c = countMF(list);
    const teacher = config.classTeachers?.[classNum] || '';

    const half = (arr, i) => {
        const s = arr[i];
        return (
            <>
                <td>{s ? i + 1 : ''}</td>
                <td>{s ? s.number : ''}</td>
                <td className="name-cell">{s ? s.name : ''}</td>
                {newNames.map(nm => <td key={nm} className="mark">{s && s.newClass === nm ? '○' : ''}</td>)}
                <td className="small left">{s ? form2Note(s) : ''}</td>
            </>
        );
    };

    return (
        <article className="sheet">
            <FormHeader
                label="<서식 2> 분반기초자료"
                title={`${years.currentYear}학년도 학급별 분반기초자료`}
                years={years}
                schoolName={config.schoolName}
            />
            <table className="form-table form2-head">
                <tbody>
                    <tr>
                        <td>{years.currentYear}학년도</td>
                        <td>제 {config.grade} 학년 {classNum} 반</td>
                        <td>재적</td>
                        <td>남( {c.m} )명, 여( {c.f} )명</td>
                        <td>계( {c.t} )명</td>
                        <td>담임</td>
                        <td>{teacher} (인)</td>
                    </tr>
                </tbody>
            </table>
            <table className="form-table form2">
                <thead>
                    <tr>
                        <th colSpan={4 + newNames.length}>남 자</th>
                        <th colSpan={4 + newNames.length}>여 자</th>
                    </tr>
                    <tr>
                        {[0, 1].map(k => (
                            <React.Fragment key={k}>
                                <th rowSpan={2}>순</th>
                                <th rowSpan={2}>번호</th>
                                <th rowSpan={2}>성 명</th>
                                <th colSpan={newNames.length}>신반</th>
                                <th rowSpan={2}>비고</th>
                            </React.Fragment>
                        ))}
                    </tr>
                    <tr>
                        {[0, 1].map(k => (
                            <React.Fragment key={k}>
                                {newNames.map(nm => <th key={nm} className="mark">{nm}</th>)}
                            </React.Fragment>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {Array.from({ length: rows }, (_, i) => (
                        <tr key={i}>
                            {half(boys, i)}
                            {half(girls, i)}
                        </tr>
                    ))}
                </tbody>
            </table>
        </article>
    );
};

// 서식 3: 새 반별 가출석부 (가나다순, 남녀 구분 없음)
const Form3 = ({ config, processedData, years, className }) => {
    const list = processedData.allAssigned
        .filter(s => s.newClass === className)
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'));
    const per = Math.max(20, Math.ceil(list.length / 2));
    const c = countMF(list);

    const half = (i) => {
        const s = list[i];
        return (
            <>
                <td>{i + 1}</td>
                <td className="name-cell">{s ? s.name : ''}</td>
                <td>{s ? (s.gender === 'M' ? '남' : '여') : ''}</td>
                <td>{s ? s.originalClass : ''}</td>
                <td>{s ? s.number : ''}</td>
                <td className="small">{s ? form3Note(s) : ''}</td>
            </>
        );
    };

    return (
        <article className="sheet">
            <div className="form-label">&lt;서식 3&gt; {years.nextYear}학년도 가출석부</div>
            <h2 className="form-title">
                {years.nextYear}학년도 ( {config.grade + 1} )학년 ( {className} )반 가출석부
            </h2>
            <div className="form-meta">
                <span>{years.dateLabel}</span>
                <span>{config.schoolName}</span>
            </div>
            <div className="form3-top">
                <table className="form-table form3-count">
                    <tbody>
                        <tr><th rowSpan={2}>재적</th><th>남</th><th>여</th><th>합계</th></tr>
                        <tr><td>{c.m}</td><td>{c.f}</td><td>{c.t}</td></tr>
                    </tbody>
                </table>
                <div className="form3-sign">
                    <div>제 {config.grade + 1} 학년 {className} 반</div>
                    <div>기록자 <span className="sign-name" /> (인)</div>
                </div>
            </div>
            <div className="form-note">※출석번호 : 남녀구분하지 않음(가나다순)</div>
            <table className="form-table form3">
                <thead>
                    <tr>
                        {[0, 1].map(k => (
                            <React.Fragment key={k}>
                                <th rowSpan={2}>번 호</th>
                                <th rowSpan={2}>성 명</th>
                                <th rowSpan={2}>성별<br />(남여)</th>
                                <th colSpan={2}>전년도({years.currentYear})</th>
                                <th rowSpan={2}>비 고</th>
                            </React.Fragment>
                        ))}
                    </tr>
                    <tr>
                        <th>반</th><th>번호</th>
                        <th>반</th><th>번호</th>
                    </tr>
                </thead>
                <tbody>
                    {Array.from({ length: per }, (_, i) => (
                        <tr key={i}>
                            {half(i)}
                            {half(i + per)}
                        </tr>
                    ))}
                </tbody>
            </table>
        </article>
    );
};

// 결과를 내기 전에 확인할 것들 (막지는 않는다)
const buildChecks = (config, students) => {
    const items = [];
    const inRange = students.filter(s => s.originalClass <= config.totalCurrentClasses);
    const emptyClasses = Array.from({ length: config.totalCurrentClasses }, (_, i) => i + 1)
        .filter(c => !inRange.some(s => s.originalClass === c));
    if (emptyClasses.length) items.push(`학생이 0명인 반: ${emptyClasses.map(c => `${c}반`).join(', ')}`);

    const noName = inRange.filter(s => !s.name.trim()).length;
    if (noName) items.push(`이름이 빈 학생 ${noName}명`);

    const noRank = inRange.filter(s => !s.rank).length;
    if (noRank) items.push(`석차가 없는 학생 ${noRank}명`);

    const dups = [];
    const groups = {};
    inRange.forEach(s => {
        if (!s.rank) return;
        const k = `${s.originalClass}|${s.gender}|${s.rank}`;
        groups[k] = (groups[k] || 0) + 1;
    });
    Object.entries(groups).forEach(([k, cnt]) => {
        if (cnt < 2) return;
        const [c, g, r] = k.split('|');
        dups.push(`${c}반 ${g === 'M' ? '남' : '여'} ${r}등(${cnt}명)`);
    });
    if (dups.length) items.push(`같은 반·같은 성별 안에서 석차가 겹쳐요: ${dups.slice(0, 6).join(', ')}${dups.length > 6 ? ` 외 ${dups.length - 6}건` : ''}`);

    const noNumber = inRange.filter(s => !String(s.number || '').trim()).length;
    if (noNumber) items.push(`출석번호가 빈 학생 ${noNumber}명 (서식 3 전년도 번호가 비어요)`);
    return items;
};

const TABS = [
    { key: 'f1', label: '서식 1 통계표' },
    { key: 'f2', label: '서식 2 반별 기초자료' },
    { key: 'f3', label: '서식 3 가출석부' },
];

const ResultTab = ({ config, students, processedData, years, toast, openSeparation }) => {
    const [tab, setTab] = useState('f1');
    const [busy, setBusy] = useState(false);
    const newNames = NEW_CLASS_NAMES.slice(0, config.totalNewClasses);
    const checks = buildChecks(config, students);
    const unresolved = processedData.pairChecks.filter(p => p.status !== 'ok');

    // Ctrl+P로도 확인 전 명단이 나가지 않도록 서식 자체를 그리지 않는다.
    if (unresolved.length) {
        const conflicts = unresolved.filter(p => p.status === 'conflict').length;
        return (
            <div className="panel result-blocked no-print" role="alert">
                <h2 className="section-title">분리 배정 {unresolved.length}쌍을 확인해 주세요</h2>
                {unresolved.length > conflicts && <p>명단과 일치하지 않는 학생이 있어요. 학년·반·이름과 동명이인의 출석번호를 확인해 주세요.</p>}
                {conflicts > 0 && <p>분리할 학생 {conflicts}쌍이 같은 반에 있어요. 새 학년 반 수나 전체 조정에서 고정한 학생을 확인해 주세요.</p>}
                <p>모든 쌍이 서로 다른 반에 배정되면 서식을 인쇄하거나 hwpx로 받을 수 있어요.</p>
                <button type="button" className="btn btn-primary" onClick={openSeparation}>분리 배정 확인</button>
            </div>
        );
    }

    const download = async () => {
        setBusy(true);
        try {
            await downloadResultHwpx({ config, students, assigned: processedData.allAssigned });
            toast('서식 1·2·3을 hwpx로 내려받았어요.');
        } catch (e) {
            toast(`hwpx를 만들지 못했어요. ${e.message || ''}`, { type: 'error' });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="result-wrap">
            <div className="toolbar no-print">
                <div className="segmented" role="tablist" aria-label="서식">
                    {TABS.map(t => (
                        <button
                            key={t.key}
                            type="button"
                            role="tab"
                            aria-selected={tab === t.key}
                            className={tab === t.key ? 'is-active' : ''}
                            onClick={() => setTab(t.key)}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
                <div className="toolbar-right">
                    {!config.schoolName && <span className="text-warn small">설정에서 학교 이름을 넣으면 서식에 같이 나와요</span>}
                    <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                        <Printer size={16} /> 이 서식 인쇄
                    </button>
                    <button type="button" className="btn btn-primary" disabled={busy} onClick={download}>
                        <Download size={16} /> {busy ? '만드는 중이에요…' : 'hwpx로 받기 (서식 1·2·3)'}
                    </button>
                </div>
            </div>

            {checks.length > 0 && (
                <details className="check-box no-print" open>
                    <summary>
                        <AlertTriangle size={16} /> 결과를 내기 전에 확인해 주세요 ({checks.length}건)
                    </summary>
                    <ul>
                        {checks.map((c, i) => <li key={i}>{c}</li>)}
                    </ul>
                </details>
            )}

            <div className={`preview-area ${checks.length ? 'has-checks' : ''}`}>
                {tab === 'f1' && <Form1 config={config} students={students} processedData={processedData} years={years} />}
                {tab === 'f2' && Array.from({ length: config.totalCurrentClasses }, (_, i) => (
                    <Form2 key={i} config={config} processedData={processedData} years={years} classNum={i + 1} />
                ))}
                {tab === 'f3' && newNames.map(nm => (
                    <Form3 key={nm} config={config} processedData={processedData} years={years} className={nm} />
                ))}
            </div>
        </div>
    );
};

export default ResultTab;
