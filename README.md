# 3D Snayper Arena (Vite + Three.js FPS)

Three.js (`r172`) və Vite əsasında qurulmuş, rəsmi `Octree` və `Capsule` toqquşma fizikası, `PointerLockControls` idarəetməsi, həndəsi fiqurlardan yığılmış 3D snayper modeli və kənar audio fayl tələb etməyən Web Audio API səs generatoru ilə təchiz olunmuş 3D FPS oyun bazası.

## Xüsusiyyətlər
- **Fizika və Toqquşma:** `Octree` və `Capsule` modulları ilə qravitasiya, rampa/platforma üzərində sürüşmə və tullanma (`Space`).
- **İdarəetmə:** `WASD` hərəkət, `Shift` sürətli qaçış, siçan ilə baxış (`PointerLockControls`), Sol Klik atəş, Sağ Klik / `Q` optik nişangah (4x zoom), `R` daraq yeniləmə, `M` səsi aç/bağla.
- **3D Snayper Modeli:** Three.js primitivlərindən yığılmış gövdə, lülə, ağız əyləci, optik nişangah, çaxmaq animasiyası, daraq və ikiayaq dayaq.
- **Procedural Audio (`src/AudioManager.js`):** Web Audio API ilə sintez olunan atəş, çaxmaq səsi, külək, addım, tullanma, yerə enmə və partlayış səsləri.
- **Triqonometrik Məsafəölçən:** Hədəfə qədər məsafə ($d$) və yüksəklik bucağının ($\theta$) real vaxtda hesablanması.

## Quraşdırma və İşə Salma
```bash
npm install
npm run dev
```

## Netlify Drop Üçün Build
```bash
npm run build
```
Yaranan `dist/` qovluğunu birbaşa Netlify Drop səhifəsinə sürükləyib buraxmaq kifayətdir.
