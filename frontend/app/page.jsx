'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth.jsx';
import { Brand, BrandMark, Veins } from '@/components/Brand.jsx';
import { ArrowRightIcon, CheckIcon, ChatIcon, GlobeIcon, ListIcon, PhoneIcon, UsersIcon } from '@/components/Icons.jsx';

const FEATURES = [
  { icon: <PhoneIcon width={22} height={22} />, title: 'รับสายด้วยเบอร์เดิม', text: 'โอนสายจากเบอร์มือถือของบริษัทมาให้น้องหินอ่อนรับ ลูกค้าโทรเบอร์เดิมได้เหมือนทุกวัน ทั้งในและนอกเวลาทำการ' },
  { icon: <UsersIcon width={22} height={22} />, title: 'จำลูกค้าเก่าได้', text: 'เทียบเบอร์ที่โทรเข้ากับรายชื่อลูกค้า แล้วทักทายด้วยชื่อตั้งแต่ประโยคแรก' },
  { icon: <ListIcon width={22} height={22} />, title: 'เก็บข้อมูลงานครบ', text: 'ถามชื่อ บริษัท ชนิดหิน ขนาด จำนวน และสถานที่ส่ง แล้วทวนข้อมูลกับลูกค้าก่อนวางสาย' },
  { icon: <GlobeIcon width={22} height={22} />, title: 'สรุปได้ทั้งไทยและอังกฤษ', text: 'ลูกค้าพูดไทย ทีมอ่านสรุปเป็นภาษาอังกฤษได้ ส่งเข้ากลุ่ม LINE ทันทีหลังวางสาย' },
];

const STEPS = [
  ['ลูกค้าโทรเข้า', 'โทรเบอร์เดิมของบริษัท ระบบโอนสายมาให้น้องหินอ่อน'],
  ['น้องหินอ่อนรับสาย', 'คุยด้วยเสียงผู้หญิงที่เป็นธรรมชาติ และไม่บอกราคาในสาย'],
  ['เก็บข้อมูลงาน', 'ชนิดหิน ขนาด จำนวน และสถานที่ส่ง พร้อมทวนข้อมูล'],
  ['ทีมขายรับต่อ', 'อ่านสรุปใน LINE แล้วดูย้อนหลังได้บนเว็บ'],
];

export default function Landing() {
  const howRef = useRef(null);
  const { user } = useAuth();
  const ctaHref = user ? '/dashboard' : '/login';
  const ctaLabel = user ? 'ไปที่ Dashboard' : 'เข้าสู่ระบบ';

  return (
    <div className="landing">
      <section className="lp-dark lp-hero">
        <Veins opacity={0.1} />
        <header className="lp-nav">
          <Brand tone="dark" sub="Heritage Overseas" />
          <Link href={ctaHref} className="btn btn-ghost-light">{ctaLabel}</Link>
        </header>

        <div className="lp-hero-inner">
          <div className="lp-hero-text">
            <span className="lp-badge">AI รับสายภาษาไทย สำหรับธุรกิจหินแกรนิตและหินอ่อน</span>
            <h1>ไม่พลาดทุกสายลูกค้า<br />ด้วย<em>น้องหินอ่อน</em></h1>
            <p className="lp-lead">ผู้ช่วยรับสายที่รู้จักหินแกรนิตและหินอ่อน จำลูกค้าเก่าได้ จดรายละเอียดงานจากลูกค้าใหม่ แล้วส่งสรุปให้ทีมขายทางกลุ่ม LINE ทุกสาย</p>
            <div className="lp-cta">
              <Link href={ctaHref} className="btn btn-gold btn-lg">{ctaLabel}<ArrowRightIcon /></Link>
              <button type="button" className="btn btn-ghost-light btn-lg" onClick={() => howRef.current?.scrollIntoView({ behavior: 'smooth' })}>ดูวิธีทำงาน</button>
            </div>
          </div>

          <div className="lp-mock" aria-label="ตัวอย่างการทำงานของน้องหินอ่อน">
            <div className="lp-call">
              <div className="lp-call-head">
                <span className="avatar" style={{ background: '#F4F1EB' }}><BrandMark size={30} /></span>
                <span className="who"><span className="strong">น้องหินอ่อน</span><span className="muted small">กำลังคุยกับลูกค้า</span></span>
                <span className="wave" aria-hidden="true"><i /><i /><i /><i /></span>
                <span className="lp-call-time">01:42</span>
              </div>
              <div className="lp-bubbles">
                <span className="lp-bubble bot">สวัสดีค่ะ Heritage Overseas หินอ่อนยินดีให้บริการค่ะ</span>
                <span className="lp-bubble customer">สนใจแกรนิตดำ 60 คูณ 60 ค่ะ</span>
                <span className="lp-bubble bot">ได้ค่ะ ต้องการประมาณกี่ตารางเมตร และส่งที่ไหนคะ</span>
              </div>
            </div>
            <div className="lp-line">
              <div className="lp-line-head">
                <span className="ok"><CheckIcon width={16} height={16} />Summary sent to LINE</span>
                <span className="tag tag-new">New customer</span>
              </div>
              <div className="lp-line-grid">
                <span><em>Stone</em>Black granite</span>
                <span><em>Size</em>60 × 60 cm</span>
                <span><em>Quantity</em>180 sq.m.</span>
                <span><em>Deliver to</em>Bang Na</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section" aria-labelledby="features-title">
        <div className="lp-section-head">
          <span className="eyebrow">ความสามารถ</span>
          <h2 id="features-title" className="lp-h2">ทำอะไรได้บ้าง</h2>
          <p>ออกแบบมาสำหรับธุรกิจที่พนักงานไม่ได้อยู่ประจำโทรศัพท์ตลอดเวลา</p>
        </div>
        <div className="lp-features">
          {FEATURES.map((f) => (
            <div key={f.title} className="card lp-feature">
              <span className="lp-feature-icon">{f.icon}</span>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="lp-how" ref={howRef} aria-labelledby="how-title">
        <div className="lp-section">
          <div className="lp-section-head">
            <span className="eyebrow">ขั้นตอน</span>
            <h2 id="how-title" className="lp-h2">ทำงานอย่างไร</h2>
          </div>
          <ol className="lp-steps">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="lp-step">
                <span className="lp-step-num">0{i + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <div className="lp-band-wrap">
        <section className="lp-band">
          <Veins opacity={0.1} />
          <div>
            <h2>สำหรับทีมขาย Heritage Overseas</h2>
            <p>ดูสายโทรเข้า รายละเอียดงาน และจัดการรายชื่อลูกค้าได้ในที่เดียว</p>
          </div>
          <Link href={ctaHref} className="btn btn-gold btn-lg">{ctaLabel}<ArrowRightIcon /></Link>
        </section>
      </div>

      <footer className="lp-footer">
        <span>Heritage Overseas Co., Ltd. · ผู้จำหน่ายหินแกรนิตและหินอ่อน · โรงงานสามพราน นครปฐม</span>
        <span className="strong" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><ChatIcon width={14} height={14} />น้องหินอ่อน</span>
      </footer>
    </div>
  );
}
