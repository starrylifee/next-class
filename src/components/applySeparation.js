import { checkPairs } from '../separation.js';

const rankGap = (a, b) => a.rank > 0 && b.rank > 0 ? Math.abs(a.rank - b.rank) : Infinity;

// 앞쪽 기준부터 비교한다. 석차가 없는 학생을 0등으로 보지 않는다.
const better = (score, best) => {
    if (!best) return true;
    const i = score.findIndex((v, j) => v !== best[j]);
    return i !== -1 && score[i] < best[i];
};

const allowed = (neighbors, student, target, other) => {
    for (const peer of neighbors.get(student) ?? []) {
        if (peer !== other && peer.newClass === target) return false;
    }
    return true;
};

// 어느 쪽을 옮겨도 된다. 양쪽 학생의 모든 조건을 통과한 교환만 후보로 삼는다.
function bestSwap(pair, all, neighbors, classes) {
    let best = null;
    for (const student of [pair.a, pair.b]) {
        if (student.isManual) continue;
        const fixes = [...neighbors.get(student)].filter(s => s.newClass === student.newClass).length;
        for (const other of all) {
            if (other.newClass === student.newClass || other.isManual) continue;
            if (!allowed(neighbors, student, other.newClass, other)
                || !allowed(neighbors, other, student.newClass, student)) continue;
            const score = [
                Number(student.gender !== other.gender),
                -fixes,
                Number(!!student.isTransfer !== !!other.isTransfer),
                rankGap(student, other),
                Number(student.originalClass !== other.originalClass),
                Math.abs(classes.indexOf(student.newClass) - classes.indexOf(other.newClass)),
            ];
            if (better(score, best?.score)) best = { student, other, score };
        }
    }
    return best;
}

// 빈 반으로 옮겨야 하거나 여러 쌍이 얽혀 한 번의 교환으로 풀리지 않을 때만 쓴다.
// 해당 조건에 연결된 학생만 다시 배정하고, 끝까지 해를 찾았을 때만 반영한다.
function reassignGroup(group, neighbors, classes, all) {
    const plan = new Map();
    const counts = new Map(classes.map(c => [c, 0]));
    for (const s of all) {
        if (group.has(s) && !s.isManual) continue;
        counts.set(s.newClass, counts.get(s.newClass) + 1);
        if (group.has(s)) plan.set(s, s.newClass);
    }
    // 불가능한 복잡한 조건에서도 입력 화면이 멈추지 않게 제한한다. 미해결 시 출력은 막는다.
    let remaining = 10000;
    const search = () => {
        if (plan.size === group.size) return true;
        if (--remaining < 0) return false;
        let chosen, choices;
        for (const s of group) {
            if (plan.has(s)) continue;
            const forbidden = new Set([...neighbors.get(s)].map(peer => plan.get(peer)));
            const available = classes.filter(c => !forbidden.has(c));
            if (!available.length) return false;
            if (!chosen || available.length < choices.length
                || (available.length === choices.length && neighbors.get(s).size > neighbors.get(chosen).size)) {
                chosen = s;
                choices = available;
            }
        }
        choices.sort((a, b) => Number(b === chosen.newClass) - Number(a === chosen.newClass)
            || counts.get(a) - counts.get(b));
        for (const c of choices) {
            plan.set(chosen, c);
            counts.set(c, counts.get(c) + 1);
            if (search()) return true;
            counts.set(c, counts.get(c) - 1);
            plan.delete(chosen);
        }
        return false;
    };
    if (!search()) return;
    // 두 반에서는 고정이 없는 연결 그룹 전체의 반을 뒤집어도 조건이 유지된다.
    // 양쪽 중 기존 자리를 지킬 수 있는 학생이 더 많은 쪽을 선택한다.
    const changed = [...group].filter(s => s.newClass !== plan.get(s)).length;
    if (classes.length === 2 && changed > group.size / 2 && ![...group].some(s => s.isManual)) {
        plan.forEach((c, s) => plan.set(s, c === classes[0] ? classes[1] : classes[0]));
    }
    plan.forEach((c, s) => { s.newClass = c; });
}

// 여러 학생을 함께 옮기거나 다른 성별끼리 교환한 뒤 생긴 빈자리는 조건에 묶이지 않은 학생으로 채운다.
// 같은 성별끼리 반대 방향으로 이동한 수는 이미 상쇄됐으므로 초과분만 대상으로 한다.
function fillVacancies(all, before, neighbors, classes) {
    const delta = new Map(classes.map(c => [c, { M: 0, F: 0 }]));
    const moves = all.filter(s => s.newClass !== before.get(s));
    for (const s of moves) {
        delta.get(before.get(s))[s.gender]--;
        delta.get(s.newClass)[s.gender]++;
    }
    const totalGap = () => [...delta.values()].reduce((sum, { M, F }) => sum + Math.abs(M + F), 0);
    const initialGap = totalGap();
    const plan = new Map();
    for (const s of moves) {
        const from = before.get(s);
        const to = s.newClass;
        if (delta.get(from)[s.gender] >= 0 || delta.get(to)[s.gender] <= 0) continue;
        let best = null;
        for (const other of all) {
            if (other.newClass !== to || other.gender !== s.gender || other.isManual
                || neighbors.has(other) || plan.has(other)) continue;
            const score = [Number(before.get(other) !== from), Number(!!other.isTransfer !== !!s.isTransfer), rankGap(s, other)];
            if (better(score, best?.score)) best = { other, score };
        }
        if (best) {
            plan.set(best.other, from);
            delta.get(from)[s.gender]++;
            delta.get(to)[s.gender]--;
        }
    }
    // 성비를 맞추느라 전체 인원이 더 어긋나지는 않도록 한다.
    if (totalGap() <= initialGap) plan.forEach((c, s) => { s.newClass = c; });
}

// all은 배정 과정에서 새로 만든 객체 배열이다. 명단·석차·기존 자동 배정·수동 고정은 바꾸지 않는다.
export function applySeparation(all, config, classes) {
    const checks = checkPairs(all, config);
    const conflicts = checks.filter(p => p.status === 'conflict');
    if (!conflicts.length || classes.length < 2) return checks;

    const before = new Map(all.map(s => [s, s.newClass]));
    const neighbors = new Map();
    const link = (s, peer) => {
        if (!neighbors.has(s)) neighbors.set(s, new Set());
        neighbors.get(s).add(peer);
    };
    for (const { a, b } of checks) {
        if (!a || !b) continue;
        link(a, b);
        link(b, a);
    }
    for (const pair of conflicts) {
        if (pair.a.newClass !== pair.b.newClass) continue;
        const swap = bestSwap(pair, all, neighbors, classes);
        if (!swap) continue;
        const { student, other } = swap;
        [student.newClass, other.newClass] = [other.newClass, student.newClass];
    }

    const tried = new Set();
    for (const { a, b } of conflicts) {
        if (a.newClass !== b.newClass || tried.has(a) || (a.isManual && b.isManual)) continue;
        const group = new Set([a]);
        for (const s of group) {
            tried.add(s);
            for (const peer of neighbors.get(s)) group.add(peer);
        }
        reassignGroup(group, neighbors, classes, all);
    }
    fillVacancies(all, before, neighbors, classes);
    return checkPairs(all, config);
}
