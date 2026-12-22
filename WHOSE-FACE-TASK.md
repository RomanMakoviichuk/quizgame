Ти працюєш на моєму Windows ПК з грою «Хто є хто!» (E:\IT\quizgame: Node/Express/Socket.IO сервер + React CRA клієнт). Завдання: довести до ладу нову міні-гру «Чия це пика?» (id: faces): завантажити фото відомих людей, перевірити їх, протестувати гру на ТВ і телефоні, виправити все, що виглядає погано, і звітувати мені.

ВАЖЛИВО: робоча гра (сервер на порту 3001 і Cloudflare Tunnel «quizgame» для whoiswho.top) має працювати як працює. Не зупиняй її, не чіпай E:\IT\quizgame\client\build і E:\IT\quizgame\server\content\content.json. Усе роби в окремій копії. У робочу гілку не зливай і прод не перезапускай, поки я не скажу.

1. Окрема копія з гілкою міні-гри (код уже на GitHub, гілка claude/whose-face, коміт 6ecf9c7 поверх claude/map-ukraine):
   - cd E:\IT\quizgame ; git status (нічого не коміть і не відкидай) ; git fetch origin claude/whose-face
   - git worktree add E:\IT\quizgame-faces -b claude/whose-face origin/claude/whose-face (якщо папка вже є, спитай мене, перш ніж щось у ній чіпати)
   - у server і client: npm install
   - Що вже є: server/minigames/whoseFace.js (+ whoseFace.test.js), server/data/whoseFace.json (153 людини: ім'я, wiki-стаття, група, стать, рік), server/tools/fetchFaces.js, client/src/components/WhoseFaceMinigame.jsx/.css, правки в index.js, server.js, media.js, bots.js, MinigameHost.jsx, App.js. Опис: client/public/assets/minigames/whose-face/README.md.
   - cd server ; node --test (усі тести мають пройти).

2. Фото:
   - cd server ; node tools/fetchFaces.js --check, потім node tools/fetchFaces.js. Скрипт бере головне фото статті англійської Вікіпедії і пропускає все, що не public domain / CC0 / CC BY / CC BY-SA.
   - Переглянь КОЖНЕ завантажене фото (client/public/assets/minigames/whose-face/images). Погане фото: на ньому кілька людей, обличчя дрібне, збоку або закрите, це не портрет (підпис, будинок, картина з кількома людьми), дуже низька якість. Для поганих і пропущених знайди на Wikimedia Commons інше фото цієї людини з такою самою вільною ліцензією (перевір на сторінці файлу), впиши в запис "commonsFile": "File:....jpg" і запусти node tools/fetchFaces.js --only "<ім'я>".
   - Якщо обличчя обрізається (object-fit cover, портрет 3:4), постав у запис "focus": "50% 20%" (друге число менше = вище).
   - Хто так і лишився без доброго вільного фото: "skip": true (ім'я все одно буде неправильним варіантом). Мета: щонайменше 100 людей з добрими фото, українців якомога більше.
   - Перевір, що images/CREDITS.md містить автора, ліцензію і посилання для кожного фото.

3. Тест гри (як у минулій перевірці стилів):
   - cd client ; npm run build (у копії, не в E:\IT\quizgame).
   - Тестовий сервер: cd E:\IT\quizgame-faces\server ; $env:PORT=3101 ; $env:MINIGAME_DEMO="faces" ; node server.js
   - Playwright (папка tools\screens, npm i playwright socket.io-client): кімната через socket.io-client (createRoom, joinRoom «Тест Довгоімення» characterSlot 1, тричі addBot), ТВ 1280x720 і 1920x1080 через LAN-IP (localStorage quizgame_device="tv", quizgame_display), телефони 360x640 і 390x844 (quizgame_device="phone", quizgame_session). Старт .btn-start, на питанні тапни відповідь, далі скріншоти кожні 2 с від заставки міні-гри до фінальної таблиці; на телефоні тапай варіанти.
   - Перевір очима і автоматично (вихід за екран, обрізаний текст, перекриття, текст < 11px): заставку, відлік, портрет під плитками (плитки падають, обличчя відкривається за ~4 с до кінця), 4 імені на телефоні (довгі імена на кшталт «Андрій Данилко (Верка Сердючка)» не ламаються), показ відповіді з ім'ям, жартом і підписом автора фото, таблицю, телефон того, хто втратив життя.
   - Зіграй щонайменше 3 повні міні-гри, щоб побачити різні фото.

4. Виправ, що знайшов. Стиль має лишитися таким самим, як в інших міні-іграх (як «Розмита картинка»: темна червона кімната, Bebas + Playpen, ті самі заставка з правилами, кільце-таймер, таблиця). Після правок: node --test у server і знову скріншоти.

5. Закоміть у гілку claude/whose-face (разом з фото, CREDITS.md і оновленим whoseFace.json) і запуш її в origin. У claude/map-ukraine і main не зливай. Робочий сервер (3001) не чіпай.

6. Дай мені зіграти на цьому ПК. Залиш тестовий сервер працювати (порт 3101, MINIGAME_DEMO=faces, щоб міні-гра була після кожного раунду), створи кімнату і відкрий мені в браузері на ПК два вікна: ТВ (головний екран) і гравця (вигляд телефона), додай 2–3 ботів суперниками. Напиши мені код кімнати і що натиснути, щоб почати. Зупини сервер 3101, тільки коли я скажу.

7. Звіт мені коротко: скільки людей з фото, кого пропущено і чому, які фото замінив, які проблеми знайшов і виправив, що лишилось. 2–3 найпоказовіші скріншоти ТВ і телефона поклади в E:\IT\quizgame-faces\screens\for-claude.
