// 엑셀·hwpx로 명단을 교체하면 학생 id가 바뀐다. 분리 조건은 현재 학년·원래 반·이름으로 다시 찾는다.
const nameKey = name => String(name ?? '').normalize('NFC').replace(/\s+/g, '');
const numberKey = number => String(number ?? '').trim().replace(/^0+(?=\d)/, '');
const identity = s => JSON.stringify([Number(s.originalClass), nameKey(s.name), numberKey(s.number)]);

export const emptyPair = (grade) => ({
    grade,
    a: { originalClass: 1, name: '', number: '' },
    b: { originalClass: 1, name: '', number: '' },
});

export const isBlankPair = ({ a, b }) => [a, b].every(s => !nameKey(s.name) && !numberKey(s.number));

// 예전 작업 파일에는 이 항목이 없다. 손상된 조건을 임의로 버리지는 않는다.
export const normalizePairs = (pairs = []) => {
    const read = s => ({
        originalClass: Number(s.originalClass),
        name: s.name.trim(),
        number: String(s.number ?? '').trim(),
    });
    return pairs.map(p => ({ grade: Number(p.grade), a: read(p.a), b: read(p.b) }));
};

const findStudent = (students, ref) => {
    const name = nameKey(ref.name);
    const number = numberKey(ref.number);
    return students.filter(s => Number(s.originalClass) === Number(ref.originalClass)
        && nameKey(s.name) === name && (!number || numberKey(s.number) === number));
};

// 같은 검사를 설정 미리보기, 배정, 최종 서식 생성에서 사용한다.
export function checkPairs(students, config) {
    const seen = new Set();
    const resolved = new Set();
    return (config.separationPairs ?? []).map(pair => {
        const { a, b, grade } = pair;
        const invalid = message => ({ status: 'invalid', message });
        if (!nameKey(a.name) || !nameKey(b.name)) return invalid('두 학생의 이름을 모두 입력해 주세요.');
        if (grade !== config.grade) return invalid('현재 학년과 달라요. 학년을 확인해 주세요.');
        if ([a, b].some(s => !Number.isInteger(s.originalClass) || s.originalClass < 1
            || s.originalClass > config.totalCurrentClasses)) return invalid('현재 반 수에 맞게 원래 반을 골라 주세요.');
        if (a.originalClass === b.originalClass && nameKey(a.name) === nameKey(b.name)
            && (!numberKey(a.number) || !numberKey(b.number) || numberKey(a.number) === numberKey(b.number))) {
            return invalid('같은 학생은 지정할 수 없어요. 동명이인이면 서로 다른 출석번호를 입력해 주세요.');
        }
        const key = JSON.stringify([identity(a), identity(b)].sort());
        const duplicate = invalid('이미 등록한 두 학생이에요. 중복된 쌍을 지워 주세요.');
        if (seen.has(key)) return duplicate;
        seen.add(key);

        const matches = [findStudent(students, a), findStudent(students, b)];
        const labels = ['첫 번째', '두 번째'];
        const ambiguous = matches.findIndex(list => list.length > 1);
        if (ambiguous >= 0) {
            const numbers = matches[ambiguous].map(s => numberKey(s.number));
            const hint = numbers.every(Boolean) && new Set(numbers).size === numbers.length
                ? `${numbers.map(n => n + '번').join('·')} 중 한 명의 출석번호를 입력해 주세요.`
                : '명단에서 출석번호가 비었거나 겹치는지 확인해 주세요.';
            return { status: 'ambiguous', message: `${labels[ambiguous]} 학생과 이름이 같은 학생이 여럿이에요. ${hint}` };
        }
        const missing = matches.findIndex(list => !list.length);
        if (missing >= 0) {
            const who = matches.every(list => !list.length) ? '두 학생' : `${labels[missing]} 학생`;
            return { status: 'pending', message: `아직 ${who}을 명단에서 찾지 못했어요. 명단에 추가되면 자동으로 적용해요.` };
        }
        const [[first], [second]] = matches;
        const matchedKey = JSON.stringify([identity(first), identity(second)].sort());
        if (resolved.has(matchedKey)) return duplicate;
        resolved.add(matchedKey);
        const refs = { a: first, b: second };
        if (first.newClass && second.newClass && first.newClass !== second.newClass) {
            return { ...refs, status: 'ok', message: `${first.newClass}반 · ${second.newClass}반으로 분리했어요.` };
        }
        let message = '분리할 수 있는 배정을 찾지 못했어요. 반 수와 고정한 학생을 확인해 주세요.';
        if (config.totalNewClasses < 2) message = '분리하려면 새 학년 반 수를 2개 이상으로 늘려 주세요.';
        else if (first.isManual && second.isManual) message = `두 학생 모두 ${first.newClass}반에 고정돼 있어요. 전체 조정에서 한 명의 고정을 풀어 주세요.`;
        return { ...refs, status: 'conflict', message };
    });
}

// 옮기거나 맞바꿀 때 두 학생의 이동을 동시에 반영해 이미 분리된 쌍이 합쳐지지 않게 한다.
export function joinsPair(checks, destinations) {
    const target = s => destinations.get(s.id) ?? s.newClass;
    return checks.some(({ a, b, status }) => status === 'ok' && target(a) === target(b));
}

// 보이는 배치에서 두 명만 맞바꾼다. 이전 자동 교환의 상대까지 원래 반으로
// 돌아가지 않도록, 직접 고정하지 않은 학생의 조정된 자리도 함께 기억한다.
export function recordMove(students, assigned, destinations) {
    const current = new Map(assigned.map(s => [s.id, s]));
    return students.map(s => {
        if (destinations.has(s.id)) return { ...s, manualClass: destinations.get(s.id) };
        const row = current.get(s.id);
        if (row && !row.isManual && row.newClass !== row.autoClass) return { ...s, adjustedClass: row.newClass };
        return s;
    });
}

// 명단·배정 기준이 바뀌거나 고정을 풀면 자동 조정은 처음부터 다시 계산한다.
export function clearAdjustments(students) {
    if (!students.some(s => s.adjustedClass)) return students;
    return students.map(s => {
        if (!s.adjustedClass) return s;
        const { adjustedClass, ...original } = s;
        return original;
    });
}

export function studentsForSettings(students, prev, next) {
    const changed = prev.grade !== next.grade || prev.totalCurrentClasses !== next.totalCurrentClasses
        || prev.totalNewClasses !== next.totalNewClasses || prev.assignmentMethod !== next.assignmentMethod
        || JSON.stringify(prev.separationPairs) !== JSON.stringify(next.separationPairs);
    return changed ? clearAdjustments(students) : students;
}
