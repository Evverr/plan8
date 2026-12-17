import { currentLocale } from '../i18n/english';
import type { Item } from '../model/types';

// Stable sticker IDs are stored on boards independently of bundled asset URLs.
const PLAIN = import.meta.glob<string>('../../assets/doodles/*.svg', { eager: true, query: '?url', import: 'default' });
const OUTLINED = import.meta.glob<string>('../../assets/doodles/outlined/*.svg', { eager: true, query: '?url', import: 'default' });
const BRIGHT = import.meta.glob<string>('../../assets/doodles/bright/*.png', { eager: true, query: '?url', import: 'default' });
const CATS = import.meta.glob<string>('../../assets/doodles/cat/*.png', { eager: true, query: '?url', import: 'default' });
const CAPYBARAS = import.meta.glob<string>('../../assets/doodles/capybara/*.png', { eager: true, query: '?url', import: 'default' });
const CAPYBARAS_EN = import.meta.glob<string>('../../assets/doodles/capybara/en/*.png', { eager: true, query: '?url', import: 'default' });
const OBJECTS = import.meta.glob<string>('../../assets/doodles/objects/*.png', { eager: true, query: '?url', import: 'default' });
const VOLUME = import.meta.glob<string>('../../assets/doodles/volume/*.svg', { eager: true, query: '?url', import: 'default' });
const PEOPLE = import.meta.glob<string>('../../assets/doodles/people/*.png', { eager: true, query: '?url', import: 'default' });

const NAMES: Record<string, string> = {
  '01-love': 'Любовь', '02-on-fire': 'В ударе', '03-you-star': 'Ты звезда', '04-looking': 'Смотрю', '05-good-idea': 'Хорошая идея',
  '06-nice': 'Отлично', '07-peace': 'Мир', '08-good-vibes': 'Хорошие вибрации', '09-lets-go': 'Поехали', '10-flower-power': 'Сила цветов',
  '11-coffee-break': 'Кофе-брейк', '12-wow': 'Вау', '13-electric': 'Энергия', '14-best-buds': 'Лучшие друзья', '15-party-time': 'Вечеринка',
  'v-beer': 'Пиво', 'v-cake': 'Торт', 'v-cup': 'Кубок', 'v-flag': 'Флаг', 'v-flower': 'Цветок', 'v-gift': 'Подарок', 'v-king-or-queen': 'Корона',
  'p-01-curls': 'Кудри', 'p-03-red-hair': 'Рыжие волосы', 'p-04-purple-glasses': 'Фиолетовые очки', 'p-05-green-jacket': 'Зелёная куртка',
  'v-like': 'Лайк', 'v-love': 'Сердце', 'v-martini': 'Мартини', 'v-money': 'Деньги', 'v-number-one': 'Номер один', 'v-smile': 'Улыбка', 'v-star': 'Звезда',
};

const idOf = (path: string) => path.match(/([^/]+)\.(svg|png)$/)![1];

/** A sticker: its picture in the picker, on the board (`outlined`), and its set (the picker shows them apart). */
export const DOODLE_SETS = {
  cat: 'Коты', capybara: 'Капибара', bright: 'Яркие стикеры', doodle: '', objects: 'Предметы', volume: 'Значки', people: 'Персонажи',
} as const;

export interface Doodle { id: string; name: string; url: string; outlined: string; set: keyof typeof DOODLE_SETS }

const labels: Record<string,string> = {
  '01-grapes': 'Виноград',
  '01-letter': 'Письмо',
  '02-cloud': 'Облако',
  '02-round-monster': 'Круглый монстрик',
  '03-pink-cyclops': 'Розовый циклоп',
  '03-rocket': 'Ракета',
  '04-cupcake': 'Кекс',
  '04-orange-alien': 'Оранжевый пришелец',
  '05-pink-watermelon': 'Розовый арбуз',
  '05-saturn': 'Сатурн',
  '06-ghost': 'Привидение',
  '06-light-bulb': 'Лампочка',
  '07-pickle': 'Огурчик',
  '08-teal-book': 'Бирюзовая книга',
  '09-banana': 'Банан',
  '10-blue-ornament': 'Синий ёлочный шар',
  '11-cactus': 'Кактус',
  '12-blue-monster': 'Синий монстрик',
  '13-watermelon-half': 'Половинка арбуза',
  '14-biscuit': 'Печенье',
  '15-avocado': 'Авокадо',
  '16-lollipop': 'Леденец',
  '17-orange-dinosaur': 'Оранжевый динозавр',
  '18-orange-face': 'Оранжевая мордочка',
  '19-green-watermelon': 'Зелёный арбуз',
  '21-robot': 'Робот',
  '22-open-book': 'Открытая книга',
  'already-doing':'Уже делаю', approved:'Согласовано', coffee:'Кофе', deadline:'Дедлайн', done:'Готово',
  'in-progress':'В работе', online:'На связи', question:'Вопрос', revisions:'Правки', vacation:'Отпуск',
  brush:'Кисть', camera:'Камера', controller:'Геймпад', cup:'Кубок', football:'Мяч',
  gloves:'Перчатки', guitar:'Гитара', headphones:'Наушники', poster:'Постер', sneaker:'Кроссовок',
};

function pack(set: Exclude<Doodle['set'],'doodle'>, files: Record<string,string>, prefix: string = set): Doodle[] {
  return Object.entries(files).map(([path,url]) => {
    const key = idOf(path).normalize('NFC');
    const id = `${prefix}-${key}`;
    const name = NAMES[id] ?? labels[key] ?? key.replace(/^\d+\s+|\s+1$/g,'');
    return {id,name,url,outlined:url,set};
  }).sort((a,b)=>a.id.localeCompare(b.id,'ru',{numeric:true}));
}

export const DOODLES: Doodle[] = [
  ...Object.entries(PLAIN).map(([path, url]): Doodle => {
    const id = idOf(path);
    return { id, name: NAMES[id] ?? id, url, outlined: OUTLINED[`../../assets/doodles/outlined/${id}.svg`] ?? url, set: 'doodle' };
  }).sort((a, b) => a.id.localeCompare(b.id)),
  ...pack('bright', BRIGHT),
  ...pack('cat', CATS),
  ...pack('capybara', CAPYBARAS),
  ...pack('objects', OBJECTS),
  ...pack('volume', VOLUME, 'v'),
  ...pack('people', PEOPLE, 'p'),
];

const BY_ID = new Map(DOODLES.map((d) => [d.id, d]));
const EN_BY_ID = new Map(pack('capybara', CAPYBARAS_EN).map(d => [d.id, d]));
export function doodle(id: string | undefined, language = currentLocale()) {
  if (!id) return;
  return (language === 'en' ? EN_BY_ID.get(id) : undefined) ?? BY_ID.get(id);
}

// A starter board can keep its own language. The override belongs to the
// presentation snapshot only, never to a saved or synchronized sticker.
const languages = new WeakMap<Item, ReturnType<typeof currentLocale>>();
export function setDoodleLanguage(it: Item, language: ReturnType<typeof currentLocale>) {
  languages.set(it, language);
}
export const doodlePicture = (it: Item) => doodle(it.doodle, languages.get(it))?.outlined;

/** How big a sticker comes onto the board, across. */
export const DOODLE_SIZE = 128;
export const doodleSize = (id: string, base = DOODLE_SIZE) => doodle(id)?.set === 'volume' ? base * 0.75 : base;
