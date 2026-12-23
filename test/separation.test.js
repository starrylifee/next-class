import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { assignClasses } from '../src/components/assign.js';
import { METHOD_ORDER } from '../src/components/constants.js';
import { buildResult } from '../src/hwpx/build.js';
import { checkPairs, clearAdjustments, joinsPair, normalizePairs, recordMove, studentsForSettings } from '../src/separation.js';

const base = { grade: 3, totalCurrentClasses: 2, totalNewClasses: 3, assignmentMethod: 'staggered' };
const student = (id, originalClass, rank, extra = {}) => ({
    id, originalClass, rank, number: String(rank), name: `학생${id}`, gender: 'M', isTransfer: false, manualClass: null, ...extra,
});
const students = [
    student(1, 1, 1), student(2, 1, 2), student(3, 1, 3),
    student(4, 2, 1), student(5, 2, 2), student(6, 2, 3),
];
const ref = (id, originalClass = id <= 3 ? 1 : 2) => ({ originalClass, name: `학생${id}`, number: '' });
const pair = (a, b) => ({ grade: 3, a: ref(a), b: ref(b) });
const config = { ...base, separationPairs: [pair(1, 6)] };
const layout = result => result.allAssigned.map(s => s.newClass);
const statuses = result => result.pairChecks.map(c => c.status);

test('기존 방식 4종에서 조건이 없거나 이미 분리돼 있으면 배정을 바꾸지 않는다', () => {
    assert.deepEqual(normalizePairs(), []);
    for (const assignmentMethod of METHOD_ORDER) {
        const cfg = { ...base, assignmentMethod };
        const original = assignClasses(students, cfg);
        assert.deepEqual(layout(original), original.allAssigned.map(s => s.autoClass));
        const stable = assignClasses(students, { ...cfg, separationPairs: [pair(1, 2)] });
        assert.deepEqual(stable.allAssigned, original.allAssigned);
        assert.deepEqual(stable.stats, original.stats);
        assert.deepEqual(statuses(stable), ['ok']);
    }
});

test('같은 반이면 동성·동석차 맞교환으로 인원과 석차를 유지하고 통계를 다시 낸다', () => {
    const snapshot = structuredClone(students);
    const result = assignClasses(students, config);
    assert.deepEqual(layout(result), ['나', '나', '다', '가', '다', '가']);
    assert.deepEqual(result.stats['가'].byOriginalClass, { 1: 0, 2: 2 });
    assert.deepEqual(result.stats['나'].byOriginalClass, { 1: 2, 2: 0 });
    assert.deepEqual(Object.values(result.stats).map(s => s.total), [2, 2, 2]);
    assert.deepEqual(statuses(result), ['ok']);
    assert.equal(result.allAssigned.filter(s => s.isManual).length, 0);
    assert.deepEqual(students, snapshot);
    assert.deepEqual(result, assignClasses(students, config));
});

test('석차가 비어 있거나 직접 고정된 학생보다 석차가 가까운 교환 상대를 고른다', () => {
    const roster = [
        student(1, 1, 1), student(2, 1, 2, { manualClass: '나' }), student(3, 1, 3),
        student(4, 2, 0), student(5, 2, 4), student(6, 2, 5, { manualClass: '가' }),
    ];
    const result = assignClasses(roster, config);
    assert.deepEqual(result.allAssigned.filter(s => !s.isManual && s.newClass !== s.autoClass).map(s => s.id), [1, 3]);
    assert.deepEqual(statuses(result), ['ok']);
});

test('미리 등록한 조건은 명단 교체 후에도 학년·원래 반·공백을 정리한 이름으로 찾는다', () => {
    assert.deepEqual(statuses(assignClasses([], config)), ['pending']);
    assert.deepEqual(statuses(assignClasses(students.slice(0, 3), config)), ['pending']);
    const roster = students.map(s => ({ ...s, id: s.id + 100, name: ' ' + s.name + ' ' }));
    roster.push(student(200, 2, 4, { name: '학생1' }));
    const result = assignClasses(roster, config);
    assert.deepEqual(statuses(result), ['ok']);
    assert.equal(result.pairChecks[0].a.id, 101);
    assert.equal(result.pairChecks[0].b.id, 106);
    assert.deepEqual(statuses(assignClasses(roster, { ...config, grade: 4 })), ['invalid']);
    assert.deepEqual(statuses(assignClasses(roster, { ...config, totalCurrentClasses: 1 })), ['invalid']);
});

test('동명이인은 번호로만 구분하고 자기 자신·순서만 바꾼 중복은 거절한다', () => {
    const roster = [...students, student(7, 1, 4, { name: '학생1' })];
    assert.deepEqual(statuses(assignClasses(roster, config)), ['ambiguous']);
    const unique = { ...pair(1, 6), a: { ...ref(1), number: '04' } };
    const result = assignClasses(roster, { ...base, separationPairs: [unique] });
    assert.deepEqual(statuses(result), ['ok']);
    assert.equal(result.pairChecks[0].a.id, 7);
    const sameName = { ...unique, b: { ...ref(1), number: '1' } };
    assert.equal(checkPairs(result.allAssigned, { ...base, separationPairs: [sameName] })[0].b.id, 1);
    const rules = [pair(1, 1), pair(1, 6), pair(6, 1), { ...pair(6, 1), a: { ...ref(6), number: '3' } }];
    assert.deepEqual(statuses(assignClasses(students, { ...base, separationPairs: rules })), ['invalid', 'ok', 'invalid', 'invalid']);
});

test('교환 상대에게 걸린 다른 조건도 지키고 같은 학생을 여러 쌍에 넣을 수 있다', () => {
    const cfg = { ...base, separationPairs: [pair(1, 6), pair(4, 6), pair(1, 3)] };
    const result = assignClasses(students, cfg);
    assert.deepEqual(statuses(result), ['ok', 'ok', 'ok']);
    assert.deepEqual(Object.values(result.stats).map(s => s.total), [2, 2, 2]);
});

test('고정은 건드리지 않고 교환할 학생이 없으면 빈 반을 이용한다', () => {
    const cfg = { ...config, assignmentMethod: 'simple', totalNewClasses: 2 };
    const roster = [{ ...students[0], manualClass: '가' }, students[5]];
    const result = assignClasses(roster, cfg);
    assert.deepEqual(layout(result), ['가', '나']);
    assert.equal(result.allAssigned[0].isManual, true);
    assert.deepEqual(statuses(result), ['ok']);
    const both = assignClasses(roster.map(s => ({ ...s, manualClass: '가' })), cfg);
    assert.deepEqual(layout(both), ['가', '가']);
    assert.deepEqual(statuses(both), ['conflict']);
    assert.deepEqual(statuses(assignClasses(roster, { ...cfg, totalNewClasses: 1 })), ['conflict']);
});

test('여러 조건 때문에 성별이 다른 두 명을 교환해도 다른 학생과 맞춰 성별 인원을 복원한다', () => {
    const roster = [
        student(1, 1, 1), student(2, 1, 2), student(3, 1, 1, { gender: 'F', manualClass: '가' }),
        student(4, 2, 1, { gender: 'F' }), student(5, 2, 2, { gender: 'F' }),
    ];
    const cfg = { ...base, assignmentMethod: 'simple', totalNewClasses: 2 };
    const original = assignClasses(roster, cfg);
    const result = assignClasses(roster, { ...cfg, separationPairs: [pair(1, 3), pair(1, 5)] });
    assert.deepEqual(statuses(result), ['ok', 'ok']);
    for (const c of ['가', '나']) {
        assert.equal(result.stats[c].M, original.stats[c].M);
        assert.equal(result.stats[c].F, original.stats[c].F);
    }
});

test('두 반으로 분리할 수 없는 삼각형은 미해결로 남기고 새 반을 늘리면 적용한다', () => {
    const rules = [pair(1, 2), pair(2, 3), pair(1, 3)];
    const cfg = { ...config, separationPairs: rules };
    assert.ok(statuses(assignClasses(students, { ...cfg, totalNewClasses: 2 })).includes('conflict'));
    assert.deepEqual(statuses(assignClasses(students, cfg)), ['ok', 'ok', 'ok']);
});

test('한 번의 교환으로 풀 수 없을 때 연결된 학생을 함께 조정한 뒤 빈자리를 채운다', () => {
    const roster = Array.from({ length: 8 }, (_, i) => student(i + 1, 1, i + 1));
    const separationPairs = [[1, 3], [1, 2], [1, 4], [3, 6], [3, 8]]
        .map(([a, b]) => ({ grade: 3, a: ref(a, 1), b: ref(b, 1) }));
    const result = assignClasses(roster, { ...base, totalNewClasses: 2, separationPairs });
    assert.ok(result.pairChecks.every(p => p.status === 'ok'));
    assert.deepEqual(Object.values(result.stats).map(s => s.total), [4, 4]);
});

test('수동 이동·교환은 두 방향을 검사하고 허용된 조작은 선택한 학생만 옮긴다', () => {
    const result = assignClasses(students, config);
    const checks = result.pairChecks;
    assert.ok(joinsPair(checks, new Map([[1, '가']])));
    assert.ok(joinsPair(checks, new Map([[2, '가'], [6, '나']])));
    assert.ok(!joinsPair(checks, new Map([[1, '가'], [6, '나']])));
    const moves = new Map([[1, '다'], [3, '나']]);
    assert.ok(!joinsPair(checks, moves));
    const changed = recordMove(students, result.allAssigned, moves);
    const after = assignClasses(changed, config);
    assert.deepEqual(layout(after), ['다', '나', '나', '가', '다', '가']);
    assert.deepEqual(after.allAssigned.filter(s => s.isManual).map(s => s.id), [1, 3]);
    assert.deepEqual(studentsForSettings(changed, config, base), clearAdjustments(changed));
    assert.deepEqual(studentsForSettings(changed, config, { ...config, schoolName: '학교' }), changed);
});

test('결과 hwpx는 미확인·충돌을 거부하고 분리 조건을 문서에 기록하지 않는다', async () => {
    const template = await readFile(new URL('../src/hwpx/template.hwpx', import.meta.url));
    const years = { currentYear: 2026, nextYear: 2027, dateLabel: '2026. 12. 23.' };
    const make = assigned => buildResult(template, { config, assigned, years });
    await assert.rejects(make([]), /분리 배정/);
    await assert.rejects(make(assignClasses(students, base).allAssigned), /분리 배정/);
    const assigned = assignClasses(students, config).allAssigned;
    const archive = await JSZip.loadAsync(await make(assigned));
    const xml = await archive.file('Contents/section0.xml').async('string');
    assert.doesNotMatch(xml, /분리 배정|separationPairs/);
    for (const s of students) assert.equal(xml.split(s.name).length - 1, 2);
});
