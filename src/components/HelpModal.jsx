import React from 'react';
import { Copy } from 'lucide-react';
import { Modal } from './ui.jsx';
import { METHOD_LABELS, METHOD_DESCS, METHOD_ORDER, RECOMMENDED_METHOD } from './constants.js';
import { MethodDiagram } from './MethodInfo.jsx';

const STEPS = [
    ['설정', '학교 이름·학년·반 수·배정 방식을 정해요.'],
    ['양식 보내기', '[명단 입력] 오른쪽에서 반별 서식 2(hwpx)를 받아 담임 선생님께 보내요.'],
    ['파일 모으기', '돌려받은 hwpx 파일을 한꺼번에 끌어다 놓고 [반영하기]를 눌러요.'],
    ['조정', '[전체 조정]에서 학생을 옮기거나 맞바꿔요.'],
    ['결과 받기', '[결과 서식]에서 확인하고 인쇄하거나 hwpx로 받아요.'],
];

export const TEACHER_MESSAGE = '첨부한 서식2에 우리 반 학생을 남녀 따로 석차(순) 순서대로 적어 주세요. 번호 칸에는 지금 출석번호, 비고에는 배정에 꼭 필요한 내용만 적어 주세요. 신반 칸은 비워 두세요. 저장은 hwpx 그대로(Ctrl+S) 해 주세요.';

const copyText = async (text) => {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
    }
};

const HelpModal = ({ method, toast, onClose }) => (
    <Modal title="도움말" onClose={onClose} width={1000}>
        <h4 className="help-heading">진행 순서</h4>
        <ol className="step-list">
            {STEPS.map(([title, desc], i) => (
                <li key={title}>
                    <span className="step-num">{i + 1}</span>
                    <span><strong>{title}</strong> {desc}</span>
                </li>
            ))}
        </ol>

        <h4 className="help-heading">담임 선생님께 보낼 안내 문구</h4>
        <div className="message-box">
            <p>{TEACHER_MESSAGE}</p>
            <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                    const ok = await copyText(TEACHER_MESSAGE);
                    toast?.(ok ? '안내 문구를 복사했어요.' : '복사하지 못했어요. 글을 직접 골라 복사해 주세요.', ok ? {} : { type: 'error' });
                }}
            >
                <Copy size={14} /> 문구 복사
            </button>
        </div>

        <h4 className="help-heading">배정 방식</h4>
        <p className="muted" style={{ marginBottom: '1rem' }}>
            원래 반마다 남녀를 따로 석차순으로 세운 뒤, 아래 방식대로 새 반에 한 명씩 나눠요.
            전출 예정 학생은 맨 뒤로 가고, 석차가 같으면 이름순이에요.
            그림은 원래 1~3반 남학생 석차 1~8등이 새 4개 반에 들어가는 모습이에요(실제 배정 규칙으로 계산).
        </p>
        <div className="method-grid">
            {METHOD_ORDER.map(key => (
                <section key={key} className={`method-card ${method === key ? 'is-active' : ''}`}>
                    <div className="method-card-head">
                        <strong>{METHOD_LABELS[key]}</strong>
                        {key === RECOMMENDED_METHOD && <span className="tag tag-accent">추천</span>}
                        {method === key && <span className="tag">지금 쓰는 방식</span>}
                    </div>
                    <MethodDiagram method={key} />
                    <p className="method-desc">{METHOD_DESCS[key]}</p>
                </section>
            ))}
        </div>
        <p className="muted" style={{ marginTop: '1rem' }}>
            전체 조정 화면에서 학생을 옮기면 그 학생은 '고정'돼서 자동 배정이 바뀌어도 그 반에 남아요.
        </p>
    </Modal>
);

export default HelpModal;
