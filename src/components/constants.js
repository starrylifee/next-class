// 화면 공용 상수와 작은 도우미

export const MAX_CLASSES = 12;

// 원래 반 구분용 작은 점 색 (면 채우기에는 쓰지 않는다)
export const CLASS_DOT_COLORS = [
    '#b4443a', '#c27a1a', '#a08a12', '#3d7a4f', '#1f7a8c', '#2f5fa8',
    '#6a4fb0', '#a3457a', '#5b6573', '#8a6a45', '#2d7d6f', '#8c3b3b',
];

export const classDot = (classNum) => CLASS_DOT_COLORS[(Math.max(1, classNum) - 1) % CLASS_DOT_COLORS.length];

export const METHOD_LABELS = {
    staggered: '스태거드',
    simple: '단순 순환',
    snake: '스네이크',
};

export const METHOD_DESCS = {
    staggered: '반마다 남녀 시작 반을 한 칸씩 어긋나게 해서 고르게 나눠요. 기본값이에요.',
    simple: '모든 반이 가반부터 차례로 나눠요. 1등은 가반, 2등은 나반 순서예요.',
    snake: '홀수 반은 가반부터, 짝수 반은 마지막 반부터 거꾸로 나눠요.',
};

// 배정 알고리즘과 같은 순서: 전출 예정은 뒤로, 석차 오름차순, 같으면 이름순
export const sortByRank = (a, b) => {
    if (a.isTransfer && !b.isTransfer) return 1;
    if (!a.isTransfer && b.isTransfer) return -1;
    if (a.rank !== b.rank) return a.rank - b.rank;
    return (a.name || '').localeCompare(b.name || '', 'ko');
};

export const nextStudentId = (list) => (list.length ? Math.max(...list.map(s => s.id)) + 1 : 1);
