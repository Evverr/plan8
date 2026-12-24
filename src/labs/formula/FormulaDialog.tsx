import { useLayoutEffect, useRef, useState } from 'react';
import { MathfieldElement, convertLatexToMarkup, validateLatex } from 'mathlive';
import 'mathlive/static.css';
import type { Editor } from '../../editor/editor';
import type { Item } from '../../model/types';
import { boxOf } from '../../canvas/geometry';
import { currentLocale, interfaceText as tr } from '../../i18n/english';
import { readJSON, readText, writeJSON, writeText } from '../../storage';
import { PanelIcon } from '../../ui/PanelIcon';
import { FormulaHelp } from './FormulaHelp';
import { PanelHeading } from '../../ui/PanelHeading';
import { isLocked } from '../labs';
import { fitFormula, objMax } from '../docObjects';
import { cleanLatex, formulaBox, LIMIT, safeLatex } from './model';
import { renderFormula } from './preview';
import './formula.css';

MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;
// Only these hard-coded examples are used as HTML on the template keys.
const templates = [
  ['\\tfrac{a}{b}', 'Дробь', '\\frac{#@}{#?}'], ['\\sqrt{x}', 'Корень', '\\sqrt{#@}'],
  ['x^n', 'Степень', '#@^{#?}'], ['x_n', 'Индекс', '#@_{#?}'],
  ['∫', 'Интеграл', '\\int_{#?}^{#?}#?\\,dx'], ['∑', 'Сумма', '\\sum_{#?}^{#?}#?'],
  ['\\lim', 'Предел', '\\lim_{#?\\to #?}#?'], ['\\tfrac{d}{dx}', 'Производная', '\\frac{d}{dx}#?'],
  ['\\vec{a}', 'Вектор', '\\vec{#@}'], ['(x)', 'Скобки', '\\left(#@\\right)'],
  ['\\left[\\begin{smallmatrix}a&b\\\\c&d\\end{smallmatrix}\\right]', 'Матрица', '\\begin{pmatrix}#?&#?\\\\#?&#?\\end{pmatrix}'],
  ['\\left\\{\\begin{smallmatrix}x\\\\y\\end{smallmatrix}\\right.', 'Система уравнений', '\\begin{cases}#?\\\\#?\\end{cases}'],
].map(([sample, label, value]) => ({ label, value, html: convertLatexToMarkup(sample) }));
const signs = [
  ['Операции', '±∓×÷⋅≠≈≤≥≡∝∞∂∇∑∏∫√'],
  ['Греческие буквы', 'αβγδεζηθικλμνξοπρστυφχψωΓΔΘΛΞΠΣΦΨΩ'],
  ['Геометрия и логика', '∠⊥∥△°→↔⇒⇔∈∉∪∩⊂⊆∅ℝℤℕ∀∃'],
];
const latexForSign: Record<string, string> = {
  '°': '^{\\circ}', '√': '\\sqrt{#?}', 'ℝ': '\\mathbb{R}', 'ℤ': '\\mathbb{Z}', 'ℕ': '\\mathbb{N}',
  '△': '\\triangle', '⋅': '\\cdot', '⊥': '\\perp', '∥': '\\parallel',
};
const modes = ['Редактор', 'Символы', 'LaTeX'] as const;
type Mode = typeof modes[number];
const MODE = 'planx-formula-mode', RECENT = 'planx-formula-symbols';
type Props = { editor: Editor; item?: Item; close: () => void };

export function FormulaDialog({ editor, item, close }: Props) {
  const [mode, setMode] = useState<Mode>(() => modes.find(m => m === readText(MODE)) ?? modes[0]);
  const [raw, setRaw] = useState(item?.formula?.latex ?? '');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [help, setHelp] = useState(false);
  const [keys, setKeys] = useState(0);
  const layouts = ['1234567890+-=×÷.xyzπ', 'abcdefghijklmnopqrstuvwxyz', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  const [recent, setRecent] = useState(() => {
    const value = readJSON<string[]>(RECENT);
    return Array.isArray(value) ? value.filter(s => signs.some(([, chars]) => chars.includes(s))).slice(0, 10) : [];
  });
  const holder = useRef<HTMLDivElement>(null), field = useRef<MathfieldElement>();
  const source = useRef<HTMLTextAreaElement>(null);
  const code = mode === 'LaTeX';
  const latex = cleanLatex(raw);
  const invalid = !safeLatex(latex);
  const initial = useRef(invalid ? '' : latex);
  useLayoutEffect(() => {
    MathfieldElement.locale = currentLocale();
    const mf = new MathfieldElement();
    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.setAttribute('aria-label', tr('Формула'));
    mf.setAttribute('virtual-keyboard-toggle', 'off');
    holder.current!.append(mf);
    mf.menuItems = [];
    field.current = mf;
    mf.setValue(initial.current, { silenceNotifications: true });
    const update = () => { setRaw(mf.getValue()); setError(''); };
    mf.addEventListener('input', update);
    return () => {
      field.current = undefined;
      mf.removeEventListener('input', update);
      mf.remove();
    };
  }, []);
  useLayoutEffect(() => {
    if (help) return;
    const mf = field.current!;
    mf.readOnly = code;
    if (code) source.current?.focus();
    else mf.focus();
  }, [code, help]);

  const changeSource = (value: string) => {
    setRaw(value);
    setError('');
    const s = cleanLatex(value);
    try { field.current!.setValue(safeLatex(s) ? s : '', { silenceNotifications: true }); }
    catch { setError('Проверьте запись LaTeX'); }
  };
  const syntaxError = () => {
    try { return invalid || !!validateLatex(latex).length; } catch { return true; }
  };
  const changeMode = (next: Mode) => {
    if (code && next !== mode && syntaxError()) { setError('Проверьте запись LaTeX'); return; }
    writeText(MODE, next);
    setMode(next);
    setError('');
  };
  const insert = (value: string) => {
    const mf = field.current!;
    mf.focus();
    mf.insert(value, { format: 'latex', selectionMode: 'placeholder' });
    setRaw(mf.getValue());
    setError('');
  };
  const addSign = (s: string) => {
    insert(latexForSign[s] ?? s);
    const next = [s, ...recent.filter(c => c !== s)].slice(0, 10);
    setRecent(next);
    writeJSON(RECENT, next);
  };
  const apply = async () => {
    if (!latex || pending) return;
    if (syntaxError() || /\\(?:frac|dfrac|tfrac|sqrt)\s*$/.test(latex)) { setError('Проверьте запись LaTeX'); return; }
    if (/\\placeholder\b/.test(latex)) { setError('Заполните пустые поля формулы'); return; }
    setPending(true);
    try {
      const formula = await renderFormula(latex);
      if (!field.current || field.current.closest('[inert]')) return;
      const old = item && editor.board.get(item.id);
      if (!editor.canvas || editor.looking || (item && (!old || isLocked(old) || old.formula?.latex !== item.formula?.latex))) {
        setError('Формула изменена или недоступна. Откройте её заново.');
        return;
      }
      const a = editor.toWorld(0, 0), b = editor.toWorld(editor.canvas.clientWidth, editor.canvas.clientHeight);
      const others = old ? [] : editor.shown().filter(i => i.type !== 'frame').map(boxOf);
      const box = formulaBox(formula, { ...a, w: b.x - a.x, h: b.y - a.y }, others, old);
      const target = old ?? editor.newItem('formula', box.x, box.y, { ...box, formula });
      if (old) {
        const size = old.inDoc ? fitFormula({ w: box.w, h: box.h }, objMax(editor.board.get(old.inDoc))) : box;
        editor.board.update(old.id, { ...size, formula });
      } else editor.addItem(target);
      editor.setSelection([target.id]);
      close();
    } catch { setError('Не удалось отобразить формулу. Проверьте запись или сократите её.'); }
    finally { if (field.current) setPending(false); }
  };
  const symbolRow = (name: string, chars: string) => <div className="formula-group" key={name}>
    <div>{tr(name)}</div>
    <div className="formula-keys">{[...chars].map(s => <button type="button" key={s} onClick={() => addSign(s)}>{s}</button>)}</div>
  </div>;
  const command = (name: 'moveToPreviousChar' | 'moveToNextChar' | 'deleteBackward') => {
    field.current?.focus();
    field.current?.executeCommand(name);
  };
  return <>
  <div hidden={help} className="pop formula-pop" role="dialog" aria-modal="true" aria-label={tr('Формулы')}
    onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void apply(); } }}>
    <PanelHeading title={tr('Формулы')} onClose={close} />
    <div className="formula-tabs">
      {modes.map(m => <button key={m} aria-pressed={mode === m} onClick={() => changeMode(m)}>{tr(m)}</button>)}
    </div>
    <div className="formula-field" ref={holder} translate="no" />
    <div className="formula-body" onPointerDown={e => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }}>
      {code ? (
        <textarea ref={source} aria-label="LaTeX" spellCheck={false} autoCapitalize="off" autoCorrect="off"
          placeholder={'E = mc^2'} value={raw} onChange={e => changeSource(e.target.value)} />
      ) : mode === 'Символы' ? <>
        {!!recent.length && symbolRow('Недавние', recent.join(''))}
        {signs.map(([title, chars]) => symbolRow(title, chars))}
      </> : <>
        <div className="formula-keys formula-templates">
          {templates.map(({ html, label, value }) => <button type="button" title={tr(label)} aria-label={tr(label)}
            key={label} onClick={() => insert(value)} dangerouslySetInnerHTML={{ __html: html }} />)}
        </div>
        <div className="formula-keys formula-input">
          {[...layouts[keys]].map(k =>
            <button type="button" key={k} onClick={() => insert(k)}>{k}</button>)}
        </div>
      </>}
    </div>
    {code ? <div className="formula-source-actions" onPointerDown={e => e.preventDefault()}>
        <button onClick={() => source.current?.select()}>{tr('Выделить всё')}</button>
        <button disabled={!latex} onClick={async () => {
          try { await navigator.clipboard.writeText(latex); }
          catch { source.current?.select(); document.execCommand('copy'); }
        }}>{tr('Копировать LaTeX')}</button>
      </div> : <div className="formula-nav" onPointerDown={e => e.preventDefault()}>
      <button onClick={() => { if (mode !== 'Редактор') changeMode('Редактор'); setKeys(mode !== 'Редактор' ? 1 : (keys + 1) % 3); }}>{mode === 'Редактор' ? ['abc', 'ABC', '123'][keys] : 'abc'}</button>
      <button aria-label={tr('Курсор влево')} onClick={() => command('moveToPreviousChar')}>←</button>
      <button aria-label={tr('Курсор вправо')} onClick={() => command('moveToNextChar')}>→</button>
      <button aria-label={tr('Удалить символ')} onClick={() => command('deleteBackward')}>⌫</button>
    </div>}
    {(error || invalid) && <div role="alert">{tr(error || (latex.length > LIMIT ? 'Слишком длинная формула' : 'Проверьте запись LaTeX'))}</div>}
    <div className="modal-foot">
      <button type="button" className="formula-help-button" title={tr('Как вводить формулы')}
        aria-label={tr('Как вводить формулы')} aria-haspopup="dialog" onClick={() => setHelp(true)}>
        <PanelIcon name="question" />
      </button>
      <button className="btn" onClick={close}>{tr('Отмена')}</button>
      <button className="btn primary" disabled={!latex || invalid || pending} onClick={apply}>{tr(item ? 'Применить' : 'Добавить')}</button>
    </div>
  </div>
  {help && <FormulaHelp close={() => setHelp(false)} />}
  </>;
}
