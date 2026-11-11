# Suitcube Order-to-Order proxy

Worker ตัวกลางเก็บรหัส Salesforce ไว้ฝั่งเซิร์ฟเวอร์ หน้าเว็บเรียกได้งานเดียว คือ `POST /customer` (ค้นลูกค้าจากเบอร์โทร)

ระบบอัดเสียงด้วย Gemini ถูกถอดออกแล้ว พนักงานใช้การพูดแทนพิมพ์ (Dictation) ของแป้นพิมพ์แทน แต่**ยังต้องลบรหัส Gemini เก่า** เพราะรหัสนั้นอยู่ในประวัติ git สาธารณะ

## ขั้นตอนเปลี่ยนรหัส (ทำตามลำดับ เว็บจะไม่สะดุด)

1. **Salesforce:** เปิด Connected App ของ Sandbox แล้วออก Consumer Secret ใหม่
2. ใส่รหัสใหม่ลง Worker แล้ว deploy

   ```bash
   cd worker
   npx wrangler secret put SF_CLIENT_ID
   npx wrangler secret put SF_CLIENT_SECRET
   npx wrangler deploy
   ```

3. ตรวจว่า URL ที่ได้จาก deploy ตรงกับ `PROXY_URL` ใน `index.html` ถ้าไม่ตรงให้แก้ใน `index.html`
4. ขึ้นหน้าเว็บเวอร์ชันใหม่ แล้วลองค้นเบอร์ลูกค้า
5. **ยกเลิกรหัสเก่า:** ลบ Consumer Secret เก่าของ Salesforce และ**ลบ Gemini API key เก่า**ใน Google AI Studio (ไม่ต้องสร้างตัวใหม่) ขั้นตอนนี้สำคัญที่สุด เพราะรหัสเก่ายังอยู่ในประวัติ git สาธารณะ
6. ตรวจ log ของ Salesforce (Connected App usage / Login History) และยอดใช้งาน Gemini ย้อนหลังว่ามีการใช้ผิดปกติหรือไม่

## ทดสอบในเครื่อง

สร้างไฟล์ `worker/.dev.vars` ใส่รหัสสำหรับทดสอบ ไฟล์นี้ถูก ignore ไว้แล้ว ห้าม commit

## ข้อจำกัดที่ยังเหลือ

Worker ตรวจ `Origin` และจำกัดความถี่แบบพื้นฐาน แต่ `Origin` ปลอมได้ด้วยเครื่องมืออื่น คนที่รู้ URL จึงยังค้นชื่อลูกค้าและประวัติสั่งซื้อจากเบอร์โทรได้ จุดนี้ต้องปิดด้วยการยืนยันตัวตนพนักงาน เช่น เข้าสู่ระบบด้วย Lark
