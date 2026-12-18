// Each row has ten pairs. The language is chosen once, at the first visit.
const words = {
  ru: [
    'Киви','Манго','Океан','Кедр','Маяк','Лотос','Комета','Панда','Лайм','Тукан',
    'Персик','Ананас','Лимон','Клён','Кокос','Авокадо','Инжир','Абрикос','Гранат','Мандарин',
    'Малина','Черника','Вишня','Рябина','Слива','Клубника','Брусника','Ежевика','Клюква','Виноград',
    'Коала','Енот','Лис','Тигр','Барс','Бобр','Ёжик','Белка','Капибара','Заяц',
    'Пингвин','Фламинго','Сокол','Сова','Синица','Колибри','Зимородок','Лебедь','Аист','Пеликан',
    'Кит','Дельфин','Медуза','Морж','Краб','Скат','Осьминог','Тюлень','Коралл','Жемчуг',
    'Рассвет','Закат','Радуга','Бриз','Ветер','Облако','Снежинка','Искра','Север','Волна',
    'Звезда','Луна','Солнце','Марс','Нептун','Сатурн','Орбита','Венера','Космос','Юпитер',
    'Ромашка','Ирис','Тюльпан','Лаванда','Пион','Жасмин','Мята','Магнолия','Мак','Ландыш',
    'Янтарь','Алмаз','Рубин','Сапфир','Топаз','Изумруд','Аметист','Опал','Агат','Нефрит',
  ],
  en: [
    'Kiwi','Mango','Ocean','Cedar','Beacon','Lotus','Comet','Panda','Lime','Toucan',
    'Peach','Pineapple','Lemon','Maple','Coconut','Avocado','Fig','Apricot','Pomegranate','Tangerine',
    'Raspberry','Blueberry','Cherry','Rowan','Plum','Strawberry','Lingonberry','Blackberry','Cranberry','Grape',
    'Koala','Raccoon','Fox','Tiger','Leopard','Beaver','Hedgehog','Squirrel','Capybara','Hare',
    'Penguin','Flamingo','Falcon','Owl','Chickadee','Hummingbird','Kingfisher','Swan','Stork','Pelican',
    'Whale','Dolphin','Jellyfish','Walrus','Crab','Stingray','Octopus','Seal','Coral','Pearl',
    'Dawn','Sunset','Rainbow','Breeze','Wind','Cloud','Snowflake','Spark','North','Wave',
    'Star','Moon','Sun','Mars','Neptune','Saturn','Orbit','Venus','Cosmos','Jupiter',
    'Daisy','Iris','Tulip','Lavender','Peony','Jasmine','Mint','Magnolia','Poppy','Lily',
    'Amber','Diamond','Ruby','Sapphire','Topaz','Emerald','Amethyst','Opal','Agate','Jade',
  ],
};

export function freeNickname(locale:unknown, occupied:Iterable<string>, preferred?:string):string {
  const pool = locale === 'en' ? words.en : words.ru;
  const used = new Set<string>();
  for (const name of occupied) used.add(name.trim().toLowerCase());
  if (preferred && !used.has(preferred.toLowerCase())) return preferred;
  const start = Math.floor(Math.random()*pool.length);
  for (let round=1; ; round++) {
    for (let i=0;i<pool.length;i++) {
      const word = pool[(start+i)%pool.length];
      const name = round === 1 ? word : word+' '+round;
      if (!used.has(name.toLowerCase())) return name;
    }
  }
}
