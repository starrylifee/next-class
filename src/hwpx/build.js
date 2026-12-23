// 서식1·2·3 hwpx 조립. 브라우저와 Node 둘 다에서 돈다(템플릿 바이트를 받아 결과 바이트를 돌려준다).
// 큰 표 세 개는 반 수·인원에 맞춰 새로 짜고, 나머지 문단은 학교 양식 원본을 그대로 쓴다.
import JSZip from 'jszip';
import { checkPairs } from '../separation.js';

export const NEW_CLASS_NAMES = ['가', '나', '다', '라', '마', '바', '사', '아', '자', '차', '카', '타'];

const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const stripLineseg = (xml) => xml
    .replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, '')
    .replace(/<hp:linesegarray\s*\/>/g, '');

// 문단 안 <hp:t> 글자 바꾸기. 정규식이라 원본 공백 개수가 조금 달라도 맞는다.
const subT = (xml, re, to) => xml.replace(new RegExp(`<hp:t>${re.source}</hp:t>`), () => `<hp:t>${esc(to)}</hp:t>`);

// 최상위 문단 나누기
const splitTopParas = (body) => {
    const out = [];
    const re = /<hp:p\s[^>]*\/>|<hp:p[\s>]|<\/hp:p>/g;
    let depth = 0, start = 0, m;
    while ((m = re.exec(body))) {
        const tag = m[0];
        if (tag.endsWith('/>')) continue;
        if (tag.startsWith('</')) {
            depth--;
            if (depth === 0) out.push(body.slice(start, m.index + tag.length));
        } else {
            if (depth === 0) start = m.index;
            depth++;
        }
    }
    return out;
};

// ---------- 표 그리기 ----------

const LINE = {
    thin: { type: 'SOLID', width: '0.12 mm' },
    hair: { type: 'SOLID', width: '0.1 mm' },
    thick: { type: 'SOLID', width: '0.4 mm' },
    dbl: { type: 'DOUBLE_SLIM', width: '0.7 mm' },
    none: { type: 'NONE', width: '0.1 mm' },
};

class BorderFills {
    constructor(headerXml) {
        this.header = headerXml;
        const ids = [...headerXml.matchAll(/<hh:borderFill id="(\d+)"/g)].map(m => +m[1]);
        this.next = Math.max(...ids) + 1;
        this.cache = new Map();
        this.added = [];
    }
    get({ l = 'thin', r = 'thin', t = 'thin', b = 'thin', fill = null, diag = false }) {
        const key = [l, r, t, b, fill, diag].join('|');
        if (this.cache.has(key)) return this.cache.get(key);
        const id = this.next++;
        const side = (name, k) => `<hh:${name} type="${LINE[k].type}" width="${LINE[k].width}" color="#000000"/>`;
        this.added.push(
            `<hh:borderFill id="${id}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">` +
            `<hh:slash type="NONE" Crooked="0" isCounter="0"/>` +
            `<hh:backSlash type="${diag ? 'CENTER' : 'NONE'}" Crooked="0" isCounter="0"/>` +
            side('leftBorder', l) + side('rightBorder', r) + side('topBorder', t) + side('bottomBorder', b) +
            `<hh:diagonal type="SOLID" width="0.12 mm" color="#000000"/>` +
            (fill ? `<hc:fillBrush><hc:winBrush faceColor="${fill}" hatchColor="#000000" alpha="0"/></hc:fillBrush>` : '') +
            `</hh:borderFill>`
        );
        this.cache.set(key, id);
        return id;
    }
    // 새 항목은 목록 맨 끝에 붙인다(한글은 id를 목록 위치로 읽는다).
    finish() {
        if (!this.added.length) return this.header;
        return this.header
            .replace(/<hh:borderFills itemCnt="(\d+)">/, (_, n) => `<hh:borderFills itemCnt="${+n + this.added.length}">`)
            .replace('</hh:borderFills>', this.added.join('') + '</hh:borderFills>');
    }
}

// 글자 모양(charPr)·문단 모양(paraPr)은 양식에 있던 것을 쓴다.
const CP = { head: 26, title: 27, body: 24, small: 23, num: 36, bold: 21 };
const PP = { center: 22, left: 21 };

const cellXml = ({ c, r, cs = 1, rs = 1, w, h, bf, cp = CP.head, pp = PP.center, text = '', tight = false }) => {
    const lines = String(text ?? '').split('\n');
    const paras = lines.map(line =>
        `<hp:p id="2147483648" paraPrIDRef="${pp}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">` +
        (line ? `<hp:run charPrIDRef="${cp}"><hp:t>${esc(line)}</hp:t></hp:run>` : `<hp:run charPrIDRef="${cp}"/>`) +
        `</hp:p>`).join('');
    const m = tight ? 'left="28" right="28" top="28" bottom="28"' : 'left="141" right="141" top="85" bottom="85"';
    return `<hp:tc name="" header="0" hasMargin="${tight ? 1 : 0}" protect="0" editable="0" dirty="0" borderFillIDRef="${bf}">` +
        `<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">` +
        paras + `</hp:subList>` +
        `<hp:cellAddr colAddr="${c}" rowAddr="${r}"/><hp:cellSpan colSpan="${cs}" rowSpan="${rs}"/>` +
        `<hp:cellSz width="${w}" height="${h}"/><hp:cellMargin ${m}/></hp:tc>`;
};

// grid: 행마다 셀 배열. 셀은 { c, cs, rs, ...스타일 }이고 r·w·h는 여기서 채운다.
// borders: (셀, 행 번호, 열 끝) → borderFill 스펙
const tableXml = (openTag, { colW, rowH, grid, bfs, edge }) => {
    const rowCnt = rowH.length, colCnt = colW.length;
    const width = colW.reduce((a, b) => a + b, 0);
    const height = rowH.reduce((a, b) => a + b, 0);
    const open = openTag
        .replace(/rowCnt="\d+"/, `rowCnt="${rowCnt}"`)
        .replace(/colCnt="\d+"/, `colCnt="${colCnt}"`)
        .replace(/<hp:sz width="\d+"([^>]*?)height="\d+"/, `<hp:sz width="${width}"$1height="${height}"`);
    const rows = grid.map((cells, r) => '<hp:tr>' + cells.map(cell => {
        const cs = cell.cs || 1, rs = cell.rs || 1;
        const w = colW.slice(cell.c, cell.c + cs).reduce((a, b) => a + b, 0);
        const h = rowH.slice(r, r + rs).reduce((a, b) => a + b, 0);
        const spec = {
            l: cell.c === 0 ? 'thick' : (cell.l || 'thin'),
            r: cell.c + cs === colCnt ? 'thick' : (cell.r || 'thin'),
            t: r === 0 ? 'thick' : (cell.t || 'thin'),
            b: r + rs === rowCnt ? 'thick' : (cell.b || 'thin'),
            fill: cell.fill || null,
            diag: !!cell.diag,
        };
        if (edge) edge(spec, cell, r);
        return cellXml({ ...cell, r, w, h, bf: cell.bf || bfs.get(spec) });
    }).join('') + '</hp:tr>').join('');
    return open + rows + '</hp:tbl>';
};

// 표가 든 문단: 기존 <hp:tbl>…</hp:tbl>을 새 표로 바꾸고 줄 정보는 지운다.
const replaceTable = (paraXml, build) => {
    const s = paraXml.indexOf('<hp:tbl ');
    const e = paraXml.lastIndexOf('</hp:tbl>') + '</hp:tbl>'.length;
    const inner = paraXml.slice(s, e);
    const openTag = inner.slice(0, inner.indexOf('<hp:tr>'));
    return stripLineseg(paraXml.slice(0, s) + build(openTag) + paraXml.slice(e));
};

const fitRows = (n, total, max) => Array(n).fill(Math.min(max, Math.floor(total / n)));

// ---------- 공통 문단 처리 ----------

const dateSchoolLine = (para, oldDate, dateLabel, school) => {
    // 원본: 날짜 + 공백 44칸 + 학교 이름(8자). 학교 이름 길이가 달라도 오른쪽 끝이 맞도록 공백을 조정한다.
    const re = new RegExp(`<hp:t>(\\s*)${oldDate.replace(/\./g, '\\.')}(\\s+)\\{\\{SCHOOL\\}\\}(\\s*)</hp:t>`);
    return para.replace(re, (_, lead, gap, tail) => {
        const width = oldDate.length + gap.length + 16;
        const name = school || '';
        const spaces = Math.max(4, width - dateLabel.length - name.length * 2);
        return `<hp:t>${lead}${esc(dateLabel)}${' '.repeat(spaces)}${esc(name)}${tail}</hp:t>`;
    });
};

// 서식2 비고: 담임이 적은 '전출(예정)' 글자는 빼고, 전출이면 끝에 한 번만 붙인다.
// 서식3(가출석부)은 널리 돌기 때문에 자유 비고 없이 전출예정만 적는다.
const noteWithTransfer = (st) => {
    const base = String(st.note || '').replace(/전출\s*(예정)?/g, '').replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s*,\s*,\s*/g, ', ');
    return [base, st.isTransfer ? '전출예정' : ''].filter(Boolean).join(', ');
};

const pageBreak = (para) => para.replace(/^<hp:p ([^>]*?)pageBreak="0"/, '<hp:p $1pageBreak="1"');

// ---------- 서식 1: 학년별 분반 통계표 ----------

const buildForm1 = (P, ctx, bfs) => {
    const { years, school, grade, nCur, nNew, curStats, newStats } = ctx;
    const out = P.slice(0, 7).map(p => p);
    out[1] = subT(out[1], /\d{4}학년도 학년별 분반 통계표\(신\s*학년\)/, `${years.currentYear}학년도 학년별 분반 통계표(신 ${grade + 1}학년)`);
    out[3] = dateSchoolLine(out[3], '2025. 12. 17.', years.dateLabel, school);
    out[5] = out[5].replace('<hp:t>학년(부장,특수부장)', `<hp:t>${grade}학년(부장,특수부장)`);
    out[6] = replaceTable(out[6], (open) => {
        const k = Math.max(nCur, nNew);
        const colW = [5924, 4504, 4504, 4504, 4220, 6207, 4434, 4434, 4434, 4434];
        const rowH = [3755, 3997, ...fitRows(k, 37550, 7510), 8075];
        const head = (c, text, extra = {}) => ({ c, text, cp: CP.head, ...extra });
        const grid = [
            [head(0, `분반 전 재적 (${years.dateLabel} 기준)`, { cs: 5, cp: CP.title }),
             head(5, `분반 후 재적 (${years.dateLabel} 기준)`, { cs: 5, cp: CP.title, l: 'dbl' })],
            [head(0, '      구분\n반', { diag: true, pp: PP.left, b: 'dbl' }), head(1, '남', { b: 'dbl' }), head(2, '여', { b: 'dbl' }),
             head(3, '계', { b: 'dbl' }), head(4, '비고', { b: 'dbl' }),
             head(5, '      구분\n반', { diag: true, pp: PP.left, b: 'dbl', l: 'dbl' }), head(6, '남', { b: 'dbl' }), head(7, '여', { b: 'dbl' }),
             head(8, '계', { b: 'dbl' }), head(9, '비고', { b: 'dbl' })],
        ];
        const val = (c, text, extra = {}) => ({ c, text: text === '' ? '' : String(text), cp: CP.body, ...extra });
        for (let i = 0; i < k; i++) {
            const L = curStats[i], R = newStats[i];
            const last = i === k - 1 ? { b: 'thick' } : {};
            grid.push([
                val(0, L ? `${i + 1}` : '', { cp: CP.head, ...last }),
                val(1, L ? L.M : '', last), val(2, L ? L.F : '', last), val(3, L ? L.M + L.F : '', last), val(4, L?.note || '', last),
                val(5, R ? `${NEW_CLASS_NAMES[i]}반` : '', { cp: CP.bold, l: 'dbl', ...last }),
                val(6, R ? R.M : '', last), val(7, R ? R.F : '', last), val(8, R ? R.M + R.F : '', last), val(9, R?.note || '', last),
            ]);
        }
        const sum = (arr, key) => arr.reduce((a, s) => a + (s ? s[key] : 0), 0);
        const lM = sum(curStats, 'M'), lF = sum(curStats, 'F'), rM = sum(newStats, 'M'), rF = sum(newStats, 'F');
        const tot = { fill: '#F2F2F2', t: 'thick' }, totR = { fill: '#FCF5E7', t: 'thick' };
        grid.push([
            val(0, '계', { cp: CP.head, ...tot }), val(1, lM, tot), val(2, lF, tot), val(3, lM + lF, tot), val(4, '', tot),
            val(5, '계', { cp: CP.head, l: 'dbl', ...totR }), val(6, rM, totR), val(7, rF, totR), val(8, rM + rF, totR), val(9, '', totR),
        ]);
        return tableXml(open, { colW, rowH, grid, bfs });
    });
    return out;
};

// ---------- 서식 2: 학급별 분반기초자료 ----------
// 한 성별 칸: 순 | 번호 | 성명 | 신반(가…) | 비고

// 반이 많으면 표를 본문 폭(약 48190)까지 넓힌다.
const form2Width = (nNew) => (nNew > 5 ? 47600 : 45092);

const form2Columns = (nNew) => {
    const half = Math.floor(form2Width(nNew) / 2);
    const checkW = Math.max(1150, Math.min(1978, Math.floor((half - 13000) / nNew)));
    const fixed = half - checkW * nNew;
    // 순 : 번호 : 성명 : 비고
    const parts = nNew > 8 ? [1.6, 1.6, 5, 3] : [2.2, 2.2, 5, 3.6];
    const sum = parts.reduce((a, b) => a + b, 0);
    const fw = parts.map(p => Math.floor(fixed * p / sum));
    fw[2] += Math.round(fixed - fw.reduce((a, b) => a + b, 0));
    const halfCols = [fw[0], fw[1], fw[2], ...Array(nNew).fill(checkW), fw[3]];
    return [...halfCols, ...halfCols];
};

const buildForm2 = (P, ctx, bfs, cls) => {
    const { years, school, grade, nNew, blank } = ctx;
    const out = [P[7], P[8], P[9], P[10], P[11]];
    out[1] = subT(out[1], /\d{4}학년도 /, `${years.currentYear}학년도 `);
    out[2] = dateSchoolLine(out[2], '2025. 12. 17.', years.dateLabel, school);
    if (blank) {
        out[3] = stripLineseg(out[3]).replace(/<hp:run charPrIDRef="(\d+)"\s*\/>|<hp:run charPrIDRef="(\d+)">[\s\S]*?<\/hp:run>/,
            () => `<hp:run charPrIDRef="${CP.small}"><hp:t>${esc('※ 순은 석차 순서, 번호는 지금 출석번호예요. 신반 칸은 비워 두고, 줄이 모자라면 추가해도 돼요. 저장은 hwpx 그대로.')}</hp:t></hp:run>`);
    }
    out[4] = replaceTable(out[4], (open) => {
        const half = 4 + nNew; // 순 번호 성명 신반… 비고
        const colW = form2Columns(nNew);
        const rows = Math.max(blank ? 22 : 17, cls.boys.length, cls.girls.length);
        const rowH = [2760, 2512, 1380, 1781, ...fitRows(rows, 57000 - 8433, 2697)];
        const H = (c, text, extra = {}) => ({ c, text, cp: CP.head, ...extra });
        const g = (side) => side * half; // 성별 칸 시작 열
        const dbl = (side) => (side === 1 ? { l: 'dbl' } : {});
        const M = cls.boys.length, F = cls.girls.length;
        const filled = !blank;
        const grid = [];
        // 0행: 학년도 제 _ 학년 _ 반 | 재적 | 남( )명, 여( )명 | 계 ( )명 | 담임 | 이름 (인)
        const total = half * 2;
        const spans = spansByWidth(colW, [14500, 2800, 11000, 5600, 2800]);
        const info = [
            `${years.currentYear}학년도  제 ${grade} 학년 ${cls.classNum} 반`,
            '재적',
            filled ? `남( ${M} )명, 여( ${F} )명` : '남(   )명, 여(   )명',
            filled ? `계 ( ${M + F} )명` : '계 (   )명',
            '담임',
        ];
        let c0 = 0;
        const row0 = info.map((text, i) => { const cell = H(c0, text, { cs: spans[i], cp: CP.small, tight: true }); c0 += spans[i]; return cell; });
        row0.push(H(c0, `${cls.teacherName || ''}  (인)`, { cs: total - c0, cp: CP.small }));
        grid.push(row0);
        grid.push([H(0, '남   자', { cs: half, cp: CP.title, fill: '#EFEFEF' }), H(half, '여   자', { cs: half, cp: CP.title, fill: '#EFEFEF', l: 'dbl' })]);
        const r2 = [], r3 = [];
        for (const side of [0, 1]) {
            const s = g(side);
            r2.push(H(s, '순', { rs: 2, ...dbl(side), b: 'dbl' }), H(s + 1, '번호', { rs: 2, b: 'dbl' }), H(s + 2, '성  명', { rs: 2, b: 'dbl' }),
                H(s + 3, '신반', { cs: nNew }), H(s + 3 + nNew, '비고', { rs: 2, b: 'dbl' }));
            for (let j = 0; j < nNew; j++) r3.push(H(s + 3 + j, NEW_CLASS_NAMES[j], { tight: true, b: 'dbl' }));
        }
        grid.push(r2, r3);
        for (let i = 0; i < rows; i++) {
            const row = [];
            for (const side of [0, 1]) {
                const s = g(side);
                const st = (side === 0 ? cls.boys : cls.girls)[i];
                const narrow = nNew > 8;
                row.push(
                    { c: s, text: st ? String(st.rank || i + 1) : String(i + 1), cp: CP.num, tight: narrow, ...dbl(side) },
                    { c: s + 1, text: st?.number ? String(st.number) : '', cp: CP.num, tight: narrow },
                    { c: s + 2, text: st?.name || '', cp: narrow ? CP.small : CP.body, tight: narrow },
                );
                for (let j = 0; j < nNew; j++) {
                    row.push({ c: s + 3 + j, text: st && st.newClass === NEW_CLASS_NAMES[j] ? '○' : '', cp: CP.small, tight: true });
                }
                const note = st ? noteWithTransfer(st) : '';
                row.push({ c: s + 3 + nNew, text: note, cp: CP.small });
            }
            grid.push(row);
        }
        return tableXml(open, { colW, rowH, grid, bfs });
    });
    return out;
};

// 0행 정보 칸을 원본 양식 너비에 가깝게 열 단위로 나눈다. 마지막(담임 이름) 칸 몫으로 열을 남긴다.
function spansByWidth(colW, targets) {
    const spans = [];
    let c = 0, acc = 0, goal = 0;
    targets.forEach((t, i) => {
        goal += t;
        const reserve = targets.length - i;
        let s = 0;
        while (c < colW.length - reserve && (s === 0 || acc + colW[c] / 2 <= goal)) { acc += colW[c]; c++; s++; }
        spans.push(s);
    });
    return spans;
}

// ---------- 서식 3: 가출석부 ----------

const buildForm3 = (P, ctx, bfs, nc) => {
    const { years, school, grade } = ctx;
    const out = P.slice(12, 19).map(p => p);
    out[0] = subT(out[0], /\d{4}학년도 가출석부/, `${years.nextYear}학년도 가출석부`);
    out[1] = subT(out[1], /\d{4}학년도 \(\s*\)학년 \(\s*\)반 가출석부/, `${years.nextYear}학년도 ( ${grade + 1} )학년 ( ${nc.name} )반 가출석부`);
    out[3] = dateSchoolLine(out[3], '2025. 12. 16.', years.dateLabel, school);
    // 재적 표: 남·여·합계 숫자, 오른쪽 '제 _ 학년 _ 반'
    out[4] = stripLineseg(out[4])
        .replace(/<hp:t>\s*제\s+학년\s+반\s*<\/hp:t>/,
            `<hp:t>${esc(`                                 제   ${grade + 1}   학년   ${nc.name}   반  `)}</hp:t>`);
    const nums = [nc.M, nc.F, nc.M + nc.F];
    out[4] = out[4].replace(/<hp:tc [^>]*>(?:(?!<\/hp:tc>)[\s\S])*?<hp:cellAddr colAddr="([123])" rowAddr="1"\/>[\s\S]*?<\/hp:tc>/g, (tc, col) => {
        const v = nums[+col - 1];
        return tc.replace(/<hp:run charPrIDRef="(\d+)"\s*\/>/, (_, cp) => `<hp:run charPrIDRef="${cp}"><hp:t>${v}</hp:t></hp:run>`);
    });
    out[6] = replaceTable(out[6], (open) => {
        const list = nc.students;
        const half = Math.max(20, Math.ceil(list.length / 2));
        const colW = [3319, 5768, 3505, 4074, 4074, 4177, 3320, 5627, 3363, 3932, 3932, 4175];
        const rowH = [1946, 1946, ...fitRows(half, 42000, 2100)];
        const H = (c, text, extra = {}) => ({ c, text, cp: CP.head, fill: '#EFEFEF', ...extra });
        const prev = `전년도(${years.currentYear})`;
        const grid = [
            [H(0, '번 호', { rs: 2, b: 'dbl' }), H(1, '성    명', { rs: 2, b: 'dbl' }), H(2, '성별\n(남여)', { rs: 2, b: 'dbl' }), H(3, prev, { cs: 2 }), H(5, '비 고', { rs: 2, b: 'dbl' }),
             H(6, '번 호', { rs: 2, b: 'dbl', l: 'thick' }), H(7, '성    명', { rs: 2, b: 'dbl' }), H(8, '성별\n(남여)', { rs: 2, b: 'dbl' }), H(9, prev, { cs: 2 }), H(11, '비 고', { rs: 2, b: 'dbl' })],
            [H(3, '반', { b: 'dbl' }), H(4, '번호', { b: 'dbl' }), H(9, '반', { b: 'dbl' }), H(10, '번호', { b: 'dbl' })],
        ];
        for (let i = 0; i < half; i++) {
            const row = [];
            for (const side of [0, 1]) {
                const idx = side * half + i;
                const st = list[idx];
                const s = side * 6;
                const lim = side === 1 && idx >= Math.max(list.length, 30) ? '' : String(idx + 1);
                row.push(
                    { c: s, text: st ? String(idx + 1) : lim, cp: CP.num, ...(side === 1 ? { l: 'thick' } : {}) },
                    { c: s + 1, text: st?.name || '', cp: CP.body },
                    { c: s + 2, text: st ? (st.gender === 'F' ? '여' : '남') : '', cp: CP.body },
                    { c: s + 3, text: st ? String(st.originalClass) : '', cp: CP.body },
                    { c: s + 4, text: st?.number ? String(st.number) : '', cp: CP.body },
                    { c: s + 5, text: st?.isTransfer ? '전출예정' : '', cp: CP.small },
                );
            }
            grid.push(row);
        }
        return tableXml(open, { colW, rowH, grid, bfs });
    });
    return out;
};

// ---------- 문서 조립 ----------

async function openTemplate(templateBytes) {
    const zip = await JSZip.loadAsync(templateBytes);
    const section = await zip.file('Contents/section0.xml').async('string');
    const header = await zip.file('Contents/header.xml').async('string');
    const secOpen = section.match(/<hs:sec[^>]*>/);
    const bodyStart = secOpen.index + secOpen[0].length;
    const bodyEnd = section.lastIndexOf('</hs:sec>');
    const paras = splitTopParas(section.slice(bodyStart, bodyEnd));
    if (paras.length !== 19) throw new Error(`양식 문단 수가 달라요(${paras.length})`);
    return { zip, header, prefix: section.slice(0, bodyStart), suffix: section.slice(bodyEnd), paras };
}

// 첫 문단(쪽 설정이 든 문단)의 제목만 바꿔 다른 서식 첫머리로 쓴다.
const firstPara = (P, caption) =>
    stripLineseg(P[0]).replace('<hp:t>&lt;서식 1&gt; 학년별 분반 통계표</hp:t>', `<hp:t>${esc(caption)}</hp:t>`);

async function pack(tpl, header, paras, previewText) {
    const out = new JSZip();
    out.file('mimetype', 'application/hwp+zip', { compression: 'STORE' });
    const names = Object.keys(tpl.zip.files).filter(n => n !== 'mimetype' && !tpl.zip.files[n].dir);
    for (const n of names) {
        if (n === 'Contents/section0.xml') out.file(n, tpl.prefix + paras.join('') + tpl.suffix);
        else if (n === 'Contents/header.xml') out.file(n, header);
        else if (n === 'Preview/PrvText.txt') out.file(n, previewText);
        else out.file(n, await tpl.zip.file(n).async('uint8array'));
    }
    return out.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/hwp+zip' });
}

const stat = (list) => ({ M: list.filter(s => s.gender === 'M').length, F: list.filter(s => s.gender === 'F').length });

// 담임용 빈 서식2
// students를 주면 지금 입력된 명단을 채운 채로 내려준다(신반 칸은 비움).
export async function buildClassForm(templateBytes, { config, classNum, years, teacherName = '', students = [] }) {
    const tpl = await openTemplate(templateBytes);
    const bfs = new BorderFills(tpl.header);
    const ctx = { years, school: config.schoolName || '', grade: config.grade, nNew: config.totalNewClasses, blank: true };
    const byRank = (a, b) => (a.rank || 999) - (b.rank || 999);
    const plain = students.map(({ newClass, ...s }) => s);
    const f2 = buildForm2(tpl.paras, ctx, bfs, {
        classNum, teacherName,
        boys: plain.filter(s => s.gender === 'M').sort(byRank),
        girls: plain.filter(s => s.gender === 'F').sort(byRank),
    });
    const paras = [firstPara(tpl.paras, '<서식 2> 분반기초자료'), ...f2.slice(1)];
    return pack(tpl, bfs.finish(), paras, `${years.currentYear}학년도 ${config.grade}학년 ${classNum}반 분반기초자료`);
}

// 결과: 서식1 + 원래 반별 서식2 + 새 반별 서식3
export async function buildResult(templateBytes, { config, assigned, years }) {
    if (checkPairs(assigned, config).some(pair => pair.status !== 'ok')) {
        throw new Error('분리 배정에서 확인이 필요한 학생이 있어요.');
    }
    const tpl = await openTemplate(templateBytes);
    const bfs = new BorderFills(tpl.header);
    const nCur = config.totalCurrentClasses, nNew = config.totalNewClasses;
    const grade = config.grade;
    const base = { years, school: config.schoolName || '', grade, nCur, nNew };

    const byCur = Array.from({ length: nCur }, (_, i) => assigned.filter(s => s.originalClass === i + 1));
    const newNames = NEW_CLASS_NAMES.slice(0, nNew);
    const byNew = newNames.map(n => assigned.filter(s => s.newClass === n));
    const transferNote = (list) => { const t = list.filter(s => s.isTransfer).length; return t ? `전출 ${t}` : ''; };

    const paras = buildForm1(tpl.paras, {
        ...base,
        curStats: byCur.map(l => ({ ...stat(l), note: transferNote(l) })),
        newStats: byNew.map(l => ({ ...stat(l), note: transferNote(l) })),
    }, bfs);

    // 화면 미리보기와 같은 순서: 전출예정은 맨 뒤, 나머지는 석차순
    const byRank = (a, b) => (!!a.isTransfer - !!b.isTransfer) || (a.rank || 999) - (b.rank || 999) || a.name.localeCompare(b.name, 'ko');
    byCur.forEach((list, i) => {
        const cls = {
            classNum: i + 1,
            boys: list.filter(s => s.gender === 'M').sort(byRank),
            girls: list.filter(s => s.gender === 'F').sort(byRank),
            teacherName: config.classTeachers?.[i + 1] || '',
        };
        const f2 = buildForm2(tpl.paras, { ...base, blank: false }, bfs, cls);
        f2[0] = pageBreak(f2[0]);
        paras.push(...f2);
    });
    byNew.forEach((list, i) => {
        const students = [...list].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
        const f3 = buildForm3(tpl.paras, { ...base }, bfs, { name: newNames[i], students, ...stat(list) });
        f3[0] = pageBreak(f3[0]);
        paras.push(...f3);
    });
    return pack(tpl, bfs.finish(), paras, `${years.nextYear}학년도 ${grade + 1}학년 분반 결과`);
}
