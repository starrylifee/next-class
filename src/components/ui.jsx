import React, { useEffect, useRef, useState } from 'react';
import { X, CheckCircle2, AlertCircle } from 'lucide-react';
import { classDot } from './constants.js';

// 여러 모달이 겹쳐도 맨 위 모달만 ESC에 반응한다.
const isTopmost = (el) => {
    const all = document.querySelectorAll('.modal-overlay');
    return all.length > 0 && all[all.length - 1] === el;
};

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const Modal = ({ title, onClose, children, footer, width = 560 }) => {
    const ref = useRef(null);
    // 첫 렌더 때(자식이 포커스를 가져가기 전) 열기 전 요소를 기억해 두었다가 닫을 때 돌려준다.
    const returnFocusRef = useRef(typeof document !== 'undefined' ? document.activeElement : null);

    useEffect(() => {
        const box = ref.current?.querySelector('.modal');
        if (box && !box.contains(document.activeElement)) {
            box.querySelector(FOCUSABLE)?.focus();
        }
        const back = returnFocusRef.current;
        return () => {
            if (back && typeof back.focus === 'function' && document.contains(back)) back.focus();
        };
    }, []);

    useEffect(() => {
        const onKey = (e) => {
            if (!isTopmost(ref.current)) return;
            if (e.key === 'Escape') {
                e.stopPropagation();
                onClose?.();
                return;
            }
            if (e.key === 'Tab') {
                // 포커스 가두기: 모달 안에서만 Tab이 돈다.
                const items = Array.from(ref.current.querySelectorAll(FOCUSABLE)).filter(el => el.offsetParent !== null);
                if (!items.length) return;
                const first = items[0];
                const last = items[items.length - 1];
                if (e.shiftKey && (document.activeElement === first || !ref.current.contains(document.activeElement))) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && (document.activeElement === last || !ref.current.contains(document.activeElement))) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div
            ref={ref}
            className="modal-overlay"
            onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
        >
            <div className="modal" style={{ maxWidth: width }} role="dialog" aria-modal="true" aria-label={title}>
                <div className="modal-header">
                    <h3>{title}</h3>
                    <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
                        <X size={18} />
                    </button>
                </div>
                <div className="modal-body">{children}</div>
                {footer && <div className="modal-footer">{footer}</div>}
            </div>
        </div>
    );
};

// 엔터 = 확인, ESC = 취소. requireText가 있으면 그 글자를 입력해야 확인 버튼이 켜진다.
export const ConfirmModal = ({
    title, message, confirmLabel = '확인', cancelLabel = '취소',
    danger = false, requireText, requireHint, onConfirm, onCancel,
}) => {
    const [text, setText] = useState('');
    const btnRef = useRef(null);
    const inputRef = useRef(null);
    const ok = !requireText || text.trim() === String(requireText);

    useEffect(() => {
        (requireText ? inputRef : btnRef).current?.focus();
    }, [requireText]);

    return (
        <Modal
            title={title}
            onClose={onCancel}
            width={460}
            footer={
                <>
                    <button type="button" className="btn btn-ghost" onClick={onCancel}>{cancelLabel}</button>
                    <button
                        ref={btnRef}
                        type="button"
                        className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
                        disabled={!ok}
                        onClick={onConfirm}
                    >
                        {confirmLabel}
                    </button>
                </>
            }
        >
            <div className="confirm-message">{message}</div>
            {requireText && (
                <div className="form-field" style={{ marginTop: '1rem' }}>
                    <label className="field-label" htmlFor="confirm-input">{requireHint}</label>
                    <input
                        id="confirm-input"
                        ref={inputRef}
                        className="input"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && ok) { e.preventDefault(); onConfirm(); } }}
                        autoComplete="off"
                    />
                </div>
            )}
        </Modal>
    );
};

export const Toasts = ({ toasts, onDismiss }) => (
    <div className="toast-stack no-print" role="status" aria-live="polite">
        {toasts.map(t => (
            <div key={t.id} className={`toast ${t.type === 'error' ? 'toast-error' : ''}`}>
                {t.type === 'error'
                    ? <AlertCircle size={18} className="toast-icon" />
                    : <CheckCircle2 size={18} className="toast-icon" />}
                <span className="toast-text">{t.message}</span>
                {t.action && (
                    <button
                        type="button"
                        className="toast-action"
                        onClick={() => { t.action.onClick(); onDismiss(t.id); }}
                    >
                        {t.action.label}
                    </button>
                )}
            </div>
        ))}
    </div>
);

export const OriginBadge = ({ classNum }) => (
    <span className="origin-badge">
        <i style={{ background: classDot(classNum) }} />
        {classNum}반
    </span>
);
