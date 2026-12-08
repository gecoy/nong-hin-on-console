/** @type {import('next').NextConfig} */
const nextConfig =
  // STATIC_EXPORT=1 ใช้ทำไฟล์เดโมแบบ static เท่านั้น บน Vercel ไม่ต้องตั้งค่านี้
  process.env.STATIC_EXPORT === '1' ? { output: 'export', trailingSlash: true } : {};

export default nextConfig;
