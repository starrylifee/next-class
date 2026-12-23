import React, { useMemo } from 'react';
import { assignClasses } from './assign.js';
import { NEW_CLASS_NAMES } from '../hwpx/index.js';
import { METHOD_ORDER } from './constants.js';

// 예시: 원래 3개 반 × 남학생 8명을 새 4개 반으로. 실제 배정 함수를 그대로 돌려 그림이 코드와 늘 같다.
const SAMPLE_CLASSES = 3;
const SAMPLE_PER_CLASS = 8;
const SAMPLE_NEW = 4;

const SAMPLE_STUDENTS = Array.from({ length: SAMPLE_CLASSES * SAMPLE_PER_CLASS }, (_, i) => {
    const c = Math.floor(i / SAMPLE_PER_CLASS) + 1;
    const r = (i % SAMPLE_PER_CLASS) + 1;
    return {
        id: i + 1, name: `예시${c}-${r}`, gender: 'M', rank: r, number: String(r),
        note: '', isTransfer: false, manualClass: null, originalClass: c,
    };
});

// 새 반별 4톤: 옅은 회색 → 포인트 네이비 (글자 대비가 충분한 조합)
const TONES = [
    { bg: '#e8ebf0', fg: '#1a2230' },
    { bg: '#b8c3d3', fg: '#1a2230' },
    { bg: '#5a6e8e', fg: '#ffffff' },
    { bg: '#1f3a68', fg: '#ffffff' },
];

export const MethodDiagram = ({ method }) => {
    const grid = useMemo(() => {
        const { allAssigned } = assignClasses(SAMPLE_STUDENTS, {
            totalCurrentClasses: SAMPLE_CLASSES,
            totalNewClasses: SAMPLE_NEW,
            assignmentMethod: method,
        });
        return Array.from({ length: SAMPLE_CLASSES }, (_, ci) => Array.from({ length: SAMPLE_PER_CLASS }, (_, ri) => (
            allAssigned.find(s => s.originalClass === ci + 1 && s.rank === ri + 1)?.newClass || ''
        )));
    }, [method]);

    return (
        <table className="method-diagram" aria-label="배정 예시: 원래 1~3반 남학생 석차 1~8등이 들어가는 새 반">
            <thead>
                <tr>
                    <th scope="col"><span className="sr-only">원래 반</span></th>
                    {Array.from({ length: SAMPLE_PER_CLASS }, (_, i) => <th key={i} scope="col">{i + 1}등</th>)}
                </tr>
            </thead>
            <tbody>
                {grid.map((row, ci) => (
                    <tr key={ci}>
                        <th scope="row">{ci + 1}반</th>
                        {row.map((nc, ri) => {
                            const tone = TONES[Math.max(0, NEW_CLASS_NAMES.indexOf(nc)) % TONES.length];
                            return (
                                <td key={ri} style={{ background: tone.bg, color: tone.fg }}>{nc}</td>
                            );
                        })}
                    </tr>
                ))}
            </tbody>
        </table>
    );
};

// 지금 명단으로 각 방식을 돌려 본 비교 숫자 (수동 고정은 무시)
const spread = (values) => (values.length ? Math.max(...values) - Math.min(...values) : 0);

export const compareMethod = (students, config, method) => {
    const pure = students.map(s => ({ ...s, manualClass: null, adjustedClass: null }));
    const { allAssigned, stats } = assignClasses(pure, { ...config, assignmentMethod: method });
    const names = NEW_CLASS_NAMES.slice(0, config.totalNewClasses);

    // 석차를 원래 반·같은 성별 인원으로 나눈 백분위
    const groupSize = {};
    allAssigned.forEach(s => {
        const k = `${s.originalClass}|${s.gender}`;
        groupSize[k] = (groupSize[k] || 0) + 1;
    });
    const avgPct = names.map(c => {
        const ranked = allAssigned.filter(s => s.newClass === c && s.rank > 0);
        if (!ranked.length) return null;
        const sum = ranked.reduce((a, s) => a + (s.rank / groupSize[`${s.originalClass}|${s.gender}`]) * 100, 0);
        return sum / ranked.length;
    }).filter(v => v !== null);

    return {
        total: spread(names.map(c => stats[c]?.total || 0)),
        boys: spread(names.map(c => stats[c]?.M || 0)),
        girls: spread(names.map(c => stats[c]?.F || 0)),
        rankPct: avgPct.length ? spread(avgPct) : null,
    };
};

export const useMethodComparison = (students, config) => useMemo(() => {
    if (!students.length) return null;
    const rows = {};
    METHOD_ORDER.forEach(m => { rows[m] = compareMethod(students, config, m); });
    const best = {};
    ['total', 'boys', 'girls', 'rankPct'].forEach(k => {
        const vals = METHOD_ORDER.map(m => rows[m][k]).filter(v => v !== null);
        best[k] = vals.length ? Math.min(...vals) : null;
    });
    return { rows, best };
}, [students, config]);

export const CompareLine = ({ result, best }) => {
    if (!result) return null;
    const cell = (label, value, key, fmt) => (
        <span className={value !== null && best[key] !== null && Math.abs(value - best[key]) < 1e-9 ? 'is-best' : ''}>
            {label} {value === null ? '-' : fmt(value)}
        </span>
    );
    return (
        <div className="compare-line">
            {cell('인원 차', result.total, 'total', v => `${v}명`)}
            {cell('남 차', result.boys, 'boys', v => `${v}명`)}
            {cell('여 차', result.girls, 'girls', v => `${v}명`)}
            {cell('평균 석차 차', result.rankPct, 'rankPct', v => `${v.toFixed(1)}%p`)}
        </div>
    );
};
