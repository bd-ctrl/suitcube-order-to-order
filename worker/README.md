# Suitcube Order-to-Order proxy

Worker ตัวกลางเก็บรหัส Salesforce และ Gemini ไว้ฝั่งเซิร์ฟเวอร์ หน้าเว็บเรียกได้แค่ 2 งาน คือ `POST /customer` และ `POST /transcribe`

## ขั้นตอนเปลี่ยนรหัส (ทำตามลำดับ เว็บจะไม่สะดุด)

1. **Gemini:** สร้าง API key ใหม่ใน Google AI Studio หรือ Google Cloud
2. **Salesforce:** เปิด Connected App ของ Sandbox แล้วออก Consumer Secret ใหม่
3. ใส่รหัสใหม่ลง Worker แล้ว deploy

   ```bash
   cd worker
   npx wrangler secret put SF_CLIENT_ID
   npx wrangler secret put SF_CLIENT_SECRET
   npx wrangler secret put GEMINI_KEY
   npx wrangler deploy
   ```

4. ตรวจว่า URL ที่ได้จาก deploy ตรงกับ `PROXY_URL` ใน `index.html` ถ้าไม่ตรงให้แก้ใน `index.html`
5. ขึ้นหน้าเว็บเวอร์ชันใหม่ แล้วลองค้นเบอร์ลูกค้าและอัดเสียงวัดตัว
6. **ยกเลิกรหัสเก่าทั้งสองตัว** ขั้นตอนนี้สำคัญที่สุด เพราะรหัสเก่ายังอยู่ในประวัติ git สาธารณะ
7. ตรวจ log ของ Salesforce (Connected App usage / Login History) และยอดใช้งาน Gemini ย้อนหลังว่ามีการใช้ผิดปกติหรือไม่

## ทดสอบในเครื่อง

สร้างไฟล์ `worker/.dev.vars` ใส่รหัสสำหรับทดสอบ ไฟล์นี้ถูก ignore ไว้แล้ว ห้าม commit

## ข้อจำกัดที่ยังเหลือ

Worker ตรวจ `Origin` และจำกัดความถี่แบบพื้นฐาน แต่ `Origin` ปลอมได้ด้วยเครื่องมืออื่น คนที่รู้ URL จึงยังค้นชื่อลูกค้าและประวัติสั่งซื้อจากเบอร์โทรได้ จุดนี้ต้องปิดด้วยการยืนยันตัวตนพนักงาน เช่น เข้าสู่ระบบด้วย Lark
