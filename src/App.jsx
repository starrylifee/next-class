import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
    Users, LayoutGrid, FileText, HelpCircle, MoreHorizontal, Trash2, Settings2, Rows3,
} from 'lucide-react';
import { NEW_CLASS_NAMES } from './hwpx/index.js';
import { getSchoolYears } from './kst.js';
import { MAX_CLASSES, METHOD_LABELS } from './components/constants.js';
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
    assignmentMethod: 'staggered',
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
    assignmentMethod: METHOD_LABELS[c.assignmentMethod] ? c.assignmentMethod : 'staggered',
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
    originalClass: s.originalClass || 1,
});

const isEmptyState = (config, students) =>
    students.length === 0 && JSON.stringify(config) === JSON.stringify(DEFAULT_CONFIG);

const pad = (n) => String(n).padStart(2, '0');

const App = () => {
    const years = useMemo(() => getSchoolYears(), []);

    const [activeTab, setActiveTab] = useState('input');
    const [config, setConfig] = useState(DEFAULT_CONFIG);
    const [students, setStudents] = useState([]);
    const [activeInputClass, setActiveInputClass] = useState(1);
    const [hideNames, setHideNames] = useState(false);

    const [showSettings, setShowSettings] = useState(false);
    const [showHelp, setShowHelp] = useState(false);
    const [showMenu, setShowMenu] = useState(false);
    const [confirm, setConfirm] = useState(null);

    const [loaded, setLoaded] = useState(false);
    const [saveState, setSaveState] = useState('empty'); // empty | pending | saved | error
    const [savedAt, setSavedAt] = useState(null);

    const [toasts, setToasts] = useState([]);
    const menuRef = useRef(null);

    // ===== 되돌리기 (학생 명단을 바꾸는 동작마다 이전 상태를 쌓는다) =====
    const studentsRef = useRef(students);
    studentsRef.current = students;
    const historyRef = useRef([]);
    const [historyLen, setHistoryLen] = useState(0);

    const commit = useCallback((next) => {
        const prev = studentsRef.current;
        historyRef.current = [...historyRef.current.slice(-(HISTORY_LIMIT - 1)), prev];
        setHistoryLen(historyRef.current.length);
        setStudents(typeof next === 'function' ? next(prev) : next);
    }, []);

    const dismissToast = useCallback((id) => setToasts(t => t.filter(x => x.id !== id)), []);

    const undoRef = useRef(null);
    const toast = useCallback((message, opts = {}) => {
        const id = Date.now() + Math.random();
        const action = opts.undo ? { label: '되돌리기', onClick: () => undoRef.current?.() } : opts.action;
        setToasts(t => [...t.slice(-2), { id, message, type: opts.type, action }]);
        setTimeout(() => dismissToast(id), action ? 5000 : 3000);
    }, [dismissToast]);

    const undo = useCallback(() => {
        const h = historyRef.current;
        if (!h.length) return;
        historyRef.current = h.slice(0, -1);
        setHistoryLen(historyRef.current.length);
        setStudents(h[h.length - 1]);
        toast('한 단계 되돌렸어요.');
    }, [toast]);
    undoRef.current = undo;

    // Ctrl+Z: 입력 칸 안에서는 브라우저 기본 되돌리기를 쓴다.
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

    // ===== 불러오기 (v4, 없으면 v3에서 옮겨 오기) =====
    useEffect(() => {
        let raw = null;
        let legacy = false;
        try {
            raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) {
                raw = localStorage.getItem(LEGACY_KEY);
                legacy = !!raw;
            }
        } catch {
            raw = null;
        }
        if (raw) {
            try {
                const parsed = JSON.parse(raw);
                setConfig(normalizeConfig(parsed.config));
                setStudents((parsed.students || []).map(normalizeStudent));
                if (parsed.savedAt) setSavedAt(new Date(parsed.savedAt));
                setSaveState('saved');
                if (legacy) toast('예전 버전에 저장된 명단을 불러왔어요.');
            } catch {
                toast('저장된 기록을 읽지 못했어요.', { type: 'error' });
            }
        }
        setLoaded(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ===== 자동 저장 (0.5초 뒤) =====
    useEffect(() => {
        if (!loaded) return undefined;
        if (isEmptyState(config, students)) {
            try {
                localStorage.removeItem(STORAGE_KEY);
                localStorage.removeItem(LEGACY_KEY);
            } catch { /* 저장소를 못 쓰는 환경 */ }
            setSaveState('empty');
            setSavedAt(null);
            return undefined;
        }
        setSaveState('pending');
        const timer = setTimeout(() => {
            try {
                const now = new Date();
                localStorage.setItem(STORAGE_KEY, JSON.stringify({ config, students, savedAt: now.toISOString() }));
                localStorage.removeItem(LEGACY_KEY);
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

    // 입력 칸 하나하나의 변경은 되돌리기 기록에 넣지 않는다.
    const updateStudent = useCallback((id, field, value) => {
        setStudents(prev => prev.map(s => (s.id === id ? { ...s, [field]: value } : s)));
    }, []);

    // ===== 배정 (알고리즘은 이전 버전 그대로) =====
    const processedData = useMemo(() => {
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
                case 'staggered':
                default:
                    boyStartIdx = (classNum - 1) % config.totalNewClasses;
                    girlStartIdx = classNum % config.totalNewClasses;
                    break;
            }

            const place = (list, startIdx) => {
                list.forEach((student, index) => {
                    let targetClassIdx;
                    if (config.assignmentMethod === 'snake' && classNum % 2 === 0) {
                        targetClassIdx = config.totalNewClasses - 1 - ((startIdx + index) % config.totalNewClasses);
                    } else {
                        targetClassIdx = (startIdx + index) % config.totalNewClasses;
                    }
                    const autoClass = NEW_CLASS_NAMES[targetClassIdx];
                    const manual = validNew.includes(student.manualClass) ? student.manualClass : null;
                    allAssigned.push({
                        ...student,
                        newClass: manual || autoClass,
                        autoClass,
                        isManual: !!manual,
                    });
                });
            };
            place(boys, boyStartIdx);
            place(girls, girlStartIdx);
        }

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
        return { assignedBoys, assignedGirls, allAssigned, stats };
    }, [students, config]);

    // 이름 가리기: "3반-12"처럼 원래 반-번호로 보여 준다.
    const displayName = useCallback((s) => {
        if (!s || s.name === undefined) return '';
        if (!hideNames) return s.name || '(이름 없음)';
        return `${s.originalClass}반-${s.number || '?'}`;
    }, [hideNames]);

    // ===== 설정 저장 =====
    const handleSaveSettings = (draft) => {
        const next = normalizeConfig(draft);
        const validNew = NEW_CLASS_NAMES.slice(0, next.totalNewClasses);
        const dropped = students.filter(s => s.originalClass > next.totalCurrentClasses);
        const loosePins = students.filter(s => s.manualClass && !validNew.includes(s.manualClass));

        const apply = () => {
            setConfig(next);
            if (dropped.length || loosePins.length) {
                commit(prev => prev
                    .filter(s => s.originalClass <= next.totalCurrentClasses)
                    .map(s => (s.manualClass && !validNew.includes(s.manualClass) ? { ...s, manualClass: null } : s)));
            }
            if (activeInputClass > next.totalCurrentClasses) setActiveInputClass(1);
            setShowSettings(false);
            toast('설정을 바꿨어요.');
        };

        if (dropped.length) {
            const gone = [...new Set(dropped.map(s => s.originalClass))].sort((a, b) => a - b).map(c => `${c}반`).join('·');
            setConfirm({
                title: '반 수를 줄일까요?',
                message: `${gone} 학생 ${dropped.length}명이 명단에서 빠져요. 계속할까요?`,
                confirmLabel: '줄이기',
                danger: true,
                onConfirm: () => { setConfirm(null); apply(); },
            });
        } else {
            apply();
        }
    };

    const askClearAll = () => {
        setShowMenu(false);
        setConfirm({
            title: '이 PC 기록을 지울까요?',
            message: '이 브라우저에 저장된 명단과 설정을 모두 지워요. 지운 뒤에는 되돌릴 수 없어요.',
            requireText: String(config.grade),
            requireHint: `확인하려면 학년 숫자를 입력해 주세요. (지금 ${config.grade}학년)`,
            confirmLabel: '모두 지우기',
            danger: true,
            onConfirm: () => {
                try {
                    localStorage.removeItem(STORAGE_KEY);
                    localStorage.removeItem(LEGACY_KEY);
                } catch { /* 저장소를 못 쓰는 환경 */ }
                historyRef.current = [];
                setHistoryLen(0);
                setStudents([]);
                setConfig(DEFAULT_CONFIG);
                setActiveInputClass(1);
                setConfirm(null);
                toast('이 PC에 남은 기록을 지웠어요.');
            },
        });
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
                                    <button type="button" role="menuitem" className="menu-item danger" onClick={askClearAll}>
                                        <Trash2 size={16} /> 이 PC 기록 지우기
                                    </button>
                                </div>
                            )}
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
                            {years.currentYear}학년도 {config.grade}학년 · 현재 {config.totalCurrentClasses}반 → 새 학년 {config.totalNewClasses}반 · {METHOD_LABELS[config.assignmentMethod]}
                            {config.schoolName && ` · ${config.schoolName}`}
                        </span>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowSettings(true)}>
                            <Settings2 size={15} /> 설정 변경
                        </button>
                    </div>
                </div>

                {activeTab === 'input' && (
                    <InputTab
                        config={config}
                        setConfig={setConfig}
                        students={students}
                        activeClass={Math.min(activeInputClass, config.totalCurrentClasses)}
                        setActiveClass={setActiveInputClass}
                        commit={commit}
                        updateStudent={updateStudent}
                        toast={toast}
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
                    />
                )}

                {activeTab === 'result' && (
                    <ResultTab
                        config={config}
                        students={students}
                        processedData={processedData}
                        years={years}
                        toast={toast}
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

            {showSettings && (
                <SettingsModal
                    config={config}
                    years={years}
                    onSave={handleSaveSettings}
                    onClose={() => setShowSettings(false)}
                />
            )}
            {showHelp && <HelpModal method={config.assignmentMethod} onClose={() => setShowHelp(false)} />}
            {confirm && <ConfirmModal {...confirm} onCancel={() => setConfirm(null)} />}
            <Toasts toasts={toasts} onDismiss={dismissToast} />
        </div>
    );
};

export default App;
