// 화면 공용 상수와 작은 도우미

export const MAX_CLASSES = 12;

// 원래 반 구분용 작은 점 색 (면 채우기에는 쓰지 않는다)
export const CLASS_DOT_COLORS = [
    '#b4443a', '#c27a1a', '#a08a12', '#3d7a4f', '#1f7a8c', '#2f5fa8',
    '#6a4fb0', '#a3457a', '#5b6573', '#8a6a45', '#2d7d6f', '#8c3b3b',
];

export const classDot = (classNum) => CLASS_DOT_COLORS[(Math.max(1, classNum) - 1) % CLASS_DOT_COLORS.length];

// 배정 방식: 이름만 봐도 나누는 모양을 알 수 있게
export const METHOD_ORDER = ['staggered', 'zigzag', 'snake', 'simple'];
// 반 구성 300가지 가상 비교에서 인원·평균 석차가 가장 자주 고르게 나온 방식(2026-12-10)
export const RECOMMENDED_METHOD = 'staggered';

export const METHOD_LABELS = {
    zigzag: '지그재그(S자) + 시작 반 돌리기',
    staggered: '시작 반 돌리기(남녀 엇갈림)',
    snake: '반마다 방향 바꾸기',
    simple: '모든 반 가반부터 차례로',
};

// 요약 줄처럼 좁은 자리에 쓰는 짧은 이름
export const METHOD_SHORT = {
    zigzag: '지그재그',
    staggered: '시작 반 돌리기',
    snake: '반마다 방향 바꾸기',
    simple: '가반부터 차례로',
};

export const METHOD_DESCS = {
    zigzag: '석차 1등부터 가→라로 가고, 다음 줄은 라→가로 꺾어 내려와요. 원래 반마다 시작 반을 한 칸씩 돌리고 남녀 시작도 엇갈려요. 학교에서 흔히 쓰는 S자 배정이에요.',
    staggered: '석차순으로 가→나→다… 차례로 나누고, 원래 반마다 시작 반을 한 칸씩 밀어요. 남녀 시작 반도 한 칸 엇갈려요.',
    snake: '홀수 반은 가→라 방향, 짝수 반은 라→가 거꾸로 방향으로 차례로 나눠요. 시작 반은 원래 반마다 한 칸씩 밀려요.',
    simple: '모든 원래 반이 1등은 가반, 2등은 나반 순서로 나눠요. 반마다 1등이 모두 가반으로 가서 앞쪽 반에 상위권이 모일 수 있어요.',
};

// 배정 알고리즘과 같은 순서: 전출 예정은 뒤로, 석차 오름차순, 같으면 이름순
export const sortByRank = (a, b) => {
    if (a.isTransfer && !b.isTransfer) return 1;
    if (!a.isTransfer && b.isTransfer) return -1;
    if (a.rank !== b.rank) return a.rank - b.rank;
    return (a.name || '').localeCompare(b.name || '', 'ko');
};

export const nextStudentId = (list) => (list.length ? Math.max(...list.map(s => s.id)) + 1 : 1);
