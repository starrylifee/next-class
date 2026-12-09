// 한국 시간(KST) 기준 날짜·학년도 계산. 학년도는 3월 1일에 바뀐다.

export const getKstParts = (date = new Date()) => {
    const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
    return { y: kst.getUTCFullYear(), m: kst.getUTCMonth() + 1, d: kst.getUTCDate() };
};

export const getSchoolYears = (date = new Date()) => {
    const { y, m, d } = getKstParts(date);
    const currentYear = m >= 3 ? y : y - 1;
    return {
        currentYear,               // 지금 학년도 (분반 전)
        nextYear: currentYear + 1, // 신학년도 (분반 후)
        dateLabel: `${y}. ${m}. ${d}.`, // 양식 날짜 표기 "2026. 12. 10."
    };
};
