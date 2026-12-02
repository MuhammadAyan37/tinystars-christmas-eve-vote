"""Browser test of the parent page with a pretend Google connection.

python3 tests/page_test.py   (needs Playwright and Google Chrome)
Saves screenshots in tests/shots/.
"""
import asyncio, os, pathlib, subprocess, sys, time
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'tests' / 'shots'
PORT = 8771
URL = f'http://127.0.0.1:{PORT}/index.html'

FAKE = r"""
window.__calls = []; window.__fail = 0; window.__delay = 300; window.__formError = '';
function runner() {
  let ok = null, bad = null;
  const r = {
    withSuccessHandler(f) { ok = f; return r; },
    withFailureHandler(f) { bad = f; return r; },
    submitAnswer(form) {
      window.__calls.push(JSON.parse(JSON.stringify(form)));
      setTimeout(() => {
        if (window.__formError) return bad(new Error(window.__formError));
        if (window.__fail > 0) { window.__fail--; return bad(new Error('NetworkError: Connection failure due to HTTP 0')); }
        ok({ ok: true, children: form.children, answer: form.answer, replaced: 0 });
      }, window.__delay);
    }
  };
  return r;
}
window.google = { script: {
  get run() { return runner(); },
  url: { getLocation(cb) { cb({ parameter: {} }); } }
} };
"""

fails = 0
def check(name, cond, extra=''):
    global fails
    print(('ok   ' if cond else 'FAIL ') + name + (('  ' + extra) if extra else ''))
    if not cond:
        fails += 1


async def main():
    SHOTS.mkdir(exist_ok=True)
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', str(ROOT / 'apps-script')],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
            for label, vp, mobile in [('phone', {'width': 390, 'height': 844}, True), ('desktop', {'width': 1366, 'height': 900}, False)]:
                ctx = await b.new_context(viewport=vp, device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile)
                await ctx.add_init_script(FAKE)
                pg = await ctx.new_page()
                errs = []
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errs.append(m.text))
                await pg.goto(URL)
                await pg.wait_for_timeout(1200)
                await pg.screenshot(path=str(SHOTS / f'{label}-1-start.png'), full_page=True)

                # nothing filled in
                await pg.click('#send')
                await pg.wait_for_timeout(300)
                check(f'{label}: empty form shows both messages',
                      await pg.is_visible('#nameErr') and await pg.is_visible('#choiceErr'))
                check(f'{label}: nothing sent for an empty form', await pg.evaluate('window.__calls.length') == 0)
                if label == 'phone':
                    await pg.screenshot(path=str(SHOTS / f'{label}-2-errors.png'), full_page=True)

                # two children, Yes, with the first two tries failing (bad connection)
                await pg.fill('#kid0', 'Emma Singh')
                await pg.click('#addKid')
                await pg.fill('#kid1', 'Arjun Singh')
                await pg.click('label.choice.yes')
                check(f'{label}: Yes card lights up', await pg.evaluate("document.querySelector('.choice.yes').classList.contains('on')"))
                await pg.evaluate('window.__fail = 2')
                await pg.click('#send')
                await pg.wait_for_timeout(200)
                check(f'{label}: button shows Sending and is locked', await pg.evaluate("document.getElementById('send').disabled"))
                await pg.click('#send', force=True)  # a second tap must not send twice
                await pg.wait_for_selector('#thanks:not([hidden])', timeout=15000)
                calls = await pg.evaluate('window.__calls')
                check(f'{label}: retried after 2 failures and got through', len(calls) == 3, f'{len(calls)} calls')
                check(f'{label}: sent both children and Yes', calls[-1]['children'] == ['Emma Singh', 'Arjun Singh'] and calls[-1]['answer'] == 'half')
                await pg.screenshot(path=str(SHOTS / f'{label}-3-thanks.png'), full_page=True)

                # reopen the link: it remembers the answer and fills it in
                await pg.reload()
                await pg.wait_for_timeout(800)
                txt = await pg.text_content('#alreadyText')
                check(f'{label}: reopening shows the earlier answer', 'Emma Singh and Arjun Singh' in (txt or '') and 'half day' in (txt or ''))
                check(f'{label}: names and choice filled back in', await pg.input_value('#kid1') == 'Arjun Singh' and
                      await pg.evaluate("document.querySelector('input[value=half]').checked"))
                if label == 'phone':
                    await pg.screenshot(path=str(SHOTS / f'{label}-4-already.png'), full_page=True)

                # change to No and remove the second child
                await pg.click('.kid .rm')
                await pg.click('label.choice.no')
                await pg.evaluate('window.__calls = []')
                await pg.click('#send')
                await pg.wait_for_selector('#thanks:not([hidden])', timeout=8000)
                calls = await pg.evaluate('window.__calls')
                check(f'{label}: changed answer sent once with one child', len(calls) == 1 and calls[0]['children'] == ['Emma Singh'] and calls[0]['answer'] == 'full')

                # connection down the whole time: friendly message, form kept
                await pg.click('#again')
                await pg.evaluate('window.__calls = []; window.__fail = 99; window.__delay = 50')
                await pg.click('#send')
                await pg.wait_for_selector('#sendErr:not([hidden])', timeout=25000)
                check(f'{label}: gives up after 4 tries with a clear message', len(await pg.evaluate('window.__calls')) == 4 and
                      'internet connection' in (await pg.text_content('#sendErr')))
                check(f'{label}: typed name still there after failing', await pg.input_value('#kid0') == 'Emma Singh')
                check(f'{label}: button usable again', not await pg.evaluate("document.getElementById('send').disabled"))
                if label == 'phone':
                    await pg.screenshot(path=str(SHOTS / f'{label}-5-offline.png'), full_page=True)

                # a problem with the form reported by the server is shown as is, without retrying
                await pg.evaluate("window.__calls = []; window.__fail = 0; window.__formError = 'Please choose Yes or No.'")
                await pg.click('#send')
                await pg.wait_for_timeout(800)
                check(f'{label}: form problem from server shown without retrying', len(await pg.evaluate('window.__calls')) == 1 and
                      'Please choose Yes or No.' in (await pg.text_content('#sendErr')))
                await pg.evaluate("window.__formError = ''")

                # 8 children max, add button hides
                for _ in range(10):
                    if await pg.is_visible('#addKid'):
                        await pg.click('#addKid')
                check(f'{label}: at most 8 name boxes', await pg.evaluate("document.querySelectorAll('#kids input').length") == 8 and not await pg.is_visible('#addKid'))

                # 150 families in a row on this page (each one fresh) to be sure nothing builds up
                await pg.evaluate('window.__delay = 0')
                for i in range(150):
                    await pg.evaluate("""(i) => { localStorage.clear(); }""", i)
                await pg.goto(URL)
                t0 = time.time()
                for i in range(150):
                    if i:
                        await pg.click('#again')
                        await pg.evaluate("document.querySelectorAll('#kids .rm').forEach(b => b.click())")
                    await pg.fill('#kid0', f'Child Number {i}')
                    await pg.click('label.choice.yes' if i % 2 else 'label.choice.no')
                    await pg.click('#send')
                    await pg.wait_for_selector('#thanks:not([hidden])', timeout=5000)
                n = await pg.evaluate('window.__calls.length')
                check(f'{label}: 150 answers in a row from one page', n == 150, f'{time.time() - t0:.1f} s')
                check(f'{label}: no page errors', not errs, '; '.join(errs[:3]))
                await ctx.close()

            # test mode (?test=1): says so, forgets the remembered answer and never stores a new one
            ctx = await b.new_context(viewport={'width': 390, 'height': 844})
            await ctx.add_init_script(FAKE.replace("cb({ parameter: {} })", "cb({ parameter: { test: '1' } })") +
                "\nlocalStorage.setItem('tinystars.xmasEve2026.v1', JSON.stringify({children:['Old Kid'],answer:'half',at:1}));")
            pg = await ctx.new_page()
            await pg.goto(URL)
            await pg.wait_for_timeout(500)
            check('test mode: banner shown, old answer hidden', await pg.is_visible('.testbar') and not await pg.is_visible('#already'))
            await pg.fill('#kid0', 'Test Kid')
            await pg.click('label.choice.yes')
            await pg.click('#send')
            await pg.wait_for_selector('#thanks:not([hidden])', timeout=5000)
            stored = await pg.evaluate("localStorage.getItem('tinystars.xmasEve2026.v1')")
            sent = await pg.evaluate('window.__calls[0].test')
            check('test mode: answer marked as test and nothing remembered', sent is True and stored is None)
            await ctx.close()

            # reduced motion and no localStorage (private browsing) still work
            ctx = await b.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
            await ctx.add_init_script(FAKE + "\nObject.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });")
            pg = await ctx.new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(URL)
            await pg.fill('#kid0', 'Noah Park')
            await pg.click('label.choice.no')
            await pg.click('#send')
            await pg.wait_for_selector('#thanks:not([hidden])', timeout=5000)
            check('private browsing (no storage) still sends', not errs, '; '.join(errs))
            await ctx.close()

            # without Google (file opened directly): explains instead of hanging
            ctx = await b.new_context(viewport={'width': 390, 'height': 844})
            pg = await ctx.new_page()
            await pg.goto(URL)
            await pg.fill('#kid0', 'Noah Park')
            await pg.click('label.choice.no')
            await pg.click('#send')
            await pg.wait_for_selector('#sendErr:not([hidden])', timeout=20000)
            check('opened without Google: clear message', 'link' in (await pg.text_content('#sendErr')))
            await b.close()
    finally:
        srv.terminate()
    print('\nall passed' if not fails else f'\n{fails} failed')
    sys.exit(1 if fails else 0)

asyncio.run(main())
