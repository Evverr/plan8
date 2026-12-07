// Display only. Skip quoted board, layer and preset names in confirmation messages.
const shortWords = new Set((
  'а и но да или либо что как если то ' +
  'в во к ко с со о об обо у на над под от до за по из из-за из-под для при про без через ' +
  'я ты он она оно мы вы они его её ее их мне нам вам им нас вас мой наш ваш ' +
  'не ни'
).split(' '));

export function popupText(text: string): string {
  return text.replace(/«[^»]*»|[\p{L}\p{N}_-]+ (?=[\p{L}\p{N}«„“"(])/gu, part => {
    const word = part.slice(0, -1);
    return shortWords.has(word.toLowerCase()) ? word + '\u00a0' : part;
  });
}
