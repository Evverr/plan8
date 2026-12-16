import { expect, until } from '../lib.mjs';

export const checks = {
  async 'voice note only explains the limit after an automatic stop'(p) {
    await p.waitForPanels();
    // A local audio stream exercises MediaRecorder without asking for the user's microphone.
    await p.ev(`(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = window.testAudio = new AudioContext();
        const tone = ctx.createOscillator(), dest = ctx.createMediaStreamDestination();
        tone.connect(dest); tone.start();
        return dest.stream;
      };
      const schedule = window.setTimeout, cancel = window.clearTimeout;
      window.setTimeout = (fn, ms, ...args) => {
        const id = schedule(fn, ms, ...args);
        if (ms > 175000 && ms <= 180000) window.noteLimit = { id, ms, fn };
        return id;
      };
      window.clearTimeout = id => {
        if (window.noteLimit?.id === id) window.noteLimit = null;
        cancel(id);
      };
    })()`);
    const click = async selector => p.click(await p.at(selector));
    if (!(await p.rect('.tools [data-key="audio"]'))) await click('.tools > button[aria-label="Ещё"]');
    await click('[data-key="audio"], [data-more-key="audio"]');
    for (const selector of ['.rec-mic', '.recorder .panel-heading-close']) {
      await p.mouse('mouseMoved', ...await p.at(selector));
      expect(await p.ev(`document.querySelector('${selector}').matches('[aria-label]:not([title],[data-tip])')`), 'label without tooltip').toBeTruthy();
    }
    await click('.rec-mic');
    await click('.rec-stop-btn');
    await until(() => p.rect('.rec-preview-play'), 'manual stop goes to preview', 3000);
    expect(await p.rect('#rec-limit'), 'no warning on manual stop').toBeFalsy();
    await p.ev('testAudio.close()');
    await click('.recorder.recorded .row .btn');
    await click('.rec-mic');
    expect(await p.ev('noteLimit.ms'), 'three-minute timer').toBeNear(180000,1000);
    await click('.rec-pause-btn');
    expect(await p.ev('window.noteLimit'), 'timer cancelled while paused').toBeFalsy();
    await click('.rec-pause-btn');
    await p.ev('noteLimit.fn()');
    const message = () => p.ev("document.querySelector('#rec-limit')?.textContent.replace(/\\s+/g,' ')");
    await until(async () => (await message())?.includes('3 минут'), 'Russian notice', 3000);
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await until(async () => (await message())?.includes('3 minutes'), 'English notice', 3000);
    await click('.recorder.message-pop .btn');
    await until(() => p.rect('.rec-preview-play'), 'preview after acknowledgement', 3000);
    await click('.recorder.recorded .primary');
    expect(await p.ev("planx.board.list().some(it=>it.type==='audio' && it.src?.startsWith('data:audio/'))"), 'recording remains usable').toBeTruthy();
    await p.ev('testAudio.close()');
  },
};
