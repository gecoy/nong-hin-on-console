'use client';

import { useEffect, useMemo, useState } from 'react';
import { useData } from '@/lib/store.jsx';
import { BACKEND_URL, supabase } from '@/lib/supabase.js';
import {
  BellIcon,
  ChatIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  GemIcon,
  GlobeIcon,
  MicIcon,
  PhoneIcon,
  SendIcon,
  SettingsIcon,
} from '@/components/Icons.jsx';
import { DEMO_LINE_QUOTA, LINE_TEXT_LIMIT, MONTHLY_MINUTES, durationSec } from '@/lib/format.js';

const STORAGE_KEY = 'nong-hinon-settings';
const CUSTOMER_MAIN_SIM = '099-117-3238';

const DAYS = [
  ['mon', 'จันทร์'],
  ['tue', 'อังคาร'],
  ['wed', 'พุธ'],
  ['thu', 'พฤหัสบดี'],
  ['fri', 'ศุกร์'],
  ['sat', 'เสาร์'],
  ['sun', 'อาทิตย์'],
];
const weekdays = (open, close) => Object.fromEntries(DAYS.map(([d], i) => [d, { on: i < 5, open, close }]));
const allDay = () => Object.fromEntries(DAYS.map(([d]) => [d, { on: true, open: '00:00', close: '23:59' }]));

const DEFAULTS = {
  groupId: '',
  summaryLang: 'both',
  includePhone: true,
  sipNumber: '02-026-1199',
  greeting: 'สวัสดีค่ะ Heritage Overseas หินอ่อนยินดีให้บริการค่ะ',
  voice: 'female-warm',
  schedule: weekdays('09:00', '17:00'),
  answerAfterHours: true,
  englishCallers: true,
  lowMinutes: 30,
  lowMinutesAlert: true,
  stones: 'แกรนิตดำ\nแกรนิตเทา\nแกรนิตแดง\nหินอ่อนขาว\nหินอ่อนคาราร่า\nหินอ่อนเบจ',
};

const SUMMARY_SAMPLES = [
  {
    id: 'order',
    label: 'ตัวอย่างที่ 1: สั่งซื้อหินใหม่',
    phone: '081-111-4521',
    th: 'สายเข้า 14:32 · ลูกค้าใหม่ · 081-111-4521\nคุณวิภาวรรณ จาก บจก. ไลฟ์สไตล์โฮม สนใจแกรนิตดำขัดเงา ขนาด 60×60 ซม. ประมาณ 180 ตร.ม. สำหรับปูพื้นโชว์รูมที่บางนา ต้องการของภายในเดือนมกราคม ขอให้ฝ่ายขายส่งใบเสนอราคาทาง LINE',
    en: 'Call 14:32 · New customer · 081-111-4521\nKhun Wipawan from Lifestyle Home Co., Ltd. is interested in polished black granite, 60×60 cm, about 180 sq.m. for a showroom floor in Bang Na. Needs delivery within January and asks Sales to send a quotation via LINE.',
  },
  {
    id: 'logistics',
    label: 'ตัวอย่างที่ 2: นัดหมายขนส่ง/วางบิล',
    phone: '089-456-7820',
    th: 'สายเข้า 10:15 · ลูกค้าประจำ · 089-456-7820\nคุณประเสริฐ (บจก. สยามสโตนดีไซน์) โทรแจ้งเลื่อนรถรับหินอ่อนคาราร่าตามใบสั่งซื้อ #PO-2409 จากวันพฤหัสบดีเป็นวันเสาร์ก่อนเที่ยง หน้างานโครงการเดอะแกรนด์ พระราม 9 พร้อมฝากฝ่ายบัญชีส่งใบวางบิลรอบเดือนนี้ทางอีเมลเดิม',
    en: 'Call 10:15 · Returning customer · 089-456-7820\nKhun Prasert (Siam Stone Design Co., Ltd.) called to reschedule pickup for Carrara marble order #PO-2409 from Thursday to Saturday before noon at The Grand Rama 9 site, and asked Accounting to send this month’s billing note to the usual email.',
  },
];

const CARRIERS = {
  AIS: {
    name: 'AIS',
    badge: 'AIS 4G/5G · Call Center 1175',
    note: `ใส่ซิมเบอร์หลัก ${CUSTOMER_MAIN_SIM} ในเครื่อง กดรหัสแล้วกดโทรออก รอข้อความยืนยันบนหน้าจอ (ตั้งเวลาไม่รับสายได้ตั้งแต่ 5–30 วินาที)`,
    noAnswerCode: (sip) => `*61*${sip}**15#`,
    busyCode: (sip) => `*67*${sip}#`,
    allCallsCode: (sip) => `**21*${sip}#`,
    cancelCode: '##002#',
  },
  TRUE: {
    name: 'TRUE',
    badge: 'TrueMove H · Call Center 1242',
    note: `กดรหัสบนเครื่องที่ใส่ซิม ${CUSTOMER_MAIN_SIM} แล้วกดปุ่มโทรออก รองรับซิมรายเดือนและเติมเงินที่เปิดบริการโอนสาย (VoLTE)`,
    noAnswerCode: (sip) => `*61*${sip}**15#`,
    busyCode: (sip) => `*67*${sip}#`,
    allCallsCode: (sip) => `**21*${sip}#`,
    cancelCode: '##002#',
  },
  DTAC: {
    name: 'DTAC',
    badge: 'DTAC · Call Center 1678',
    note: `กดรหัสจากซิม ${CUSTOMER_MAIN_SIM} แล้วกดโทรออก ระบบจะมีข้อความแจ้งยืนยันการโอนสายเข้าคู่สายบอทอัตโนมัติ`,
    noAnswerCode: (sip) => `*61*${sip}**15#`,
    busyCode: (sip) => `*67*${sip}#`,
    allCallsCode: (sip) => `**21*${sip}#`,
    cancelCode: '##002#',
  },
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULTS,
      ...parsed,
      summaryLang: ['both', 'th', 'en'].includes(parsed?.summaryLang) ? parsed.summaryLang : DEFAULTS.summaryLang,
      schedule: { ...DEFAULTS.schedule, ...(parsed?.schedule || {}) },
    };
  } catch {
    return DEFAULTS;
  }
}

async function getAccessToken() {
  if (!supabase) return '';
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || '';
  } catch {
    return '';
  }
}

export default function SettingsPage() {
  const { calls } = useData();
  const [saved, setSaved] = useState(DEFAULTS);
  const [form, setForm] = useState(DEFAULTS);
  const [secret, setSecret] = useState('');
  const [token, setToken] = useState('');
  const [originUrl, setOriginUrl] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('/api/line/webhook');
  const [copiedKey, setCopiedKey] = useState('');
  const [notice, setNotice] = useState(null);

  // ตัวอย่างสรุป Free-form
  const [sampleIdx, setSampleIdx] = useState(0);

  // สถานะเชื่อมต่อ LINE จริงจาก Backend
  const [lineStatus, setLineStatus] = useState({
    loading: false,
    live: false,
    connected: false,
    hasGroup: false,
    quota: DEMO_LINE_QUOTA,
  });
  const [saving, setSaving] = useState(false);
  const [testingPush, setTestingPush] = useState(false);

  // แท็บค่ายมือถือโอนสายซิม
  const [carrierKey, setCarrierKey] = useState('AIS');

  // สถานะทดลองฟังเสียงพูดภาษาไทย
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    const s = loadSettings();
    setSaved(s);
    setForm(s);
    const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    setOriginUrl(currentOrigin);
    setWebhookUrl(`${BACKEND_URL || currentOrigin}/api/line/webhook`);

    let cancelled = false;

    async function fetchRealLineStatus() {
      if (!BACKEND_URL || !supabase) return;
      const accessToken = await getAccessToken();
      if (!accessToken) return;

      setLineStatus((prev) => ({ ...prev, loading: true }));
      try {
        const res = await fetch(`${BACKEND_URL}/api/line/status`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) throw new Error('status fetch failed');
        const data = await res.json();
        if (cancelled) return;

        const isConnected = Boolean(data.connected ?? data.tokenSet);
        const hasGroup = Boolean(data.hasGroup ?? data.groupConnected ?? data.groupId);
        const rawQuota = data.quota && typeof data.quota === 'object' ? data.quota : data;
        const hasUsed = typeof rawQuota?.used === 'number';
        const hasLimit = rawQuota && 'limit' in rawQuota;

        const liveQuota = {
          plan:
            rawQuota?.plan ||
            (hasLimit && rawQuota.limit === null ? 'แพ็กเกจไม่จำกัดข้อความ' : 'ข้อมูลจริงจาก LINE OA'),
          used: hasUsed ? rawQuota.used : DEMO_LINE_QUOTA.used,
          limit: hasLimit ? rawQuota.limit : DEMO_LINE_QUOTA.limit,
          groupMembers:
            typeof (rawQuota?.groupMembers ?? data.groupMembers) === 'number'
              ? (rawQuota?.groupMembers ?? data.groupMembers)
              : DEMO_LINE_QUOTA.groupMembers,
        };

        setLineStatus({
          loading: false,
          live: true,
          connected: isConnected,
          hasGroup,
          quota: liveQuota,
        });

        const prefs = data.summary || data.summaryPrefs;
        if (prefs && ['both', 'th', 'en'].includes(prefs.lang)) {
          setForm((prev) => ({
            ...prev,
            summaryLang: prefs.lang,
            includePhone: prefs.includePhone !== false,
            ...(data.groupId ? { groupId: data.groupId } : {}),
          }));
          setSaved((prev) => ({
            ...prev,
            summaryLang: prefs.lang,
            includePhone: prefs.includePhone !== false,
            ...(data.groupId ? { groupId: data.groupId } : {}),
          }));
        } else if (data.groupId) {
          setForm((prev) => ({ ...prev, groupId: prev.groupId || data.groupId }));
          setSaved((prev) => ({ ...prev, groupId: prev.groupId || data.groupId }));
        }
      } catch {
        // โหมดเดโมหรือหลังบ้านยังไม่พร้อม: Fallback ใช้ค่าตัวอย่างเดิมโดยไม่แสดง Error
        if (!cancelled) {
          setLineStatus((prev) => ({ ...prev, loading: false, live: false }));
        }
      }
    }

    fetchRealLineStatus();

    return () => {
      cancelled = true;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const usedMin = Math.round(calls.reduce((s, c) => s + durationSec(c), 0) / 60);
  const leftMin = Math.max(0, MONTHLY_MINUTES - usedMin);
  const q = lineStatus.quota || DEMO_LINE_QUOTA;
  const quotaPct = q.limit ? Math.min(100, (q.used / q.limit) * 100) : 18;

  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(saved) || Boolean(secret) || Boolean(token),
    [form, saved, secret, token],
  );

  const localMockConnected = Boolean(token && form.groupId);
  const isLineConnected = lineStatus.live ? lineStatus.connected : localMockConnected;
  const hasLineGroup = lineStatus.live ? lineStatus.hasGroup : Boolean(form.groupId);

  const set = (k) => (e) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const setDay = (d, patch) =>
    setForm((f) => ({ ...f, schedule: { ...f.schedule, [d]: { ...f.schedule[d], ...patch } } }));

  const activeSample = SUMMARY_SAMPLES[sampleIdx] || SUMMARY_SAMPLES[0];
  const langKey = ['both', 'th', 'en'].includes(form.summaryLang) ? form.summaryLang : 'both';
  const preview = (langKey === 'both' ? [activeSample.th, activeSample.en] : [activeSample[langKey]]).map((t) =>
    form.includePhone ? t : t.replace(` · ${activeSample.phone}`, ''),
  );
  const previewLen = preview.join('\n\n').length;

  const sipDigits = (form.sipNumber || '').replace(/[^0-9+]/g, '') || '020261199';
  const carrier = CARRIERS[carrierKey] || CARRIERS.AIS;
  const forwardingCodes = [
    {
      id: 'no-answer',
      title: 'โอนสายเมื่อไม่มีผู้รับใน 15 วินาที (แนะนำเวลาทำการ)',
      desc: 'ให้มือถือหน้าร้านดังก่อน 15 วินาที หากติดลูกค้าหน้าร้านและไม่มีผู้รับสาย น้องหินอ่อนจะรับสายแทนอัตโนมัติ',
      code: carrier.noAnswerCode(sipDigits),
    },
    {
      id: 'busy',
      title: 'โอนสายเมื่อสายไม่ว่าง / กำลังคุยสายอื่น',
      desc: 'เมื่อเบอร์หลักกำลังติดสายลูกค้าท่านอื่น ระบบจะโอนสายซ้อนให้น้องหินอ่อนรับเรื่องทันทีโดยไม่ตัดสายทิ้ง',
      code: carrier.busyCode(sipDigits),
    },
    {
      id: 'all-calls',
      title: 'โอนทุกสายทันที (ช่วงนอกเวลาทำการ / วันหยุด)',
      desc: 'ส่งทุกสายเข้าน้องหินอ่อนทันทีตลอด 24 ชม. เหมาะสำหรับช่วงปิดร้าน วันอาทิตย์ หรือวันหยุดนักขัตฤกษ์',
      code: carrier.allCallsCode(sipDigits),
    },
    {
      id: 'cancel',
      title: 'รหัสยกเลิกการโอนสายทั้งหมด',
      desc: 'ล้างค่าการโอนสายทุกเงื่อนไขเพื่อกลับมาให้เครื่องมือถือรับสายตรงตามปกติ',
      code: carrier.cancelCode,
    },
  ];

  const stoneListInline = useMemo(() => {
    const items = (form.stones || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    return items.length ? items.join(', ') : 'แกรนิตดำ, หินอ่อนขาว, หินอ่อนคาราร่า';
  }, [form.stones]);

  const systemPromptText = useMemo(() => {
    const greetingLine = (form.greeting || DEFAULTS.greeting).trim();
    const engRule = form.englishCallers
      ? 'รองรับทั้งลูกค้าภาษาไทยและภาษาอังกฤษ (หากลูกค้าพูดภาษาอังกฤษ ให้โต้ตอบเป็นภาษาอังกฤษอย่างสุภาพ)'
      : 'สนทนาเป็นภาษาไทยอย่างสุภาพและเป็นธรรมชาติ';
    return [
      'คุณคือ "น้องหินอ่อน" ผู้ช่วยรับสายโทรศัพท์ AI ของบริษัท Heritage Overseas (ผู้จำหน่ายหินอ่อนและหินแกรนิต)',
      `ประโยคทักทายเมื่อรับสาย: "${greetingLine}"`,
      '',
      '【กฎเหล็กสำคัญที่สุด — ห้ามแจ้งราคาในสายเด็ดขาด】',
      '1. ห้ามบอกราคาหิน ราคาต่อตารางเมตร ค่าติดตั้ง ค่าขนส่ง หรือประเมินงบประมาณในสายทุกกรณี แม้ลูกค้าจะคะยั้นคะยอถามราคาคร่าวๆ',
      '2. เมื่อลูกค้าถามราคา ให้ตอบอย่างสุภาพว่า: "สำหรับราคาหินจะขึ้นอยู่กับล็อตแผ่นหิน ขนาดสั่งตัด และระยะทางจัดส่ง เดี๋ยวน้องหินอ่อนบันทึกข้อมูลให้ฝ่ายขายรีบติดต่อกลับพร้อมส่งใบเสนอราคาให้นะคะ"',
      '3. รายชื่อชนิดหินที่มีจำหน่าย (ใช้สำหรับฟังและสะกดชื่อหินให้แม่นยำ):',
      `   ${stoneListInline}`,
      '4. รูปแบบการรับเรื่อง (Free-form Summary): รับฟังทุกเรื่องที่ลูกค้าโทรมาโดยไม่บังคับถามตามฟอร์มตายตัว ไม่ว่าจะเป็นสั่งซื้อหินใหม่ สอบถามสต็อก นัดหมายรถขนส่ง เลื่อนคิวหน้างาน หรือติดตามเอกสารวางบิล/บัญชี แล้วสรุปใจความสำคัญพร้อมชื่อและเบอร์ติดต่อกลับส่งเข้ากลุ่ม LINE ทีมขาย',
      `5. ภาษาในการสนทนา: ${engRule}`,
    ].join('\n');
  }, [form.greeting, form.englishCallers, stoneListInline]);

  const mcpConfigText = useMemo(() => {
    const base = BACKEND_URL || originUrl || 'https://api.heritage-overseas.example.com';
    return JSON.stringify(
      {
        mcpServers: {
          'nong-hin-on-backend': {
            transport: 'streamable-http',
            url: `${base}/api/mcp`,
            headers: {
              'x-api-key': '<VOICEBOT_API_KEY>',
            },
            capabilities: [
              'customers.lookup',
              'calls.record',
              'calls.save_transcript',
              'calls.save_summary_and_push_line',
            ],
          },
        },
      },
      null,
      2,
    );
  }, [originUrl]);

  async function copyText(key, text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? '' : curr));
      }, 1600);
    } catch {
      setNotice({ ok: false, text: 'คัดลอกไม่สำเร็จ กรุณาคัดลอกข้อความด้วยตนเอง' });
    }
  }

  function previewGreetingVoice() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setNotice({ ok: false, text: 'เบราว์เซอร์นี้ไม่รองรับระบบสังเคราะห์เสียงพูด (Web Speech API)' });
      return;
    }
    const synth = window.speechSynthesis;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }

    synth.cancel();
    const textToSpeak = (form.greeting || DEFAULTS.greeting).trim();
    if (!textToSpeak) {
      setNotice({ ok: false, text: 'กรุณาพิมพ์ข้อความทักทายก่อนกดทดลองฟังเสียง' });
      return;
    }

    const utter = new SpeechSynthesisUtterance(textToSpeak);
    utter.lang = 'th-TH';
    const voices = synth.getVoices();
    const thVoices = voices.filter((v) => /^th(-|_|$)/i.test(v.lang) || /thai|ไทย/i.test(v.name));
    const femaleThVoice =
      thVoices.find((v) => /premwadee|kanya|achara|female|woman|หญิง/i.test(v.name)) || thVoices[0];
    if (femaleThVoice) utter.voice = femaleThVoice;

    if (form.voice === 'female-bright') {
      utter.rate = 1.06;
      utter.pitch = 1.15;
    } else {
      utter.rate = 0.96;
      utter.pitch = 1.04;
    }

    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(utter);
  }

  async function handleTestPush() {
    setTestingPush(true);
    try {
      const accessToken = await getAccessToken();
      if (BACKEND_URL && accessToken) {
        const res = await fetch(`${BACKEND_URL}/api/line/test-push`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            lang: langKey,
            includePhone: form.includePhone,
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(body.error || 'ส่งข้อความทดสอบเข้ากลุ่ม LINE ไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ');
        }
        setNotice({ ok: true, text: 'ส่งข้อความทดสอบเข้ากลุ่ม LINE สำเร็จแล้ว' });
      } else {
        setNotice({
          ok: true,
          text: 'ส่งข้อความทดสอบเข้ากลุ่ม LINE สำเร็จแล้ว (โหมดจำลองข้อมูลตัวอย่าง)',
        });
      }
    } catch (err) {
      setNotice({ ok: false, text: err.message || 'ส่งข้อความทดสอบไม่สำเร็จ' });
    } finally {
      setTestingPush(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(form));
    } catch {
      /* บันทึกในเบราว์เซอร์ไม่ได้ก็ยังซิงก์หลังบ้านและใช้งานหน้านี้ต่อได้ */
    }

    let syncedBackend = false;
    let backendError = '';

    if (BACKEND_URL) {
      const accessToken = await getAccessToken();
      if (accessToken || !supabase) {
        try {
          const res = await fetch(`${BACKEND_URL}/api/settings/summary`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            },
            body: JSON.stringify({
              lang: langKey,
              includePhone: form.includePhone,
            }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) {
            backendError = body.error || `ซิงก์หลังบ้านไม่สำเร็จ (HTTP ${res.status})`;
          } else {
            syncedBackend = true;
          }
        } catch {
          if (accessToken) {
            backendError = 'บันทึกในเครื่องแล้ว แต่ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์หลังบ้านได้ชั่วคราว';
          }
        }
      }
    }

    setSaved(form);
    setSecret('');
    setToken('');
    setSaving(false);

    if (backendError) {
      setNotice({ ok: false, text: backendError });
    } else if (syncedBackend) {
      setNotice({ ok: true, text: 'บันทึกการตั้งค่าและซิงก์ค่าภาษาสรุปไปยังฐานข้อมูลหลังบ้านแล้ว' });
    } else {
      setNotice({ ok: true, text: 'บันทึกการตั้งค่าแล้ว' });
    }
  }

  return (
    <main className="main">
      <header className="page-header">
        <div className="page-title">
          <span className="eyebrow">ตั้งค่าน้องหินอ่อน</span>
          <h1>ตั้งค่า</h1>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-gold" onClick={save} disabled={saving}>
            {saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
          </button>
        </div>
      </header>

      {notice && (
        <div className={'alert ' + (notice.ok ? 'alert-ok' : '')} role="status">
          {notice.text}
          <button type="button" className="alert-close" aria-label="ปิดข้อความ" onClick={() => setNotice(null)}>
            ×
          </button>
        </div>
      )}

      <div className="settings-grid">
        {/* LINE */}
        <section className="card settings-card" aria-labelledby="line-title">
          <div className="settings-head">
            <span className="settings-icon line">
              <ChatIcon width={22} height={22} />
            </span>
            <div>
              <h2 id="line-title">เชื่อมต่อ LINE Official Account</h2>
              <p>ใช้ส่งสรุปการโทรเข้ากลุ่ม LINE ของทีมขายอัตโนมัติทันทีที่วางสาย</p>
            </div>
          </div>

          <div className="status-row">
            <span>สถานะเชื่อมต่อ LINE OA</span>
            <span className={'stage-badge ' + (isLineConnected ? 'ok' : 'busy')}>
              <span className="dot" />
              {lineStatus.loading
                ? 'กำลังตรวจสอบ...'
                : isLineConnected
                  ? 'เชื่อมต่อ LINE แล้ว'
                  : 'ยังไม่ได้เชื่อมต่อ'}
            </span>
          </div>

          <div className="status-row">
            <span>สถานะกลุ่ม LINE ทีมขาย</span>
            <span className={'stage-badge ' + (hasLineGroup ? 'ok' : 'busy')}>
              <span className="dot" />
              {lineStatus.loading
                ? 'กำลังตรวจสอบ...'
                : hasLineGroup
                  ? 'บอทเข้ากลุ่มแล้ว'
                  : 'รอบอทเข้ากลุ่ม LINE'}
            </span>
          </div>

          <div className="input-group">
            Webhook URL
            <div className="copy-field">
              <code>{webhookUrl}</code>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => copyText('webhook', webhookUrl)}
              >
                {copiedKey === 'webhook' ? (
                  <>
                    <CheckIcon />
                    คัดลอกแล้ว
                  </>
                ) : (
                  <>
                    <CopyIcon />
                    คัดลอก
                  </>
                )}
              </button>
            </div>
            <span className="hint">
              นำไปวางที่ LINE Developers › Messaging API › Webhook settings แล้วเปิด Use webhook
            </span>
          </div>

          <label className="input-group">
            Channel secret
            <input
              type="password"
              autoComplete="off"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="••••••••••••"
            />
          </label>
          <label className="input-group">
            Channel access token
            <input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="••••••••••••"
            />
          </label>
          <label className="input-group">
            Group ID (กลุ่ม LINE ที่จะรับสรุป)
            <input value={form.groupId} onChange={set('groupId')} placeholder="Cxxxxxxxxxxxxxxxx" />
            <span className="hint">
              เชิญบอทเข้ากลุ่ม LINE ของทีมขาย ระบบจะจำ Group ID จาก Webhook อัตโนมัติโดยไม่ต้องหาเอง
            </span>
          </label>

          <div className="quota-box">
            <div className="quota-row">
              <span>
                โควตาข้อความ LINE เดือนนี้ ({q.plan}
                {lineStatus.live ? '' : ' · ข้อมูลตัวอย่าง'})
              </span>
              <strong>
                {q.used.toLocaleString()} / {q.limit === null ? 'ไม่จำกัด' : q.limit.toLocaleString()}
              </strong>
            </div>
            <div className="bar">
              <span style={{ width: `${quotaPct}%` }} />
            </div>
            <span className="hint">
              ส่งสรุปเข้ากลุ่ม 1 ครั้ง LINE นับตามจำนวนสมาชิกในกลุ่ม
              {q.groupMembers ? ` (กลุ่มนี้ ${q.groupMembers} คน = ${q.groupMembers} ข้อความ)` : ''} ·
              ค่าข้อความเป็นค่าใช้จ่ายของบัญชี LINE ลูกค้า
            </span>
          </div>

          <span className="hint">
            ค่าลับ (Channel secret / access token) ตั้งค่าที่ Environment ของฝั่ง Backend เพื่อความปลอดภัย
          </span>
          <button
            type="button"
            className="btn btn-outline"
            disabled={testingPush || (lineStatus.live && (!isLineConnected || !hasLineGroup))}
            onClick={handleTestPush}
          >
            <SendIcon />
            {testingPush ? 'กำลังส่งข้อความทดสอบ...' : 'ส่งข้อความทดสอบเข้ากลุ่ม LINE'}
          </button>
        </section>

        {/* Summary */}
        <section className="card settings-card" aria-labelledby="summary-title">
          <div className="settings-head">
            <span className="settings-icon">
              <GlobeIcon width={22} height={22} />
            </span>
            <div>
              <h2 id="summary-title">สรุปการโทร (Free-form Summary)</h2>
              <p>
                น้องหินอ่อนสรุปเนื้อหาตามที่ลูกค้าพูดจริงแบบอิสระ ไม่ล็อกฟอร์มตายตัว รองรับทุกเรื่องทั้งสั่งซื้อหิน
                ขนส่ง หรือการวางบิล
              </p>
            </div>
          </div>

          <label className="input-group">
            ภาษาของสรุปที่ส่งเข้ากลุ่ม LINE
            <select
              aria-label="ภาษาของสรุป"
              value={langKey}
              onChange={set('summaryLang')}
              style={{
                fontWeight: 500,
                cursor: 'pointer',
                paddingRight: 36,
              }}
            >
              <option value="both">
                ไทย + อังกฤษ (ส่งคู่กัน 2 ภาษา — แนะนำสำหรับทีมไทยและผู้บริหารต่างชาติ)
              </option>
              <option value="th">เฉพาะภาษาไทย (Thai Only)</option>
              <option value="en">เฉพาะภาษาอังกฤษ (English Only)</option>
            </select>
          </label>

          <div className="switch-row">
            <span>ใส่เบอร์โทรลูกค้าในสรุป</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={form.includePhone}
                onChange={set('includePhone')}
                aria-label="ใส่เบอร์โทรลูกค้าในสรุป"
              />
              <span />
            </label>
          </div>

          <div className="input-group">
            <span>สลับดูตัวอย่างข้อความสรุป (ยืดหยุ่นตามเรื่องที่ลูกค้าโทรจริง)</span>
            <div className="pills" role="group" aria-label="เลือกตัวอย่างข้อความสรุป">
              {SUMMARY_SAMPLES.map((sample, idx) => (
                <button
                  key={sample.id}
                  type="button"
                  className={'pill' + (sampleIdx === idx ? ' active' : '')}
                  aria-pressed={sampleIdx === idx}
                  onClick={() => setSampleIdx(idx)}
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          <div className="block-head">
            <span className="section-label">ตัวอย่างข้อความใน LINE</span>
            <span className="hint">
              {previewLen.toLocaleString()} / {LINE_TEXT_LIMIT.toLocaleString()} ตัวอักษร
            </span>
          </div>
          <div className="line-preview">
            {preview.map((t, i) => (
              <div key={i} className="line-bubble" style={{ maxWidth: '100%' }}>
                {t}
              </div>
            ))}
          </div>
          <span className="hint">
            สรุปแบบ Free-form ไม่บังคับกรอกช่องตายตัว · ข้อความ LINE ยาวได้ไม่เกิน 5,000 ตัวอักษร
            (หากยาวเกินระบบจะย่อให้อัตโนมัติก่อนส่ง)
          </span>
        </section>

        {/* SIM Call Forwarding Setup */}
        <section className="card settings-card" aria-labelledby="sip-title">
          <div className="settings-head">
            <span className="settings-icon">
              <PhoneIcon width={22} height={22} />
            </span>
            <div>
              <h2 id="sip-title">วิธีโอนสายจากเบอร์มือถือเดิมเข้าบอท (SIM Call Forwarding Setup)</h2>
              <p>
                ตั้งค่าโอนสายจากซิมเบอร์หลักของลูกค้า (<strong>{CUSTOMER_MAIN_SIM}</strong>) เข้าสู่คู่สาย SIP
                ของน้องหินอ่อน ลูกค้าโทรเข้าเบอร์เดิมได้ทันทีโดยไม่ต้องจำเบอร์ใหม่
              </p>
            </div>
          </div>

          <div className="status-row">
            <span>ซิมเบอร์หลักของร้าน</span>
            <strong className="num">{CUSTOMER_MAIN_SIM}</strong>
          </div>

          <label className="input-group">
            เบอร์คู่สาย SIP ปลายทางของระบบบอท
            <input
              type="tel"
              value={form.sipNumber}
              onChange={set('sipNumber')}
              placeholder="02-026-1199"
            />
            <span className="hint">
              รหัสกดด่วนด้านล่างจะผูกกับเบอร์ SIP ปลายทาง ({sipDigits}) โดยอัตโนมัติ
            </span>
          </label>

          <div className="input-group">
            เลือกค่ายมือถือของซิม {CUSTOMER_MAIN_SIM}
            <div className="segmented" role="group" aria-label="เลือกค่ายมือถือ">
              {Object.keys(CARRIERS).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={carrierKey === key}
                  onClick={() => setCarrierKey(key)}
                >
                  {key}
                </button>
              ))}
            </div>
            <span className="hint">
              <strong>{carrier.badge}:</strong> {carrier.note}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {forwardingCodes.map((item) => {
              const copyId = `sip-${carrierKey}-${item.id}`;
              return (
                <div key={item.id} className="quota-box" style={{ gap: 6 }}>
                  <div className="block-head">
                    <strong style={{ fontSize: 14 }}>{item.title}</strong>
                  </div>
                  <span className="hint">{item.desc}</span>
                  <div className="copy-field" style={{ background: 'var(--surface)' }}>
                    <code className="num" style={{ fontWeight: 600, fontSize: 14, color: 'var(--ink)' }}>
                      {item.code}
                    </code>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => copyText(copyId, item.code)}
                    >
                      {copiedKey === copyId ? (
                        <>
                          <CheckIcon />
                          คัดลอกแล้ว
                        </>
                      ) : (
                        <>
                          <CopyIcon />
                          คัดลอกรหัส
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Schedule (ห้ามลบเด็ดขาด!) */}
        <section className="card settings-card" aria-labelledby="schedule-title">
          <div className="settings-head">
            <span className="settings-icon">
              <ClockIcon width={22} height={22} />
            </span>
            <div>
              <h2 id="schedule-title">เวลาทำการ</h2>
              <p>ตั้งเวลาของแต่ละวันในสัปดาห์ นอกเวลานี้น้องหินอ่อนจะแจ้งลูกค้าว่าฝ่ายขายจะติดต่อกลับในวันทำการ</p>
            </div>
          </div>
          <div className="quick-row">
            <button
              type="button"
              className="pill"
              onClick={() => setForm((f) => ({ ...f, schedule: weekdays('09:00', '17:00') }))}
            >
              จ.–ศ. 9:00–17:00
            </button>
            <button type="button" className="pill" onClick={() => setForm((f) => ({ ...f, schedule: allDay() }))}>
              24 ชั่วโมงทุกวัน
            </button>
          </div>
          <div className="week">
            {DAYS.map(([d, label]) => {
              const day = form.schedule[d];
              return (
                <div key={d} className={'week-row' + (day.on ? '' : ' off')}>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={day.on}
                      onChange={(e) => setDay(d, { on: e.target.checked })}
                      aria-label={`เปิดทำการวัน${label}`}
                    />
                    <span />
                  </label>
                  <span className="week-day">{label}</span>
                  {day.on ? (
                    <span className="week-times">
                      <input
                        type="time"
                        value={day.open}
                        onChange={(e) => setDay(d, { open: e.target.value })}
                        aria-label={`เวลาเปิดวัน${label}`}
                      />
                      <span aria-hidden="true">–</span>
                      <input
                        type="time"
                        value={day.close}
                        onChange={(e) => setDay(d, { close: e.target.value })}
                        aria-label={`เวลาปิดวัน${label}`}
                      />
                    </span>
                  ) : (
                    <span className="muted small">ปิด</span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="switch-row">
            <span>รับสายนอกเวลาทำการด้วย (จดเรื่องไว้ให้)</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={form.answerAfterHours}
                onChange={set('answerAfterHours')}
                aria-label="รับสายนอกเวลาทำการ"
              />
              <span />
            </label>
          </div>
        </section>

        {/* Package & alerts (ห้ามลบเด็ดขาด!) */}
        <section className="card settings-card" aria-labelledby="plan-title">
          <div className="settings-head">
            <span className="settings-icon">
              <BellIcon width={22} height={22} />
            </span>
            <div>
              <h2 id="plan-title">แพ็กเกจและการแจ้งเตือน</h2>
              <p>นาทีโทรที่เหลือในเดือนนี้</p>
            </div>
          </div>
          <div className="quota-box">
            <div className="quota-row">
              <span>นาทีคงเหลือ</span>
              <strong>{leftMin} นาที</strong>
            </div>
            <div className="bar">
              <span style={{ width: `${Math.min(100, (usedMin / MONTHLY_MINUTES) * 100)}%` }} />
            </div>
            <span className="hint">
              ใช้ไป {usedMin} จาก {MONTHLY_MINUTES} นาที
            </span>
          </div>
          <div className="switch-row">
            <span>แจ้งเตือนเมื่อนาทีเหลือน้อย</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={form.lowMinutesAlert}
                onChange={set('lowMinutesAlert')}
                aria-label="แจ้งเตือนเมื่อนาทีเหลือน้อย"
              />
              <span />
            </label>
          </div>
          <label className="input-group">
            แจ้งเตือนเมื่อเหลือต่ำกว่า (นาที)
            <input
              type="number"
              min="0"
              step="5"
              value={form.lowMinutes}
              onChange={set('lowMinutes')}
              disabled={!form.lowMinutesAlert}
            />
            <span className="hint">ระบบจะแจ้งในกลุ่ม LINE และแสดงบน Dashboard</span>
          </label>
        </section>

        {/* Bot Voice & Greeting */}
        <section className="card settings-card" aria-labelledby="bot-title">
          <div className="settings-head">
            <span className="settings-icon">
              <MicIcon width={22} height={22} />
            </span>
            <div>
              <h2 id="bot-title">เสียงและคำทักทาย</h2>
              <p>สิ่งที่ลูกค้าได้ยินเมื่อน้องหินอ่อนรับสาย พร้อมทดลองฟังเสียงผู้หญิงไทยได้ทันที</p>
            </div>
          </div>
          <label className="input-group">
            คำทักทายเมื่อรับสาย
            <textarea rows={2} value={form.greeting} onChange={set('greeting')} />
          </label>
          <label className="input-group">
            เสียงผู้หญิงไทย
            <select value={form.voice} onChange={set('voice')}>
              <option value="female-warm">ผู้หญิงไทย · นุ่มนวล สุภาพ (แนะนำ)</option>
              <option value="female-bright">ผู้หญิงไทย · สดใส กระฉับกระเฉง</option>
            </select>
          </label>
          <div>
            <button type="button" className="btn btn-outline" onClick={previewGreetingVoice}>
              {speaking ? '⏹ หยุดฟังเสียงทักทาย' : '🔊 ทดลองฟังเสียงทักทาย'}
            </button>
            <div className="hint" style={{ marginTop: 6 }}>
              อ่านออกเสียงประโยคทักทายด้านบนด้วยเสียงสังเคราะห์ภาษาไทย (th-TH) ของเบราว์เซอร์
            </div>
          </div>
          <div className="switch-row">
            <span>คุยกับลูกค้าที่พูดภาษาอังกฤษได้</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={form.englishCallers}
                onChange={set('englishCallers')}
                aria-label="คุยภาษาอังกฤษได้"
              />
              <span />
            </label>
          </div>
        </section>

        {/* Stones */}
        <section className="card settings-card" aria-labelledby="stone-title">
          <div className="settings-head">
            <span className="settings-icon">
              <GemIcon width={22} height={22} />
            </span>
            <div>
              <h2 id="stone-title">รายชื่อหิน</h2>
              <p>ช่วยให้น้องหินอ่อนฟังและสะกดชื่อหินได้แม่นขึ้น และซิงก์เข้าแม่แบบคำสั่ง Voicebot อัตโนมัติ</p>
            </div>
          </div>
          <label className="input-group">
            ชนิดหินที่ขาย (บรรทัดละ 1 ชนิด)
            <textarea rows={6} value={form.stones} onChange={set('stones')} />
          </label>
          <span className="hint">
            น้องหินอ่อนจะไม่บอกราคาในสาย และจะแจ้งลูกค้าว่าฝ่ายขายจะติดต่อกลับพร้อมใบเสนอราคา
          </span>
        </section>

        {/* Voicebot System Prompt & MCP Config */}
        <section
          className="card settings-card"
          aria-labelledby="prompt-mcp-title"
          style={{ gridColumn: '1 / -1' }}
        >
          <div className="settings-head">
            <span className="settings-icon">
              <SettingsIcon width={22} height={22} />
            </span>
            <div>
              <h2 id="prompt-mcp-title">แม่แบบคำสั่งควบคุม Voicebot (System Prompt &amp; MCP Config)</h2>
              <p>
                คัดลอกคำสั่งควบคุมบอทที่มีกฎเหล็กห้ามแจ้งราคาในสาย รายชื่อหินที่ตั้งไว้ และการตั้งค่าเชื่อม MCP Server (
                <code>/api/mcp</code>) ไปวางในระบบ Voicebot ได้ในคลิกเดียว
              </p>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: 16,
              alignItems: 'start',
            }}
          >
            <div className="quota-box" style={{ gap: 10 }}>
              <div className="block-head">
                <span className="section-label">SYSTEM PROMPT (กฎห้ามแจ้งราคา + รายชื่อหินสด)</span>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => copyText('sys-prompt', systemPromptText)}
                >
                  {copiedKey === 'sys-prompt' ? (
                    <>
                      <CheckIcon />
                      คัดลอกแล้ว
                    </>
                  ) : (
                    <>
                      <CopyIcon />
                      คัดลอก System Prompt
                    </>
                  )}
                </button>
              </div>
              <pre
                style={{
                  margin: 0,
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: 'var(--surface)',
                  border: '1px solid var(--line)',
                  fontSize: 13,
                  lineHeight: 1.65,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  fontFamily: 'var(--font)',
                  color: 'var(--ink-2)',
                  maxHeight: 300,
                  overflowY: 'auto',
                }}
              >
                {systemPromptText}
              </pre>
              <span className="hint">
                อัปเดตตามช่อง &ldquo;คำทักทาย&rdquo; และ &ldquo;รายชื่อหิน&rdquo; อัตโนมัติ พร้อมล็อกกฎห้ามประเมินราคาในสาย
              </span>
            </div>

            <div className="quota-box" style={{ gap: 10 }}>
              <div className="block-head">
                <span className="section-label">ตัวอย่าง JSON เชื่อมต่อ MCP SERVER (/api/mcp)</span>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => copyText('mcp-json', mcpConfigText)}
                >
                  {copiedKey === 'mcp-json' ? (
                    <>
                      <CheckIcon />
                      คัดลอกแล้ว
                    </>
                  ) : (
                    <>
                      <CopyIcon />
                      คัดลอก MCP JSON
                    </>
                  )}
                </button>
              </div>
              <pre
                style={{
                  margin: 0,
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: 'var(--night)',
                  color: 'var(--night-text)',
                  border: '1px solid var(--night-3)',
                  fontSize: 12.5,
                  lineHeight: 1.6,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  overflowX: 'auto',
                  maxHeight: 300,
                  overflowY: 'auto',
                }}
              >
                <code>{mcpConfigText}</code>
              </pre>
              <span className="hint">
                แทนที่ <code>&lt;VOICEBOT_API_KEY&gt;</code> ด้วยคีย์จริงจาก Environment ของ Backend เพื่อค้นหาชื่อลูกค้าเก่าและส่งสรุปเข้า LINE
              </span>
            </div>
          </div>
        </section>
      </div>

      {dirty && (
        <div className="save-bar" role="region" aria-label="บันทึกการตั้งค่า">
          <span>มีการเปลี่ยนแปลงที่ยังไม่ได้บันทึก</span>
          <div className="actions">
            <button
              type="button"
              className="btn btn-ghost-light"
              onClick={() => {
                setForm(saved);
                setSecret('');
                setToken('');
              }}
            >
              ยกเลิก
            </button>
            <button type="button" className="btn btn-gold" onClick={save} disabled={saving}>
              {saving ? 'กำลังบันทึก...' : 'บันทึก'}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
