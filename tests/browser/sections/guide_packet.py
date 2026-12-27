"""Follow the two production examples from shopping to cutting to the assembly sheet."""

import base64
from pathlib import Path

from guide import BINDING_LIST, close_guide, open_guide
from page_state import HOLD_READ, FINISH_READ

NAME = "guide_packet"
EXAMPLES = Path(__file__).resolve().parents[3] / "examples"
PAGE = "#cutting-page "
FITS = """() => {
  const sheet = document.querySelector('.cutting-body');
  return sheet.scrollWidth <= sheet.clientWidth + 1;
}"""
LANDED = """key => {
  const jumps = document.querySelector('#cg-jumps').getBoundingClientRect();
  const active = document.activeElement;
  const rect = active.getBoundingClientRect();
  return active.dataset.destination === key && jumps.top >= 0 &&
    rect.top >= jumps.bottom && rect.bottom <= window.innerHeight;
}"""


def progress_in_editor(run):
    """The guide is modal. Exercise its store notification with the editor focused, too."""
    result = run.js("""() => {
      const { state, setGuideState, setCuttingSettings } = Q.store;
      const row = Q.cuttingPage.build(state).fabrics[0].rows[0];
      const toggle = document.querySelector('#q-seams');
      const tile = document.querySelector('#fabric-library .fabric-item');
      const amounts = () => document.querySelector('#inspector .usage').textContent;
      const original = amounts();
      toggle.focus();
      setGuideState({ cutDone: { [row.key]: row.tick.count } });
      setGuideState({ cutDone: null });
      const retained = document.activeElement === toggle && tile.isConnected && original === amounts();
      setCuttingSettings({ copies: 2 });
      const doubled = amounts();
      setCuttingSettings({ copies: 1 });
      return { retained, updated: doubled !== original && amounts() === original };
    }""")
    run.check("guide: ticking and clearing preserve inspector focus and fabric tiles", result["retained"])
    run.check("guide: changing copies still refreshes the inspector yardage", result["updated"])


def check_example(run, filename, size, patches, cuts, rows, yardage):
    page = run.open_app(run.new_context())
    page.set_input_files("#open-input", EXAMPLES / (filename + ".quilt"))
    run.wait_until("([size, count]) => Q.store.state.quilt.width === size && Q.store.state.pieces.length === count",
                   arg=[size, patches])
    if filename == "Mixed-sampler-48" and not run.phone_layout:
        progress_in_editor(run)
    open_guide(run)
    page.locator(PAGE + ".cg-picture-slot img").wait_for()
    nav, settings = page.locator("#cg-jumps"), page.locator("#cg-settings-toggle")
    plan = page.locator(PAGE + '[data-section="assembly"]')
    subtotal = page.locator(PAGE + ".cg-subtotal strong")
    run.check(f"{filename} starts with the expected fabric and cutting totals",
              subtotal.inner_text() == yardage[0.25] and page.locator(PAGE + "[data-row]").count() == cuts)
    run.check(f"{filename} keeps print handy and folds settings on phones only",
              nav.is_visible() == settings.is_visible() == run.phone_layout
              and page.locator("#cg-seam").is_visible() != run.phone_layout
              and page.locator("#cutting-print").is_visible())
    if filename == "Tumbling-HST":
        pairs = page.locator(PAGE + ".cg-sew-group h3 + p").all_text_contents()
        run.check("Cubes splits 108 Cream squares into two groups of 54 before sewing",
                  "Pair 54 squares with B Denim for 108 and 54 squares with C Navy for 108"
                  in page.locator(PAGE + ".cg-main").first.inner_text()
                  and pairs == ["54 pairs make 108 triangle squares."] * 2)
    if run.phone_layout:
        for target in ("shop", "cut", "assemble"):
            nav.locator(f"[data-jump={target}]").press("Enter")
            run.check(f"{filename} jump to {target} moves focus and keeps navigation visible",
                      run.js(LANDED, target))
    else:
        plan.locator("summary").click()
    run.check(f"{filename} assembly fits the sheet with every row present",
              plan.locator(".as-plan").is_visible() and plan.locator(".as-rows li").count() == rows and run.js(FITS))
    run.check(f"{filename} diagrams match the row count and have visible outlines",
              plan.locator(".as-rows li .as-diagram").count() == rows
              and all(svg.locator("path").count() and svg.is_visible() for svg in plan.locator(".as-diagram").all()))
    if run.phone_layout:
        nav.locator("[data-jump=cut]").click()
        page.locator(PAGE + "[data-row]").first.check()
        run.wait_until("() => document.querySelector('[data-jump=cut] span').textContent.startsWith('1/')")
        run.check(f"{filename} keeps open assembly and progress after ticking a cut",
                  plan.locator(".as-plan").is_visible() and nav.locator("[data-jump=cut] span").inner_text() == f"1/{cuts}")
        nav.locator("[data-jump=top]").click()
        settings.click()
        if filename == "Mixed-sampler-48":
            navy = run.js("() => Q.store.state.fabrics.find(f => f.name === 'Navy').id")
            page.select_option(BINDING_LIST, navy)
            run.wait_until("n => document.querySelectorAll('#cutting-page [data-row]').length === n", arg=cuts + 1)
            run.check("phone: choosing binding after a tick adds a row and retains the completed cut",
                      nav.locator("[data-jump=cut] span").inner_text() == f"1/{cuts + 1}"
                      and page.locator(PAGE + "[data-row]:checked").count() == 1)
            page.select_option(BINDING_LIST, "")
            run.wait_until("n => document.querySelectorAll('#cutting-page [data-row]').length === n", arg=cuts)
    for value, label, block in [(0.125, "⅛″", "12¼″"), (0.5, "½″", "13″"), (0.375, "⅜″", "12¾″")]:
        page.select_option("#cg-seam", str(value))
        run.wait_until("seam => document.querySelector('.cg-head').textContent.includes(seam + ' seam')", arg=label)
        run.check(f"{filename} recalculates the top and assembly for a {label} seam",
                  subtotal.inner_text() == yardage[value] and f"{block} × {block}" in plan.inner_text() and run.js(FITS))
    if run.phone_layout:
        settings.click()
        run.check(f"{filename} shows the new seam with settings closed",
                  "⅜″ seam" in settings.inner_text() and not page.locator("#cg-seam").is_visible())
    page.evaluate("() => window.dispatchEvent(new Event('beforeprint'))")
    try:
        printed = page.locator("#print-area")
        run.check(f"{filename} paper includes the new seam and all diagrams without phone actions",
                  "⅜″ seam" in printed.text_content() and printed.locator(".as-rows .as-diagram").count() == rows
                  and not printed.locator("button, input").count())
    finally:
        page.evaluate("() => window.dispatchEvent(new Event('afterprint'))")
    close_guide(run)


def delayed_fabric_picture(run):
    """A photo can finish after the old picture is already on screen."""
    page = run.open_app(run.new_context())
    page.set_input_files("#open-input", EXAMPLES / "Mixed-sampler-48.quilt")
    page.wait_for_function("() => Q.store.state.pieces.length === 179")
    photo = run.js("""() => {
      Q.editor.setSelection([Q.store.state.pieces.find(p => p.block).id]);
      const c = document.createElement('canvas'), ctx = c.getContext('2d');
      c.width = c.height = 10;
      ctx.fillStyle = '#ff00ff';
      ctx.fillRect(0, 0, 10, 10);
      return c.toDataURL().split(',')[1];
    }""")
    run.js(HOLD_READ, "decode")
    page.set_input_files("#fabric-input", {"name": "Magenta.png", "mimeType": "image/png", "buffer": base64.b64decode(photo)})
    page.wait_for_function("() => !!window.finishRead")
    open_guide(run)
    slot = page.locator(PAGE + ".cg-picture-slot img")
    slot.wait_for()
    old = slot.get_attribute("src")
    run.js(FINISH_READ, False)
    page.wait_for_function("""old => { const image = document.querySelector('#cutting-page .cg-picture-slot img');
      return image?.naturalWidth && image.src !== old &&
        document.querySelector('#cutting-page .as-diagram image')?.getAttribute('href') === image.src; }""", arg=old)
    run.js("() => { window.print = () => { window.printed = true; }; }")
    page.click("#cutting-print")
    page.wait_for_function("() => window.printed")
    result = run.js("""async () => {
      const piece = Q.store.state.pieces.find(p => p.block);
      const fresh = await Q.exporter.renderCanvas({ dpi: 25, seams: true });
      const pixel = source => {
        const c = document.createElement('canvas'), ctx = c.getContext('2d');
        c.width = fresh.width;
        c.height = fresh.height;
        ctx.drawImage(source, 0, 0);
        return Array.from(ctx.getImageData(piece.x * 25, piece.y * 25, 1, 1).data);
      };
      const check = selector => {
        const area = document.querySelector(selector), image = area.querySelector('.cg-picture img');
        const diagrams = [...area.querySelectorAll('.as-diagram image')];
        return { fabric: area.textContent.includes('Magenta'), pixel: pixel(image),
          aligned: diagrams.length > 0 && diagrams.every(layer => layer.getAttribute('href') === image.src) };
      };
      return { screen: check('#cutting-page'), printed: check('#print-area'), fresh: pixel(fresh) };
    }""")
    red, green, blue, _ = result["fresh"]
    expected = {"fabric": True, "pixel": result["fresh"], "aligned": True}
    run.check("guide: a delayed photo matches the fresh export in the shopping list, diagrams and print packet",
              red > 245 and green < 10 and blue > 245 and result["screen"] == result["printed"] == expected, result=result)
    run.js("() => window.dispatchEvent(new Event('afterprint'))")
    # Retire a second packet while its image is decoding. A superseded
    # decode failure must neither print old labels nor cancel the new job.
    run.js("() => { delete window.finishRead; window.printed = false; }")
    run.js(HOLD_READ, "decode")
    page.click("#cutting-print")
    page.wait_for_function("() => !!window.finishRead")
    previous = slot.get_attribute("src")
    run.js("""() => {
      const changed = Q.store.state.fabrics.find(f => f.name === 'Magenta');
      Q.store.updateFabric(changed.id, { name: 'Revised magenta' });
    }""")
    run.js(FINISH_READ, True)
    page.wait_for_function("() => window.printed")
    packet = page.locator("#print-area")
    current = packet.locator(".cg-picture img").get_attribute("src")
    run.check("guide: a design edit during print decoding replaces the pending packet and its image",
              "Revised magenta" in packet.text_content() and current != previous
              and current == packet.locator(".as-diagram image").first.get_attribute("href"))
    run.js("() => window.dispatchEvent(new Event('afterprint'))")
    close_guide(run)


def run(run):
    check_example(run, "Mixed-sampler-48", 48, 179, 30, 5,
                  {0.125: "3¼ yd", 0.25: "3½ yd", 0.375: "4 yd", 0.5: "4⅛ yd"})
    check_example(run, "Tumbling-HST", 36, 540, 5, 3,
                  {0.125: "1⅞ yd", 0.25: "2⅜ yd", 0.375: "2⅞ yd", 0.5: "3⅝ yd"})
    delayed_fabric_picture(run)
