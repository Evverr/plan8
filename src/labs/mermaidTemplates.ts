// Each sample has one shared grammar. Only «Russian|English» fragments change.
// Keep the four shortcuts first and the next six at the top of More.
const samples = [
  ['flow', 'Блок-схема', 'Flowchart', `flowchart LR
  A[«Идея|Idea»] --> B{«Готово?|Ready?»}
  B -->|«Да|Yes»| C[«Запуск|Launch»]
  B -->|«Нет|No»| D[«Доработка|Revise»]
  D --> B`],
  ['class', 'Классы', 'Classes', `classDiagram
  class Project {
    +String name
    +addTask()
  }
  class Task {
    +String title
    +Boolean done
    +complete()
  }
  Project "1" --> "*" Task : «содержит|contains»`],
  ['git', 'Git-граф', 'Git graph', `gitGraph
  commit id: "«Старт|Start»"
  branch preview
  checkout preview
  commit id: "«Макет|Draft»"
  checkout main
  merge preview
  commit id: "«Релиз|Release»"`],
  ['er', 'ER', 'ER', `erDiagram
  PROJECT ||--o{ TASK : «содержит|contains»
  PROJECT {
    int id PK
    string name
  }
  TASK {
    int id PK
    int project_id FK
    string title
  }`],
  ['sequence', 'Последовательность', 'Sequence', `sequenceDiagram
  participant A as «Автор|Author»
  participant B as «Редактор|Editor»
  A->>B: «Отправить макет|Send draft»
  B-->>A: «Предложить правки|Suggest edits»
  A->>B: «Обновить макет|Update draft»
  B-->>A: «Согласовано|Approved»`],
  ['gantt', 'Гант', 'Gantt', `gantt
  title «Запуск сайта|Website launch»
  dateFormat YYYY-MM-DD
  axisFormat %d.%m
  section «Дизайн|Design»
  «Эскиз|Sketch» :done, a, 2027-03-01, 3d
  «Макет|Layout» :b, after a, 4d
  section «Разработка|Development»
  «Вёрстка|Build» :c, after b, 5d
  «Проверка|Review» :after c, 2d`],
  ['state', 'Состояния', 'States', `stateDiagram-v2
  [*] --> «Черновик|Draft»
  «Черновик|Draft» --> «Проверка|Review»
  «Проверка|Review» --> «Черновик|Draft» : «Правки|Revise»
  «Проверка|Review» --> «Готово|Done»
  «Готово|Done» --> [*]`],
  ['pie', 'Круговая', 'Pie', `pie showData
  title «Бюджет запуска|Launch budget»
  "«Дизайн|Design»" : 30
  "«Разработка|Development»" : 50
  "«Реклама|Ads»" : 20`],
  ['journey', 'CJM', 'CJM', `journey
  title «Первая покупка|First purchase»
  section «Выбор|Discovery»
    «Найти товар|Find product»: 4: «Клиент|Buyer»
    «Сравнить цены|Compare prices»: 3: «Клиент|Buyer»
  section «Заказ|Order»
    «Оплатить|Pay»: 5: «Клиент|Buyer»
    «Получить заказ|Collect order»: 5: «Клиент|Buyer»`],
  ['c4', 'C4', 'C4', `C4Context
  Person(author, "«Автор|Author»")
  System(board, "«Доска|Board»")
  System_Ext(mail, "«Почта|Email»")
  Rel(author, board, "«Создаёт задачу|Creates task»")
  Rel(board, mail, "«Отправляет письмо|Sends email»")`],
  ['mind', 'Майнд-карта', 'Mind map', `mindmap
  root((«Запуск|Launch»))
    «Продукт|Product»
      «Макет|Design»
      «Тесты|Tests»
    «Продвижение|Marketing»
      «Сайт|Website»
      «Реклама|Ads»`],
  ['timeline', 'Таймлайн', 'Timeline', `timeline
  title «Этапы запуска|Launch stages»
  «Март|March» : «Исследование|Research» : «Эскиз|Sketch»
  «Апрель|April» : «Прототип|Prototype»
  «Май|May» : «Запуск|Launch»`],
  ['kanban', 'Канбан', 'Kanban', `kanban
  todo[«План|To do»]
    a[«Записать видео|Record video»]
    b[«Подготовить текст|Write copy»]
  doing[«В работе|In progress»]
    c[«Собрать сайт|Build website»]
  done[«Готово|Done»]
    d[«Выбрать тему|Pick a topic»]`],
  ['quadrant', 'Матрица', 'Quadrants', `quadrantChart
  x-axis «Просто|Easy» --> «Сложно|Hard»
  y-axis «Малая польза|Low impact» --> «Большая польза|High impact»
  «Поиск|Search»: [0.25, 0.72]
  «Экспорт|Export»: [0.75, 0.65]
  «Темы|Themes»: [0.35, 0.25]`],
  ['bar', 'Столбчатая', 'Bar', `xychart-beta
  title "«Продажи|Sales»"
  x-axis [«"Янв", "Фев", "Мар", "Апр"|Jan, Feb, Mar, Apr»]
  y-axis 0 --> 100
  bar [35, 50, 85, 70]`],
  ['line', 'Линейная', 'Line', `xychart-beta
  title "«Посещения|Visits»"
  x-axis [«"Пн", "Вт", "Ср", "Чт", "Пт"|Mon, Tue, Wed, Thu, Fri»]
  line [20, 40, 30, 55, 80]`],
  ['radar', 'Лепестковая', 'Radar', `radar-beta
  axis a["«Цена|Price»"], b["«Скорость|Speed»"], c["«Качество|Quality»"], d["«Удобство|Usability»"]
  curve x["«Вариант А|Option A»"]{4, 5, 3, 4}
  curve y["«Вариант Б|Option B»"]{5, 2, 5, 3}
  max 5`],
  ['sankey', 'Санкей', 'Sankey', `sankey-beta
Budget,Product,70
Budget,Ads,30
Product,UX,25
Product,Dev,45`],
  ['treemap', 'Дерево площадей', 'Treemap', `treemap-beta
  "«Бюджет|Budget»"
    "«Продукт|Product»"
      "«Дизайн|Design»": 30
      "«Код|Code»": 50
    "«Реклама|Ads»": 20`],
  ['venn', 'Венна', 'Venn', `venn-beta
  set A["«Сайт|Website»"]:15
  set B["«Приложение|App»"]:10
  union A,B["«Оба|Both»"]:4`],
  ['fish', 'Исикава', 'Fishbone', `ishikawa
  «Задержка|Delay»
    «Команда|Team»
      «Отпуска|Holidays»
      «Перегрузка|Overload»
    «Процесс|Process»
      «Согласование|Review»
      «Правки|Changes»`],
  ['org', 'Оргструктура', 'Org chart', `flowchart TD
  A[«Руководитель|Director»] --> B[«Продукт|Product»]
  A --> C[«Продажи|Sales»]
  B --> D[«Дизайн|Design»]
  B --> E[«Разработка|Development»]`],
  ['block', 'Блоки', 'Blocks', `block-beta
  columns 3
  a["«Клиент|Client»"] space b["«Сервер|Server»"]
  space:3
  c["«Хранилище|Storage»"]:3
  a --> b
  b --> c`],
  ['architecture', 'Архитектура', 'Architecture', `architecture-beta
  service web(internet)[Web]
  service api(server)[API]
  service db(database)[DB]
  web:R -- L:api
  api:R -- L:db`],
  ['requirement', 'Требования', 'Requirements', `requirementDiagram
  requirement Search {
    id: 1
    text: "«Поиск по названию|Search by name»"
    risk: low
    verifymethod: test
  }
  element App {
    type: web
  }
  App - satisfies -> Search`],
  ['packet', 'Пакет', 'Packet', `packet-beta
  0-7: "«Версия|Version»"
  8-15: "«Тип|Type»"
  16-31: "«Длина|Length»"
  32-63: "«Данные|Data»"`],
  ['tree', 'Дерево файлов', 'File tree', `treeView-beta
  project/
    src/
      app.ts
      theme.css
    README.md`],
  ['agent', 'AI-агенты', 'AI agents', `agentflow LR
  A[«Запрос|Request»] --> B[«Анализ|Analysis»]
  B --> C[«Ответ|Reply»]`],
  ['swimlane', 'Дорожки', 'Swimlanes', `swimlane-beta LR
  subgraph customer[«Клиент|Customer»]
    A[«Запрос|Request»]
    C[«Оплата|Payment»]
  end
  subgraph team[«Команда|Team»]
    B[«Оценка|Estimate»]
  end
  A --> B --> C`],
  ['event', 'События', 'Event model', `eventmodeling
  tf 01 ui Cart
  tf 02 cmd Checkout
  tf 03 evt OrderPlaced`],
  ['usecase', 'Варианты использования', 'Use cases', `usecase-beta
  actor User
  User --> Search(«Поиск|Search»)
  User --> Order(«Заказ|Order»)`],
  ['cynefin', 'Киневин', 'Cynefin', `cynefin-beta
  complex "«Эксперимент|Experiment»"
  complicated "«Анализ|Analysis»"
  clear "«Инструкция|Procedure»"
  chaotic "«Реакция|Respond»"`],
  ['wardley', 'Карта Уордли', 'Wardley map', `wardley-beta
  anchor "«Клиент|Customer»" [0.95, 0.5]
  component "«Сайт|Site»" [0.8, 0.45]
  component API [0.5, 0.75]
  "«Сайт|Site»" -> API`],
  ['railroad', 'Синтаксис', 'Railroad', `railroad-beta
  command = sequence(terminal("git"), choice(terminal("add"), terminal("commit")));`],
  ['json', 'JSON', 'JSON', `json
  {
    "project": "«Запуск|Launch»",
    "tasks": ["«Макет|Design»", "«Тесты|Tests»"]
  }`],
  ['yaml', 'YAML', 'YAML', `yaml
  project: «Запуск|Launch»
  tasks:
    - «Макет|Design»
    - «Тесты|Tests»`],
  ['zen', 'ZenUML', 'ZenUML', `zenuml
  User->App: «Войти|Sign in»
  App->Server: «Проверить|Verify»
  Server->App: OK`],
  ['elk', 'Блок-схема ELK', 'ELK flowchart', `flowchart-elk LR
  A[«Сборка|Build»] --> B[«Тесты|Tests»]
  A --> C[«Проверка|Review»]
  B --> D[«Релиз|Release»]
  C --> D`],
  ['ebnf', 'EBNF', 'EBNF', `railroad-ebnf-beta
  option = "on" | "off" ;`],
  ['abnf', 'ABNF', 'ABNF', `railroad-abnf-beta
  option = "yes" / "no" ;`],
  ['peg', 'PEG', 'PEG', `railroad-peg-beta
  verb <- "GET" / "POST" ;`],
  ['containers', 'C4 Контейнеры', 'C4 Containers', `C4Container
  Container(web, "«Сайт|Site»", "HTML")
  Container(api, "API", "Node.js")
  Rel(web, api, "«Запрос|Request»")`],
  ['components', 'C4 Компоненты', 'C4 Components', `C4Component
  Component(search, "«Поиск|Search»", "API")
  Component(index, "«Индекс|Index»", "SQL")
  Rel(search, index, "«Чтение|Read»")`],
  ['dynamic', 'C4 Динамика', 'C4 Dynamic', `C4Dynamic
  Person(u, "«Клиент|Client»")
  System(a, "«Приложение|App»")
  Rel(u, a, "«Вход|Login»")`],
  ['deploy', 'C4 Развёртывание', 'C4 Deployment', `C4Deployment
  Deployment_Node(host, "«Сервер|Server»") {
    Container(web, "«Сайт|Site»", "HTTP")
    Container(api, "API", "Node.js")
  }
  Rel(web, api, "«Запрос|Request»")`],
  ['c4beta', 'C4 Beta', 'C4 Beta', `c4-beta
  person user "«Автор|Author»"
  softwareSystem plan "Plan"
  user --> plan : "«Создаёт доску|Creates board»"`],
] as const;

const months = '[«"Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"|Jan, Feb, Mar, Apr, May, Jun, Jul, Aug, Sep, Oct, Nov, Dec»]';
const largeSamples = [
  ['year', 'Продажи за год', 'Annual sales', `xychart-beta
  title "«Продажи по каналам за год|Annual sales by channel»"
  x-axis "«Заказы|Orders»" ${months}
  y-axis 0 --> 800
  bar "«Сайт|Website»" [240, 290, 360, 325, 430, 475, 390, 440, 590, 545, 720, 670]
  bar "«Розница|Retail»" [380, 340, 405, 420, 380, 315, 300, 355, 450, 395, 530, 605]
  bar "«Партнёры|Partners»" [110, 135, 160, 180, 215, 190, 235, 265, 280, 310, 380, 335]`],
  ['trends', 'Динамика аудитории', 'Audience trends', `xychart-beta
  title "«Активная аудитория по платформам|Active users by platform»"
  x-axis "«Аудитория, тыс.|Users, k»" ${months}
  line "Web" [28, 33, 35, 40, 58, 54, 51, 60, 67, 64, 79, 87]
  line "iOS" [19, 23, 25, 35, 42, 39, 43, 49, 57, 61, 73, 81]
  line "Android" [12, 16, 21, 24, 29, 40, 46, 48, 54, 63, 71, 78]`],
  ['expenses', 'Бюджет фестиваля', 'Festival budget', `pie showData
  title «Бюджет фестиваля, тыс. руб.|Festival budget, thousand RUB»
  "«Площадка|Venue»" : 360
  "«Артисты|Artists»" : 280
  "«Сцена и свет|Stage and lighting»" : 165
  "«Команда|Staff»" : 120
  "«Продвижение|Marketing»" : 90
  "«Транспорт|Transport»" : 80
  "«Питание|Catering»" : 60
  "«Резерв|Reserve»" : 45`],
  ['compare', 'Сравнение продуктов', 'Product comparison', `radar-beta
  title «Оценка трёх продуктов|Review of three products»
  axis a["«Удобство|Usability»"], b["«Скорость|Speed»"], c["«Цена|Price»"], d["«Дизайн|Design»"]
  axis e["«Сервис|Service»"], f["API"], g["«Поиск|Search»"], h["«Экспорт|Export»"]
  curve x["«Альфа|Alpha»"]{9, 8, 4, 9, 7, 6, 8, 5}
  curve y["«Бета|Beta»"]{6, 9, 7, 5, 8, 9, 6, 7}
  curve z["«Гамма|Gamma»"]{8, 5, 9, 7, 6, 4, 9, 8}
  max 10`],
  ['combo', 'План и факт', 'Target and actual', `xychart-beta
  title "«Подписки за год|Annual subscriptions»"
  x-axis "«Месяц|Month»" ${months}
  bar "«Факт|Actual»" [875, 960, 1110, 990, 1300, 1190, 1050, 1260, 1490, 1640, 1920, 1830]
  line "«План|Target»" [900, 950, 1050, 1150, 1200, 1250, 1300, 1350, 1450, 1550, 1700, 1850]`],
  ['bigmind', 'Запуск продукта', 'Product launch', `mindmap
  root((«Запуск продукта|Product launch»))
    «Исследования|Research»
      «Интервью|Interviews»
      «Сегменты|Segments»
      «Конкуренты|Competitors»
      «Гипотезы|Hypotheses»
    «Дизайн|Design»
      «Сценарии|Journeys»
      «Прототип|Prototype»
      «Макеты|Mockups»
      «Тесты|Tests»
    «Разработка|Engineering»
      «Сервер|Server»
      «Приложение|App»
      «Интеграции|Integrations»
      «Мониторинг|Monitoring»
    «Продвижение|Marketing»
      «Сайт|Website»
      «Рассылки|Newsletters»
      «Партнёры|Partners»
      «События|Events»
    «Продажи|Sales»
      «Тарифы|Plans»
      «Демо|Demo»
      «Оплата|Payments»
      «Продление|Renewal»
    «Поддержка|Support»
      «База знаний|Knowledge base»
      «Обучение|Training»
      «Чат|Chat»
      «Обратная связь|Feedback»`],
  ['bigflow', 'Обработка заказа', 'Order fulfilment', `flowchart TD
  A[«Заказ|Order»] --> B{«В наличии?|In stock?»}
  B -->|«Да|Yes»| C[«Резерв|Reserve»]
  B -->|«Нет|No»| D{«Есть замена?|Alternative?»}
  D -->|«Да|Yes»| E[«Согласовать замену|Approve swap»]
  E --> C
  D -->|«Нет|No»| F[«Лист ожидания|Waiting list»]
  C --> G{«Оплачено?|Paid?»}
  G -->|«Нет|No»| H[«Повтор оплаты|Retry payment»]
  H --> G
  G -->|«Да|Yes»| I[«Сборка|Picking»]
  I --> J{«Доставка?|Delivery?»}
  J -->|«Да|Yes»| K[«Курьер|Courier»]
  J -->|«Нет|No»| L[«Пункт выдачи|Pickup point»]
  K --> M[«Получение|Collect»]
  L --> M
  M --> N[«Запрос отзыва|Ask for feedback»]`],
  ['biggantt', 'Релиз приложения', 'App release', `gantt
  title «Релиз приложения за восемь недель|Eight week app release»
  dateFormat YYYY-MM-DD
  axisFormat %d.%m
  section «Исследование|Research»
  «Интервью|Interviews» :done, a, 2027-02-01, 6d
  «Анализ|Analysis» :done, b, after a, 4d
  «Требования|Specs» :done, c, after b, 3d
  section «Дизайн|Design»
  «Прототип|Prototype» :active, d, after b, 6d
  «Макеты|Screens» :e, after d, 6d
  «Иконки|Icons» :f, after d, 4d
  section «Разработка|Engineering»
  API :g, after c, 10d
  «Клиент|Client» :h, after e, 11d
  «Интеграция|Integration» :crit, i, after g h, 5d
  section «Проверка|Testing»
  «Сценарии|Test cases» :j, after e, 7d
  «Тестирование|QA» :k, after i j, 6d
  «Исправления|Fixes» :l, after k, 6d
  section «Публикация|Launch»
  «Описание|Description» :m, after f, 8d
  «Модерация|Review» :n, after l m, 5d
  «Релиз|Release» :milestone, o, after n, 0d`],
  ['bigsequence', 'Бронирование билета', 'Ticket booking', `sequenceDiagram
  participant U as «Гость|Guest»
  participant W as «Сайт|Website»
  participant T as «Касса|Ticket desk»
  participant B as «Банк|Bank»
  participant M as «Почта|Mail»
  U->>W: «Выбрать места|Select seats»
  W->>T: «Уточнить наличие|Check availability»
  T-->>W: «Свободны|Seats available»
  W->>T: «Резерв на 10 минут|Hold for 10 minutes»
  T-->>W: «Номер брони|Booking ID»
  W-->>U: «Показать итог|Show total»
  U->>W: «Подтвердить|Confirm»
  W->>B: «Запрос оплаты|Request payment»
  B-->>W: «Оплачено|Paid»
  W->>T: «Выпустить билет|Issue ticket»
  T-->>W: «Билет с QR-кодом|Ticket with QR code»
  W->>M: «Отправить билет|Send ticket»
  M-->>U: «Письмо с билетом|Ticket email»
  W-->>U: «Заказ готов|Booking complete»`],
  ['biger', 'Схема магазина', 'Shop database', `erDiagram
  CUSTOMER ||--o{ PURCHASE : «оформляет|places»
  PURCHASE ||--|{ LINE : «включает|includes»
  PRODUCT ||--o{ LINE : «входит|appears»
  CATEGORY ||--o{ PRODUCT : «объединяет|groups»
  PURCHASE ||--o{ PAYMENT : «оплата|payment»
  PURCHASE ||--o| SHIPMENT : «доставка|delivery»
  CUSTOMER {
    int id PK
    string email
  }
  PURCHASE {
    int id PK
    int customer_id FK
    date created
  }
  LINE {
    int purchase_id FK
    int product_id FK
    int quantity
  }
  PRODUCT {
    int id PK
    int category_id FK
    string name
    float price
  }
  CATEGORY {
    int id PK
    string title
  }
  PAYMENT {
    int id PK
    int purchase_id FK
    float total
  }
  SHIPMENT {
    int id PK
    int purchase_id FK
    string status
  }`],
] as const;

export function mermaidTemplates(locale: 'ru' | 'en') {
  return [...samples,...largeSamples].map(([id, ru, en, source], i) => ({
    large: i >= samples.length,
    id, label: locale === 'ru' ? ru : en,
    code: source.replace(/«([^|]+)\|([^»]+)»/g, (_, a, b) => locale === 'ru' ? a : b),
  }));
}
