import { describe, expect, it } from 'vitest';
import { popupText } from '../src/ui/popupText';

describe('popup typography', () => {
  it('keeps consecutive short words together, including at the start of a sentence', () => {
    expect(popupText('В меню и между панелями. Чтобы он не мешал.')).toBe(
      'В\u00a0меню и\u00a0между панелями. Чтобы он\u00a0не\u00a0мешал.');
  });

  it('preserves quoted names and binds the preceding preposition', () => {
    expect(popupText('В «Я и ты» и на доске')).toBe('В\u00a0«Я и ты» и\u00a0на\u00a0доске');
  });

  it('preserves line breaks, punctuation, word endings and existing nonbreaking spaces', () => {
    const text = 'Доски, а\nпотом меню. Он — автор. И\u00a0ещё.';
    expect(popupText(text)).toBe(text);
  });
});
