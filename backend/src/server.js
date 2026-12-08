// รันบนเครื่อง / เซิร์ฟเวอร์ทั่วไป: npm run dev
import app from './app.js';
import { loadConfig } from './lib/config.js';

const { port } = loadConfig();
app.listen(port, () => {
  console.log(`น้องหินอ่อน backend พร้อมที่ http://localhost:${port}`);
});
