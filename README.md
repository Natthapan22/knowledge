# 💎 Diamante Knowledge Hub

คลังความรู้ติดตัวของ Boss Diamante — เว็บ static (HTML + CSS + ES Modules + Three.js จาก CDN) **ไม่มี build step**
Live: https://natthapan22.github.io/knowledge/

## โครงสร้าง
```
index.html            หน้าเดียว (SPA, hash routing: #/ และ #/lesson/<slug>[/<sectionId>])
assets/style.css      ธีม dark (cosmic) + light (warm paper), ฟอนต์ Prompt/Sarabun
assets/app.js         โหลด manifest + บทเรียน, ค้นหา, filter, render blocks, flashcards, quiz, progress (localStorage)
assets/scene3d.js     3D Star Graph แบบ Obsidian (Three.js r170 จาก jsDelivr) — สร้างจากข้อมูลทั้งหมด; ถ้าไม่มี WebGL จะใช้ CSS fallback
data/manifest.json    รายการบทเรียน + หมวดหมู่
data/lessons/*.json   เนื้อหาแต่ละบท (1 ไฟล์ = 1 บท)
.nojekyll             ให้ GitHub Pages เสิร์ฟไฟล์ตรง ๆ
```

## เพิ่มบทเรียนใหม่ (รูทีนรายวัน)
1. สร้าง `data/lessons/NN-slug.json` (NN = ลำดับถัดไป เช่น 04)
2. เพิ่ม entry ท้าย `lessons[]` ใน `data/manifest.json` (id/slug/day/date/category/accentColor/icon/title/subtitle/readTime/level/tags/file)
3. อัปเดต `updated` ใน manifest → commit + push ไป branch ที่ Pages ใช้ (main) → deploy เอง

### Lesson schema
```jsonc
{
  "schemaVersion": 1,
  "id": "04-system-design", "slug": "system-design", "day": 2, "date": "2026-12-14",
  "category": "Backend & Data",          // ต้องตรงกับ manifest.categories[].name
  "accentColor": "#34d399", "icon": "🗄️",
  "title": "...", "subtitle": "...", "readTime": 15, "level": "มือใหม่",
  "tags": ["..."],
  "tldr": ["bullet 1", "bullet 2", "bullet 3"],
  "sections": [
    { "id": "kebab-id", "heading": "...", "summary": "...", "blocks": [ /* ดูชนิด block ด้านล่าง */ ] }
  ],
  "glossary": [ { "term": "...", "simpleThai": "...", "example": "..." } ],
  "quiz": [ { "q": "...", "choices": ["A","B","C","D"], "answer": 1, "explain": "..." } ]   // answer = index เริ่ม 0
}
```

### Block types (ข้อความใช้ได้เฉพาะ tag <b> <small> <br> <code> <em>)
| type | fields |
|---|---|
| paragraphs | items: string[] |
| analogy / example / warning / tip | title?, text? , items?: string[] |
| table | title?, headers: string[], rows: string[][] |
| cards | title?, items: {title, text, tag?}[] |
| steps | title?, items: {title, text}[] |
| diagram | title?, flow: {label, sub?}[] |
| compare | title?, left: {title, items[]}, right: {title, items[]} |
| code | title?, lang, code (มีปุ่ม Copy) |
| list | title?, items: string[] |
| checklist | title?, items: string[] (ติ๊กแล้วจำใน localStorage) |
| adpreview | headline, url, desc |
| calculator | title, text (ROAS เท่าทุน) |

## 🌌 Star Graph ที่หน้าแรก (งอกเองอัตโนมัติ)
กราฟดาว 3D ใน hero **สร้างจากข้อมูลล้วน ๆ ไม่มีอะไร hardcode** — เพิ่มบทเรียนใหม่ (ไฟล์ JSON + entry ใน manifest ตามขั้นตอนด้านบน) แล้ว **ดาวใหม่งอกเองโดยไม่ต้องแก้โค้ดใด ๆ**:

| สิ่งในข้อมูล | กลายเป็น |
|---|---|
| `manifest.categories[]` | ดาวหมวด (ป้ายมีจำนวนบท; หมวดที่ยังว่างเป็นดาวสลัวเส้นประ) — ถ้ามีบทที่ใช้ category ที่ยังไม่อยู่ใน manifest ก็จะสร้างหมวดให้เอง |
| `manifest.lessons[]` | ดาวบทเรียน (สีตาม accentColor, ป้ายชื่อย่อ) เชื่อมกับดาวหมวด — บทที่ `date` ใหม่สุดจะกระพริบเด่นกว่า |
| `lesson.sections[]` | ดาวบริวารรอบบท (ป้ายขึ้นเมื่อ hover หรือซูม) — คลิกไป `#/lesson/<slug>/<sectionId>` |
| `lesson.glossary[]` | ฝุ่นดาวเล็ก ๆ (แฟลชการ์ด) — คลิกไปแฟลชการ์ดของบทนั้น |
| `lesson.tags[]` ที่ซ้ำกันข้ามบท | เส้นเชื่อมจาง ๆ ระหว่างบท (สูงสุด 3 เส้น/บท) |

การใช้งาน: ลากเพื่อหมุน · hover/แตะดาวเพื่อดู tooltip + ไฮไลต์ดาวข้างเคียง (แบบ Obsidian) · คลิกดาวบท/หัวข้อเพื่อเปิด · ปุ่ม ＋ － ⟲ หรือ Ctrl/⌘ + ล้อเมาส์ (และ pinch บนมือถือ) เพื่อซูม — เลื่อนหน้าด้วยนิ้วบนมือถือยังใช้ได้ปกติ · บนจอสัมผัส แตะดาวหัวข้อ/การ์ดครั้งแรกจะโชว์ tooltip แตะซ้ำเพื่อเปิด · เคารพ `prefers-reduced-motion` (ไม่หมุน/ไม่กระพริบ)
ประสิทธิภาพ: ดาวทั้งหมดวาดด้วย `THREE.Points` 1 draw call, เส้น 1 draw call, ป้ายเป็น DOM, pixel ratio ไม่เกิน 2 — ทดสอบแล้ว 32 บท × 10 หัวข้อ (~740 ดาว) ลื่น
ถ้าอยากปรับดีไซน์/ระยะ: ดู `layout()` (ระยะวงโคจร + force relaxation) และขนาดดาวใน `initScene()` ของ `assets/scene3d.js`

## ทดสอบในเครื่อง
`python3 -m http.server 4322` แล้วเปิด http://localhost:4322/
