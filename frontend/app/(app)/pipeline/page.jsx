'use client';

import { useMemo, useState } from 'react';
import { useData } from '@/lib/store.jsx';
import { CustomerTag, StageTracker } from '@/components/ui.jsx';
import { AlertIcon, ChatIcon, RefreshIcon } from '@/components/Icons.jsx';
import { DEMO_LINE_QUOTA, callerName, formatDate, formatTime, initialOf, isToday } from '@/lib/format.js';

const COLUMNS = [
  { key: 'received', title: 'รับสายแล้ว', sub: 'กำลังถอดความ', tone: 'busy' },
  { key: 'transcribed', title: 'ถอดความแล้ว', sub: 'กำลังสรุป', tone: 'busy' },
  { key: 'summarized', title: 'สรุปแล้ว', sub: 'รอส่งเข้า LINE', tone: 'busy' },
  { key: 'sent', title: 'ส่ง LINE แล้ว', sub: 'เสร็จสมบูรณ์', tone: 'ok' },
  { key: 'failed', title: 'ส่ง LINE ไม่สำเร็จ', sub: 'ต้องตรวจสอบ', tone: 'fail' },
];

export default function PipelinePage() {
  const { calls, customers, retryPush } = useData();
  const [range, setRange] = useState('today');
  const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const list = range === 'today' ? calls.filter((c) => isToday(c.started_at)) : calls;
  const q = DEMO_LINE_QUOTA;
  const quotaLeft = Math.max(0, q.limit - q.used);

  return (
    <main className="main">
      <header className="page-header">
        <div className="page-title">
          <span className="eyebrow">รับสาย → ถอดความ → สรุป → ส่ง LINE</span>
          <h1>สถานะงาน</h1>
        </div>
        <div className="pills" role="group" aria-label="ช่วงเวลา">
          <button type="button" className={'pill' + (range === 'today' ? ' active' : '')} aria-pressed={range === 'today'} onClick={() => setRange('today')}>วันนี้</button>
          <button type="button" className={'pill' + (range === 'month' ? ' active' : '')} aria-pressed={range === 'month'} onClick={() => setRange('month')}>เดือนนี้</button>
        </div>
      </header>

      <section className={'card quota-card' + (quotaLeft === 0 ? ' empty-quota' : '')} aria-label="โควตาข้อความ LINE">
        <span className="settings-icon line"><ChatIcon width={22} height={22} /></span>
        <div className="quota-text">
          <strong>โควตาข้อความ LINE ของลูกค้าเดือนนี้: ใช้ไป {q.used} จาก {q.limit} ข้อความ ({q.plan})</strong>
          <p>ส่งสรุปเข้ากลุ่ม 1 ครั้ง LINE นับตามจำนวนสมาชิกในกลุ่ม กลุ่มนี้มี {q.groupMembers} คน จึงใช้ {q.groupMembers} ข้อความต่อ 1 สรุป
            {quotaLeft === 0 ? ' · โควตาหมดแล้ว สรุปใหม่จะส่งไม่สำเร็จจนกว่าลูกค้าจะเพิ่มโควตาหรือเปลี่ยนแพ็กเกจ' : ` · ส่งได้อีกประมาณ ${Math.floor(quotaLeft / q.groupMembers)} สรุป`}
          </p>
        </div>
        <span className="hint">ตัวเลขตัวอย่าง</span>
      </section>

      <div className="kanban" role="list">
        {COLUMNS.map((col) => {
          const items = list.filter((c) => c.stage === col.key);
          return (
            <section key={col.key} className={'kanban-col ' + col.tone} role="listitem" aria-label={col.title}>
              <header className="kanban-head">
                <div>
                  <h2>{col.title}</h2>
                  <span>{col.sub}</span>
                </div>
                <span className="kanban-count">{items.length}</span>
              </header>
              <div className="kanban-body">
                {items.length === 0 && <p className="kanban-empty">ไม่มีงาน</p>}
                {items.map((c) => {
                  const cust = customerById.get(c.customer_id);
                  const name = callerName(c, cust);
                  return (
                    <article key={c.id} className="kanban-card">
                      <div className="kanban-card-head">
                        <span className={'avatar avatar-sm ' + (c.customer_type === 'new' ? 'avatar-new' : 'avatar-old')} aria-hidden="true">{initialOf(name)}</span>
                        <div className="kanban-card-title">
                          <strong>{name}</strong>
                          <span>{isToday(c.started_at) ? '' : formatDate(c.started_at) + ' · '}{formatTime(c.started_at)} น.</span>
                        </div>
                      </div>
                      <div className="kanban-tags">
                        <CustomerTag type={c.customer_type} />
                        {c.topic && <span className="chip">{c.topic}</span>}
                      </div>
                      {c.summary && <p className="kanban-summary">{c.summary}</p>}
                      <StageTracker stage={c.stage} />
                      {c.stage === 'failed' && (
                        <div className="kanban-fail">
                          <p><AlertIcon width={14} height={14} /> {c.line_error}</p>
                          <p className="muted small">รับสาย ถอดความ และสรุปเสร็จแล้ว ปัญหาอยู่ที่บัญชี LINE ของลูกค้า</p>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => retryPush(c.id)}><RefreshIcon width={16} height={16} />ส่งใหม่</button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
