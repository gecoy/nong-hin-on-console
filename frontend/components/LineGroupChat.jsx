'use client';

import { useEffect, useRef, useState } from 'react';
import { LINE_TEXT_LIMIT } from '@/lib/format.js';
import { ChatIcon, SendIcon } from '@/components/Icons.jsx';

const messageTime = new Intl.DateTimeFormat('th-TH', {
  timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});

export default function LineGroupChat({ group, request }) {
  const [messages, setMessages] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [refresh, setRefresh] = useState(0);
  const retryKey = useRef(null);
  const groupId = group?.id;

  useEffect(() => {
    if (!groupId) return;
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        if (!document.hidden) {
          const data = await request(`/api/line/chat?group=${encodeURIComponent(groupId)}`, { signal: controller.signal });
          if (!controller.signal.aborted) {
            setMessages(data.messages);
            setLoadError('');
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error.message || 'โหลดข้อความไม่สำเร็จ');
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(load, 8000);
      }
    }
    load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [groupId, refresh, request]);

  async function send(event) {
    event.preventDefault();
    const message = text.trim();
    if (!groupId || !message || sending) return;
    retryKey.current ??= crypto.randomUUID();
    setSending(true);
    setFeedback('');
    try {
      await request('/api/line/chat', {
        method: 'POST',
        body: { text: message, groupId, requestId: retryKey.current },
      });
      retryKey.current = null;
      setText('');
      setFeedback('ส่งข้อความเข้ากลุ่มแล้ว');
      setRefresh((value) => value + 1);
    } catch (error) {
      setFeedback(error.message || 'ส่งข้อความไม่สำเร็จ');
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card settings-card line-chat-card" aria-labelledby="line-chat-title">
      <div className="settings-head">
        <span className="settings-icon line"><ChatIcon width={22} height={22} /></span>
        <div>
          <h2 id="line-chat-title">แชทกลุ่ม LINE</h2>
          <p>{group?.name || 'ยังไม่มีกลุ่มที่พร้อมใช้งานแชท'}</p>
        </div>
      </div>
      {group && <>
        <div className="line-chat-history" aria-label="ข้อความล่าสุดในกลุ่ม LINE" tabIndex={0}>
          {messages?.length ? messages.map((message) => (
            <article key={message.id} className={`line-chat-entry ${message.direction}`}>
              <span>{message.direction === 'outgoing' ? 'น้องหินอ่อน' : 'สมาชิกกลุ่ม'}</span>
              <time dateTime={message.occurred_at}>{messageTime.format(new Date(message.occurred_at))}</time>
              <p>{message.body}</p>
            </article>
          )) : <p className="hint">{messages ? 'ยังไม่มีข้อความในแชท' : 'กำลังโหลดข้อความ…'}</p>}
        </div>
        {loadError && <p className="hint" role="status">{loadError}</p>}
        <form className="line-chat-compose" onSubmit={send}>
          <label className="input-group">
            ข้อความที่จะส่งเข้า LINE
            <textarea rows={2} maxLength={LINE_TEXT_LIMIT} value={text} disabled={sending} onChange={(event) => {
              retryKey.current = null;
              setText(event.target.value);
            }} />
          </label>
          <div className="block-head">
            <span className="hint">{text.length.toLocaleString()} / {LINE_TEXT_LIMIT.toLocaleString()} ตัวอักษร</span>
            <button type="submit" className="btn btn-gold" disabled={!text.trim() || sending}>
              <SendIcon />{sending ? 'กำลังส่ง…' : 'ส่งเข้ากลุ่ม LINE'}
            </button>
          </div>
          {feedback && <p className="hint" role="status">{feedback}</p>}
        </form>
      </>}
    </section>
  );
}
