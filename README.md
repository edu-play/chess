# ChessMaster Study — ฝึกและวิเคราะห์หมากรุกสากล (PWA)

เว็บและแอปมือถือ (Progressive Web App) สำหรับฝึกและวิเคราะห์หมากรุกสากลที่รวมจุดเด่นของ **chess.com** และ **ChessReps** ไว้ในที่เดียว ใช้งานได้ทั้งออนไลน์และออฟไลน์

## ฟีเจอร์หลัก
- **Opening Repertoire & SM-2 Spaced Repetition (แนว ChessReps)**: เปิดหมาก 8 ระบบ (ขาว 4 / ดำ 4) รวม 24 ไลน์ พร้อมโหมด Learn/Test, คำอธิบายไทย/อังกฤษ และเพิ่มไลน์ PGN ของตัวเองได้
- **Game Review (แนว chess.com)**: วิเคราะห์เกมเต็มรูปแบบด้วย Web Worker Chess Engine, วงแหวน Accuracy %, แยกประเภทตาเดิน 10 ระดับ (`!!`, `!`, `★`, `✓`, `○`, `📖`, `?!`, `?`, `??`, `×`), กราฟ `EvalGraph` และโหมดลองแก้ Mistake/Blunder
- **Analysis Board**: Multi-PV Top 3 เส้นทางแบบเรียลไทม์, วาดลูกศร/วงกลม, นำเข้า/คัดลอก FEN & PGN
- **Tactical Puzzles**: โจทย์กลยุทธ์ 28 ข้อ 9 หมวด พร้อมระบบ Elo rating, Streak และ Hint 2 ขั้น
- **Play vs Coach Bot**: บอท 5 ระดับ (~800–2100) พร้อมโหมดโค้ชเตือน Blunder สด
- **Mobile PWA Ready**: ไอคอน PNG + Maskable สำหรับ iOS/Android, App Shortcuts, Service Worker ออฟไลน์, Haptic Feedback และ Responsive เต็มจอ

## การรันในเครื่อง
```bash
npm install
npm run dev
```

## การ Build Production
```bash
npm run build
npm run preview
```

## Hosting
Deploy อัตโนมัติผ่าน GitHub Actions ไปยัง **GitHub Pages** เมื่อ push ขึ้น branch `main`

## เครดิตเอนจินและไลเซนส์
- ใช้ **Stockfish 19 Lite Single-Threaded WASM** (`~1.87 MB`, NNUE) คอมไพล์จาก [official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish) ผ่าน [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2) ภายใต้สัญญาอนุญาต **GPL-3.0** (ดูไฟล์เต็มได้ที่ `public/engine/STOCKFISH_LICENSE.txt`)
- มีตัวเลือกสลับกลับไปใช้เอนจิน JS ในตัว (**Fast JS**) ได้ตลอดในหน้า Settings พร้อม fallback อัตโนมัติ
