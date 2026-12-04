# Panel Presets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить полноценные пресеты расположения панелей и перенос рабочих иконок между левой и правой вертикальными панелями в режиме настройки меню.

**Architecture:** Единый версионированный снимок состояния панелей хранит геометрию, масштаб, стекло, прижатие, видимость дополнительной панели, порядок и распределение иконок. Отдельный контроллер управляет встроенными и пользовательскими пресетами, а общий реестр элементов и drag-координатор обслуживают обе вертикальные панели без дублирования функциональности инструментов.

**Tech Stack:** React 18, TypeScript 5.6, Vitest 2.1, localStorage, существующий pointer-drag и e2e-харнесс проекта.

**Spec:** `docs/superpowers/specs/2026-12-02-panel-presets-design.md`

## Global Constraints

- Сохранить все посторонние изменения в грязном worktree; не переписывать чужой код без необходимости.
- Не добавлять зависимости.
- Все правки файлов выполнять через `apply_patch`.
- Не создавать коммиты и не пушить без отдельной просьбы пользователя.
- Не запускать полный `npm test`, `npm run typecheck`, `npm run build` или браузерные e2e без отдельного предупреждения и согласия пользователя.
- На каждом шаге запускать только узкий тест, относящийся к изменению.
- Применение пресета происходит сразу, без перезагрузки страницы.
- Тема и фон холста в пресет не входят.
- Тексты, названия встроенных пресетов и подтверждений должны совпадать со спецификацией дословно.

## Review Focus

- Повреждённые или устаревшие данные в localStorage не должны ломать запуск.
- Пустые, зарезервированные и повторяющиеся имена должны обрабатываться без потери существующего пресета.
- Новые, удалённые или временно недоступные иконки должны корректно нормализоваться.
- Пресет с иконками справа должен сначала включать скрытую дополнительную панель, затем раскладывать иконки.
- Ручное изменение после применения пресета должно снимать галку активного пресета; само применение — не должно.

---

## Task 1: Зафиксировать схему снимка и каталог панелей

**Files:**

- Create: `src/ui/panels/catalog.ts`
- Create: `src/ui/panels/presetModel.ts`
- Test: `tests/panelPresets.test.ts`

- [ ] **Step 1: Написать падающие тесты модели**

Покрыть встроенные состояния, нормализацию повреждённых данных, пустое и зарезервированное имя, создание, запрос перезаписи и удаление активного пресета.

~~~ts
expect(ADVANCED_PRESET.snapshot.size).toBe('s');
expect(ADVANCED_PRESET.snapshot.glass).toBe(true);
expect(BASIC_PRESET.snapshot.size).toBe('l');
expect(BASIC_PRESET.snapshot.glass).toBe(false);
expect(isReservedPresetName('Продвинутый')).toBe(true);
expect(requestPresetSave(file, 'Мой', snapshot).kind).toBe('created');
~~~

- [ ] **Step 2: Убедиться, что тест падает по ожидаемой причине**

Run: `npx vitest run tests/panelPresets.test.ts`

Expected: FAIL — модулей модели ещё нет.

- [ ] **Step 3: Создать единый каталог ключей и дефолтов**

В `catalog.ts` экспортировать:

~~~ts
export const PANEL_NUMBER_KEYS: readonly string[];
export const PANEL_ORDER_DEFAULTS: Readonly<Record<string, readonly string[]>>;
export const DEFAULT_LEFT_RAIL: readonly string[];
export const DEFAULT_RIGHT_RAIL: readonly string[];
~~~

Каталог должен включать текущие ключи геометрии (`planx-topbar-*`, `planx-zoom-*`, `planx-tools-*`, `planx-labs-*`) и все существующие sortable-ключи.

- [ ] **Step 4: Реализовать версионированную чистую модель**

~~~ts
export const PANEL_PRESET_VERSION = 1;
export type RailSide = 'left' | 'right';

export interface RailLayout {
  left: string[];
  right: string[];
}

export interface PanelSnapshot {
  version: 1;
  size: PanelSize;
  glass: boolean;
  docked: boolean;
  rightPanel: boolean;
  numbers: Record<string, number | null>;
  orders: Record<string, string[]>;
  rails: RailLayout;
}

export interface UserPanelPreset {
  id: string;
  name: string;
  snapshot: PanelSnapshot;
}

export interface PanelPresetFile {
  version: 1;
  activeId: string | null;
  custom: UserPanelPreset[];
}
~~~

Добавить `ADVANCED_PRESET` и `BASIC_PRESET`, а также чистые функции:

~~~ts
parsePanelPresetFile(value: unknown): PanelPresetFile;
normalizePanelSnapshot(value: unknown): PanelSnapshot;
isReservedPresetName(name: string): boolean;
requestPresetSave(file, name, snapshot): SaveRequest;
overwritePreset(file, id, snapshot): PanelPresetFile;
removePreset(file, id): PanelPresetFile;
~~~

`Продвинутый`: маленький масштаб, стекло включено, панели прижаты, текущая дефолтная геометрия и порядок. `Базовый`: то же расположение и состав, но большой масштаб, без стекла и без прижатия.

- [ ] **Step 5: Запустить узкий тест и проверить diff**

Run: `npx vitest run tests/panelPresets.test.ts`

Expected: PASS.

Run: `git diff --check -- src/ui/panels/catalog.ts src/ui/panels/presetModel.ts tests/panelPresets.test.ts`

Expected: без ошибок. Коммит не создавать.

---

## Task 2: Сделать состояние панелей наблюдаемым и применяемым целиком

**Files:**

- Create: `src/ui/panels/signals.ts`
- Create: `src/ui/panels/panelState.ts`
- Modify: `src/ui/panels/store.ts`
- Modify: `src/ui/panels/size.ts`
- Modify: `src/ui/panels/dock.tsx`
- Modify: `src/labs/glass.ts`
- Modify: `src/labs/rightPanel.ts`
- Modify: `src/ui/sortable.ts`
- Test: `tests/panelState.test.ts`

- [ ] **Step 1: Написать падающие тесты capture/apply**

Использовать подставные storage и адаптеры. Проверить точный снимок, атомарное применение, различение ручного изменения и применения пресета, а также сохранение порядка для ещё не смонтированной панели.

~~~ts
expect(runtime.capture()).toEqual(snapshot);
runtime.apply(next);
expect(onManualChange).not.toHaveBeenCalled();
adapters.setSize('m', { source: 'manual' });
expect(onManualChange).toHaveBeenCalledTimes(1);
~~~

- [ ] **Step 2: Запустить тест и подтвердить ожидаемый FAIL**

Run: `npx vitest run tests/panelState.test.ts`

- [ ] **Step 3: Ввести маленький общий сигнал и публичные setters**

Экспортировать синхронные getter/setter-функции, чтобы интерфейс и контроллер использовали один источник:

~~~ts
panelSizeNow(): PanelSize;
setPanelSize(value: PanelSize, options?: ChangeOptions): void;
panelsDocked(): boolean;
setPanelsDocked(value: boolean, options?: ChangeOptions): void;
panelNumbers(): Record<string, number | null>;
applyPanelNumbers(values, options?: ChangeOptions): void;
panelOrders(): Record<string, string[]>;
applyPanelOrders(values, options?: ChangeOptions): void;
~~~

Существующие React-хуки должны подписываться на те же сигналы, а не держать независимые копии состояния.

- [ ] **Step 4: Реализовать PanelRuntime**

~~~ts
export interface PanelRuntime {
  capture(): PanelSnapshot;
  apply(snapshot: PanelSnapshot): void;
  reset(): void;
  subscribeManualChange(listener: () => void): () => void;
}
~~~

Внутри `apply` использовать origin/suppression-флаг: применение снимка обновляет интерфейс и localStorage, но не помечает пресет изменённым. Ручные resize, drag, scale, glass, dock, visibility и сортировка — помечают.

- [ ] **Step 5: Запустить тест и проверить затронутые файлы**

Run: `npx vitest run tests/panelState.test.ts`

Run: `git diff --check -- src/ui/panels src/labs/glass.ts src/labs/rightPanel.ts src/ui/sortable.ts tests/panelState.test.ts`

Expected: PASS и чистый diff. Коммит не создавать.

---

## Task 3: Добавить хранилище и контроллер пресетов

**Files:**

- Create: `src/ui/panels/presets.ts`
- Test: `tests/panelPresetController.test.ts`

- [ ] **Step 1: Написать падающие тесты сценариев контроллера**

Проверить: активный `Продвинутый` при первом запуске, создание и активацию, требование подтверждения перезаписи, применение без перезагрузки, удаление активного пресета без изменения текущей раскладки, сброс к `Продвинутому`, снятие галки при ручной правке и работу при недоступном localStorage.

~~~ts
const result = controller.requestSave('Работа');
expect(result.kind).toBe('saved');
expect(controller.state().activeId).toBe(result.id);

runtime.emitManualChange();
expect(controller.state().activeId).toBeNull();
~~~

- [ ] **Step 2: Запустить тест и подтвердить FAIL**

Run: `npx vitest run tests/panelPresetController.test.ts`

- [ ] **Step 3: Реализовать контроллер с инъекцией зависимостей**

~~~ts
export interface PanelPresetController {
  state(): PanelPresetViewState;
  subscribe(listener: () => void): () => void;
  requestSave(name: string): SaveControllerResult;
  overwrite(id: string): void;
  apply(id: string): void;
  delete(id: string): void;
  resetToAdvanced(): void;
  markDirty(): void;
}

export function createPanelPresetController(deps): PanelPresetController;
export function usePanelPresets(): PanelPresetViewState;
~~~

Хранить данные под одним ключом `planx-panel-presets-v1`. Пользовательские пресеты идут после встроенных в порядке создания. Имена сравнивать после trim и без учёта регистра. Максимум — 30 символов.

- [ ] **Step 4: Учесть полный сброс**

Текущий полный сброс уже очищает `planx-*`; новый ключ должен автоматически удаляться. После reload дефолтом становится `Продвинутый`.

- [ ] **Step 5: Запустить узкий тест и проверить diff**

Run: `npx vitest run tests/panelPresetController.test.ts`

Run: `git diff --check -- src/ui/panels/presets.ts tests/panelPresetController.test.ts`

Expected: PASS. Коммит не создавать.

---

## Task 4: Ввести модель распределения иконок между вертикальными панелями

**Files:**

- Create: `src/ui/panels/railLayout.ts`
- Test: `tests/railLayout.test.ts`
- Modify: `src/ui/panels/panelState.ts`

- [ ] **Step 1: Написать падающие тесты нормализации и перемещения**

~~~ts
expect(moveRailItem(layout, 'text', 'right', 'layers')).toEqual({
  left: expect.not.arrayContaining(['text']),
  right: expect.arrayContaining(['text']),
});
~~~

Покрыть перенос в обе стороны, отсутствие копий, запрет служебных разделителей, миграцию текущих `planx-tools-order`/`planx-labs-order`, добавление новой дефолтной иконки и сохранение временно выключенной иконки.

- [ ] **Step 2: Запустить тест и подтвердить FAIL**

Run: `npx vitest run tests/railLayout.test.ts`

- [ ] **Step 3: Реализовать чистые операции раскладки**

~~~ts
normalizeRailLayout(value, catalog): RailLayout;
moveRailItem(layout, itemId, targetSide, beforeId): RailLayout;
migrateLegacyRailLayout(storage, catalog): RailLayout;
~~~

Один item id может присутствовать ровно в одной панели. Служебные `sep`, `more`, resize/move handles в модель не входят.

- [ ] **Step 4: Подключить раскладку к PanelRuntime**

При применении снимка сначала установить `rightPanel`, затем распределение иконок, чтобы пресет мог включить скрытую правую панель и сразу показать назначенные туда элементы.

- [ ] **Step 5: Запустить тесты и diff-check**

Run: `npx vitest run tests/railLayout.test.ts tests/panelState.test.ts`

Run: `git diff --check -- src/ui/panels/railLayout.ts src/ui/panels/panelState.ts tests/railLayout.test.ts tests/panelState.test.ts`

Expected: PASS. Коммит не создавать.

---

## Task 5: Объединить рендеринг двух вертикальных панелей без изменения поведения

**Files:**

- Create: `src/ui/panels/RailItemsContext.tsx`
- Create: `src/ui/panels/VerticalRails.tsx`
- Modify: `src/ui/Toolbar.tsx`
- Modify: `src/labs/LabsRail.tsx`
- Modify: `src/labs/LabsLayer.tsx`
- Modify: `src/App.tsx`
- Modify: `src/ui/panels/rail.ts`
- Test: `tests/railRegistry.test.ts`

- [ ] **Step 1: Написать падающий тест реестра**

Проверить уникальность id, объединение инструментов и лабораторных действий, сохранение disabled/unavailable items в каталоге и отсутствие служебных элементов в переносимом наборе.

~~~ts
expect(registry.ids()).toEqual(expect.arrayContaining(['select', 'search']));
expect(() => registry.register({ id: 'select' })).toThrow();
~~~

- [ ] **Step 2: Запустить тест и подтвердить FAIL**

Run: `npx vitest run tests/railRegistry.test.ts`

- [ ] **Step 3: Создать общий контракт элементов**

~~~ts
export interface RailItem {
  id: string;
  source: 'tools' | 'labs';
  icon: string;
  solidIcon?: string;
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick(anchor: HTMLElement): void;
  onDropToBoard?: DropHandler;
  preview?: PreviewHandler;
  hold?: HoldHandler;
  over?: OverHandler;
}
~~~

Toolbar и LabsLayer регистрируют поведение, а `VerticalRails` решает, в какой панели рендерить item по `RailLayout`.

- [ ] **Step 4: Перенести рендеринг с сохранением текущих контрактов**

Сохранить существующие `data-key`, aria-label, popup anchor, активные состояния, варианты инструмента, file picker, drag-to-board, зоны троеточия, геометрию и обработчики панели. Внешне и функционально до включения cross-drag ничего не должно измениться.

- [ ] **Step 5: Запустить узкий тест и статические проверки**

Run: `npx vitest run tests/railRegistry.test.ts`

Run: `git diff --check -- src/ui/panels/RailItemsContext.tsx src/ui/panels/VerticalRails.tsx src/ui/Toolbar.tsx src/labs/LabsRail.tsx src/labs/LabsLayer.tsx src/App.tsx src/ui/panels/rail.ts tests/railRegistry.test.ts`

Expected: PASS. Браузерные e2e пока не запускать.

---

## Task 6: Добавить общий drag между левой и правой панелями

**Files:**

- Create: `src/ui/panels/railDrag.ts`
- Modify: `src/ui/panels/VerticalRails.tsx`
- Modify: `src/ui/sortable.ts`
- Modify: `src/styles/panels.css`
- Test: `tests/railDrag.test.ts`

- [ ] **Step 1: Написать падающие тесты определения цели**

~~~ts
expect(railDropTarget({ x: 980, y: 220 }, zones)).toEqual({
  side: 'right',
  beforeId: 'layers',
});
expect(railDropTarget(outside, zones)).toBeNull();
~~~

Покрыть скрытую правую панель, край панели, перенос назад и pointer вне обеих панелей.

- [ ] **Step 2: Запустить тест и подтвердить FAIL**

Run: `npx vitest run tests/railDrag.test.ts`

- [ ] **Step 3: Реализовать общий drag coordinator**

Один pointer-drag видит DOM-зоны обеих панелей и возвращает `{ side, beforeId }`. Перенос работает только при включённом `Режиме настройки меню`; item перемещается, а не копируется.

- [ ] **Step 4: Подключить существующую линию вставки**

Использовать текущий визуальный insertion indicator. Не переносить разделители, троеточие, ручки перемещения и resize. Если pointer ушёл за обе панели, сохранить существующий `drop-to-board` у поддерживающих это элементов.

- [ ] **Step 5: Запустить тест и проверить diff**

Run: `npx vitest run tests/railDrag.test.ts tests/railLayout.test.ts`

Run: `git diff --check -- src/ui/panels/railDrag.ts src/ui/panels/VerticalRails.tsx src/ui/sortable.ts src/styles/panels.css tests/railDrag.test.ts`

Expected: PASS. Коммит не создавать.

---

## Task 7: Подключить пресеты к меню и стандартным подтверждениям

**Files:**

- Modify: `src/ui/BoardMenu.tsx`
- Modify: `src/App.tsx`
- Modify: `src/styles/menus.css`
- Modify: `src/styles/popups.css`
- Test: `tests/presetMenu.test.ts`

- [ ] **Step 1: Написать падающий тест view-model меню**

Проверить порядок `Продвинутый`, `Базовый`, затем пользовательские; галку активного у правого края; крестик только у пользовательского пресета; отдельные события apply/delete.

~~~ts
expect(rows.map((row) => row.label)).toEqual(['Продвинутый', 'Базовый', 'Мой']);
expect(rows[0].deletable).toBe(false);
expect(rows[2].deletable).toBe(true);
~~~

- [ ] **Step 2: Запустить тест и подтвердить FAIL**

Run: `npx vitest run tests/presetMenu.test.ts`

- [ ] **Step 3: Сделать PresetsMenu динамическим**

Порядок меню должен быть точным: `Сохранить панели`, `Сбросить панели`, разделитель, `Продвинутый`, `Базовый`, пользовательские пресеты в порядке создания, разделитель, `Полный сброс`. Встроенные пресеты нельзя удалить или перезаписать. У пользовательского пресета слева от галки поставить `PanelIcon name="cross"` — тот же символ, что используется в поиске на главной. Нажатие крестика не должно одновременно применять строку.

- [ ] **Step 4: Подключить стандартные popup/alert flows**

`Сохранить панели` открывает input-popup. Пустое имя не принимается; максимум 30 символов. Для повторяющегося имени:

- текст о перезаписи существующего пресета;
- кнопки `Отмена` и `Перезаписать`;
- встроенные имена `Продвинутый` и `Базовый` зарезервированы.

Удаление пользователя:

- текст строго `Вы действительно хотите удалить пресет?`;
- кнопки `Отмена` и красная `Удалить`.

`Сбросить панели` вызывает `resetToAdvanced()` и не удаляет пользовательские пресеты. Полный сброс удаляет их через общий `planx-*` reset.

- [ ] **Step 5: Запустить узкие тесты и проверить diff**

Run: `npx vitest run tests/presetMenu.test.ts tests/panelPresetController.test.ts`

Run: `git diff --check -- src/ui/BoardMenu.tsx src/App.tsx src/styles/menus.css src/styles/popups.css tests/presetMenu.test.ts`

Expected: PASS. Коммит не создавать.

---

## Task 8: Финальная узкая проверка и ручная приёмка

**Files:**

- Verify: `tests/panelPresets.test.ts`
- Verify: `tests/panelState.test.ts`
- Verify: `tests/panelPresetController.test.ts`
- Verify: `tests/railLayout.test.ts`
- Verify: `tests/railRegistry.test.ts`
- Verify: `tests/railDrag.test.ts`
- Verify: `tests/presetMenu.test.ts`
- Optional e2e: `tests/e2e/checks/panels.mjs`
- Optional e2e: `tests/e2e/checks/sortable.mjs`

- [ ] **Step 1: Запустить только новые unit-тесты одним вызовом**

Run:

~~~sh
npx vitest run \
  tests/panelPresets.test.ts \
  tests/panelState.test.ts \
  tests/panelPresetController.test.ts \
  tests/railLayout.test.ts \
  tests/railRegistry.test.ts \
  tests/railDrag.test.ts \
  tests/presetMenu.test.ts
~~~

Expected: PASS.

- [ ] **Step 2: Проверить формат diff без тяжёлых прогонов**

Run: `git diff --check`

Expected: без whitespace-ошибок.

- [ ] **Step 3: Показать пользователю локальную версию для ручной проверки**

Проверить глазами:

1. Создание, применение и удаление пользовательского пресета.
2. Подтверждение перезаписи одинакового имени.
3. Снятие галки после ручного resize/drag/scale/glass/dock.
4. Перенос иконки слева направо и обратно только в режиме настройки.
5. Применение пресета, который включает скрытую дополнительную панель.
6. `Сбросить панели` возвращает `Продвинутый`, не удаляя пользовательские пресеты.
7. После перезагрузки пользовательские пресеты и активная раскладка восстанавливаются.
8. `Базовый` отличается от `Продвинутого` только большим масштабом, выключенным стеклом и отсутствием прижатия.

- [ ] **Step 4: Отдельно запросить разрешение на браузерные e2e**

Только после согласия пользователя запустить точечные сценарии `panels` и `sortable`. Полный test/typecheck/build не запускать без отдельного согласия.

- [ ] **Step 5: Передать результат без commit/push**

Перечислить изменённые файлы, результаты реально выполненных проверок и то, что осталось непроверенным. Коммит или push делать только по новой явной просьбе.
