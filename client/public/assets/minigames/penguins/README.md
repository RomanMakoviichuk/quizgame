# «Пінгвіни на крижині» (penguins)

- `background.mp3` — музика гри (копія `backgrounds/audiocoffee-upbeat-country-blues`, вирівняна до −21 LUFS).
- `splash.mp3`, `bump.mp3`, `wave.mp3` — падіння у воду, удар, велика хвиля (синтезовані ffmpeg, без сторонніх прав).
- Можна додати: `countdown.mp3`, `go.mp3`, `final.mp3`.
- `penguin.bin` — 3D-модель пінгвіна (своя, без сторонніх прав), яку гра малює щокадру через WebGL. Перегенерувати: `node server/tools/penguin-render/bake.js`.
- `penguin.webp`, `scarf.webp` — запасні кадри для пристроїв без WebGL: кадри 3D-пінгвіна (своя модель, без сторонніх прав): 16 у ряд по 176×200, 25 поворотів × (стоїть + 6 фаз кроку). Шарф окремо, сірий: гра фарбує його в колір гравця. Перемалювати: `node server/tools/penguin-render/srv.js`, відкрити http://127.0.0.1:3105, у консолі `await sheets()`, готові файли з'являться поруч зі скриптом.
