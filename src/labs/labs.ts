import { useSyncExternalStore } from 'react';
import { offlineApp } from '../offline';
import { externalProfile, nicknameOnly } from './profileSource';
import { notePanelChange, type ChangeOptions } from '../ui/panels/signals';
import type { Item } from '../model/types';
import { readJSON, readText, writeJSON, writeText } from '../storage';

/**
 * Features introduced through "Нововведения": optional ones can be switched on and off in settings,
 * while the accepted built-ins stay on and no longer have a switch. Everything they need lives in this
 * folder; the app asks labOn() where a feature changes what it does.
 */
export type LabId = 'boardPreview' | 'participantPhotos' | 'adminInsights' | 'adminEvents' | 'boardActionDemo' | 'welcomeButton' | 'lineSpacing' | 'cylinder' | 'sharedParams' | 'hsb' | 'panelUndo' | 'textContrast' | 'calendar' | 'opinion' | 'todoList' | 'formula' | 'mindLines' | 'mindLineStyle' | 'textOverview' | 'mindLeftAlignment' | 'lasso' | 'instantTips' | 'stylusOnly' | 'penScale' | 'shapeShadow' | 'export' | 'pdf' | 'tidy' | 'lock' | 'lockIcon' | 'search' | 'timer' | 'reactions' | 'laser' | 'follow' | 'cursors' | 'swap' | 'textPush' | 'wishlist' | 'clickThrough' | 'multi' | 'pasteTypography' | 'inlineText' | 'textLink' | 'freezeTextLink' | 'linkAddress' | 'objects' | 'contextMenu' | 'extendedStylePaste' | 'lineTool' | 'boardImport' | 'csvImport' | 'csvExport' | 'comments' | 'zoomBox' | 'align' | 'nib' | 'softEraser' | 'layers' | 'solidTool' | 'history' | 'panelOver' | 'zoomFade' | 'zoomLock' | 'zoomKeys' | 'tableMove' | 'textButton' | 'tableCut' | 'linkJoint' | 'tableLook' | 'imageCrop' | 'imageTheme' | 'boardGrid' | 'linkTool' | 'customize' | 'codeBlock' | 'taskFull' | 'discussion' | 'groups' | 'subDrag' | 'nearGuides' | 'textBox' | 'sideTabs' | 'edgeControls' | 'multiLink' | 'taskHeaderLink' | 'lineEnd' | 'lineGaps' | 'lineTips' | 'tlLinks' | 'call' | 'panelGlide' | 'quickCreate' | 'docx' | 'pollObject' | 'kanban' | 'docPage' | 'docLinks' | 'arrowCopy' | 'frameAround' | 'headerObject' | 'hideItem' | 'tlNewTask' | 'taskLines' | 'piles' | 'tlGrow' | 'finishWithSubtasks' | 'taskCheck' | 'tlDurations' | 'tlScale' | 'headerMore' | 'stillPops' | 'quietPanel' | 'itemLinks' | 'docMd' | 'mdFull' | 'pdfText' | 'mindRingDrag' | 'mindSpread' | 'mindOutline' | 'mindDblEdit' | 'rootPlus' | 'mindOut' | 'suggestCopy' | 'docTable' | 'docMargins' | 'docDrop' | 'stickyPad' | 'pageSwipe' | 'shelfSelection' | 'shelfTrash';

export interface Lab { id: LabId; label: string; icon: string; hint: string; hintOn?: string }

/** In the order they're listed in the menu. `icon` is from the board's icon set. */
export const LABS: Lab[] = [
  { id: 'welcomeButton', label: 'Кнопка «Создать доску»', icon: 'board',
    hint: 'Через 3 секунды после открытия доски «Привет!» появится кнопка. Она создаёт пустую доску в папке «Проекты» и открывает её в текущей вкладке. Во встроенном Plan доска откроется в новой вкладке.' },
  { id: 'lineSpacing', label: 'Межстрочный интервал', icon: 'text', hint: 'В параметрах обычного текста можно менять расстояние между строками с шагом 0,1.' },
  { id: 'cylinder', label: 'Цилиндр', icon: 'database', hint: 'В меню «Фигуры» доступен цилиндр. Обводка меняет внешний контур и верхнюю дугу вместе.' },
  { id: 'sharedParams', label: 'Общие параметры объектов', icon: 'palette', hint: 'Выберите несколько объектов и нажмите «Совпадающие» в параметрах, чтобы изменить общие свойства сразу у всех.' },
  { id: 'hsb', label: 'Цвет в HSB', icon: 'palette', hint: 'В окне «Свой цвет» можно ввести оттенок в градусах, насыщенность и яркость в процентах.' },
  { id: 'mindLineStyle', label: 'Стиль новых веток', icon: 'path', hint: 'Если все линии с одной стороны узла перекрашены и оформлены одинаково, новая линия получит тот же стиль.' },
  { id: 'textOverview', label: 'Текст при отдалении', icon: 'zoom-out', hint: 'Когда буквы становятся слишком мелкими, вместо строк видны полоски той же длины. Так проще ориентироваться на доске.' },
  { id: 'lasso', label: 'Лассо', icon: 'path', hint: 'Нажмите L или выберите «Лассо» в меню по правому клику на холсте, объекте или линии. Обведите объекты. Повторный захват снимает выделение. Удерживайте Shift, чтобы только добавлять объекты к выделению. Достаточно коснуться объекта контуром. Если весь контур проходит внутри фрейма, сам фрейм останется вне выделения.' },
  { id: 'shelfTrash', label: 'Корзина', icon: 'trashcan', hint: 'Перетащите доски и папки на плитку «В корзину». Корзина открывается из меню главной: объекты можно восстановить или удалить местную копию навсегда' },
  { id: 'shelfSelection', label: 'Выделение на главной', icon: 'apps', hint: 'Потяните рамку по пустому месту: папки и доски выделятся вместе. С Shift рамка добавляет новые элементы и снимает выделение с уже выбранных. Перетащите выделенное в папку или дважды нажмите на карточку, чтобы открыть её.' },
  { id: 'export', label: 'Экспорт в PNG', icon: 'cloud-download', hint: 'Скачать доску или выделенное картинкой' },
  { id: 'pdf', label: 'Экспорт в PDF', icon: 'file', hint: 'Скачать доску или выделенное PDF-файлом' },
  { id: 'mindLeftAlignment', label: 'Выравнивание слева в майнд-карте', icon: 'align-items-left', hint: 'В «Конфигурации» центральной темы выключите выравнивание левых ветвей справа, чтобы выровнять их по левому краю' },
  { id: 'mindLines', label: 'Линии майнд-карты', icon: 'path', hint: 'Выделите ветвь, чтобы настроить её линию или вставить в неё текст или объект. Переносите ветвь за узел, чтобы изменить структуру карты' },
  { id: 'tidy', label: 'Авторасположение', icon: 'apps', hint: 'Выравнивает объекты по намеченным рядам и столбцам. Если сетка не видна, создаёт новую. Чтобы изменить расстояние между рядами или столбцами, потяните за маркеры.' },
  { id: 'align', label: 'Выравнивание', icon: 'align-items-left', hint: 'Выбрано несколько: кнопка на нижней панели, по краям и по центру' },
  { id: 'stylusOnly', label: 'Рисование только стилусом', icon: 'pen-nib', hint: 'Ручка, фломастер, смарт-рисование и ластик работают только со стилусом. В этих инструментах пальцами можно выбирать и перемещать объекты, а коротким касанием двумя пальцами — открывать контекстное меню. Остальные инструменты работают как обычно. Чтобы выделить область, выберите стрелку, удерживайте палец на пустом месте полсекунды и проведите по холсту.' },
  { id: 'formula', label: 'Формулы', icon: 'function', hint: 'В меню рисования создавайте формулы с помощью шаблонов, символов или LaTeX. Двойной клик открывает редактирование.' },
  { id: 'penScale', label: 'Точная настройка толщины ручки', icon: 'pen', hint: 'Шкала разделена на три равные части. От 0 до 2 px шаг составляет 0,2 px, от 2 до 6 px — 0,5 px, от 6 до 15 px — 1 px. При 0 px ручка не оставляет следов.' },
  { id: 'shapeShadow', label: 'Тень фигуры', icon: 'layers', hint: 'В параметрах фигуры нажмите «Тень», чтобы настроить размытие, смещение, цвет и прозрачность тени. Тень можно выключить, сохранив настройки.' },
  { id: 'nib', label: 'Перо', icon: 'pen-nib', hint: 'В рисовании: фигура по вершинам; клик по первой — замкнуть, Esc, Enter или двойной клик — линия' },
  { id: 'softEraser', label: 'Круглый ластик', icon: 'eraser', hint: 'Стирает только в пределах круга. Размер ластика можно изменить в меню рисования.' },
  { id: 'textButton', label: 'Кнопка T', icon: 'text', hint: 'На панели выделенного с текстом: T открывает панель шрифта и текста, следующий клик по доске возвращает обычную' },
  { id: 'linkJoint', label: 'Узел на линии', icon: 'path', hint: 'Выделите линию и перетащите на её кружок объект. Его можно двигать вдоль линии. Чтобы снять объект, перетащите его с зажатой клавишей ⌘ на Mac или Ctrl в Windows.' },
  { id: 'tableLook', label: 'Перенос формата ячейки таблицы', icon: 'table', hint: 'Следующая пустая ячейка наследует выравнивание, жирность и размер текста.' },
  { id: 'tableCut', label: 'Удаление строк и столбцов', icon: 'table', hint: 'Выделены целые строки или столбцы таблицы: Delete сначала стирает текст, второй раз — их самих' },
  { id: 'customize', label: 'Режим настройки панелей', icon: 'change-order', hint: 'Включите режим в меню доски, чтобы менять порядок кнопок на панелях. Перетащить кнопку с левой панели на доску можно в любом режиме.' },
  { id: 'boardGrid', label: 'Фон доски', icon: 'apps', hint: 'Добавляет в меню «Интерфейс» выбор фона доски: двойная клетка, клетка, линии, точки или сплошной цвет.' },
  { id: 'discussion', label: 'Обсуждение', icon: 'message', hint: 'Открывайте обсуждение доски кнопкой на дополнительной панели.' },
  { id: 'taskFull', label: 'Сразу раскрывать задачу полностью', icon: 'maximize', hint: 'При открытии задачи сразу видны все поля. У новой задачи на доске сначала открывается описание. Если настройка выключена, существующая задача тоже сначала открывается до описания.' },
  { id: 'codeBlock', label: 'Код', icon: 'code', hint: 'Кнопка на правой панели: блок кода с подсветкой, язык выбирается на панели блока' },
  { id: 'imageTheme', label: 'Картинки в тёмной теме', icon: 'image', hint: 'В параметрах картинки можно включить адаптацию для тёмного холста. Чёрный станет белым, тёмно-серые оттенки станут светлее, а остальные цвета немного приглушатся.' },
  { id: 'imageCrop', label: 'Кроп картинки', icon: 'image', hint: 'Перетащите края рамки, чтобы обрезать картинку, или кружок слева внизу, чтобы скруглить углы. Нажмите Enter или Esc, чтобы применить изменения. Чтобы вернуть скрытые края, снова откройте кроп и растяните рамку.' },
  { id: 'tableMove', label: 'Перестановка в таблице', icon: 'table', hint: 'Двойной клик по таблице: над столбцом и слева от строки под курсором ползунок, потяните, чтобы переставить' },
  { id: 'zoomLock', label: 'Фиксация масштаба', icon: 'lock', hint: 'Удерживайте процент масштаба, чтобы зафиксировать его. Чтобы снять фиксацию, нажмите на процент. Доску можно перемещать в обоих режимах.' },
  { id: 'zoomKeys', label: 'Масштаб по клавишам 1 и 2', icon: 'zoom-in', hint: 'Клавиша 1 показывает всю доску. Клавиша 2 приближает выделение или возвращает масштаб к 100 %, если ничего не выделено.' },
  { id: 'zoomFade', label: 'Мелочи при отдалении', icon: 'zoom-out', hint: 'Реакции, кнопки компонента и счётчики свёрнутых веток пропадают, когда доска сильно отдалена; у выбранного остаются' },
  { id: 'panelOver', label: 'Панель над элементом', icon: 'more-vertical-m', hint: 'Панель выделенного над ним, как панель текста; внизу, если выбранное большое, далеко разбросано, за краем экрана или видны ручки авторасположения' },
  { id: 'solidTool', label: 'Сплошная выбранная иконка', icon: 'palette', hint: 'На левой панели: выбранный инструмент белой сплошной иконкой на синем' },
  { id: 'history', label: 'История', icon: 'receipt', hint: 'Кнопка на правой панели: точки вручную или сами раз в 30 минут; доску можно вернуть к любой' },
  { id: 'layers', label: 'Слои', icon: 'layers', hint: 'Кнопка на правой панели: слои с галочками, скрытое не видно только вам; новое — в выбранный слой' },
  { id: 'lockIcon', label: 'Показывать иконку на заблокированном объекте', icon: 'lock-l', hint: 'Если замок скрыт, нажмите на объект правой кнопкой мыши и выберите «Разблокировать».' },
  { id: 'lock', label: 'Замок', icon: 'lock-l', hint: 'Закреплённое не сдвинуть и не удалить' },
  { id: 'search', label: 'Поиск по доске', icon: 'search', hint: 'Ctrl+F: найти текст на доске' },
  { id: 'timer', label: 'Общий таймер', icon: 'timer', hint: 'Отсчёт, который видят все на доске' },
  { id: 'reactions', label: 'Реакции', icon: 'like', hint: 'Добавляйте отметки «Нравится» и другие реакции к объектам на доске.' },
  { id: 'laser', label: 'Лазерная указка', icon: 'crm-required-consent', hint: 'Нажмите K, чтобы включить указку. Её след исчезает через секунду.' },
  { id: 'follow', label: 'Позвать всех ко мне', icon: 'meeting-point', hint: 'Добавляет кнопку, которая переносит всех участников в ту часть доски, которую вы сейчас видите.' },
  { id: 'cursors', label: 'Курсоры участников', icon: 'person-search', hint: 'Показывает на доске, где находятся курсоры других участников.' },
  { id: 'textPush', label: 'Сдвиг соседних текстовых блоков', icon: 'arrow-down-l', hint: 'Если под текстовым блоком есть другой блок на расстоянии до 16 пикселей, он сдвигается вслед за изменением высоты верхнего блока. Это работает и в экземплярах компонентов.' },
  { id: 'wishlist', label: 'Фидбек', icon: 'gift', hint: 'В меню главной: общий список пожеланий с реакциями' },
  { id: 'comments', label: 'Комментарии', icon: 'message', hint: 'Чтобы оставить комментарий на доске, нажмите кнопку на нижней панели или кликните правой кнопкой мыши' },
  { id: 'boardImport', label: 'Доски извне', icon: 'upload', hint: 'Откройте доску из файла или по адресу. Чтобы добавить доску без открытия, перетащите файл на главную страницу, на папку на ней или в открытую папку.' },
  { id: 'csvExport', label: 'Экспорт в CSV', icon: 'cloud-download', hint: 'В меню «Файл» → «Экспорт» можно сохранить всю доску или выделенные объекты в CSV. Таблицу можно скачать отдельно с сохранением строк и столбцов.' },
  { id: 'csvImport', label: 'Импорт CSV', icon: 'import', hint: 'В меню «Файл» выберите «Импорт», чтобы создать новую доску из CSV Miro или Битрикс24. Объекты расположатся сеткой.' },
  { id: 'linkTool', label: 'Связи инструментом', icon: 'path', hint: 'Точки для связей не у выбранного; кнопка «Связи» на дополнительной панели включает режим связей: у выбранного точки как обычно, наведение на линию или предмет со связями подсвечивает его линии синим, а связанные предметы — рамкой' },
  { id: 'lineTool', label: 'Линии', icon: 'path', hint: 'Чтобы перенести связь на другой объект, потяните за линию со стороны нужного конца.' },
  { id: 'contextMenu', label: 'Контекстное меню объекта', icon: 'more-l', hint: 'Чтобы открыть список действий, коснитесь объекта двумя пальцами, щёлкните по нему правой кнопкой мыши или нажмите троеточие на панели.' },
  { id: 'extendedStylePaste', label: 'Перенос стилей между объектами', icon: 'copy', hint: 'Стиль всегда можно копировать между фреймами, между картинками и между фигурами. Включите эту настройку, чтобы переносить совместимые параметры оформления между разными типами объектов.' },
  { id: 'objects', label: 'Объекты', icon: 'package', hint: 'Кнопка на левой панели (зажмите — меню объектов); первый — таймлайн' },
  { id: 'textContrast', label: 'Автоконтраст текста в тёмной теме', icon: 'text', hint: 'Только на тёмном холсте цвет текста подстраивается под фон фигуры, стикера или фрейма. Выбранный вручную цвет сохраняется.' },
  { id: 'pasteTypography', label: 'Шрифт при вставке', icon: 'text', hint: 'При вставке на холст или в обычный текст сохраняются шрифт и размер. Чтобы использовать оформление места вставки, удерживайте Shift при вставке с клавиатуры.' },
  { id: 'inlineText', label: 'Форматирование фрагментов', icon: 'text', hint: 'В обычном тексте выделите слово или фразу и измените размер, начертание или цвет на панели текста. Без выделения изменение применяется ко всему тексту.' },
  { id: 'linkAddress', label: 'Адрес ссылки в параметрах', icon: 'link', hint: 'Нажмите правой кнопкой мыши на ссылку. Чтобы изменить подпись, выберите «Редактировать текст», а для смены адреса откройте «Параметры». В экземпляре компонента изменения касаются только этой копии.' },
  { id: 'freezeTextLink', label: 'Заморозка ссылок', icon: 'link', hint: 'Нажмите на ссылку правой кнопкой мыши и откройте «Параметры». Замороженную ссылку можно выделять и перемещать как обычный текст.' },
  { id: 'textLink', label: 'Ссылка в тексте', icon: 'link', hint: 'Кнопка-цепочка на панели текста. Ссылку на части текста открывает клик, на всём элементе — Cmd+клик (Ctrl+клик)' },
  { id: 'multi', label: 'Групповое масштабирование', icon: 'group', hint: 'Потяните за общий угол выделения, чтобы изменить размер объектов пропорционально. Удерживайте Shift, чтобы менять ширину и высоту независимо. Кнопка «Т» доступна в обоих режимах.' },
  { id: 'clickThrough', label: 'Клик сквозь', icon: 'layers', hint: 'Медленный повторный клик по выбранному выбирает то, что под ним' },
  { id: 'zoomBox', label: 'Зум рамкой', icon: 'expand-l', hint: 'Держите Z и обведите рамкой: то, что в ней, на весь экран' },
  { id: 'groups', label: 'Группы', icon: 'group', hint: 'Выбрано несколько: кнопка на панели или Cmd+G объединяет их в группу, группы — в группу групп. Клик выбирает группу целиком, двойной клик — уровень внутрь. Выбранная группа: на панели число объектов и «Разгруппировать» (Cmd+Shift+G), по уровню за раз' },
  { id: 'subDrag', label: 'Перетаскивание подзадач', icon: 'check-list', hint: 'В развёрнутой задаче подзадачу можно потянуть вверх или вниз и поставить на другое место' },
  { id: 'nearGuides', label: 'Направляющие по соседним объектам', icon: 'align-left', hint: 'При перетаскивании объект выравнивается по соседям в пределах 200 пикселей на экране. Линии направляющих тянутся только до этих соседей. Удерживайте Shift для выравнивания по всем видимым объектам, а Cmd или Ctrl — для перемещения без направляющих. Если настройка выключена, направляющие появляются только с Shift.' },
  { id: 'textBox', label: 'Текст рамкой', icon: 'text', hint: 'Инструмент «Текст»: протяните рамку — текст переносится по её ширине; её размер меняется за края и уголок, не поместившееся торчит из неё. Клик, как раньше, ставит строку' },
  { id: 'sideTabs', label: 'Полукруги на рамке', icon: 'shape-cross', hint: 'У выбранного на середине сторон рамки шарик выглядывает из-за неё на четверть, с курсором рядом — целый. Клик — копия в эту сторону, даже если там что-то лежит; потяните — линия' },
  { id: 'edgeControls', label: 'Контролы на гранях', icon: 'shape-cross', hint: 'Выберите, что появится при наведении на полукруг. Если настройка включена, на грани появится плюс. Если выключена, за рамкой появится кружок. Нажмите, чтобы создать копию, или потяните, чтобы провести линию.' },
  { id: 'suggestCopy', label: 'Предпросмотр копии', icon: 'shape-cross', hint: 'При наведении на маркер сбоку рамки появляется полупрозрачная копия объекта. После пяти копирований этим способом предпросмотр выключается. Сообщение о выключении можно закрыть кнопкой «Понятно». При перезагрузке предпросмотр снова включается.' },
  { id: 'multiLink', label: 'Несколько линий из одной точки', icon: 'path', hint: 'Потяните за точку на краю выделенного объекта, чтобы провести новую линию. Объект останется выделенным. Чтобы перенести существующую линию, тяните за неё ближе к нужному концу.' },
  { id: 'taskHeaderLink', label: 'Линия от шапки задачи', icon: 'task', hint: 'Линии по бокам раскрытой задачи присоединяются на уровне заголовка. Если выключить настройку, они будут присоединяться к середине боковой стороны.' },
  { id: 'lineEnd', label: 'Линии со свободным концом', icon: 'path', hint: 'Если отпустить конец линии на пустом месте, он останется там. Удерживайте ⌘ или Ctrl, чтобы отключить привязку к объектам при перетаскивании.' },
  { id: 'lineTips', label: 'Наконечники линий', icon: 'path', hint: 'Выберите «Начало» или «Конец» и нажмите на значок наконечника. Нажмите ещё раз, чтобы убрать его. Под шестерёнкой можно изменить масштаб обоих наконечников.' },
  { id: 'lineGaps', label: 'Разрывы на пересечениях', icon: 'path', hint: 'При масштабе 100% отступ у пересечения составляет 3 пикселя с каждой стороны, у объектов — 8 пикселей. Если выключить разрывы в параметрах линии, у объектов останется 2 пикселя. При отдалении отступы уменьшаются.' },
  { id: 'tlLinks', label: 'Угловые линии на таймлайне', icon: 'line-elbow', hint: 'Связь идёт от правого края первого объекта к левому краю второго и поворачивает под прямыми углами. Если второй объект левее, линия проходит снизу.' },
  { id: 'call', label: 'Аудиозвонок', icon: 'phone-up', hint: 'Кнопка звонка на правой панели: все на доске, кто нажал, слышат друг друга. До трёх человек, следующий просится, и любой в звонке может его пустить' },
  { id: 'panelUndo', label: 'Отмена действий с панелями', icon: 'undo-on', hint: 'Команда «Отменить» возвращает панель на прежнее место или закрывает настройки текста, открытые кнопкой «Т».' },
  { id: 'panelGlide', label: 'Плавный переход панели', icon: 'more-vertical-m', hint: 'При смене выделения панель перемещается к новому объекту. Общие кнопки остаются видны, новые появляются на месте. Работает, когда панель расположена над объектом.' },
  { id: 'quickCreate', label: 'Быстрое создание', icon: 'stress', hint: 'Кнопка с молнией в верхней панели открывает поле быстрого ввода.' },
  { id: 'hideItem', label: 'Скрытие объектов', icon: 'crossed-eye', hint: 'Чтобы вернуть скрытый объект, выделите его на прежнем месте щелчком или рамкой и выберите «Показать объект» в меню «Действия».' },
  { id: 'finishWithSubtasks', label: 'Завершать задачу с подзадачами', icon: 'circle-check', hint: 'Нажмите отметку выполнения рядом с заголовком задачи, чтобы отметить все её подзадачи выполненными.' },
  { id: 'taskCheck', label: 'Чекбокс у задачи', icon: 'circle-check', hint: 'В меню задачи пункт «Чекбокс»: снимите галку — кольца-прогресса слева нет, заголовок и всё под ним (описание, подзадачи, люди) встают на его место' },
  { id: 'tlDurations', label: 'Длительности на таймлайне', icon: 'timeline', hint: 'Задачи, свернутые фреймы и прямоугольники на таймлайне — отрезки времени: при смене шага остаются на своих днях от начала до конца (стикеры, иконки, текст и прочее — отметки: только свой день). Задача уже обычной — цветная полоска, название в ней с троеточием, совсем узкая — одна полоска' },
  { id: 'tlScale', label: 'Масштаб таймлайна', icon: 'timeline', hint: 'Правая сторона или уголок таймлайна с зажатой Cmd: шаг меняется плавно, пока тянете (от 0,5x до 8x, ровные 1x, 2x, 4x и 6x чуть притягивают), дни шире или уже, их столько же, всё на нём едет со своими днями' },
  { id: 'headerMore', label: 'Меню у заголовков таймлайна и канбана', icon: 'more', hint: 'Троеточие рядом с заголовком выделяет таймлайн или канбан и открывает его панель. Пока курсор находится вне панели, она полупрозрачна.' },
  { id: 'instantTips', label: 'Подсказки без задержки', icon: 'clock-l',
    hint: 'Первая подсказка на панели появляется через секунду, остальные — сразу.', hintOn: 'Подсказки появляются сразу при наведении на кнопку.' },
  { id: 'stillPops', label: 'Панели без сдвига', icon: 'layers', hint: 'Панели появляются плавно на месте. Выпадающие меню появляются без сдвига при любом положении переключателя.' },
  { id: 'quietPanel', label: 'Тихая панель', icon: 'layers', hint: 'Панель выделенного появляется полупрозрачной; стоит навести на неё — она вся, пока не выберете другое' },
  { id: 'stickyPad', label: 'Стопка стикеров', icon: 'collection', hint: 'Зажмите кнопку стикера на левой панели — «Стопка стикеров». Потяните из середины стопки — оторвётся новый стикер её цвета и сразу откроется для текста; за край стопка двигается, клик выделяет её (цвет на панели)' },
  { id: 'docLinks', label: 'Ссылки внутри документа', icon: 'link', hint: 'Чтобы скопировать ссылку на текст, выделите его и в меню «Действия» выберите «Ссылка на текст». Без выделения «Ссылка на объект» запомнит открытую страницу. Вставьте адрес через «Ссылка». Нажмите на ссылку в тексте или оглавлении, чтобы перелистнуть документ. Можно также указать #название-раздела или #page=3.' },
  { id: 'pageSwipe', label: 'Перелистывание документа', icon: 'file', hint: 'Выберите документ: клик по левому полю листает назад, по правому — вперёд. Двойной клик открывает редактирование, перетаскивание перемещает документ. Можно также зажать правую кнопку на листе и провести влево для следующей страницы или вправо для предыдущей. Текст плавно сменяется; клик правой кнопкой открывает меню' },
  { id: 'docDrop', label: 'Файлы в документ', icon: 'file', hint: 'Перетащите на доску файл .md, .txt, .html или .rtf — он станет «Документом», который сразу можно редактировать: Markdown с заголовками, списками и кодом, RTF с жирным и курсивом. Несколько файлов — листы рядом' },
  { id: 'docMargins', label: 'Поля документа', icon: 'file', hint: 'Выделите лист «Документа» и нажмите на панели кнопку полей: на краях листа появятся треугольники. Тяните их (или пунктирные линии) — поля меняются по миллиметру, текст сразу перестраивается' },
  { id: 'docTable', label: 'Таблица в документе', icon: 'table', hint: 'Перетащите таблицу на лист «Документа» — она встанет в текст между абзацами и раздвинет его на свою высоту; вытащите за лист — снова отдельная. Или «Стиль» → «Таблица» при наборе. Двигается, копируется и удаляется вместе с листом, ячейки правятся как обычно' },
  { id: 'docMd', label: 'Markdown в документе', icon: 'file', hint: 'В «Документе» доступны заголовки до шестого уровня, цитаты, блоки и фрагменты кода, разделители и списки с отметками. Используйте панель текста или вводите разметку Markdown. Например, «# » создаёт заголовок, «> » — цитату, «- » — список, «[]» — список с отметками, «---» — разделитель, а «```» — блок кода. Чтобы вставить код в строку, окружите его обратными кавычками. Tab делает пункт списка вложенным, Shift+Tab возвращает его на предыдущий уровень.' },
  { id: 'mdFull', label: 'Markdown полностью', icon: 'file', hint: 'Файл .md открывается в «Документе», как в Obsidian и на GitHub: таблицы становятся нашими таблицами (длинная — по странице, с шапкой на каждой), ссылки — ссылками, код в блоках подсвечен цветами, под заголовками отступ. Сохранённый в Markdown — всё обратно как было' },
  { id: 'pdfText', label: 'PDF с текстом', icon: 'file', hint: '«Документ» → «Скачать» → PDF: сразу окно сохранения файла. В PDF настоящий текст — его можно выделить, скопировать и найти поиском, ссылки нажимаются; страницы те же, что на листе, строка в строку. Выключено — как раньше, PDF картинками страниц' },
  { id: 'mindRingDrag', label: 'Перенос ветки за кольцо', icon: 'branch', hint: 'Перетащите ветку майнд-карты за кольцо к другой теме, чтобы присоединить к ней всю ветку. Для сворачивания ветки нажмите на кольцо.' },
  { id: 'mindSpread', label: 'Выравнивать ветви после добавления узлов', icon: 'branch', hint: 'Когда вы добавляете узлы кнопками «+» до или после выбранной темы, ветви выравниваются после щелчка по холсту или другому объекту. При добавлении клавишей Enter ветви выравниваются сразу.' },
  { id: 'mindOut', label: 'Увеличивать отступ у разветвлённых тем', icon: 'branch', hint: 'При добавлении узла кнопкой «+» или клавишей Enter дочерние узлы и соседние ветви того же уровня могут отодвинуться, чтобы линии к крайним узлам были менее крутыми.' },
  { id: 'rootPlus', label: 'Плюсы центральной темы всегда', icon: 'branch', hint: 'Пока у центральной темы нет веток, кнопки «+» видны без выделения и наведения. После добавления первой ветки они появляются по клику. Во время редактирования текста кнопки скрыты.' },
  { id: 'mindDblEdit', label: 'Текст майнд-карты двойным кликом', icon: 'branch', hint: 'Щелчок по элементу майнд-карты выделяет его и показывает кнопки «+». Двойной щелчок открывает текст для редактирования и скрывает кнопки. При наведении они не появляются.' },
  { id: 'mindOutline', label: 'Оформление майнд-карты', icon: 'branch', hint: 'Обводку узла можно задать в палитре. Цветные элементы включаются в конфигурации центральной темы.' },
  { id: 'itemLinks', label: 'Ссылка на объект', icon: 'link', hint: 'В меню объекта по правому клику — «Ссылка на объект»: ссылка копируется. Вставьте её в текст стикера: клик по ней показывает этот объект на доске и выделяет его' },
  { id: 'tlGrow', label: 'Таймлайн растёт', icon: 'timeline', hint: 'Копия того, что на таймлайне (шарик, Alt и стрелка, «Дублировать»), вылетевшая за его край, остаётся на нём: таймлайн раздвигается под неё с небольшим отступом, как канбан' },
  { id: 'piles', label: 'Кучки', icon: 'layers', hint: 'Фрейм, канбан или таймлайн со всем, что в нём, и титулом — одно целое: рисуются подряд (чужое либо над всей кучкой, либо под), «На слой выше/ниже» двигает всю кучку, скрываются, выравниваются, удаляются, копируются и приближаются (клавиша 2) целиком' },
  { id: 'taskLines', label: 'Заголовок задачи до трёх строк', icon: 'task', hint: 'Длинный заголовок переносится на две или три строки, а цветная область подстраивается под его высоту. В меню задачи можно выбрать «Заголовок в одну строку».' },
  { id: 'tlNewTask', label: 'Быстрое добавление задач на таймлайн', icon: 'timeline', hint: 'На пустом таймлайне кнопка «Создать задачи» добавляет две связанные задачи и сразу предлагает ввести название первой. Если сегодняшней даты нет на шкале, первая задача появится у её начала.' },
  { id: 'todoList', label: 'Список дел в объектах', icon: 'complete-task-list', hint: 'В «Объектах» выберите «Список дел». Наведите курсор на строку или плюс. Enter переходит к следующему пункту или создаёт новый. После возврата по Shift+Tab клавиша Enter вставляет новые пункты перед следующим. Для переноса строки нажмите ⌘+Enter или Ctrl+Enter. В меню строки можно добавить заголовок или подпункт. В меню строки с плюсом можно добавить страницу, если на текущей есть восемь пунктов или больше. Там же можно удалить любую страницу, кроме первой. Перетаскивайте пункт за текст или кружок. Сдвиньте его вправо, чтобы сделать подпунктом, или влево, чтобы поднять на уровень выше. Синяя линия показывает место вставки. Чтобы добавить подпункт в конец ветки, отпустите его в центре нужной строки. Задержитесь над свёрнутой веткой, чтобы раскрыть её. Перетащите надпись с числом подпунктов, чтобы перенести их вместе без родительского пункта. Команда «Удалить» и перетаскивание за пределы списка удаляют пункт со всеми подпунктами.' },
  { id: 'headerObject', label: 'Титул в объектах', icon: 'headlines', hint: 'В «Объектах» — титул: иконка, заголовок и описание под ним. Двойной клик по иконке меняет её. Новые таймлайн и канбан ставятся с титулом над ними' },
  { id: 'frameAround', label: 'Фрейм вокруг выделения', icon: 'board', hint: 'Выделите объекты и нажмите «Фрейм» или клавишу F. Фрейм сразу появится вокруг выделения.' },
  { id: 'arrowCopy', label: 'Копия стрелками', icon: 'duplicate', hint: 'Alt и стрелка — копия выбранного в эту сторону (за тем, что там уже стоит). Карточка канбана копируется в свой столбец под собой или над собой, стрелками вбок — в соседний' },
  { id: 'docPage', label: 'Документ', icon: 'file', hint: 'Кнопка «Документ» на левой панели: лист A4 с полями по ГОСТу. Текст печатается как в стикере и переходит на следующую страницу; под листом переключатель страниц (до ста; клик по номеру — перейти к странице)' },
  { id: 'calendar', label: 'Календарь в объектах', icon: 'calendar', hint: 'Выберите месяц в параметрах календаря. Дважды нажмите на ячейку, чтобы добавить заметку.' },
  { id: 'kanban', label: 'Канбан в объектах', icon: 'kanban', hint: 'В «Объектах» — канбан: стадии сверху и колонки под ними. Задачи и прямоугольники встают в колонку, куда их отпустили, друг под другом; раскрытая задача раздвигает соседей' },
  { id: 'opinion', label: 'Мнение в объектах', icon: 'quantity', hint: 'Перетащите кружок на шкалу или в любое место на доске. Чтобы убрать кружок, перетащите его обратно. В параметрах объекта можно включить фотографии участников.' },
  { id: 'pollObject', label: 'Голосование в объектах', icon: 'like', hint: 'В «Объектах» — голосование: вопрос и варианты; каждый выбирает один или несколько, и сразу видно, сколько у какого. Поставивший может его отредактировать' },
  { id: 'docx', label: 'Документы Word', icon: 'file', hint: 'Перетащите .docx на доску или выберите его кнопкой картинки: на доске видна первая страница, двойной клик открывает документ целиком (только просмотр)' },
  { id: 'swap', label: 'Замена двойным кликом', icon: 'repeat', hint: 'Двойной клик по эмодзи или иконке: выбрать другую на её место, и в копии компонента тоже' },
];

if (import.meta.env?.DEV && !offlineApp && typeof location !== 'undefined' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  LABS.push({ id: 'boardPreview', label: 'Настройка тёмной темы', icon: 'palette',
    hint: 'На главной нажмите правой кнопкой мыши на слоган или откройте меню. На доске выберите «Интерфейс» в меню. Изменения видны только вам.' });
}

// This experiment belongs to one local test board only.
export const ACTION_DEMO_ID = import.meta.env?.DEV ? 'e531dde947a5' : null;
if (ACTION_DEMO_ID && typeof location !== 'undefined' && new URLSearchParams(location.search).get('board') === ACTION_DEMO_ID) {
  LABS.push({ id: 'boardActionDemo', label: 'Кнопка на тестовой доске', icon: 'board',
    hint: 'Кнопка на тестовой доске открывает новую пустую доску в той же папке. Исходная доска сохраняется.' });
}

export const localShelfAvailable = import.meta.env?.DEV && !offlineApp && !import.meta.env.VITE_SYNC_URL &&
  typeof location !== 'undefined' && location.protocol === 'http:' &&
  ['localhost', '127.0.0.1'].includes(location.hostname) && location.port === import.meta.env.PLAN_LOCAL_SHELF_PORT;
export const ADMIN_LABS: Lab[] = nicknameOnly ? [
  { id: 'adminInsights', icon: 'person', label: 'Карточка активности',
    hint: 'В разделе «О программе» администратор может нажать на имя посетителя и посмотреть статистику его действий.' },
  { id: 'adminEvents', icon: 'history', label: 'Журнал ограничений',
    hint: 'Показывает администратору последние заморозки и снятые ограничения в разделе «О программе».' },
] : [];
if (externalProfile) LABS.push({
  id: 'participantPhotos', icon: 'person', label: 'Фото участников',
  hint: 'В панели участников доски показываются инициалы.',
  hintOn: 'В панели участников доски показываются фото из профиля. Если фото нет, видны инициалы.',
});
LABS.push(...ADMIN_LABS);
// Local browser testing only. Respect an opt-out saved by the former switch.
export const sharedShelfOn = () => localShelfAvailable && !readJSON<string[]>('planx-labs')?.includes('sharedShelf');

/** Accepted features: kept on after a reload and no longer shown as experiments in settings. */
export const BUILT_IN_LABS: readonly LabId[] = [
  'swap', 'docPage', 'kanban', 'pollObject', 'docx', 'arrowCopy', 'headerObject', 'piles', 'itemLinks', 'mdFull',
  'stickyPad', 'pageSwipe', 'tlScale', 'tlDurations', 'taskCheck', 'call', 'sideTabs', 'groups', 'subDrag', 'textBox',
  'zoomBox', 'clickThrough', 'textLink', 'linkTool', 'lineTool', 'lineGaps', 'wishlist', 'comments', 'boardImport', 'lock', 'search', 'timer',
  'history', 'panelOver', 'solidTool', 'zoomFade', 'tableMove', 'layers', 'textButton', 'linkJoint', 'tableCut', 'nib',
  'shelfTrash', 'tlGrow', 'rootPlus', 'mindOutline', 'mindDblEdit', 'pdfText', 'align', 'shelfSelection', 'pdf', 'export',
  'docMargins', 'docTable', 'docDrop', 'objects', 'imageCrop', 'codeBlock',
  'boardGrid', 'zoomKeys', 'zoomLock', 'customize', 'contextMenu',
  'lineTips', 'softEraser', 'frameAround', 'lasso', 'penScale', 'shapeShadow', 'formula', 'tidy',
  'hideItem', 'taskLines', 'taskFull', 'mindLines', 'mindLeftAlignment', 'tlNewTask', 'docMd', 'docLinks',
  'todoList', 'calendar', 'csvImport', 'reactions', 'discussion', 'hsb', 'cylinder',
];
const builtIn = new Set<LabId>(BUILT_IN_LABS);

/** Retired experiments: hidden from settings and restored to off after a reload. */
export const REMOVED_OFF_LABS: readonly LabId[] = ['quietPanel', 'headerMore'];
const removedOff = new Set<LabId>(REMOVED_OFF_LABS);
// Admin preferences are local to the administrator and never travel in a shared preset.
export const SETTINGS_LABS: Lab[] = LABS.filter(lab => !builtIn.has(lab.id) && !removedOff.has(lab.id) && !ADMIN_LABS.includes(lab));

export const PRESET_LABS = SETTINGS_LABS;
const KEY = 'planx-labs';

/** Those that show up switched off, till they're switched on (which is kept apart, under ON_KEY). */
const START_OFF: LabId[] = ['instantTips', 'extendedStylePaste', 'panelGlide', 'quietPanel', 'multi', 'quickCreate', 'follow', 'laser', 'headerMore', 'stillPops', 'lineEnd', 'taskHeaderLink', 'nearGuides'];
if (!offlineApp) START_OFF.push('stylusOnly');
export const defaultLabOn = (id: LabId): boolean => !START_OFF.includes(id) && !removedOff.has(id);
const ON_KEY = 'planx-labs-on';
const onFirst = new Set<LabId>(readJSON<LabId[]>(ON_KEY) ?? []);
// Earlier versions stored a manual choice separately from the first three visits.
const legacyTips = 'planx-tooltip-immediate';
if (readJSON<boolean>(legacyTips) === true) onFirst.add('instantTips');
/** What's switched off; anything not listed is on, so a new feature shows up switched on (but START_OFF). */
const savedOff = readJSON<(LabId | 'starterLanguage')[]>(KEY) ?? [];
// Reset the per-visit copy suggestion before an active preset restores its saved value.
const keptOff = savedOff.filter((id): id is LabId => id !== 'starterLanguage' && id !== 'suggestCopy' && !builtIn.has(id));
const normalizedOff = [...new Set<LabId>([...keptOff, ...REMOVED_OFF_LABS])];
if (JSON.stringify(normalizedOff) !== JSON.stringify(savedOff)) writeJSON(KEY, normalizedOff);
const off = new Set<LabId>([...normalizedOff, ...START_OFF.filter((id) => !onFirst.has(id))]);

let snapshot: Record<LabId, boolean> = makeSnapshot();
const listeners = new Set<() => void>();

function makeSnapshot(): Record<LabId, boolean> {
  return Object.fromEntries(LABS.map((l) => [l.id, !off.has(l.id)])) as Record<LabId, boolean>;
}

export function labOn(id: LabId): boolean {
  return !off.has(id);
}

export function setLab(id: LabId, on: boolean): void {
  setLabs([[id, on]]);
}

/** Restore a group in one write and one notification, including switches that start off. */
export function setLabs(values: [LabId, boolean][], options?: ChangeOptions): void {
  if (!values.length) return;
  for (const [id, on] of values) {
    if (on) off.delete(id); else off.add(id);
    if (START_OFF.includes(id)) {
      if (on) onFirst.add(id); else onFirst.delete(id);
    }
  }
  writeJSON(KEY, [...off]);
  writeJSON(ON_KEY, [...onFirst]);
  if (values.some(([id]) => id === 'instantTips')) writeText(legacyTips, null);
  snapshot = makeSnapshot();
  listeners.forEach((fn) => fn());
  if (values.some(([id]) => PRESET_LABS.some(l => l.id === id))) notePanelChange(options);
}

export function subscribeLabs(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Which features are on, for React. */
export function useLabs(): Record<LabId, boolean> {
  return useSyncExternalStore(subscribeLabs, () => snapshot);
}

/** Whether an item is locked in place (and the lock is switched on). */
export const isLocked = (it: Item | undefined): boolean => !!it?.lock && labOn('lock');
export const hiddenLock = (it: Item | undefined): boolean => isLocked(it) && !labOn('lockIcon');

/** Whether an item stays where it is, not to be moved or deleted: locked itself, or in a frame (a
 *  timeline, a group) that's locked, or in one in it. */
export function heldInPlace(it: Item | undefined, items: Item[]): boolean {
  if (!labOn('lock')) return false;
  const seen = new Set<string>();
  for (let cur = it; cur && !seen.has(cur.id); cur = items.find((f) => f.members?.includes(cur!.id))) {
    if (cur.lock) return true;
    seen.add(cur.id);
  }
  return false;
}

/** This browser's own id, for telling whose reaction is whose (the people's ids change each visit). */
export function myId(): string {
  // (Kept once read: the same all along, where nothing's kept in the browser too.)
  if (ownId) return ownId;
  let id = readText('planx-labs-id');
  if (!id) {
    id = Math.random().toString(36).slice(2, 12);
    writeText('planx-labs-id', id);
  }
  return (ownId = id);
}
let ownId: string | null = null;
