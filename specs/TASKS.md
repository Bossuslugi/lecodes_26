# Tasks: Planiro 3D (Phase 3 — Dependency-Ordered Breakdown)

> **Статус:** Phase 3 (TASKS) — атомарные задачи с явными критериями приёмки и командами проверки.

---

### Milestone 1: Окружение и каркас LeCodes

- [x] **T1. Инициализация LeCodes CLI, манифестов и скриптов**
  - **Acceptance:** Установлен локальный `lecodes-cli@2.14.9`; созданы `app.json` (с плагинами `ar` и `native-ui`), `.lecodesignore`, `.gitignore`, `package.json` со скриптами `typecheck`, `test:unit`, `build`, `test:flows`, `verify`, а также сгенерированы типы `.lecodes/types/` и `tsconfig.json`.
  - **Verify:** `npx lecodes --version` и проверка наличия `.lecodes/types/`.
  - **Files:** `package.json`, `app.json`, `.lecodesignore`, `.gitignore`, `tsconfig.json`

---

### Milestone 2: Чистое доменное ядро + Unit-тесты

- [x] **T2. Типы данных, каталог 14 предметов и 3 пресета комнат**
  - **Acceptance:** Определены все доменные типы (`RoomProject`, `FurnitureItem`, `CatalogSpec`, `ErgonomicsReport`, `AiOptimizationResult`, `TimeOfDay`, `AppSettings`); описаны 14 предметов в 5 категориях с реалистичными габаритами, цветами, материалами и ценами; созданы 3 аккуратно расставленных стартовых проекта (Сканди-студия, Кабинет, Спальня) с высоким стартовым скором эргономики (≥ 85).
  - **Verify:** `npm run typecheck`
  - **Files:** `src/domain/types.ts`, `src/domain/catalog.ts`, `src/domain/presets.ts`

- [x] **T3. Геометрическое ядро (OBB/SAT, зазоры, дуга двери, Ray-OBB, прилипание)**
  - **Acceptance:** Реализованы функции вычисления повёрнутых вершин OBB, SAT-пересечения двух OBB, выхода за стены комнаты, пересечения с 90° сектором открывания двери, точной дистанции между двумя OBB, 3D Ray-vs-OBB и Ray-vs-Floor-Plane, прилипания к сетке и к стенам.
  - **Verify:** `npm run test:unit` (все тесты `unit-tests/geometry.test.ts` зелёные).
  - **Files:** `src/domain/geometry.ts`, `unit-tests/geometry.test.ts`

- [x] **T4. Движок аудита эргономики, On-Device Constraint Optimizer и расчёт сметы**
  - **Acceptance:** `evaluateErgonomics()` рассчитывает скор `0–100`, % свободного пола, коллизии, блокировку двери, узкие проходы (< 65 см) и доступ к дневному свету; `optimizeRoomLayout()` детерминированно устраняет коллизии и улучшает планировку под 4 цели (`spacious`, `focus`, `cozy`, `budget`); `sanitizeAiPlacements()` безопасно валидирует координаты от AI; `calculateBudget()` и `formatBudgetText()` поддерживают `RUB`/`USD`/`EUR` и флаг `owned`.
  - **Verify:** `npm run test:unit` (зелёные `ergonomics.test.ts`, `optimizer.test.ts`, `budget.test.ts`).
  - **Files:** `src/domain/ergonomics.ts`, `src/domain/layoutOptimizer.ts`, `src/domain/budget.ts`, `unit-tests/ergonomics.test.ts`, `unit-tests/optimizer.test.ts`, `unit-tests/budget.test.ts`

---

### Milestone 3: Дизайн-система, локализация, Store и Гибридный AI

- [x] **T5. Дизайн-токены (`theme()`), семантические хаптики и i18n (RU/EN)**
  - **Acceptance:** Реализованы светлая («Тёплый чертёж») и тёмная («Тёмная студия») темы через `theme()`, переключаемые на лету; все строки приложения вынесены в полные синхронные словари `ru.ts` и `en.ts` с реактивным сигналом `lang`; обёртка `haptic(style)` безопасно вызывает `device.vibrate()`.
  - **Verify:** `npm run typecheck`
  - **Files:** `src/theme/tokens.ts`, `src/theme/haptics.ts`, `src/i18n/ru.ts`, `src/i18n/en.ts`, `src/i18n/index.ts`

- [x] **T6. Реактивный Store (Undo/Redo + localStorage) и Гибридный AI-дизайнер**
  - **Acceptance:** Store хранит проекты, активную комнату, выбранный предмет, настройки, стек Undo/Redo (30 шагов), и сохраняет состояние в `localStorage`; `src/ai/designer.server.ts` реализует типизированный `ai.send<RoomAiServerResponse>()`; `src/ai/advisorClient.ts` автоматически откатывается на `On-Device Engine` при ошибке/офлайне/отсутствии кредитов.
  - **Verify:** `npm run typecheck`
  - **Files:** `src/state/store.ts`, `src/ai/designer.server.ts`, `src/ai/advisorClient.ts`

---

### Milestone 4: Векторный Canvas, 3D PBR и Native AR движки

- [x] **T7. Процедурные PBR-текстуры, 2D-чертёж PNG и мини-превью на `Canvas`**
  - **Acceptance:** `textures.ts` генерирует кешированные `Canvas`-текстуры (дубовый паркет, орех, бетон, матовая штукатурка, текстиль, геометрический ковёр); `blueprint.ts` рисует высокочёткий архитектурный чертёж со стенами, окном, дугой двери, мебелью с размерами, подсветкой ошибок, легендой и сметой + экспортирует `File` через `canvas.toFile()`; `thumbnail.ts` рендерит мини-план для карточек проектов.
  - **Verify:** `npm run typecheck`
  - **Files:** `src/canvas/textures.ts`, `src/canvas/blueprint.ts`, `src/canvas/thumbnail.ts`

- [x] **T8. 3D-строители мебели, комнаты и динамического освещения**
  - **Acceptance:** `furnitureBuilder.ts` создаёт составные PBR-модели для всех 14 типов мебели с поддержкой кастомных размеров, цветов и подсветки выделения/коллизий; `roomBuilder.ts` строит пол, плинтусы, стены с динамическим авто-cutaway, окно и дверь с дугой открывания; `lightingRig.ts` управляет 4 пресетами времени суток (`Light.sun` + `Light.point` торшеров).
  - **Verify:** `npm run typecheck`
  - **Files:** `src/engine3d/furnitureBuilder.ts`, `src/engine3d/roomBuilder.ts`, `src/engine3d/lightingRig.ts`

- [x] **T9. 3D-студия (`Scene` + `scene.widgets`) и AR-студия (`ARScene` + fallback)**
  - **Acceptance:** `studioScene.ts` инициализирует 3D через `prepare3D()`, поддерживает орбиту/зум (`trackGesture`), тап-выбор и перетаскивание мебели по полу (`camera.getRay`), 3 режима камеры (3D / Сверху / Гиро-просмотр `device.motion`), 4 световых пресета и полный нативный HUD; `arStudio.ts` реализует 3 AR-режима (макет 1:10, примерка 1:1, AR-рулетка) и безопасный fallback при `!ARScene.supported`.
  - **Verify:** `npm run typecheck`
  - **Files:** `src/engine3d/studioScene.ts`, `src/engine3d/arStudio.ts`

---

### Milestone 5: Интерфейс, экраны и интеграция

- [x] **T10. UI-компоненты, шторки 3D HUD и мастер создания комнаты**
  - **Acceptance:** Готовы переиспользуемые примитивы (`components.ts`), модалка создания/редактирования комнаты (`roomWizardModal.ts`) и все 5 шторок 3D-студии (`studioSheets.ts`: Каталог, Инспектор предмета с размерами/цветом/ценой, Аудит эргономики, AI-дизайнер, Выбор режима AR). Все интерактивные узлы имеют `.named(...)`.
  - **Verify:** `npm run typecheck`
  - **Files:** `src/ui/components.ts`, `src/ui/roomWizardModal.ts`, `src/ui/studioSheets.ts`

- [x] **T11. Четыре главных экрана, UITabs(system) и точка входа `main.ts`**
  - **Acceptance:** Реализованы `projectsScreen.ts`, `catalogScreen.ts`, `blueprintScreen.ts` (с интерактивным чертежом, правкой цен, `share` PNG и `clipboard`), `settingsScreen.ts` (RU/EN, валюта, тема, сетка, диагностика хоста), `tabsShell.ts` (`UITabs(..., { bar: "system" })`) и `main.ts`.
  - **Verify:** `npm run typecheck && npm run build` (проверка заголовка бандла `// gl: defer`, `// ar: enable`, `// plugins: ar;native-ui`).
  - **Files:** `src/ui/projectsScreen.ts`, `src/ui/catalogScreen.ts`, `src/ui/blueprintScreen.ts`, `src/ui/settingsScreen.ts`, `src/ui/tabsShell.ts`, `main.ts`

---

### Milestone 6: Верификация, визуальный аудит и материалы для победы

- [x] **T12. Flow-тесты (`tests/*.flow.json`), визуальный аудит рендеров (UI + 3D scene graph) и багфиксы**
  - **Acceptance:** Созданы и проходят все `tests/*.flow.json` через `lecodes test`; отрендерены и визуально проинспектированы скриншоты всех 4 вкладок + 3D-студии + шторок (iPhone/Android пресеты); устранены все выявленные визуальные дефекты вёрстки и live-обновления подписей вкладок.
  - **Verify:** `npm run verify` (0 ошибок) + визуальный просмотр PNG через `read_file`.
  - **Files:** `tests/smoke.flow.json`, `tests/catalog-and-plan.flow.json`, `tests/settings-i18n.flow.json`

- [x] **T13. Документация для судей (`README.md`) и сценарий защиты + публикации (`specs/PITCH.md`)**
  - **Acceptance:** `README.md` оформлен по рекомендациям хакатона (описание, сценарий, технологии LeCodes, запуск, публикация на `le.codes/app/`, известные ограничения); `specs/PITCH.md` содержит поминутный сценарий экранной видеозаписи (60–90 сек) и 5-минутной онлайн-защиты с готовыми ответами на каверзные вопросы жюри.
  - **Verify:** Финальный прогон `npm run verify` и `git status`.
  - **Files:** `README.md`, `specs/PITCH.md`
