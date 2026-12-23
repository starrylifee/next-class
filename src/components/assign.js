import { NEW_CLASS_NAMES } from '../hwpx/build.js';
import { applySeparation } from './applySeparation.js';

// 배정 알고리즘 (이전 버전 로직 그대로, 화면 밖에서도 쓰려고 순수 함수로 뺐다)
export const assignClasses = (students, config) => {
    const classGroups = {};
    for (let i = 1; i <= config.totalCurrentClasses; i++) {
        classGroups[i] = { boys: [], girls: [] };
    }

    students.forEach(s => {
        const classIdx = s.originalClass;
        if (classGroups[classIdx]) {
            if (s.gender === 'M') classGroups[classIdx].boys.push(s);
            else classGroups[classIdx].girls.push(s);
        }
    });

    const sortFn = (a, b) => {
        if (a.isTransfer && !b.isTransfer) return 1;
        if (!a.isTransfer && b.isTransfer) return -1;
        if (a.rank !== b.rank) return a.rank - b.rank;
        return a.name.localeCompare(b.name);
    };

    const allAssigned = [];
    const validNew = NEW_CLASS_NAMES.slice(0, config.totalNewClasses);

    for (let classNum = 1; classNum <= config.totalCurrentClasses; classNum++) {
        const { boys, girls } = classGroups[classNum];
        boys.sort(sortFn);
        girls.sort(sortFn);

        let boyStartIdx;
        let girlStartIdx;
        switch (config.assignmentMethod) {
            case 'simple':
                boyStartIdx = 0;
                girlStartIdx = 0;
                break;
            case 'snake':
                boyStartIdx = (classNum - 1) % config.totalNewClasses;
                girlStartIdx = (classNum - 1) % config.totalNewClasses;
                break;
            case 'zigzag':
            case 'staggered':
            default:
                boyStartIdx = (classNum - 1) % config.totalNewClasses;
                girlStartIdx = classNum % config.totalNewClasses;
                break;
        }

        const place = (list, startIdx) => {
            list.forEach((student, index) => {
                let targetClassIdx;
                const m = config.totalNewClasses;
                if (config.assignmentMethod === 'zigzag') {
                    // 지그재그(S자): 석차 1~m등은 정방향, m+1~2m등은 역방향으로 꺾어 내려가고, 시작 반은 스태거드처럼 돌린다
                    const round = Math.floor(index / m), pos = index % m;
                    targetClassIdx = ((round % 2 ? m - 1 - pos : pos) + startIdx) % m;
                } else if (config.assignmentMethod === 'snake' && classNum % 2 === 0) {
                    targetClassIdx = m - 1 - ((startIdx + index) % m);
                } else {
                    targetClassIdx = (startIdx + index) % config.totalNewClasses;
                }
                const autoClass = NEW_CLASS_NAMES[targetClassIdx];
                const manual = validNew.includes(student.manualClass) ? student.manualClass : null;
                const adjusted = config.separationPairs?.length && validNew.includes(student.adjustedClass)
                    ? student.adjustedClass : null;
                allAssigned.push({
                    ...student,
                    newClass: manual || adjusted || autoClass,
                    autoClass,
                    isManual: !!manual,
                });
            });
        };
        place(boys, boyStartIdx);
        place(girls, girlStartIdx);
    }

    // 수동 고정까지 반영한 뒤 분리하고, 모든 통계와 서식은 조정이 끝난 새 반으로 계산한다.
    const pairChecks = applySeparation(allAssigned, config, validNew);
    const stats = {};
    validNew.forEach(c => {
        stats[c] = { M: 0, F: 0, total: 0, transfer: 0, byOriginalClass: {} };
        for (let i = 1; i <= config.totalCurrentClasses; i++) stats[c].byOriginalClass[i] = 0;
    });

    allAssigned.forEach(s => {
        if (stats[s.newClass]) {
            if (s.gender === 'M') stats[s.newClass].M++;
            else stats[s.newClass].F++;
            stats[s.newClass].total++;
            if (s.isTransfer) stats[s.newClass].transfer++;
            stats[s.newClass].byOriginalClass[s.originalClass]++;
        }
    });

    const assignedBoys = allAssigned.filter(s => s.gender === 'M');
    const assignedGirls = allAssigned.filter(s => s.gender === 'F');
    return { assignedBoys, assignedGirls, allAssigned, stats, pairChecks };
};
