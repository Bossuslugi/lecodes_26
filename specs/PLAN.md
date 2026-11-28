# Architecture Plan: Planiro 3D

> **Статус:** Phase 2 (PLAN) — системная архитектура, потоки данных, граф зависимостей и матрица рисков.
> **Источник истины:** [SPEC.md](./SPEC.md)

---

## 1. Системная архитектура и слои

Приложение построено по строгой 5-слойной архитектуре с однонаправленным потоком данных:

```mermaid
flowchart TD
    UI["UI Layer (src/ui/*)<br/>UITabs(system), UIScreen, UIBottomSheet, UIModal"]
    E3D["3D & AR Layer (src/engine3d/*)<br/>Scene + scene.widgets(HUD), ARScene, Gyro Motion"]
    CVS["Canvas Engine (src/canvas/*)<br/>Procedural PBR Textures, 2D Blueprint, Thumbnails"]
    AI["Hybrid AI Layer (src/ai/*)<br/>designer.server.ts (ai.send&lt;T&gt;) → On-Device Fallback"]
    ST["Reactive State Store (src/state/store.ts)<br/>signal / computed / Undo-Redo / localStorage"]
    DOM["Pure Domain Core (src/domain/*)<br/>Types, 14 Catalog Specs, OBB/SAT Geometry, Ergonomics, Solver, Budget"]

    UI --> ST
    UI --> CVS
    UI --> E3D
    UI --> AI
    E3D --> ST
    E3D --> CVS
    E3D --> DOM
    E3D --> AI
    CVS --> DOM
    AI --> DOM
    ST --> DOM
```

### Принцип разделения ответственности
1. **Pure Domain (`src/domain/*`)** — ноль вызовов `UIScreen`, `Scene`, `Canvas`, `localStorage`, `device`. 100% детерминированный TypeScript, покрытый быстрыми unit-тестами в Node.js.
2. **Reactive Store (`src/state/store.ts`)** — единый источник истины на сигналах LeCodes (`signal`, `computed`):
   - Список проектов (`projects`), активный `activeProjectId`, `selectedItemId`, настройки (`lang`, `themeMode`, `currency`, `snapCm`, `aiMode`).
   - Производные сигналы (`activeProject`, `ergonomicsReport`, `budgetSummary`) пересчитываются мгновенно и автоматически обновляют и 2D UI, и 3D HUD, и 2D-чертёж.
   - Кольцевой стек `Undo / Redo` (до 30 состояний) на каждую мутацию мебели/комнаты.
   - Автоматическая сериализация в `localStorage` под ключом `planiro_v1_state` с версионированием и защитой от битого JSON.
3. **Canvas Rendering (`src/canvas/*`)** — единый векторный движок:
   - `textures.ts`: кешируемые процедурные текстуры (`oak`, `walnut`, `concrete`, `plaster`, `fabric`, `rug`) размером 256×256, передаваемые прямо в `Material.lit({ map: canvas })`. 0 сетевых запросов, 0 внешних картинок.
   - `blueprint.ts`: высокочёткий чертёж (900×720 при `pixelRatio: 2`) с архитектурными условными обозначениями, размерными линиями, легендой, бейджем эргономики и итогом сметы + экспорт через `canvas.toFile("planiro-plan.png")`.
   - `thumbnail.ts`: компактный 2D-превью-рендер (360×220) для карточек проектов на главном экране.
4. **3D & AR Engine (`src/engine3d/*`)** — ленивая инициализация через `prepare3D()`:
   - В бандле эмитится `// gl: defer`, благодаря чему холодный старт UI мгновенный.
   - **Room Shell (`roomBuilder.ts`):** пол с текстурой паркета + 4 стены с плинтусами + оконный проём со световой панелью + дверная коробка и 90° полупрозрачная дуга открывания на полу. В режиме Орбиты передние к камере стены автоматически снижаются до 0.18 м (dollhouse cutaway) для идеального обзора.
   - **Procedural PBR Furniture (`furnitureBuilder.ts`):** каждая из 14 моделей строится как иерархия `Node` + составные `Mesh.box` / `Mesh.cylinder` / `Mesh.sphere` / `Mesh.capsule` с корректными PBR-параметрами (`roughness`, `metallic`, `emissive` для абажуров и экрана монитора) и пропорциональным масштабированием при изменении габаритов пользователем.
   - **Lighting Rig (`lightingRig.ts`):** `Light.sun()` + `environmentIntensity` + `skybox` + автоматические `Light.point()` внутри всех торшеров комнаты для 4 световых пресетов (`morning`, `noon`, `sunset`, `evening`).
   - **3D Studio (`studioScene.ts`):**
     - `Router.push(scene)` + `scene.widgets(hud, catalogSheet, inspectorSheet, auditSheet, aiSheet, arPickerSheet)`.
     - **Выбор и перетаскивание в 3D:** на `touchstart` кидаем луч `scene.camera.getRay(x, y)` → пересечение с 3D OBB всех предметов. Тап по предмету выбирает его; перетаскивание по выбранному предмету проецирует луч на плоскость пола `y = 0` с прилипанием к сетке (`snapCm`) и стенам (`<= 12 см`); свайп по пустому месту вращает орбитальную камеру (`trackGesture`), щипок масштабирует зум!
     - **3 режима камеры:** `orbit` (3D-орбита) / `top` (ортогональный вид сверху) / `walk` (от глаз человека на высоте 1.62 м с гироскопом `device.motion.attitude` и кнопкой «Центрировать взгляд» + touch-look fallback если нет гироскопа).
   - **AR Studio (`arStudio.ts`):**
     - `ARScene` (`mode: "world"`, `planes: "horizontal"`, `followLight: true`).
     - **Режим `diorama` (1:10):** размещает всю текущую 3D-комнату в масштабе `0.1` на найденной поверхности (стол/пол) с `arScene.addControls({ minScale: 0.04, maxScale: 0.35 })`.
     - **Режим `item` (1:1):** размещает выбранный предмет в натуральную величину 1:1 с `arScene.addControls({ minScale: 0.85, maxScale: 1.15 })` и размерным бейджем.
     - **Режим `tape` (AR-рулетка):** два тапа `arScene.hitTest(cx, cy)` ставят 2 маячка и натянутую 3D-линию-луч с расчётом дистанции в см (`Vec3.distanceTo`) и кнопкой «Создать/обновить комнату».
     - При `!ARScene.supported` или отказе в камере показывает информативный модальный fallback с 1-тап переходом в 3D-гиро обзор.
5. **Hybrid AI Layer (`src/ai/*`)**:
   - `designer.server.ts`: экспортирует `export async function analyzeAndOptimizeRoom(req: RoomAiRequest): Promise<RoomAiResponse>` с типизированным `ai.send<RoomAiResponse>({ system, text, maxTokens: 1200 })`.
   - `advisorClient.ts`: проверяет `online` и настройку `aiMode`; при сетевой ошибке, отсутствии деплоя или `RpcError` (`credits`/`budget`/`unavailable`/`busy`) мгновенно выполняет локальный `optimizeRoomLayout(project, goal)` и возвращает результат с флагом `engine: "on-device" | "lecodes-ai"`. Любой ответ AI проходит строгую геометрическую валидацию (`sanitizePlacements`) перед применением!

---

## 2. Порядок реализации и граф зависимостей

1. **Этап A — Инфраструктура проекта:** `lecodes init`, `app.json`, `.lecodesignore`, `package.json`, `tsconfig.json`, проверка `npx lecodes compile`.
2. **Этап B — Pure Domain & Unit Tests:** `types.ts`, `catalog.ts`, `presets.ts`, `geometry.ts`, `ergonomics.ts`, `layoutOptimizer.ts`, `budget.ts` + зелёный прогон `npm run test:unit`.
3. **Этап C — Theme, i18n, State Store & Hybrid AI:** `tokens.ts`, `haptics.ts`, `ru.ts`, `en.ts`, `i18n/index.ts`, `store.ts`, `designer.server.ts`, `advisorClient.ts`.
4. **Этап D — Canvas Engine:** `textures.ts`, `blueprint.ts`, `thumbnail.ts`.
5. **Этап E — 3D & AR Engine:** `furnitureBuilder.ts`, `roomBuilder.ts`, `lightingRig.ts`, `studioScene.ts`, `arStudio.ts`.
6. **Этап F — Native UI Screens & Wiring:** `components.ts`, `roomWizardModal.ts`, `studioSheets.ts`, `projectsScreen.ts`, `catalogScreen.ts`, `blueprintScreen.ts`, `settingsScreen.ts`, `tabsShell.ts`, `main.ts`.
7. **Этап G — Verification & Hackathon Packaging:** `npm run typecheck`, `npm run test:unit`, `npm run build`, headless PNG-рендеры всех экранов + 3D native desktop-рендер (`lecodes render --desktop`), flow-тесты `tests/*.flow.json` (`lecodes test`), `README.md`, `specs/PITCH.md`.

---

## 3. Риски и митигация

| Риск | Вероятность | Митигация |
|---|---:|---|
| `ARScene` не поддерживается на конкретном устройстве/вебе эксперта | Средняя | Проверка `ARScene.supported` + `try/catch` при `Router.push(arScene)` → аккуратная шторка fallback с запуском 3D-гиро осмотра. |
| На мобильном или на `le.codes/app/` нет AI-кредитов / сервер не задеплоен | Высокая | Гибридный адаптер в `advisorClient.ts` с таймаутом и перехватом `RpcError` мгновенно переключает на детерминированный `On-Device Engine` с реальной оптимизацией расстановки. |
| Медленный холодный старт из-за Filament 3D | Средняя | Обязательный вызов `prepare3D()` внутри входа в 3D/AR-сцену (`// gl: defer` в заголовке бандла). |
| Неаккуратная 3D-графика примитивов | Средняя | Составные многокомпонентные PBR-меши (ножки, спинки, подушки, монитор, абажур с `emissive`, кашпо с листьями) + процедурные `Canvas`-текстуры паркета/ткани/ковра + мягкие тени `shadowsQuality: 2`. |
| Перекрытие касаний HUD и 3D-сцены | Средняя | Внешний контейнер HUD имеет `pointerEvents: "none"`, а интерактивные плашки/кнопки внутри — `pointerEvents: "auto"`. |
| Сломанная вёрстка на узких/высоких экранах (notch / home indicator) | Низкая | Использование `comfort-top`, `comfort-bottom`, `UITabs(..., { bar: "system" })` и визуальный аудит через `lecodes render --png --device iphone` и `--device android`. |
| Случайная отправка служебных файлов на `le.codes/app/` | Низкая | Строгий `.lecodesignore` для `specs/`, `unit-tests/`, `package.json`, `package-lock.json`, `shots/`. |

---

## 4. Контрольные точки верификации

- **Checkpoint 1 (после Этапа B):** `npm run test:unit` — 100% зелёные unit-тесты на коллизии, дугу двери, эргономику, оптимизатор и бюджет.
- **Checkpoint 2 (после Этапа F):** `npm run typecheck && npm run build` — 0 ошибок TS и чистый бандл с `// gl: defer`, `// ar: enable`, `// plugins: ar;native-ui`.
- **Checkpoint 3 (после Этапа G):** `lecodes render --png` для всех 4 вкладок + `lecodes render --desktop --png` для 3D-сцены + `lecodes test` для всех `tests/*.flow.json` (0 падений, визуальная проверка каждого PNG!).
