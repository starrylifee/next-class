import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
    Users, LayoutGrid, FileText, HelpCircle, MoreHorizontal, RotateCcw, Settings2, Rows3,
    FileDown, FileUp, Split,
} from 'lucide-react';
import { NEW_CLASS_NAMES } from './hwpx/index.js';
import { getSchoolYears } from './kst.js';
import { MAX_CLASSES, METHOD_LABELS, METHOD_SHORT, RECOMMENDED_METHOD } from './components/constants.js';
import { assignClasses } from './components/assign.js';
import { clearAdjustments, normalizePairs, studentsForSettings } from './separation.js';
import { ConfirmModal, Toasts } from './components/ui.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import HelpModal from './components/HelpModal.jsx';
import InputTab from './components/InputTab.jsx';
import Board from './components/Board.jsx';
import ResultTab from './components/ResultTab.jsx';

const STORAGE_KEY = 'classAssignmentData_v4';
const LEGACY_KEY = 'classAssignmentData_v3';
const HISTORY_LIMIT = 50;

const DEFAULT_CONFIG = {
    grade: 1,
    totalCurrentClasses: 5,
    totalNewClasses: 5,
    teacherName: '',
    schoolName: '',
    classTeachers: {},
    assignmentMethod: RECOMMENDED_METHOD, // 첫 실행 기본값. 저장된 값은 그대로 쓴다.
    separationPairs: [],
};

const clampClasses = (n, fallback) => {
    const v = parseInt(n, 10);
    if (!v) return fallback;
    return Math.min(MAX_CLASSES, Math.max(1, v));
};

// 저장된 설정을 읽는다. 예전 버전의 year는 버린다(학년도는 한국 시간으로 자동 계산).
const normalizeConfig = (c = {}) => ({
    grade: Math.min(6, Math.max(1, parseInt(c.grade, 10) || 1)),
    totalCurrentClasses: clampClasses(c.totalCurrentClasses, DEFAULT_CONFIG.totalCurrentClasses),
    totalNewClasses: clampClasses(c.totalNewClasses, DEFAULT_CONFIG.totalNewClasses),
    teacherName: c.teacherName || '',
    schoolName: c.schoolName || '',
    classTeachers: c.classTeachers && typeof c.classTeachers === 'object' ? c.classTeachers : {},
    assignmentMethod: METHOD_LABELS[c.assignmentMethod] ? c.assignmentMethod : RECOMMENDED_METHOD,
    separationPairs: normalizePairs(c.separationPairs),
});

const normalizeStudent = (s) => ({
    id: s.id,
    number: s.number != null ? String(s.number) : '',
    name: s.name || '',
    gender: s.gender === 'F' ? 'F' : 'M',
    rank: Number(s.rank) || 0,
    note: s.note || '',
    isTransfer: !!s.isTransfer,
    manualClass: s.manualClass || null,
    ...(s.adjustedClass ? { adjustedClass: s.adjustedClass } : {}),
    originalClass: s.originalClass || 1,
});

// 저장 형식 { config, students } 검사. 맞지 않으면 예외.
const readSaved = (raw) => {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.students)) {
        throw new Error('형식이 달라요');
    }
    return {
        config: normalizeConfig(parsed.config),
        students: parsed.students.map(normalizeStudent),
        savedAt: parsed.savedAt ? new Date(parsed.savedAt) : null,
    };
};

const isEmptyState = (config, students) =>
    students.length === 0 && JSON.stringify(config) === JSON.stringify(DEFAULT_CONFIG);

const pad = (n) => String(n).padStart(2, '0');

const safeStorage = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { localStorage.setItem(k, v); },
    remove: (k) => { try { localStorage.removeItem(k); } catch { /* 저장소를 못 쓰는 환경 */ } },
};

const App = () => {
    const years = useMemo(() => getSchoolYears(), []);

    const [activeTab, setActiveTab] = useState('input');
    const [config, setConfig] = useState(DEFAULT_CONFIG);
    const [students, setStudents] = useState([]);
    const [activeInputClass, setActiveInputClass] = useState(1);
    const [hideNames, setHideNames] = useState(false);
    const [resetKey, setResetKey] = useState(0);

    const [settingsTab, setSettingsTab] = useState(null);
    const [firstRun, setFirstRun] = useState(false);
    const [showHelp, setShowHelp] = useState(false);
    const [showMenu, setShowMenu] = useState(false);
    const [confirm, setConfirm] = useState(null);

    const [loaded, setLoaded] = useState(false);
    const [saveState, setSaveState] = useState('empty'); // empty | pending | saved | error
    const [savedAt, setSavedAt] = useState(null);
    const keysTrustedRef = useRef(true); // 저장 기록을 못 읽었으면 지우지 않는다

    const [toasts, setToasts] = useState([]);
    const menuRef = useRef(null);
    const importRef = useRef(null);

    // ===== 되돌리기: 명단과 설정을 함께 쌓는다 =====
    const studentsRef = useRef(students);
    studentsRef.current = students;
    const configRef = useRef(config);
    configRef.current = config;
    const historyRef = useRef([]);
    const pendingEditRef = useRef(null);
    const [historyLen, setHistoryLen] = useState(0);

    const pushHistory = useCallback((snap) => {
        historyRef.current = [
            ...historyRef.current.slice(-(HISTORY_LIMIT - 1)),
            snap || { students: studentsRef.current, config: configRef.current },
        ];
        setHistoryLen(historyRef.current.length);
    }, []);

    const commit = useCallback((next) => {
        const prev = clearAdjustments(studentsRef.current);
        pendingEditRef.current = null;
        pushHistory();
        setStudents(typeof next === 'function' ? next(prev) : next);
    }, [pushHistory]);

    const dismissToast = useCallback((id) => setToasts(t => t.filter(x => x.id !== id)), []);

    const undoRef = useRef(null);
    const toast = useCallback((message, opts = {}) => {
        const id = Date.now() + Math.random();
        const action = opts.undo ? { label: '되돌리기', onClick: () => undoRef.current?.() } : opts.action;
        setToasts(t => [...t.slice(-2), { id, message, type: opts.type, action }]);
        setTimeout(() => dismissToast(id), action ? 6000 : 3000);
    }, [dismissToast]);

    const undo = useCallback(() => {
        const h = historyRef.current;
        if (!h.length) return;
        const snap = h[h.length - 1];
        historyRef.current = h.slice(0, -1);
        setHistoryLen(historyRef.current.length);
        pendingEditRef.current = null;
        setStudents(snap.students);
        setConfig(snap.config);
        toast('한 단계 되돌렸어요.');
    }, [toast]);
    undoRef.current = undo;

    // Ctrl+Z: 입력 칸 안에서는 브라우저 기본 되돌리기를 그대로 둔다.
    useEffect(() => {
        const onKey = (e) => {
            if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
            const t = e.target;
            if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
            if (document.querySelector('.modal-overlay')) return;
            e.preventDefault();
            undo();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [undo]);

    // 명단 칸 편집: 칸에 들어올 때 상태를 잡아 두고, 실제로 바뀌는 순간 한 번만 기록한다.
    const beginEdit = useCallback(() => {
        pendingEditRef.current = { students: studentsRef.current, config: configRef.current };
    }, []);

    const updateStudent = useCallback((id, field, value) => {
        if (pendingEditRef.current) {
            pushHistory(pendingEditRef.current);
            pendingEditRef.current = null;
        }
        setStudents(prev => (field === 'note' ? prev : clearAdjustments(prev))
            .map(s => (s.id === id ? { ...s, [field]: value } : s)));
    }, [pushHistory]);

    // ===== 이 PC 기록 지우기 =====
    const clearAll = useCallback(() => {
        safeStorage.remove(STORAGE_KEY);
        safeStorage.remove(LEGACY_KEY);
        keysTrustedRef.current = true;
        historyRef.current = [];
        pendingEditRef.current = null;
        setHistoryLen(0);
        setStudents([]);
        setConfig(DEFAULT_CONFIG);
        setActiveInputClass(1);
        setResetKey(k => k + 1);
        setConfirm(null);
        setActiveTab('input');
        setFirstRun(true);
        setSettingsTab('basic');
        toast('전체 초기화했어요. 설정부터 다시 정해 주세요.');
    }, [toast]);

    const askClearAll = useCallback(() => {
        setShowMenu(false);
        setConfirm({
            title: '전체 초기화할까요?',
            message: (
                <>
                    <p>아래 내용이 모두 지워지고 처음 상태로 돌아가요. 지운 뒤에는 되돌릴 수 없어요.</p>
                    <ul className="clear-list">
                        <li>학생 명단</li>
                        <li>설정(학교 이름·학년·반 수·배정 방식)</li>
                        <li>반별 담임 이름</li>
                        <li>분리 배정 조건</li>
                        <li>직접 옮기거나 맞바꾼 내용</li>
                        <li>되돌리기 기록</li>
                        <li>이 PC(브라우저)에 저장된 기록</li>
                    </ul>
                </>
            ),
            requireText: '초기화',
            requireHint: "확인하려면 아래 칸에 '초기화'라고 써 주세요.",
            confirmLabel: '전체 초기화',
            danger: true,
            onConfirm: clearAll,
        });
    }, [clearAll]);
    const askClearRef = useRef(askClearAll);
    askClearRef.current = askClearAll;

    // ===== 불러오기: v4가 깨졌으면 v3를 시도. 읽기에 성공하기 전에는 어떤 키도 지우지 않는다 =====
    useEffect(() => {
        const rawV4 = safeStorage.get(STORAGE_KEY);
        const rawV3 = safeStorage.get(LEGACY_KEY);
        let data = null;
        let fromLegacy = false;
        if (rawV4) {
            try { data = readSaved(rawV4); } catch { data = null; }
        }
        if (!data && rawV3) {
            try { data = readSaved(rawV3); fromLegacy = true; } catch { data = null; }
        }

        if (data) {
            setConfig(data.config);
            setStudents(data.students);
            if (data.savedAt) setSavedAt(data.savedAt);
            setSaveState('saved');
            if (data.students.length) {
                toast(fromLegacy ? '예전 버전에 저장된 명단을 불러왔어요.' : '이 PC에 저장된 명단을 불러왔어요.', {
                    action: { label: '기록 지우기', onClick: () => askClearRef.current?.() },
                });
            }
        } else if (rawV4 || rawV3) {
            // 읽지 못한 기록은 지우지 않고 따로 보관한다.
            keysTrustedRef.current = false;
            try {
                if (rawV4) safeStorage.set(`${STORAGE_KEY}_unreadable`, rawV4);
                if (rawV3) safeStorage.set(`${LEGACY_KEY}_unreadable`, rawV3);
            } catch { /* 보관 실패는 무시 */ }
            toast('저장된 기록을 읽지 못했어요. 기존 기록은 지우지 않고 따로 보관했어요.', { type: 'error' });
        } else {
            setFirstRun(true);
            setSettingsTab('basic');
        }
        setLoaded(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ===== 자동 저장 (0.5초 뒤) =====
    useEffect(() => {
        if (!loaded) return undefined;
        if (isEmptyState(config, students)) {
            if (keysTrustedRef.current) {
                safeStorage.remove(STORAGE_KEY);
                safeStorage.remove(LEGACY_KEY);
            }
            setSaveState('empty');
            setSavedAt(null);
            return undefined;
        }
        setSaveState('pending');
        const timer = setTimeout(() => {
            try {
                const now = new Date();
                safeStorage.set(STORAGE_KEY, JSON.stringify({ config, students, savedAt: now.toISOString() }));
                if (keysTrustedRef.current) safeStorage.remove(LEGACY_KEY);
                setSavedAt(now);
                setSaveState('saved');
            } catch {
                setSaveState('error');
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [config, students, loaded]);

    // 더보기 메뉴 바깥을 누르면 닫기
    useEffect(() => {
        if (!showMenu) return undefined;
        const onDown = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setShowMenu(false); };
        const onKey = (e) => { if (e.key === 'Escape') setShowMenu(false); };
        document.addEventListener('mousedown', onDown);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            window.removeEventListener('keydown', onKey);
        };
    }, [showMenu]);

    const processedData = useMemo(() => assignClasses(students, config), [students, config]);
    const pairCount = processedData.pairChecks.length;
    const unresolved = processedData.pairChecks.filter(p => p.status !== 'ok').length;
    const openSeparation = () => setSettingsTab('separation');

    // 이름 가리기: "3반-12"처럼 원래 반-번호로 보여 준다.
    const displayName = useCallback((s) => {
        if (!s || s.name === undefined) return '';
        if (!hideNames) return s.name || '(이름 없음)';
        return `${s.originalClass}반-${s.number || '?'}`;
    }, [hideNames]);

    // ===== 설정 저장: 영향받는 학생이 있으면 먼저 알려 준다 =====
    const handleSaveSettings = (draft) => {
        const next = normalizeConfig(draft);
        const validNew = NEW_CLASS_NAMES.slice(0, next.totalNewClasses);
        const dropped = students.filter(s => s.originalClass > next.totalCurrentClasses);
        const base = studentsForSettings(students, config, next);
        const nextStudents = base
            .filter(s => s.originalClass <= next.totalCurrentClasses)
            .map(s => (s.manualClass && !validNew.includes(s.manualClass) ? { ...s, manualClass: null } : s));
        const unpinned = students.filter(s => s.manualClass && !validNew.includes(s.manualClass)
            && s.originalClass <= next.totalCurrentClasses).length;

        const before = new Map(processedData.allAssigned.map(s => [s.id, s.newClass]));
        const after = assignClasses(nextStudents, next);
        const moved = after.allAssigned.filter(s => before.has(s.id) && before.get(s.id) !== s.newClass).length;
        const pairsChanged = JSON.stringify(config.separationPairs) !== JSON.stringify(next.separationPairs);
        const methodChanged = next.assignmentMethod !== config.assignmentMethod;
        const studentsChanged = dropped.length > 0 || unpinned > 0 || base !== students;

        const apply = () => {
            pushHistory();
            setConfig(next);
            if (studentsChanged) setStudents(nextStudents);
            if (activeInputClass > next.totalCurrentClasses) setActiveInputClass(1);
            setSettingsTab(null);
            setFirstRun(false);
            const impactful = dropped.length || unpinned || moved || pairsChanged;
            toast('설정을 바꿨어요.', impactful ? { undo: true } : {});
        };

        const lines = [];
        if (dropped.length) {
            const gone = [...new Set(dropped.map(s => s.originalClass))].sort((a, b) => a - b).map(c => `${c}반`).join('·');
            lines.push(`${gone} 학생 ${dropped.length}명이 명단에서 빠져요.`);
        }
        if (unpinned) lines.push(`없어지는 새 반에 고정해 둔 ${unpinned}명의 고정이 풀려요.`);
        if (methodChanged && moved) lines.push(`배정 방식이 바뀌어 ${moved}명의 새 반이 달라져요.`);
        else if (moved && !dropped.length) lines.push(`${moved}명의 새 반이 달라져요.`);
        if (after.pairChecks.some(p => p.status === 'conflict')) {
            lines.push('분리하지 못한 학생이 있어요. 결과를 받기 전에 새 반 수나 고정을 확인해 주세요.');
        }

        if (lines.length && students.length) {
            setConfirm({
                title: '설정을 바꿀까요?',
                message: `${lines.join(' ')} 바꾼 뒤에도 [되돌리기]로 돌아올 수 있어요.`,
                confirmLabel: '바꾸기',
                danger: dropped.length > 0,
                onConfirm: () => { setConfirm(null); apply(); },
            });
        } else {
            apply();
        }
    };

    // ===== 작업 파일 내보내기·불러오기 =====
    const exportWork = () => {
        setShowMenu(false);
        setConfirm({
            title: '작업 파일로 내보낼까요?',
            message: `파일에 학생 이름과 비고${pairCount ? ', 분리 배정 조건' : ''}가 들어 있어요. 학교에서 정한 곳에만 보관해 주세요.`,
            confirmLabel: '내보내기',
            onConfirm: () => {
                setConfirm(null);
                const blob = new Blob(
                    [JSON.stringify({ app: 'class-division', version: 4, config, students, savedAt: new Date().toISOString() }, null, 2)],
                    { type: 'application/json' },
                );
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `분반작업_${years.currentYear}_${config.grade}학년.json`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                toast('작업 파일을 내려받았어요.');
            },
        });
    };

    const importWork = async (file) => {
        if (!file) return;
        let data;
        try {
            data = readSaved(await file.text());
        } catch {
            toast('작업 파일을 읽지 못했어요. 이 앱에서 내보낸 .json 파일인지 확인해 주세요.', { type: 'error' });
            return;
        }
        const doImport = () => {
            setConfirm(null);
            pushHistory();
            setConfig(data.config);
            setStudents(data.students);
            setActiveInputClass(1);
            setResetKey(k => k + 1);
            toast(`작업 파일을 불러왔어요. (${data.students.length}명)`, { undo: true });
        };
        if (students.length || pairCount) {
            setConfirm({
                title: '작업 파일을 불러올까요?',
                message: `지금 명단(${students.length}명)과 설정, 분리 배정(${pairCount}쌍)이 파일 내용(${data.students.length}명, ${data.config.separationPairs.length}쌍)으로 바뀌어요. [되돌리기]로 돌아올 수 있어요.`,
                confirmLabel: '불러오기',
                onConfirm: doImport,
            });
        } else {
            doImport();
        }
    };

    const saveLabel = {
        empty: '이 PC에 저장된 기록 없음',
        pending: '저장하는 중…',
        saved: savedAt ? `저장됨 ${pad(savedAt.getHours())}:${pad(savedAt.getMinutes())}` : '저장됨',
        error: '저장하지 못했어요',
    }[saveState];

    const tabs = [
        { key: 'input', label: '1. 명단 입력', icon: Users, count: students.length },
        { key: 'board', label: '2. 전체 조정', icon: LayoutGrid },
        { key: 'result', label: '3. 결과 서식', icon: FileText },
    ];

    return (
        <div className="app">
            <header className="app-header no-print">
                <div className="app-header-inner">
                    <div className="app-brand">
                        <Rows3 size={22} aria-hidden="true" />
                        <h1>{years.nextYear}학년도 분반 작업 도우미</h1>
                    </div>
                    <div className="app-actions">
                        <span className={`save-status is-${saveState}`} title="명단은 이 브라우저(이 PC)에만 저장돼요">
                            <i />{saveLabel}
                        </span>
                        <button type="button" className="btn btn-ghost" onClick={() => setShowHelp(true)}>
                            <HelpCircle size={16} /> 도움말
                        </button>
                        <button type="button" className="btn btn-ghost btn-reset" onClick={askClearAll}>
                            <RotateCcw size={16} /> 전체 초기화
                        </button>
                        <div className="menu-wrap" ref={menuRef}>
                            <button
                                type="button"
                                className="icon-btn"
                                aria-label="더보기"
                                aria-expanded={showMenu}
                                onClick={() => setShowMenu(v => !v)}
                            >
                                <MoreHorizontal size={20} />
                            </button>
                            {showMenu && (
                                <div className="menu" role="menu">
                                    <button type="button" role="menuitem" className="menu-item" onClick={exportWork}>
                                        <FileDown size={16} /> 작업 파일로 내보내기(.json)
                                    </button>
                                    <button
                                        type="button"
                                        role="menuitem"
                                        className="menu-item"
                                        onClick={() => { setShowMenu(false); importRef.current?.click(); }}
                                    >
                                        <FileUp size={16} /> 작업 파일 불러오기
                                    </button>
                                </div>
                            )}
                            <input
                                ref={importRef}
                                type="file"
                                accept=".json,application/json"
                                hidden
                                onChange={(e) => { importWork(e.target.files?.[0]); e.target.value = ''; }}
                            />
                        </div>
                    </div>
                </div>
            </header>

            <main className="app-main">
                <div className="topbar no-print">
                    <nav className="tab-nav" role="tablist" aria-label="작업 단계">
                        {tabs.map(t => {
                            const Icon = t.icon;
                            return (
                                <button
                                    key={t.key}
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === t.key}
                                    className={`tab-btn ${activeTab === t.key ? 'is-active' : ''}`}
                                    onClick={() => setActiveTab(t.key)}
                                >
                                    <Icon size={17} />
                                    {t.label}
                                    {t.count ? <span className="count">{t.count}</span> : null}
                                </button>
                            );
                        })}
                    </nav>
                    <div className="settings-summary">
                        <span>
                            {years.currentYear}학년도 {config.grade}학년 · 현재 {config.totalCurrentClasses}반 → 새 학년 {config.totalNewClasses}반 · {METHOD_SHORT[config.assignmentMethod]}
                            {config.schoolName && ` · ${config.schoolName}`}
                        </span>
                        <button
                            type="button"
                            className={`btn btn-secondary btn-sm ${unresolved ? 'pair-needs-check' : ''}`}
                            onClick={openSeparation}
                        >
                            <Split size={15} /> 분리 배정
                            {pairCount > 0 && <span>{unresolved ? `확인 ${unresolved}쌍` : `${pairCount}쌍`}</span>}
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSettingsTab('basic')}>
                            <Settings2 size={15} /> 설정 변경
                        </button>
                    </div>
                </div>

                {activeTab !== 'result' && (
                    <p className="print-hint">결과 서식 탭에서 인쇄해 주세요.</p>
                )}

                {activeTab === 'input' && (
                    <InputTab
                        key={resetKey}
                        config={config}
                        setConfig={setConfig}
                        students={students}
                        activeClass={Math.min(activeInputClass, config.totalCurrentClasses)}
                        setActiveClass={setActiveInputClass}
                        commit={commit}
                        updateStudent={updateStudent}
                        beginEdit={beginEdit}
                        toast={toast}
                        setConfirm={setConfirm}
                        currentYear={years.currentYear}
                    />
                )}

                {activeTab === 'board' && (
                    <Board
                        config={config}
                        processedData={processedData}
                        commit={commit}
                        toast={toast}
                        hideNames={hideNames}
                        setHideNames={setHideNames}
                        undo={undo}
                        canUndo={historyLen > 0}
                        setConfirm={setConfirm}
                        displayName={displayName}
                        openSeparation={openSeparation}
                    />
                )}

                {activeTab === 'result' && (
                    <ResultTab
                        config={config}
                        students={students}
                        processedData={processedData}
                        years={years}
                        toast={toast}
                        openSeparation={openSeparation}
                    />
                )}
            </main>

            <footer className="app-footer no-print">
                <p>© 2024-{new Date().getFullYear()} 서울신답초등학교 정용석 · 분반 작업 도우미 v2.0</p>
            <div role="navigation" aria-label="앱 운영 및 정책" data-apptteul-footer="" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: '0 0.8em', margin: '0.6rem 0 0', color: '#485862', fontSize: '0.82rem', lineHeight: '1.45' }}>
                <span><a href="https://apptteul.vercel.app/" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline', textUnderlineOffset: '0.16em', color: 'inherit', display: 'inline-block', padding: '0.3em 0' }}>앱뜰</a>의 교육용 앱</span>
                <a href="https://apptteul.vercel.app/policies/class-division/privacy" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline', textUnderlineOffset: '0.16em', color: 'inherit', display: 'inline-block', padding: '0.3em 0' }}>개인정보 처리방침</a>
                <a href="https://apptteul.vercel.app/policies/class-division/terms" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline', textUnderlineOffset: '0.16em', color: 'inherit', display: 'inline-block', padding: '0.3em 0' }}>이용약관</a>
            </div>
            </footer>

            {settingsTab && (
                <SettingsModal
                    initialTab={settingsTab}
                    hideNames={hideNames && activeTab === 'board'}
                    config={config}
                    years={years}
                    students={students}
                    firstRun={firstRun}
                    onSave={handleSaveSettings}
                    onClose={() => { setSettingsTab(null); setFirstRun(false); }}
                />
            )}
            {showHelp && (
                <HelpModal method={config.assignmentMethod} toast={toast} onClose={() => setShowHelp(false)} />
            )}
            {confirm && <ConfirmModal {...confirm} onCancel={() => setConfirm(null)} />}
            {!settingsTab && <Toasts toasts={toasts} onDismiss={dismissToast} />}
        </div>
    );
};

export default App;
