// 담임이 채운 서식2 hwpx 읽기. 칸 위치는 머리글 글자(순·번호·성명·비고)로 찾으므로
// 앱이 만든 양식과 학교 원본 양식(번호 칸 없음) 모두 읽는다.
import JSZip from 'jszip';

const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const norm = (s) => s.replace(/\s+/g, '');

const cellText = (tc) => {
    const paras = [...tc.matchAll(/<hp:p[\s>][\s\S]*?<\/hp:p>/g)].map(m =>
        [...m[0].matchAll(/<hp:t>([\s\S]*?)<\/hp:t>/g)].map(t => unesc(t[1].replace(/<[^>]+>/g, ''))).join(''));
    return paras.join('\n').trim();
};

// 표마다 셀 목록 {r, c, cs, rs, text}. 표 안 표는 바깥 표 셀 글자에 섞이지만 서식2에는 없다.
const readTables = (xml) => {
    const tables = [];
    const re = /<hp:tbl\s|<\/hp:tbl>/g;
    const stack = [];
    let m;
    while ((m = re.exec(xml))) {
        if (m[0].startsWith('</')) {
            const s = stack.pop();
            if (stack.length === 0) tables.push(xml.slice(s, m.index + m[0].length));
        } else stack.push(m.index);
    }
    return tables.map(t => [...t.matchAll(/<hp:tc\s[\s\S]*?<\/hp:tc>/g)].map(x => {
        const tc = x[0];
        const a = tc.match(/<hp:cellAddr colAddr="(\d+)" rowAddr="(\d+)"/);
        const sp = tc.match(/<hp:cellSpan colSpan="(\d+)" rowSpan="(\d+)"/);
        return { c: +a[1], r: +a[2], cs: +sp[1], rs: +sp[2], text: cellText(tc) };
    }));
};

const findForm2 = (cells) => {
    const t = cells.map(c => norm(c.text));
    if (!t.includes('신반') || !t.includes('성명')) return false;
    const rows = cells.filter(c => norm(c.text) === '순').map(c => c.r);
    return rows.some(r => rows.filter(x => x === r).length >= 2);
};

function parseTable(cells) {
    const warnings = [];
    // 세로로 합친 칸도 찾는다
    const at = (r, c) => cells.find(x => r >= x.r && r < x.r + x.rs && c >= x.c && c < x.c + x.cs);
    // '순' 머리글이 두 개 있는 가장 위 줄이 머리글 줄
    const sunCells = cells.filter(x => norm(x.text) === '순');
    const headRow = Math.min(...sunCells.map(x => x.r).filter(r => sunCells.filter(x => x.r === r).length >= 2));
    const heads = sunCells.filter(x => x.r === headRow).sort((a, b) => a.c - b.c);
    const dataStart = Math.max(...cells.filter(x => x.r <= headRow + 1 && x.r >= headRow).map(x => x.r + x.rs));
    const sides = heads.slice(0, 2).map((h, i) => {
        const end = i === 0 ? heads[1].c : Infinity;
        const inSide = cells.filter(x => x.r === headRow && x.c >= h.c && x.c < end);
        const col = (label) => inSide.find(x => norm(x.text) === label)?.c;
        return { rank: h.c, number: col('번호'), name: col('성명'), note: col('비고'), gender: i === 0 ? 'M' : 'F' };
    });
    // 남·여 칸 순서는 위쪽 '남 자' / '여 자' 글자로 확인한다.
    const gMale = cells.find(x => x.r < headRow && norm(x.text) === '남자');
    const gFemale = cells.find(x => x.r < headRow && norm(x.text) === '여자');
    if (gMale && gFemale && gMale.c > gFemale.c) { sides[0].gender = 'F'; sides[1].gender = 'M'; }
    if (sides.some(s => s.number === undefined)) warnings.push('번호 칸이 없는 양식이에요. 가출석부의 전년도 번호가 비어요.');

    const maxRow = Math.max(...cells.map(x => x.r));
    const students = [];
    for (const s of sides) {
        let order = 0;
        for (let r = dataStart; r <= maxRow; r++) {
            // 이름 칸에서 시작하는 셀만 이름으로 본다(표 아래 넓게 합친 줄은 건너뜀)
            const nameCell = s.name !== undefined ? at(r, s.name) : null;
            const name = nameCell && nameCell.c === s.name && nameCell.r === r ? nameCell.text.replace(/\s+/g, ' ').trim() : '';
            if (!name) continue;
            order++;
            const rankText = (at(r, s.rank)?.text || '').replace(/[^0-9]/g, '');
            const numText = s.number !== undefined ? (at(r, s.number)?.text || '').replace(/[^0-9]/g, '') : '';
            const note = s.note !== undefined ? (at(r, s.note)?.text || '').replace(/\s*\n\s*/g, ' ').trim() : '';
            students.push({
                gender: s.gender,
                rank: rankText ? +rankText : order,
                number: numText ? +numText : null,
                name,
                note,
            });
        }
    }
    const seen = new Set();
    students.forEach(st => {
        const key = `${st.gender}-${st.rank}`;
        if (seen.has(key)) warnings.push(`${st.gender === 'M' ? '남' : '여'} 순 ${st.rank}번이 두 번 있어요.`);
        seen.add(key);
    });
    const nums = students.map(s => s.number).filter(Boolean);
    if (new Set(nums).size !== nums.length) warnings.push('같은 출석번호가 두 번 이상 있어요.');
    const noNum = sides.every(s => s.number !== undefined) ? students.filter(s => !s.number).length : 0;
    if (noNum) warnings.push(`출석번호가 빈 학생이 ${noNum}명 있어요. 가출석부 전년도 번호가 비어요.`);
    // 순(석차)과 번호(출석번호)를 헷갈려 같은 값을 적은 경우
    const both = students.filter(s => s.number);
    if (both.length >= 5 && both.every(s => s.number === s.rank)) {
        warnings.push('모든 학생의 순과 번호가 같아요. 순은 석차, 번호는 출석번호인지 확인해 주세요.');
    }

    // 0행: 학년도, 제 n 학년 n 반, 담임
    const info = cells.filter(x => x.r < headRow);
    const all = info.map(x => x.text).join(' ');
    const ym = all.match(/(\d{4})\s*학년도/);
    const gm = all.match(/(?:제\s*)?(\d+)\s*학년\s*(\d+)\s*반/);
    const tIdx = info.findIndex(x => norm(x.text) === '담임');
    let teacherName = '';
    if (tIdx >= 0) {
        const t = info[tIdx];
        const next = info.find(x => x.r === t.r && x.c === t.c + t.cs);
        teacherName = (next?.text || '').replace(/\(인\)|㊞|󰄫/g, '').trim();
    }
    return {
        year: ym ? +ym[1] : null,
        grade: gm ? +gm[1] : null,
        classNum: gm ? +gm[2] : null,
        teacherName,
        students,
        warnings,
    };
}

export async function parseFormFile(bytes, fileName = '') {
    const base = { fileName, ok: false, error: '', year: null, grade: null, classNum: null, teacherName: '', students: [], warnings: [] };
    const hwpMsg = 'hwp 파일은 읽을 수 없어요. 한글에서 [다른 이름으로 저장] → hwpx로 저장해 주세요.';
    if (/\.hwp$/i.test(fileName)) return { ...base, error: hwpMsg };
    // 확장자만 hwpx로 바꾼 예전 hwp(OLE 형식)
    if (bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0) return { ...base, error: hwpMsg };
    let zip;
    try { zip = await JSZip.loadAsync(bytes); } catch { return { ...base, error: 'hwpx 파일이 아니에요.' }; }
    const sections = Object.keys(zip.files).filter(n => /^Contents\/section\d+\.xml$/.test(n)).sort();
    if (!sections.length) return { ...base, error: 'hwpx 안에 본문이 없어요.' };
    for (const n of sections) {
        const xml = await zip.file(n).async('string');
        const table = readTables(xml).find(findForm2);
        if (!table) continue;
        const r = parseTable(table);
        if (!r.classNum) {
            const fm = fileName.match(/(\d+)\s*반/);
            if (fm) { r.classNum = +fm[1]; r.warnings.push('양식에 반이 적혀 있지 않아 파일 이름에서 반을 읽었어요.'); }
        }
        if (!r.classNum) return { ...base, ...r, error: '몇 반 양식인지 알 수 없어요. 양식 맨 위 "제 ○학년 ○반"을 채워 주세요.' };
        if (!r.students.length) return { ...base, ...r, error: '학생 이름이 하나도 없어요.' };
        return { ...base, ...r, ok: true };
    }
    return { ...base, error: '분반기초자료(서식 2) 표를 찾지 못했어요.' };
}
