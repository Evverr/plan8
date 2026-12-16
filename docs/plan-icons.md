# Иконки Plan

16 декабря 2026 · Общие исходники версий 5188 и 5191

В интерфейсе используются **192 SVG-файла**. На вкладке «Иконки» доступно **411 значков**. Из них 45 также используются в интерфейсе. Всего в списке **558 разных файлов**.

Для замены иконки найди действие через ⌘F и нажми на имя файла. Если названия совпадают, сверь название набора в последней колонке. Например, у поиска на главной и поиска по доске разные файлы `search.svg`.

## Разделы

- [Главная и меню доски](#главная-и-меню-доски)
- [Панели доски и навигация](#панели-доски-и-навигация)
- [Инструменты и объекты](#инструменты-и-объекты)
- [Рисование и фигуры](#рисование-и-фигуры)
- [Выделение и действия с объектами](#выделение-и-действия-с-объектами)
- [Текст и форматирование](#текст-и-форматирование)
- [Линии и наконечники](#линии-и-наконечники)
- [Значки внутри объектов и окон](#значки-внутри-объектов-и-окон)
- [Иконки для вставки на доску](#иконки-для-вставки-на-доску)

Список составлен по исходникам. Показаны основные места использования. Одинаковый файл в нескольких местах учитывается один раз. Варианты с заливкой отмечены словом `solid`.

Отдельно от SVG приложение рисует часть кнопок и маркеров на холсте. Эмодзи, дудлы, логотипы, декоративные детали папок и запасные файлы в каталог не входят. Например, кот на панели берётся из [набора эмодзи](../src/emoji/emoji.ts).

## Главная и меню доски

| Где используется | Файл | Набор |
|---|---|---|
| Главное меню на главной | [`menu.svg`](../src/shelf/assets/menu.svg) | Главная |
| Домой | [`home.svg`](../src/ui/panel-icons/home.svg) | Панели |
| Профиль | [`person.svg`](../src/ui/panel-icons/person.svg) | Панели |
| Настройки на главной и на доске | [`service.svg`](../assets/icons/service.svg) | Общая библиотека |
| Настройка AI | [`ai-stars.svg`](../assets/icons/ai-stars.svg) | Общая библиотека |
| Помощь и справка в диалогах | [`question.svg`](../src/ui/panel-icons/question.svg) | Панели |
| Фидбек | [`message.svg`](../src/ui/panel-icons/message.svg) | Панели |
| О программе | [`info-circle.svg`](../assets/icons/info-circle.svg) | Общая библиотека |
| Корзина, удаление в истории и слоях | [`trashcan.svg`](../src/ui/panel-icons/trashcan.svg) | Панели |
| Смена языка | [`earth.svg`](../assets/icons/earth.svg) | Общая библиотека |
| Лупа в полях поиска | [`search.svg`](../src/shelf/assets/search.svg) | Главная |
| Переход в цепочке папок | [`arrow-right.svg`](../src/shelf/assets/arrow-right.svg) | Главная |
| Новая папка | [`folder-plus.svg`](../src/shelf/assets/folder-plus.svg) | Главная |
| Новая доска | [`page-plus.svg`](../src/shelf/assets/page-plus.svg) | Главная |
| Троеточие · меню папки | [`folder-more.svg`](../src/shelf/assets/folder-more.svg) | Главная |
| Троеточие · меню карточки доски | [`more.svg`](../src/shelf/assets/more.svg) | Главная |
| Избранное на карточке доски и звезда в фигурах | [`star.svg`](../src/ui/panel-icons/star.svg) | Панели |
| Лайк в фидбеке | [`like.svg`](../src/ui/panel-icons/like.svg) | Панели |
| Главное меню внутри доски | [`burger.svg`](../src/ui/panel-icons/burger.svg) | Панели |
| Поделиться | [`forward.svg`](../assets/icons/forward.svg) | Общая библиотека |
| Файл | [`file-with-check-2.svg`](../assets/icon-set/file-with-check-2.svg) | Дополнительный набор |
| Сохранить как… | [`download.svg`](../assets/icons/download.svg) | Общая библиотека |
| Загрузить доску | [`upload.svg`](../assets/icons/upload.svg) | Общая библиотека |
| Недавнее | [`clock-l.svg`](../assets/icons/clock-l.svg) | Общая библиотека |
| Импорт | [`import.svg`](../assets/icons/import.svg) | Общая библиотека |
| Экспорт | [`export.svg`](../assets/icons/export.svg) | Общая библиотека |
| Интерфейс | [`template-task.svg`](../assets/icons/template-task.svg) | Общая библиотека |
| Очистить доску | [`circle-cross.svg`](../src/ui/panel-icons/circle-cross.svg) | Панели |

## Панели доски и навигация

| Где используется | Файл | Набор |
|---|---|---|
| Отменить | [`undo-on.svg`](../src/ui/panel-icons/undo-on.svg) | Панели |
| Вернуть | [`redo-on.svg`](../src/ui/panel-icons/redo-on.svg) | Панели |
| Помощник AI | [`ai-two-stars.svg`](../src/ui/panel-icons/ai-two-stars.svg) | Панели |
| Помощник AI после завершения работы в фоне | [`ai-two-stars-solid.svg`](../assets/icon-set/ai-two-stars-solid.svg) | Дополнительный набор |
| Быстрое создание | [`stress.svg`](../src/ui/panel-icons/stress.svg) | Панели |
| Поиск по доске | [`search.svg`](../src/ui/panel-icons/search.svg) | Панели |
| Слои | [`layers.svg`](../src/ui/panel-icons/layers.svg) | Панели |
| История доски | [`receipt.svg`](../assets/icons/receipt.svg) | Общая библиотека |
| Общий таймер | [`timer.svg`](../src/ui/panel-icons/timer.svg) | Панели |
| Обсуждение | [`messenger.svg`](../src/ui/panel-icons/messenger.svg) | Панели |
| Аудиозвонок | [`phone-up.svg`](../src/ui/panel-icons/phone-up.svg) | Панели |
| Линия в инструментах и режим «Связи» на правой панели | [`path.svg`](../src/ui/panel-icons/path.svg) | Панели |
| Активные связи или инструмент линии | [`path-solid.svg`](../src/ui/panel-icons/path-solid.svg) | Панели |
| Инструмент «Код» и код в документе | [`code.svg`](../src/ui/panel-icons/code.svg) | Панели |
| Лазерная указка | [`crm-required-consent.svg`](../src/ui/panel-icons/crm-required-consent.svg) | Панели |
| Позвать всех ко мне | [`meeting-point.svg`](../src/ui/panel-icons/meeting-point.svg) | Панели |
| Карта доски | [`location.svg`](../src/ui/panel-icons/location.svg) | Панели |
| Отдалить | [`zoom-out.svg`](../src/ui/panel-icons/zoom-out.svg) | Панели |
| Приблизить | [`zoom-in.svg`](../src/ui/panel-icons/zoom-in.svg) | Панели |
| Показать всё | [`screen.svg`](../src/ui/panel-icons/screen.svg) | Панели |
| Комментарии | [`note-comment.svg`](../assets/icons/note-comment.svg) | Общая библиотека |
| Активный режим комментариев | [`note-comment-solid.svg`](../assets/icons/note-comment-solid.svg) | Общая библиотека |
| Троеточие на свёрнутой панели инструментов | [`more.svg`](../src/ui/panel-icons/more.svg) | Панели |
| Троеточие · меню объекта, дополнительные параметры линий и меню отзыва | [`more-vertical.svg`](../src/ui/panel-icons/more-vertical.svg) | Панели |
| Сворачивание панели, переходы в меню, выбор года в календаре и возврат из форматирования | [`chevron-left.svg`](../src/ui/panel-icons/chevron-left.svg) | Панели |
| Раскрытие списка и выбор сортировки | [`chevron-down.svg`](../src/ui/panel-icons/chevron-down.svg) | Панели |
| Раскрытие параметров текста и списка языков кода | [`drop.svg`](../src/ui/panel-icons/drop.svg) | Панели |
| Галочка выбора языка, пункта меню или параметра задачи | [`check-m.svg`](../src/ui/panel-icons/check-m.svg) | Панели |
| Закрытие окон и очистка поля поиска | [`cross.svg`](../src/ui/panel-icons/cross.svg) | Панели |
| Параметры рисования, фигур и наконечников | [`settings.svg`](../src/ui/panel-icons/settings.svg) | Панели |

## Инструменты и объекты

| Где используется | Файл | Набор |
|---|---|---|
| Выбор | [`cursor.svg`](../src/ui/panel-icons/cursor.svg) | Панели |
| Рука | [`hand.svg`](../src/ui/panel-icons/hand.svg) | Панели |
| Стикер | [`sticker.svg`](../src/ui/panel-icons/sticker.svg) | Панели |
| Выбранный стикер | [`sticker-solid.svg`](../src/ui/panel-icons/sticker-solid.svg) | Панели |
| Стопка стикеров | [`collection.svg`](../src/ui/panel-icons/collection.svg) | Панели |
| Вставка текста и кнопка «Т» на панели объекта | [`text.svg`](../src/ui/panel-icons/text.svg) | Панели |
| Задача и чекбокс списка в документе | [`circle-check.svg`](../src/ui/panel-icons/circle-check.svg) | Панели |
| Выбранная задача | [`circle-check-solid.svg`](../src/ui/panel-icons/circle-check-solid.svg) | Панели |
| Таблица и авторасположение в ряд или столбец | [`columns.svg`](../src/ui/panel-icons/columns.svg) | Панели |
| Выбранная таблица | [`columns-solid.svg`](../src/ui/panel-icons/columns-solid.svg) | Панели |
| Майнд-карта | [`branch.svg`](../src/ui/panel-icons/branch.svg) | Панели |
| Выбранная майнд-карта | [`branch-solid.svg`](../src/ui/panel-icons/branch-solid.svg) | Панели |
| Документ | [`file.svg`](../src/ui/panel-icons/file.svg) | Панели |
| Фрейм | [`frame.svg`](../src/ui/panel-icons/frame.svg) | Панели |
| Картинка | [`image.svg`](../src/ui/panel-icons/image.svg) | Панели |
| Аудиозаметка и микрофон в звонке | [`microphone.svg`](../src/ui/panel-icons/microphone.svg) | Панели |
| Эмодзи, стикеры и иконки | [`smile.svg`](../src/ui/panel-icons/smile.svg) | Панели |
| Открытый выбор эмодзи, стикеров и иконок | [`smile-solid.svg`](../src/ui/panel-icons/smile-solid.svg) | Панели |
| Объекты | [`package.svg`](../src/ui/panel-icons/package.svg) | Панели |
| Активная кнопка «Объекты» | [`package-solid.svg`](../src/ui/panel-icons/package-solid.svg) | Панели |
| Таймлайн и его заголовок | [`timeline.svg`](../assets/icons/timeline.svg) | Общая библиотека |
| Голосование | [`like.svg`](../assets/icons/like.svg) | Общая библиотека |
| Канбан, его заголовок и исходный значок титула | [`kanban.svg`](../assets/icons/kanban.svg) | Общая библиотека |
| Календарь и дата задачи | [`calendar.svg`](../assets/icons/calendar.svg) | Общая библиотека |
| Титул | [`headlines.svg`](../assets/icons/headlines.svg) | Общая библиотека |
| Список дел | [`complete-task-list.svg`](../assets/icons/complete-task-list.svg) | Общая библиотека |
| Карточка | [`topic.svg`](../src/ui/panel-icons/topic.svg) | Панели |
| Пользовательский объект в меню «Объекты» и значок компонента на холсте | [`component.svg`](../assets/icons/component.svg) | Общая библиотека |
| «Мои объекты» и «Объекты документа» | [`package.svg`](../assets/icons/package.svg) | Общая библиотека |

## Рисование и фигуры

| Где используется | Файл | Набор |
|---|---|---|
| Ручка и смена фотографии в профиле | [`pen.svg`](../src/ui/panel-icons/pen.svg) | Панели |
| Маркер для рисования | [`highlighter.svg`](../src/ui/panel-icons/highlighter.svg) | Панели |
| Ластик | [`eraser.svg`](../src/ui/panel-icons/eraser.svg) | Панели |
| Перо | [`pen-nib.svg`](../src/ui/panel-icons/pen-nib.svg) | Панели |
| Выбранное перо | [`pen-nib-solid.svg`](../src/ui/panel-icons/pen-nib-solid.svg) | Панели |
| Смарт-рисование | [`design.svg`](../assets/icons/design.svg) | Общая библиотека |
| Формулы | [`function.svg`](../src/ui/panel-icons/function.svg) | Панели |
| Прямоугольник | [`landscape.svg`](../src/ui/panel-icons/landscape.svg) | Панели |
| Выбранный прямоугольник | [`landscape-solid.svg`](../src/ui/panel-icons/landscape-solid.svg) | Панели |
| Эллипс | [`ellipse.svg`](../src/ui/panel-icons/ellipse.svg) | Панели |
| Облако | [`shape-cloud.svg`](../src/ui/panel-icons/shape-cloud.svg) | Панели |
| Треугольник | [`triangle.svg`](../src/ui/panel-icons/triangle.svg) | Панели |
| Ромб | [`rhombus.svg`](../src/ui/panel-icons/rhombus.svg) | Панели |
| Пятиугольник | [`pentagon.svg`](../src/ui/panel-icons/pentagon.svg) | Панели |
| Выбранная звезда | [`star-solid.svg`](../src/ui/panel-icons/star-solid.svg) | Панели |
| Шестиугольник | [`hexagon.svg`](../src/ui/panel-icons/hexagon.svg) | Панели |
| Параллелограмм | [`parallelogram.svg`](../src/ui/panel-icons/parallelogram.svg) | Панели |
| Трапеция | [`trapezoid.svg`](../src/ui/panel-icons/trapezoid.svg) | Панели |
| Стрелка | [`arrow.svg`](../src/ui/panel-icons/arrow.svg) | Панели |
| Крест | [`shape-cross.svg`](../src/ui/panel-icons/shape-cross.svg) | Панели |
| Диагональная линия в фигурах | [`shape-line.svg`](../src/ui/panel-icons/shape-line.svg) | Панели |

## Выделение и действия с объектами

| Где используется | Файл | Набор |
|---|---|---|
| Палитра объекта | [`palette.svg`](../src/ui/panel-icons/palette.svg) | Панели |
| Отключение текста в фигуре | [`text-off.svg`](../src/ui/panel-icons/text-off.svg) | Панели |
| На слой выше | [`to-front.svg`](../src/ui/panel-icons/to-front.svg) | Панели |
| На слой ниже | [`to-back.svg`](../src/ui/panel-icons/to-back.svg) | Панели |
| Дублирование объекта или заголовка списка дел | [`duplicate.svg`](../src/ui/panel-icons/duplicate.svg) | Панели |
| Сгруппировать | [`group.svg`](../src/ui/panel-icons/group.svg) | Панели |
| Разгруппировать | [`ungroup.svg`](../src/ui/panel-icons/ungroup.svg) | Панели |
| Закрытый замок на панели выделения | [`lock-l.svg`](../src/ui/panel-icons/lock-l.svg) | Панели |
| Открытый замок на панели выделения | [`unlock-l.svg`](../src/ui/panel-icons/unlock-l.svg) | Панели |
| Реакции на объект | [`heart.svg`](../src/ui/panel-icons/heart.svg) | Панели |
| Переход к компоненту или его редактирование | [`component.svg`](../src/ui/panel-icons/component.svg) | Панели |
| Отвязка экземпляра или заголовка | [`component-off.svg`](../src/ui/panel-icons/component-off.svg) | Панели |
| Привязки при изменении размера компонента | [`constraints.svg`](../src/ui/panel-icons/constraints.svg) | Панели |
| Замена элемента в группе или компоненте | [`flag.svg`](../src/ui/panel-icons/flag.svg) | Панели |
| Свернуть фрейм | [`arrow-left.svg`](../src/ui/panel-icons/arrow-left.svg) | Панели |
| Развернуть фрейм | [`arrow-right.svg`](../src/ui/panel-icons/arrow-right.svg) | Панели |
| Границы текста в документе | [`margins.svg`](../src/ui/panel-icons/margins.svg) | Панели |
| Обрезка изображения | [`crop.svg`](../src/ui/panel-icons/crop.svg) | Панели |
| Скачать документ | [`download.svg`](../src/ui/panel-icons/download.svg) | Панели |
| Авторасположение сеткой | [`apps.svg`](../src/ui/panel-icons/apps.svg) | Панели |
| Выровнять объекты по левому краю | [`align-items-left.svg`](../src/ui/panel-icons/align-items-left.svg) | Панели |
| Выровнять объекты по центру по горизонтали | [`align-items-center.svg`](../src/ui/panel-icons/align-items-center.svg) | Панели |
| Выровнять объекты по правому краю | [`align-items-right.svg`](../src/ui/panel-icons/align-items-right.svg) | Панели |
| Прижать объекты или текст к верхнему краю | [`align-items-top.svg`](../src/ui/panel-icons/align-items-top.svg) | Панели |
| Выровнять объекты или текст по середине высоты | [`align-items-middle.svg`](../src/ui/panel-icons/align-items-middle.svg) | Панели |
| Прижать объекты или текст к нижнему краю | [`align-items-bottom.svg`](../src/ui/panel-icons/align-items-bottom.svg) | Панели |

## Текст и форматирование

| Где используется | Файл | Набор |
|---|---|---|
| Полужирный | [`bold.svg`](../src/ui/panel-icons/bold.svg) | Панели |
| Курсив | [`italic.svg`](../src/ui/panel-icons/italic.svg) | Панели |
| Подчёркивание | [`underline.svg`](../src/ui/panel-icons/underline.svg) | Панели |
| Зачёркивание | [`strike.svg`](../src/ui/panel-icons/strike.svg) | Панели |
| Цвет шрифта, буква «А» с полоской | [`color.svg`](../src/ui/panel-icons/color.svg) | Панели |
| Цвет фона текста | [`marker.svg`](../src/ui/panel-icons/marker.svg) | Панели |
| Текст по левому краю | [`align-left.svg`](../src/ui/panel-icons/align-left.svg) | Панели |
| Текст по центру | [`align-center.svg`](../src/ui/panel-icons/align-center.svg) | Панели |
| Текст по правому краю | [`align-right.svg`](../src/ui/panel-icons/align-right.svg) | Панели |
| Выбор типа списка | [`list.svg`](../src/ui/panel-icons/list.svg) | Панели |
| Маркированный список | [`bulleted-list.svg`](../src/ui/panel-icons/bulleted-list.svg) | Панели |
| Нумерованный список | [`numbered-list.svg`](../src/ui/panel-icons/numbered-list.svg) | Панели |
| Ссылка | [`link.svg`](../src/ui/panel-icons/link.svg) | Панели |

## Линии и наконечники

| Где используется | Файл | Набор |
|---|---|---|
| Плавная линия и кнопка редактирования линий | [`line-curve.svg`](../src/ui/panel-icons/line-curve.svg) | Панели |
| Дуга | [`line-arc.svg`](../src/ui/panel-icons/line-arc.svg) | Панели |
| Линия с прямыми углами | [`line-elbow.svg`](../src/ui/panel-icons/line-elbow.svg) | Панели |
| Прямая линия | [`line-straight.svg`](../src/ui/panel-icons/line-straight.svg) | Панели |
| Открытая стрелка | [`tip-arrow.svg`](../src/ui/panel-icons/tip-arrow.svg) | Панели |
| Треугольная стрелка | [`tip-triangle.svg`](../src/ui/panel-icons/tip-triangle.svg) | Панели |
| Закрашенный шарик | [`tip-dot.svg`](../src/ui/panel-icons/tip-dot.svg) | Панели |
| Полый шарик | [`tip-ring.svg`](../src/ui/panel-icons/tip-ring.svg) | Панели |
| Поперечная черта | [`tip-bar.svg`](../src/ui/panel-icons/tip-bar.svg) | Панели |

## Значки внутри объектов и окон

| Где используется | Файл | Набор |
|---|---|---|
| Предпросмотр свёрнутого фрейма | [`search.svg`](../assets/icons/search.svg) | Общая библиотека |
| Активный значок компонента на холсте | [`component-solid.svg`](../assets/icons/component-solid.svg) | Общая библиотека |
| Замок над заблокированным объектом | [`lock-l-solid.svg`](../assets/icons/lock-l-solid.svg) | Общая библиотека |
| Свернуть задачу | [`chevron-up-l.svg`](../assets/icons/chevron-up-l.svg) | Общая библиотека · в коде `chevron-up-m` |
| Раскрыть задачу или список | [`chevron-down-l.svg`](../assets/icons/chevron-down-l.svg) | Общая библиотека · в коде `chevron-down-m` |
| Троеточие на задаче | [`more-vertical-l.svg`](../assets/icons/more-vertical-l.svg) | Общая библиотека |
| Закрепление задачи | [`pin.svg`](../assets/icons/pin.svg) | Общая библиотека |
| Добавление подзадачи | [`plus-l.svg`](../assets/icons/plus-l.svg) | Общая библиотека · в коде `plus-s` |
| Троеточие · меню комментария и титула | [`more-l.svg`](../assets/icons/more-l.svg) | Общая библиотека |
| Отметить комментарий выполненным | [`circle-check.svg`](../assets/icons/circle-check.svg) | Общая библиотека |
| Выполненный комментарий, пункт списка дел или видимый слой | [`circle-check-solid.svg`](../assets/icons/circle-check-solid.svg) | Общая библиотека |
| Перенести на слой | [`log-in.svg`](../assets/icons/log-in.svg) | Общая библиотека |
| Назад по страницам документа | [`chevron-to-the-left-l.svg`](../assets/icons/chevron-to-the-left-l.svg) | Общая библиотека |
| Вперёд по страницам документа | [`chevron-to-the-right-l.svg`](../assets/icons/chevron-to-the-right-l.svg) | Общая библиотека |
| Копировать код | [`copy.svg`](../assets/icons/copy.svg) | Общая библиотека |
| Код скопирован | [`check-l.svg`](../assets/icons/check-l.svg) | Общая библиотека · в коде `check-m` |
| Заголовок в списке дел | [`text.svg`](../assets/icons/text.svg) | Общая библиотека |
| Подпункт в списке дел | [`branch-network.svg`](../assets/icons/branch-network.svg) | Общая библиотека |
| Удаление в списке дел | [`trashcan.svg`](../assets/icons/trashcan.svg) | Общая библиотека |
| Добавить страницу в списке дел | [`plus.svg`](../src/ui/panel-icons/plus.svg) | Панели |
| Пустой кружок пункта списка дел | [`circle.svg`](../src/labs/todo/circle.svg) | Список дел |
| Добавление в списке дел | [`plus.svg`](../src/labs/todo/plus.svg) | Список дел |
| Троеточие · меню списка дел | [`more.svg`](../src/labs/todo/more.svg) | Список дел |
| Плашка запущенного таймера | [`timer.svg`](../assets/icons/timer.svg) | Общая библиотека |
| Запуск аудио или продолжение таймера | [`play-l.svg`](../assets/icons/play-l.svg) | Общая библиотека |
| Пауза аудио или таймера | [`pause-l.svg`](../assets/icons/pause-l.svg) | Общая библиотека |
| Выключенный микрофон | [`microphone-off.svg`](../src/ui/panel-icons/microphone-off.svg) | Панели |
| Запись аудиозаметки | [`mic.svg`](../src/ui/recorder/mic.svg) | Аудиозапись |
| История запросов AI | [`clock.svg`](../src/ui/panel-icons/clock.svg) | Панели |
| Закрыть окно AI | [`assistant-close.svg`](../src/ai/assistant-close.svg) | Помощник AI |
| Фоновая звезда в окне AI | [`assistant-star.svg`](../src/ai/assistant-star.svg) | Помощник AI |
| Стрелка выпадающего меню | [`drop.svg`](../src/ui/menu/drop.svg) | Меню |
| Отметка выбранного цвета | [`color-selected.svg`](../src/ui/control-assets/color-selected.svg) | Палитра |
| Указатель другого участника | [`cursor.svg`](../src/canvas/cursor.svg) | Холст |
| Курсор для перемещения холста | [`hand.svg`](../src/ui/cursors/hand.svg) | Курсоры |
| Курсор во время перетаскивания холста | [`hand-catch.svg`](../src/ui/cursors/hand-catch.svg) | Курсоры |

## Иконки для вставки на доску

Открой на левой панели «Эмодзи, стикеры и иконки» → «Иконки». В таблице собраны обычные и сплошные варианты из [библиотеки Plan](../src/icons/icons.json). Прочерк означает, что отдельного варианта в библиотеке нет. Для поиска по исходникам оставлены английские названия.

| Значок | English | Обычный | С заливкой |
|---|---|---|---|
| CRM обязательное согласие | CRM Required Consent | [`crm-required-consent.svg`](../assets/icons/crm-required-consent.svg) | — |
| Wi-Fi | Wifi | [`wifi.svg`](../assets/icons/wifi.svg) | [`wifi-solid.svg`](../assets/icons/wifi-solid.svg) |
| Баг | Bug | [`bug.svg`](../assets/icons/bug.svg) | [`bug-solid.svg`](../assets/icons/bug-solid.svg) |
| База данных | Database | [`database.svg`](../assets/icons/database.svg) | [`database-solid.svg`](../assets/icons/database-solid.svg) |
| Банковская карта | Bank card | [`bank-card.svg`](../assets/icons/bank-card.svg) | [`bank-card-solid.svg`](../assets/icons/bank-card-solid.svg) |
| Бегущий человек | Running man | [`running-man.svg`](../assets/icons/running-man.svg) | [`running-man-solid.svg`](../assets/icons/running-man-solid.svg) |
| Будильник | Alarm | [`alarm.svg`](../assets/icons/alarm.svg) | [`alarm-solid.svg`](../assets/icons/alarm-solid.svg) |
| Вернуть | Redo | [`redo.svg`](../assets/icons/redo.svg) | [`redo-solid.svg`](../assets/icons/redo-solid.svg) |
| Войти | Log in | [`log-in.svg`](../assets/icons/log-in.svg) | [`log-in-solid.svg`](../assets/icons/log-in-solid.svg) |
| Волшебная палочка | Magic wand | [`magic-wand.svg`](../assets/icons/magic-wand.svg) | [`magic-wand-solid.svg`](../assets/icons/magic-wand-solid.svg) |
| Вопрос | Question | [`question.svg`](../assets/icons/question.svg) | [`question-solid.svg`](../assets/icons/question-solid.svg) |
| Вопрос большой | Question L | [`question-l.svg`](../assets/icons/question-l.svg) | [`question-l-solid.svg`](../assets/icons/question-l-solid.svg) |
| Восклицательный знак в круге | Exclamation circle | [`exclamation-circle.svg`](../assets/icons/exclamation-circle.svg) | [`exclamation-circle-solid.svg`](../assets/icons/exclamation-circle-solid.svg) |
| Воспроизвести | Play | [`play-l.svg`](../assets/icons/play-l.svg) | — |
| Выйти | Log out | [`log-out.svg`](../assets/icons/log-out.svg) | [`log-out-solid.svg`](../assets/icons/log-out-solid.svg) |
| Выполненный список задач | Complete task list | [`complete-task-list.svg`](../assets/icons/complete-task-list.svg) | — |
| Выпускная шапка | Graduation cap | [`graduation-cap.svg`](../assets/icons/graduation-cap.svg) | [`graduation-cap-solid.svg`](../assets/icons/graduation-cap-solid.svg) |
| Выровнять по левому краю | Align left | [`align-left.svg`](../assets/icons/align-left.svg) | [`align-left-solid.svg`](../assets/icons/align-left-solid.svg) |
| Выровнять по правому краю | Align right | [`align-right.svg`](../assets/icons/align-right.svg) | [`align-right-solid.svg`](../assets/icons/align-right-solid.svg) |
| Выровнять по центру | Align center | [`align-center.svg`](../assets/icons/align-center.svg) | [`align-center-solid.svg`](../assets/icons/align-center-solid.svg) |
| Галочка | Check | [`check-l.svg`](../assets/icons/check-l.svg) | — |
| Галочка в круге | Circle Check | [`circle-check.svg`](../assets/icons/circle-check.svg) | [`circle-check-solid.svg`](../assets/icons/circle-check-solid.svg) |
| Группа | Group | [`group.svg`](../assets/icons/group.svg) | [`group-solid.svg`](../assets/icons/group-solid.svg) |
| Грусть | Sad | [`sad.svg`](../assets/icons/sad.svg) | [`sad-solid.svg`](../assets/icons/sad-solid.svg) |
| Денежный приз | Money prize | [`money-prize.svg`](../assets/icons/money-prize.svg) | [`money-prize-solid.svg`](../assets/icons/money-prize-solid.svg) |
| Деньги | Money | [`money.svg`](../assets/icons/money.svg) | [`money-solid.svg`](../assets/icons/money-solid.svg) |
| Диаграмма графов | Graphs diagram | [`graphs-diagram.svg`](../assets/icons/graphs-diagram.svg) | [`graphs-diagram-solid.svg`](../assets/icons/graphs-diagram-solid.svg) |
| Динамик | Speaker | [`speaker.svg`](../assets/icons/speaker.svg) | [`speaker-solid.svg`](../assets/icons/speaker-solid.svg) |
| Добавить изображение | Image Plus | [`image-plus.svg`](../assets/icons/image-plus.svg) | [`image-plus-solid.svg`](../assets/icons/image-plus-solid.svg) |
| Добавить папку | Folder plus | [`folder-plus.svg`](../assets/icons/folder-plus.svg) | [`folder-plus-solid.svg`](../assets/icons/folder-plus-solid.svg) |
| Дом | Home | [`home.svg`](../assets/icons/home.svg) | [`home-solid.svg`](../assets/icons/home-solid.svg) |
| Доска | Board | [`board.svg`](../assets/icons/board.svg) | [`board-solid.svg`](../assets/icons/board-solid.svg) |
| Доставка | Delivery | [`delivery.svg`](../assets/icons/delivery.svg) | [`delivery-solid.svg`](../assets/icons/delivery-solid.svg) |
| Достижение | Achievement | [`achievement.svg`](../assets/icons/achievement.svg) | [`achievement-solid.svg`](../assets/icons/achievement-solid.svg) |
| Дублировать | Duplicate | [`duplicate.svg`](../assets/icons/duplicate.svg) | [`duplicate-solid.svg`](../assets/icons/duplicate-solid.svg) |
| Ещё | More | [`more-l.svg`](../assets/icons/more-l.svg) | — |
| Ещё в круге | Circle more | [`circle-more.svg`](../assets/icons/circle-more.svg) | [`circle-more-solid.svg`](../assets/icons/circle-more-solid.svg) |
| Ещё вертикально | More vertical | [`more-vertical-l.svg`](../assets/icons/more-vertical-l.svg) | [`more-vertical-solid.svg`](../assets/icons/more-vertical-solid.svg) |
| Жирный | Bold | [`bold.svg`](../assets/icons/bold.svg) | [`bold-solid.svg`](../assets/icons/bold-solid.svg) |
| Заголовки | Headlines | [`headlines.svg`](../assets/icons/headlines.svg) | — |
| Загрузить | Upload | [`upload.svg`](../assets/icons/upload.svg) | [`upload-solid.svg`](../assets/icons/upload-solid.svg) |
| Задача | Task | [`task.svg`](../assets/icons/task.svg) | [`task-solid.svg`](../assets/icons/task-solid.svg) |
| Закладка | Bookmark | [`bookmark.svg`](../assets/icons/bookmark.svg) | [`bookmark-solid.svg`](../assets/icons/bookmark-solid.svg) |
| Закрепить | Pin | [`pin.svg`](../assets/icons/pin.svg) | [`pin-solid.svg`](../assets/icons/pin-solid.svg) |
| Заметка | Note | [`note.svg`](../assets/icons/note.svg) | [`note-solid.svg`](../assets/icons/note-solid.svg) |
| Замок | Lock / Lock L | [`lock-l.svg`](../assets/icons/lock-l.svg) | [`lock-l-solid.svg`](../assets/icons/lock-l-solid.svg) |
| Звонок, гарнитура, поддержка | Headset | [`headset.svg`](../assets/icons/headset.svg) | [`headset-solid.svg`](../assets/icons/headset-solid.svg) |
| Звук вкл. | Sound On | [`sound-on.svg`](../assets/icons/sound-on.svg) | [`sound-on-solid.svg`](../assets/icons/sound-on-solid.svg) |
| Земля | Earth | [`earth.svg`](../assets/icons/earth.svg) | [`earth-solid.svg`](../assets/icons/earth-solid.svg) |
| Идея лампочка | Idea Lamp | [`idea-lamp.svg`](../assets/icons/idea-lamp.svg) | [`idea-lamp-solid.svg`](../assets/icons/idea-lamp-solid.svg) |
| Идущий человек | Walking man | [`walking-man.svg`](../assets/icons/walking-man.svg) | [`walking-man-solid.svg`](../assets/icons/walking-man-solid.svg) |
| Избранное | Favorite | [`favorite.svg`](../assets/icons/favorite.svg) | [`favorite-solid.svg`](../assets/icons/favorite-solid.svg) |
| Изменить порядок | Change order | [`change-order.svg`](../assets/icons/change-order.svg) | [`change-order-solid.svg`](../assets/icons/change-order-solid.svg) |
| Изображение | Image | [`image.svg`](../assets/icons/image.svg) | [`image-solid.svg`](../assets/icons/image-solid.svg) |
| ИИ звёзды | AI stars | [`ai-stars.svg`](../assets/icons/ai-stars.svg) | [`ai-stars-solid.svg`](../assets/icons/ai-stars-solid.svg) |
| Импорт | Import | [`import.svg`](../assets/icons/import.svg) | — |
| Интерфейс | Template task | [`template-task.svg`](../assets/icons/template-task.svg) | — |
| Информация | Info Circle | [`info-circle.svg`](../assets/icons/info-circle.svg) | [`info-circle-solid.svg`](../assets/icons/info-circle-solid.svg) |
| Календарь | Calendar | [`calendar.svg`](../assets/icons/calendar.svg) | [`calendar-solid.svg`](../assets/icons/calendar-solid.svg) |
| Календарь с отметками | Calendar with checks | [`calendar-with-checks.svg`](../assets/icons/calendar-with-checks.svg) | [`calendar-with-checks-solid.svg`](../assets/icons/calendar-with-checks-solid.svg) |
| Камера | Camera | [`camera.svg`](../assets/icons/camera.svg) | [`camera-solid.svg`](../assets/icons/camera-solid.svg) |
| Канбан | Kanban | [`kanban.svg`](../assets/icons/kanban.svg) | [`kanban-solid.svg`](../assets/icons/kanban-solid.svg) |
| Карта | Map | [`map.svg`](../assets/icons/map.svg) | [`map-solid.svg`](../assets/icons/map-solid.svg) |
| Карточка | Card | [`card.svg`](../assets/icons/card.svg) | [`card-solid.svg`](../assets/icons/card-solid.svg) |
| Клавиатура | Keyboard | [`keyboard.svg`](../assets/icons/keyboard.svg) | [`keyboard-solid.svg`](../assets/icons/keyboard-solid.svg) |
| Ключ | Key | [`key.svg`](../assets/icons/key.svg) | [`key-solid.svg`](../assets/icons/key-solid.svg) |
| Код | Code | [`code.svg`](../assets/icons/code.svg) | — |
| Колонки | Columns | [`columns.svg`](../assets/icons/columns.svg) | [`columns-solid.svg`](../assets/icons/columns-solid.svg) |
| Команды | Teams | [`teams.svg`](../assets/icons/teams.svg) | [`teams-solid.svg`](../assets/icons/teams-solid.svg) |
| Комментарий | Note comment | [`note-comment.svg`](../assets/icons/note-comment.svg) | [`note-comment-solid.svg`](../assets/icons/note-comment-solid.svg) |
| Компания | Company | [`company.svg`](../assets/icons/company.svg) | [`company-solid.svg`](../assets/icons/company-solid.svg) |
| Компас | Compass | [`compass.svg`](../assets/icons/compass.svg) | [`compass-solid.svg`](../assets/icons/compass-solid.svg) |
| Компонент | Component | [`component.svg`](../assets/icons/component.svg) | [`component-solid.svg`](../assets/icons/component-solid.svg) |
| Контакт | Contact | [`contact.svg`](../assets/icons/contact.svg) | [`contact-solid.svg`](../assets/icons/contact-solid.svg) |
| Копировать | Copy | [`copy.svg`](../assets/icons/copy.svg) | [`copy-solid.svg`](../assets/icons/copy-solid.svg) |
| Корзина | Shopping cart | [`shopping-cart.svg`](../assets/icons/shopping-cart.svg) | [`shopping-cart-solid.svg`](../assets/icons/shopping-cart-solid.svg) |
| Корзина | Trashcan | [`trashcan.svg`](../assets/icons/trashcan.svg) | [`trashcan-solid.svg`](../assets/icons/trashcan-solid.svg) |
| Корзина | Trashcan | [`trashcan-l.svg`](../assets/icons/trashcan-l.svg) | — |
| Коробка | Box | [`box.svg`](../assets/icons/box.svg) | [`box-solid.svg`](../assets/icons/box-solid.svg) |
| Корона | Crown | [`crown.svg`](../assets/icons/crown.svg) | [`crown-solid.svg`](../assets/icons/crown-solid.svg) |
| Кот | Cat | [`cat.svg`](../assets/icons/cat.svg) | [`cat-solid.svg`](../assets/icons/cat-solid.svg) |
| Кошелёк | Wallet | [`wallet.svg`](../assets/icons/wallet.svg) | [`wallet-solid.svg`](../assets/icons/wallet-solid.svg) |
| Крестик в круге | Circle cross | [`circle-cross.svg`](../assets/icons/circle-cross.svg) | [`circle-cross-solid.svg`](../assets/icons/circle-cross-solid.svg) |
| Кубок победителя | Cup winner | [`cup-winner.svg`](../assets/icons/cup-winner.svg) | [`cup-winner-solid.svg`](../assets/icons/cup-winner-solid.svg) |
| Курсив | Italic | [`italic.svg`](../assets/icons/italic.svg) | [`italic-solid.svg`](../assets/icons/italic-solid.svg) |
| Ластик | Eraser | [`eraser.svg`](../assets/icons/eraser.svg) | — |
| Луна | Moon | [`moon.svg`](../assets/icons/moon.svg) | [`moon-solid.svg`](../assets/icons/moon-solid.svg) |
| Маркет | Market | [`market.svg`](../assets/icons/market.svg) | [`market-solid.svg`](../assets/icons/market-solid.svg) |
| Маркетинг | Marketing | [`marketing.svg`](../assets/icons/marketing.svg) | [`marketing-solid.svg`](../assets/icons/marketing-solid.svg) |
| Маркированный список | Bulleted List | [`bulleted-list.svg`](../assets/icons/bulleted-list.svg) | [`bulleted-list-solid.svg`](../assets/icons/bulleted-list-solid.svg) |
| Маска пользователя | User mask | [`user-mask.svg`](../assets/icons/user-mask.svg) | [`user-mask-solid.svg`](../assets/icons/user-mask-solid.svg) |
| Меню | Hamburger menu | [`hamburger-menu.svg`](../assets/icons/hamburger-menu.svg) | — |
| Место | Location | [`location.svg`](../assets/icons/location.svg) | [`location-solid.svg`](../assets/icons/location-solid.svg) |
| Место встречи | Meeting point | [`meeting-point.svg`](../assets/icons/meeting-point.svg) | [`meeting-point-solid.svg`](../assets/icons/meeting-point-solid.svg) |
| Метла | Broom | [`broom.svg`](../assets/icons/broom.svg) | [`broom-solid.svg`](../assets/icons/broom-solid.svg) |
| Микрофон вкл. | Microphone On | [`microphone-on-l.svg`](../assets/icons/microphone-on-l.svg) | — |
| Минус | Minus | [`minus-l.svg`](../assets/icons/minus-l.svg) | — |
| Минус в круге | Circle minus | [`circle-minus.svg`](../assets/icons/circle-minus.svg) | [`circle-minus-solid.svg`](../assets/icons/circle-minus-solid.svg) |
| Молния плюс | Lightning plus | [`lightning-plus.svg`](../assets/icons/lightning-plus.svg) | [`lightning-plus-solid.svg`](../assets/icons/lightning-plus-solid.svg) |
| Музыка | Music | [`music.svg`](../assets/icons/music.svg) | [`music-solid.svg`](../assets/icons/music-solid.svg) |
| Настройки | Service | [`service.svg`](../assets/icons/service.svg) | — |
| Настройки | Settings | [`settings-l.svg`](../assets/icons/settings-l.svg) | — |
| Настройки сервера | Server settings | [`server-settings.svg`](../assets/icons/server-settings.svg) | [`server-settings-solid.svg`](../assets/icons/server-settings-solid.svg) |
| Настройки ссылки | Link settings | [`link-settings.svg`](../assets/icons/link-settings.svg) | [`link-settings-solid.svg`](../assets/icons/link-settings-solid.svg) |
| Не нравится | Dislike | [`dislike.svg`](../assets/icons/dislike.svg) | — |
| Нейтрально | Neutral | [`neutral.svg`](../assets/icons/neutral.svg) | [`neutral-solid.svg`](../assets/icons/neutral-solid.svg) |
| Нравится | Like | [`like.svg`](../assets/icons/like.svg) | [`like-solid.svg`](../assets/icons/like-solid.svg) |
| Нумерованный список | Numbered List | [`numbered-list.svg`](../assets/icons/numbered-list.svg) | [`numbered-list-solid.svg`](../assets/icons/numbered-list-solid.svg) |
| Облако | Cloud | [`cloud.svg`](../assets/icons/cloud.svg) | [`cloud-solid.svg`](../assets/icons/cloud-solid.svg) |
| Обновить | Refresh | [`refresh-l.svg`](../assets/icons/refresh-l.svg) | — |
| Огонь | Fire | [`fire.svg`](../assets/icons/fire.svg) | [`fire-solid.svg`](../assets/icons/fire-solid.svg) |
| Оплата | Payment | [`payment.svg`](../assets/icons/payment.svg) | [`payment-solid.svg`](../assets/icons/payment-solid.svg) |
| Опрос | Poll | [`poll.svg`](../assets/icons/poll.svg) | [`poll-solid.svg`](../assets/icons/poll-solid.svg) |
| Ответить | Reply | [`reply.svg`](../assets/icons/reply.svg) | [`reply-solid.svg`](../assets/icons/reply-solid.svg) |
| Отвязать компонент | Component off | [`component-off.svg`](../assets/icons/component-off.svg) | [`component-off-solid.svg`](../assets/icons/component-off-solid.svg) |
| Отдалить | Zoom out | [`zoom-out.svg`](../assets/icons/zoom-out.svg) | [`zoom-out-solid.svg`](../assets/icons/zoom-out-solid.svg) |
| Открытая книга | Book open | [`book-open.svg`](../assets/icons/book-open.svg) | [`book-open-solid.svg`](../assets/icons/book-open-solid.svg) |
| Открытый замок | Unlock | [`unlock-l.svg`](../assets/icons/unlock-l.svg) | — |
| Отменить | Undo | [`undo.svg`](../assets/icons/undo.svg) | [`undo-solid.svg`](../assets/icons/undo-solid.svg) |
| Отправить | Send | [`send.svg`](../assets/icons/send.svg) | [`send-solid.svg`](../assets/icons/send-solid.svg) |
| Отправить письмо | Mail send | [`mail-send.svg`](../assets/icons/mail-send.svg) | [`mail-send-solid.svg`](../assets/icons/mail-send-solid.svg) |
| Отпуск | Vacation | [`vacation.svg`](../assets/icons/vacation.svg) | [`vacation-solid.svg`](../assets/icons/vacation-solid.svg) |
| Очки | Glasses | [`glasses.svg`](../assets/icons/glasses.svg) | [`glasses-solid.svg`](../assets/icons/glasses-solid.svg) |
| Палитра | Palette | [`palette.svg`](../assets/icons/palette.svg) | [`palette-solid.svg`](../assets/icons/palette-solid.svg) |
| Папка | Folder | [`folder.svg`](../assets/icons/folder.svg) | [`folder-solid.svg`](../assets/icons/folder-solid.svg) |
| Папки | Folders | [`folders.svg`](../assets/icons/folders.svg) | [`folders-solid.svg`](../assets/icons/folders-solid.svg) |
| Пауза | Pause | [`pause-l.svg`](../assets/icons/pause-l.svg) | — |
| Переслать | Forward | [`forward.svg`](../assets/icons/forward.svg) | [`forward-solid.svg`](../assets/icons/forward-solid.svg) |
| Перечёркнутый глаз | Crossed eye | [`crossed-eye.svg`](../assets/icons/crossed-eye.svg) | — |
| Перо | Pen nib | [`pen-nib.svg`](../assets/icons/pen-nib.svg) | [`pen-nib-solid.svg`](../assets/icons/pen-nib-solid.svg) |
| Песочные часы | Hourglass | [`hourglass.svg`](../assets/icons/hourglass.svg) | [`hourglass-solid.svg`](../assets/icons/hourglass-solid.svg) |
| Питание | Power | [`power-l.svg`](../assets/icons/power-l.svg) | — |
| Планирование | Planning | [`planning.svg`](../assets/icons/planning.svg) | [`planning-solid.svg`](../assets/icons/planning-solid.svg) |
| Плюс | Plus | [`plus-l.svg`](../assets/icons/plus-l.svg) | — |
| Плюс в круге | Circle plus | [`circle-plus.svg`](../assets/icons/circle-plus.svg) | [`circle-plus-solid.svg`](../assets/icons/circle-plus-solid.svg) |
| По центру по вертикали | Align items middle | [`align-items-middle.svg`](../assets/icons/align-items-middle.svg) | [`align-items-middle-solid.svg`](../assets/icons/align-items-middle-solid.svg) |
| По центру по горизонтали | Align items center | [`align-items-center.svg`](../assets/icons/align-items-center.svg) | [`align-items-center-solid.svg`](../assets/icons/align-items-center-solid.svg) |
| Повтор | Repeat | [`repeat.svg`](../assets/icons/repeat.svg) | [`repeat-solid.svg`](../assets/icons/repeat-solid.svg) |
| Подарок | Gift | [`gift.svg`](../assets/icons/gift.svg) | [`gift-solid.svg`](../assets/icons/gift-solid.svg) |
| Поделиться | Share | [`share.svg`](../assets/icons/share.svg) | [`share-solid.svg`](../assets/icons/share-solid.svg) |
| Подписать документ | Document sign | [`document-sign.svg`](../assets/icons/document-sign.svg) | [`document-sign-solid.svg`](../assets/icons/document-sign-solid.svg) |
| Подпись | Sign | [`sign.svg`](../assets/icons/sign.svg) | [`sign-solid.svg`](../assets/icons/sign-solid.svg) |
| Подчёркнутый | Underline | [`underline.svg`](../assets/icons/underline.svg) | [`underline-solid.svg`](../assets/icons/underline-solid.svg) |
| Поиск | Search | [`search.svg`](../assets/icons/search.svg) | [`search-solid.svg`](../assets/icons/search-solid.svg) |
| Поиск человека | Person search | [`person-search.svg`](../assets/icons/person-search.svg) | [`person-search-solid.svg`](../assets/icons/person-search-solid.svg) |
| Посылка | Package | [`package.svg`](../assets/icons/package.svg) | [`package-solid.svg`](../assets/icons/package-solid.svg) |
| Почта | Mail | [`mail.svg`](../assets/icons/mail.svg) | [`mail-solid.svg`](../assets/icons/mail-solid.svg) |
| Предупреждение | Alert accent | [`alert-accent.svg`](../assets/icons/alert-accent.svg) | [`alert-accent-solid.svg`](../assets/icons/alert-accent-solid.svg) |
| Приблизить | Zoom in | [`zoom-in.svg`](../assets/icons/zoom-in.svg) | [`zoom-in-solid.svg`](../assets/icons/zoom-in-solid.svg) |
| Прижать к верху | Align items top | [`align-items-top.svg`](../assets/icons/align-items-top.svg) | [`align-items-top-solid.svg`](../assets/icons/align-items-top-solid.svg) |
| Прижать к левому краю | Align items left | [`align-items-left.svg`](../assets/icons/align-items-left.svg) | [`align-items-left-solid.svg`](../assets/icons/align-items-left-solid.svg) |
| Прижать к низу | Align items bottom | [`align-items-bottom.svg`](../assets/icons/align-items-bottom.svg) | [`align-items-bottom-solid.svg`](../assets/icons/align-items-bottom-solid.svg) |
| Прижать к правому краю | Align items right | [`align-items-right.svg`](../assets/icons/align-items-right.svg) | [`align-items-right-solid.svg`](../assets/icons/align-items-right-solid.svg) |
| Приложения | Apps | [`apps.svg`](../assets/icons/apps.svg) | [`apps-solid.svg`](../assets/icons/apps-solid.svg) |
| Проверка | Verification | [`verification.svg`](../assets/icons/verification.svg) | — |
| Просмотренные | Seen items | [`seen-items.svg`](../assets/icons/seen-items.svg) | [`seen-items-solid.svg`](../assets/icons/seen-items-solid.svg) |
| Профиль | Roles library | [`roles-library.svg`](../assets/icons/roles-library.svg) | — |
| Профиль пользователя | User Profile | [`user-profile.svg`](../assets/icons/user-profile.svg) | [`user-profile-solid.svg`](../assets/icons/user-profile-solid.svg) |
| Процесс | Process | [`process.svg`](../assets/icons/process.svg) | [`process-solid.svg`](../assets/icons/process-solid.svg) |
| Прочитано | Double check | [`double-check.svg`](../assets/icons/double-check.svg) | [`double-check-solid.svg`](../assets/icons/double-check-solid.svg) |
| Пул узлов | Node pool | [`node-pool.svg`](../assets/icons/node-pool.svg) | [`node-pool-solid.svg`](../assets/icons/node-pool-solid.svg) |
| Путь | Path | [`path.svg`](../assets/icons/path.svg) | [`path-solid.svg`](../assets/icons/path-solid.svg) |
| Развернуть | Expand | [`expand-l.svg`](../assets/icons/expand-l.svg) | — |
| Развернуть | Maximize | [`maximize.svg`](../assets/icons/maximize.svg) | [`maximize-solid.svg`](../assets/icons/maximize-solid.svg) |
| Ракета | Rocket | [`rocket.svg`](../assets/icons/rocket.svg) | [`rocket-solid.svg`](../assets/icons/rocket-solid.svg) |
| Редактировать | Edit | [`edit-l.svg`](../assets/icons/edit-l.svg) | — |
| Робот | Robot | [`robot.svg`](../assets/icons/robot.svg) | [`robot-solid.svg`](../assets/icons/robot-solid.svg) |
| Рукопожатие | Handshake | [`handshake.svg`](../assets/icons/handshake.svg) | [`handshake-solid.svg`](../assets/icons/handshake-solid.svg) |
| Свернуть | Collapse | [`collapse-l.svg`](../assets/icons/collapse-l.svg) | — |
| Свернуть | Minimize | [`minimize.svg`](../assets/icons/minimize.svg) | [`minimize-solid.svg`](../assets/icons/minimize-solid.svg) |
| Сердце | Heart | [`heart.svg`](../assets/icons/heart.svg) | [`heart-solid.svg`](../assets/icons/heart-solid.svg) |
| Сеть филиалов | Branch network | [`branch-network.svg`](../assets/icons/branch-network.svg) | [`branch-network-solid.svg`](../assets/icons/branch-network-solid.svg) |
| Скачать | Download | [`download.svg`](../assets/icons/download.svg) | [`download-solid.svg`](../assets/icons/download-solid.svg) |
| Скачать из облака | Cloud download | [`cloud-download.svg`](../assets/icons/cloud-download.svg) | [`cloud-download-solid.svg`](../assets/icons/cloud-download-solid.svg) |
| Скрепка | Attach | [`attach.svg`](../assets/icons/attach.svg) | [`attach-solid.svg`](../assets/icons/attach-solid.svg) |
| Слои | Layers | [`layers.svg`](../assets/icons/layers.svg) | [`layers-solid.svg`](../assets/icons/layers-solid.svg) |
| Смарт-рисование | Design | [`design.svg`](../assets/icons/design.svg) | — |
| Совместная работа | Collaboration | [`collaboration.svg`](../assets/icons/collaboration.svg) | [`collaboration-solid.svg`](../assets/icons/collaboration-solid.svg) |
| Солнце | Sun | [`sun.svg`](../assets/icons/sun.svg) | [`sun-solid.svg`](../assets/icons/sun-solid.svg) |
| Сообщение | Message | [`message.svg`](../assets/icons/message.svg) | [`message-solid.svg`](../assets/icons/message-solid.svg) |
| Сообщение для | Message To | [`message-to.svg`](../assets/icons/message-to.svg) | [`message-to-solid.svg`](../assets/icons/message-to-solid.svg) |
| Сообщения | Messages | [`messages.svg`](../assets/icons/messages.svg) | [`messages-solid.svg`](../assets/icons/messages-solid.svg) |
| Сохранить шаблон | Save template | [`save-template.svg`](../assets/icons/save-template.svg) | [`save-template-solid.svg`](../assets/icons/save-template-solid.svg) |
| Ссылка | Link | [`link.svg`](../assets/icons/link.svg) | [`link-solid.svg`](../assets/icons/link-solid.svg) |
| Статистика стрелка | Statistics arrow | [`statistics-arrow.svg`](../assets/icons/statistics-arrow.svg) | [`statistics-arrow-solid.svg`](../assets/icons/statistics-arrow-solid.svg) |
| Стикер | Sticker | [`sticker.svg`](../assets/icons/sticker.svg) | [`sticker-solid.svg`](../assets/icons/sticker-solid.svg) |
| Стоп | Stop | [`stop-l.svg`](../assets/icons/stop-l.svg) | — |
| Стоп рука | Stop hand | [`stop-hand.svg`](../assets/icons/stop-hand.svg) | [`stop-hand-solid.svg`](../assets/icons/stop-hand-solid.svg) |
| Стрелка вверх | Arrow top | [`arrow-top-l.svg`](../assets/icons/arrow-top-l.svg) | — |
| Стрелка влево | Arrow to the left | [`arrow-to-the-left-l.svg`](../assets/icons/arrow-to-the-left-l.svg) | — |
| Стрелка вниз | Arrow down | [`arrow-down-l.svg`](../assets/icons/arrow-down-l.svg) | — |
| Стрелка вправо | Arrow to the Right | [`arrow-to-the-right-l.svg`](../assets/icons/arrow-to-the-right-l.svg) | — |
| Стресс | Stress | [`stress.svg`](../assets/icons/stress.svg) | — |
| Таблица | Table | [`table.svg`](../assets/icons/table.svg) | [`table-solid.svg`](../assets/icons/table-solid.svg) |
| Таймер | Timer | [`timer.svg`](../assets/icons/timer.svg) | [`timer-solid.svg`](../assets/icons/timer-solid.svg) |
| Таймлайн | Timeline | [`timeline.svg`](../assets/icons/timeline.svg) | [`timeline-solid.svg`](../assets/icons/timeline-solid.svg) |
| Тег | Tag | [`tag.svg`](../assets/icons/tag.svg) | [`tag-solid.svg`](../assets/icons/tag-solid.svg) |
| Текст | Text | [`text.svg`](../assets/icons/text.svg) | [`text-solid.svg`](../assets/icons/text-solid.svg) |
| Телефон | Mobile | [`mobile.svg`](../assets/icons/mobile.svg) | [`mobile-solid.svg`](../assets/icons/mobile-solid.svg) |
| Тема | Theme | [`theme.svg`](../assets/icons/theme.svg) | [`theme-solid.svg`](../assets/icons/theme-solid.svg) |
| Товары куб | Products cube | [`products-cube.svg`](../assets/icons/products-cube.svg) | [`products-cube-solid.svg`](../assets/icons/products-cube-solid.svg) |
| Торт праздник | Cake celebrating | [`cake-celebrating.svg`](../assets/icons/cake-celebrating.svg) | [`cake-celebrating-solid.svg`](../assets/icons/cake-celebrating-solid.svg) |
| Тренд вверх | Trend up | [`trend-up.svg`](../assets/icons/trend-up.svg) | [`trend-up-solid.svg`](../assets/icons/trend-up-solid.svg) |
| Тренд вниз | Trend down | [`trend-down.svg`](../assets/icons/trend-down.svg) | [`trend-down-solid.svg`](../assets/icons/trend-down-solid.svg) |
| Уведомление | Notification | [`notification.svg`](../assets/icons/notification.svg) | [`notification-solid.svg`](../assets/icons/notification-solid.svg) |
| Улыбка | Smile | [`smile.svg`](../assets/icons/smile.svg) | [`smile-solid.svg`](../assets/icons/smile-solid.svg) |
| Файл | File | [`file.svg`](../assets/icons/file.svg) | [`file-solid.svg`](../assets/icons/file-solid.svg) |
| Фильтр | Filter | [`filter.svg`](../assets/icons/filter.svg) | [`filter-solid.svg`](../assets/icons/filter-solid.svg) |
| Флаг | Flag | [`flag.svg`](../assets/icons/flag.svg) | [`flag-solid.svg`](../assets/icons/flag-solid.svg) |
| Форма | Form | [`form.svg`](../assets/icons/form.svg) | [`form-solid.svg`](../assets/icons/form-solid.svg) |
| Хранилище | Storage | [`storage.svg`](../assets/icons/storage.svg) | [`storage-solid.svg`](../assets/icons/storage-solid.svg) |
| Цветок | Flower | [`flower.svg`](../assets/icons/flower.svg) | [`flower-solid.svg`](../assets/icons/flower-solid.svg) |
| Цитата | Quote | [`quote.svg`](../assets/icons/quote.svg) | [`quote-solid.svg`](../assets/icons/quote-solid.svg) |
| Часы | Clock | [`clock-l.svg`](../assets/icons/clock-l.svg) | — |
| Чек | Receipt | [`receipt.svg`](../assets/icons/receipt.svg) | [`receipt-solid.svg`](../assets/icons/receipt-solid.svg) |
| Чек-лист | Check list | [`check-list.svg`](../assets/icons/check-list.svg) | [`check-list-solid.svg`](../assets/icons/check-list-solid.svg) |
| Человек | Person | [`person.svg`](../assets/icons/person.svg) | [`person-solid.svg`](../assets/icons/person-solid.svg) |
| Чемодан | Suitcase | [`suitcase.svg`](../assets/icons/suitcase.svg) | [`suitcase-solid.svg`](../assets/icons/suitcase-solid.svg) |
| Шеврон вверх | Chevron Up | [`chevron-up-l.svg`](../assets/icons/chevron-up-l.svg) | — |
| Шеврон влево | Chevron to the Left | [`chevron-to-the-left-l.svg`](../assets/icons/chevron-to-the-left-l.svg) | — |
| Шеврон вниз | Chevron Down | [`chevron-down-l.svg`](../assets/icons/chevron-down-l.svg) | — |
| Шеврон вправо | Chevron to the Right | [`chevron-to-the-right-l.svg`](../assets/icons/chevron-to-the-right-l.svg) | — |
| Щит | Shield | [`shield.svg`](../assets/icons/shield.svg) | [`shield-solid.svg`](../assets/icons/shield-solid.svg) |
| Щит с галочкой | Shield checked | [`shield-checked.svg`](../assets/icons/shield-checked.svg) | [`shield-checked-solid.svg`](../assets/icons/shield-checked-solid.svg) |
| Экран | Screen | [`screen.svg`](../assets/icons/screen.svg) | [`screen-solid.svg`](../assets/icons/screen-solid.svg) |
| Экспорт | Export | [`export.svg`](../assets/icons/export.svg) | — |
