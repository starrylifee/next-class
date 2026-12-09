// hwpx 양식 엔진 (서식1·2·3). 모든 처리는 브라우저 안에서 끝나고 파일은 어디로도 보내지 않는다.
//
// student 모양: { id, name, gender:'M'|'F', rank, number, note, isTransfer, originalClass, newClass }
//   rank  = 서식2 '순'(석차, 성별 안에서 1부터)
//   number = 실제 학급 출석번호(서식2 번호 칸 → 서식3 전년도 번호)
// config 모양: { grade, totalCurrentClasses, totalNewClasses, teacherName, schoolName, classTeachers? }
//   classTeachers = { 반번호: 담임 이름 } (파일 취합 때 읽은 값, 없으면 빈칸)
import templateUrl from './template.hwpx?url';
import { buildClassForm, buildResult, NEW_CLASS_NAMES } from './build.js';
import { parseFormFile } from './parse.js';
import { getSchoolYears } from '../kst.js';

export { NEW_CLASS_NAMES };

let templateBytes = null;
const loadTemplate = async () => {
    if (!templateBytes) {
        const res = await fetch(templateUrl);
        if (!res.ok) throw new Error('양식 파일을 불러오지 못했어요.');
        templateBytes = new Uint8Array(await res.arrayBuffer());
    }
    return templateBytes;
};

const save = (bytes, fileName) => {
    const blob = new Blob([bytes], { type: 'application/hwp+zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// 담임용 빈 서식2 내려받기. classNum 반 칸과 학년·학년도·날짜가 미리 채워진다.
export async function downloadClassForm({ config, classNum }) {
    const years = getSchoolYears();
    const bytes = await buildClassForm(await loadTemplate(), {
        config, classNum, years, teacherName: config.classTeachers?.[classNum] || '',
    });
    save(bytes, `${years.currentYear}학년도_${config.grade}학년_${classNum}반_분반기초자료.hwpx`);
}

// 담임들이 채운 서식2 hwpx 여러 개 읽기.
// 반환: [{ fileName, ok, error, year, grade, classNum, teacherName,
//          students: [{ gender, rank, number, name, note }], warnings: [] }]
export async function parseClassForms(files) {
    const out = [];
    for (const f of files) {
        out.push(await parseFormFile(new Uint8Array(await f.arrayBuffer()), f.name));
    }
    return out;
}

// 결과 hwpx(서식1 + 원래 반별 서식2 + 새 반별 서식3) 내려받기.
// assigned = 배정이 끝난 학생 배열(newClass 포함)
export async function downloadResultHwpx({ config, assigned }) {
    const years = getSchoolYears();
    const bytes = await buildResult(await loadTemplate(), { config, assigned, years });
    save(bytes, `${years.nextYear}학년도_${config.grade + 1}학년_분반결과.hwpx`);
}
