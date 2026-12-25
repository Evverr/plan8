import type { Editor } from '../editor/editor';
import { interfaceText } from '../i18n/english';
import { SLIDE_COLORS, slideSwatch } from '../labs/slidePalette';
import { textPalette } from '../labs/textContrast';
import { STRONG_COLORS } from '../model/types';
import { swatchStyle } from './ColorChoices';
import { ColorPicker } from './ColorPicker';
import { useFloatingPicker } from './useFloatingPicker';

export type SwatchProps = {
  editor: Editor; label: string; colors: Record<string, string>; current: string | null | undefined;
  none?: boolean; twoRows?: boolean; slide?: boolean; onColor: (c: string) => void;
};

/** Shared by the slide toolbars and the properties menu. */
export function ColorSwatches({ editor, label, colors, current, none, twoRows, slide, onColor }: SwatchProps) {
  const { picking, setPicking, anchor: swatch, box, spot } = useFloatingPicker();
  if (slide) {
    current = slideSwatch(current, colors);
    none = none || 'none' in colors;
    colors = SLIDE_COLORS;
    label = interfaceText(label);
  }
  const name = (key: string) => {
    if (slide && key === '#FFFFFF') return `${label}: ${interfaceText('Белый')}`;
    if (slide && key === '#000000') return `${label}: ${interfaceText('Чёрный')}`;
    if (colors === textPalette && key === 'ink') return interfaceText('Цвет текста: авто');
    if (colors === textPalette && key === '#FFFFFF') return interfaceText('Цвет текста: белый');
    return `${label}: ${key}`;
  };
  const custom = current?.startsWith('#') && !colors[current] ? current : null;
  return (
    <>
      <div className={`params-colors ${slide ? 'two-rows slide-colors' : twoRows ? 'two-rows' : ''}`}>
        {Object.entries(colors).map(([k, v]) => (
          <button key={k} className={`sw ${k === 'none' ? 'none' : slide && (k === '#000000' || k === STRONG_COLORS.graphite) ? 'deep' : ''} ${current === k ? 'on' : ''}`} style={swatchStyle(v || 'var(--ink)')}
            aria-label={name(k)} onClick={() => onColor(k)} />
        ))}
        {none && <button className={`sw none ${current === 'none' ? 'on' : ''}`} aria-label={interfaceText(`${label}: нет`)} onClick={() => onColor('none')} />}
        <button ref={swatch} className={`sw custom ${custom || picking ? 'on' : ''}`} style={custom ? swatchStyle(custom) : undefined} aria-label={interfaceText(`${label}: свой цвет`)}
          onClick={() => setPicking(!picking)} />
      </div>
      {picking && <ColorPicker value={custom ?? (current && colors[current]?.startsWith('#') ? colors[current] : STRONG_COLORS.graphite)} onChange={onColor} onStart={() => editor.beginChange()} onEnd={() => editor.endChange()} at={spot} box={box} />}
    </>
  );
}
