"""The handle a browser-suite section works through: its browser, its pages and its record of checks.

A section module defines NAME and run(run: Run), and may set PHONE = False to skip at phone widths during `all` runs. It opens the app itself (run.open_app()), so a section that needs
another origin, a second page or its own context can make them with run.new_context() and run.open_app(context, url).
A section that causes a console line on purpose names it first with run.expect_console(line): that exact line is then
recorded as expected instead of failing the run, and an expected line that never comes fails the section.
"""
import re
import struct
import subprocess
import zlib

from playwright.sync_api import Error as PlaywrightError, TimeoutError as PlaywrightTimeoutError, expect

# How a quilter on a phone reaches a control: a side-panel control sits in the bottom sheet its tab bar button opens,
# and a toolbar button the phone layout hides sits in the More menu as a proxy. Null when the control is in view anyway.
ROUTE = """(selector) => { const el = document.querySelector(selector);
  if (!el) return null;
  if (el.id && getComputedStyle(el).display === 'none' && document.querySelector(`#more-menu [data-proxy="${el.id}"]`))
    return { menu: el.id };
  const tab = el.closest('[data-side-tab]'), pane = el.closest('[data-side-pane]');
  if (tab) return { sheet: tab.dataset.sideTab, isTab: true };
  if (pane) return { sheet: pane.dataset.sidePane };
  return el.closest('.right-panel') ? { sheet: 'inspector' } : null; }"""
OPEN_SHEET = "() => document.body.dataset.sheet || ''"

# The sheet named is the one open (or none, for ''), and no panel is still sliding.
SHEET_SETTLED = """(sheet) => (document.body.dataset.sheet || '') === sheet
  && [...document.querySelectorAll('.panel')].every((p) => p.getAnimations().length === 0)"""

# The app has finished booting: the stored quilt is loaded (storage status starts after it, adding the save banner)
# and the canvas has been fitted to its stage.
BOOTED = """() => !!(window.Q && Q.store && Q.editor && Q.editor._fitted && document.querySelector('.save-banner'))"""

# At or under 760 px css/styles.css switches to the phone layout, so a page that narrow gets a phone's height too.
PHONE_MAX_WIDTH = 760


def viewport_for(width):
    return {"width": width, "height": 844 if width <= PHONE_MAX_WIDTH else 800}


def _unfilter(kind, line, prev, bpp):
    """Undoes one PNG row filter (0 none, 1 sub, 2 up, 3 average, 4 Paeth) in place."""
    for x in range(len(line)):
        a = line[x - bpp] if x >= bpp else 0
        b = prev[x]
        c = prev[x - bpp] if x >= bpp else 0
        if kind == 1:
            line[x] = (line[x] + a) & 255
        elif kind == 2:
            line[x] = (line[x] + b) & 255
        elif kind == 3:
            line[x] = (line[x] + ((a + b) >> 1)) & 255
        elif kind == 4:
            pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
            line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255


def pixels(png_bytes):
    """Reads a screenshot: an 8-bit RGB or RGBA PNG, not interlaced (what Chromium writes). Returns (width, height,
    at), where at(x, y) is the (r, g, b) of the pixel at whole-pixel x, y. The test venv has no image library."""
    assert png_bytes[:8] == b"\x89PNG\r\n\x1a\n", "not a PNG"
    pos, idat = 8, b""
    while pos < len(png_bytes):
        length, kind = struct.unpack(">I4s", png_bytes[pos:pos + 8])
        body = png_bytes[pos + 8:pos + 8 + length]
        if kind == b"IHDR":
            width, height, depth, colour, _, _, interlace = struct.unpack(">IIBBBBB", body)
            assert depth == 8 and colour in (2, 6) and interlace == 0, (depth, colour, interlace)
            bpp = 3 if colour == 2 else 4
        elif kind == b"IDAT":
            idat += body
        pos += 12 + length
    raw, stride = zlib.decompress(idat), width * bpp
    rows, prev = [], bytearray(stride)
    for y in range(height):
        start = y * (stride + 1)
        line = bytearray(raw[start + 1:start + 1 + stride])
        _unfilter(raw[start], line, prev, bpp)
        rows.append(line)
        prev = line

    def at(x, y):
        o = int(x) * bpp
        return tuple(rows[int(y)][o:o + 3])

    return width, height, at


# A PDF content stream's tokens: a literal string (...), a hex string <...>, a dictionary's brackets, an array's, a name, or
# any other run of characters (a number or an operator). A string is one token, so its text is never read as operators.
PDF_TOKEN = re.compile(rb"\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]*>|<<|>>|\[|\]|/[^\s/\[\]()<>{}%]+|[^\s/\[\]()<>{}%]+")
PDF_STREAM = re.compile(rb"(?<!end)stream\r?\n")
PDF_PAINTS = {b"S", b"s", b"f", b"F", b"f*", b"B", b"B*", b"b", b"b*"}
# How many coordinate pairs each path operator takes: m and l a point, c a curve's two control points and its end.
PDF_PATH_POINTS = {b"m": 1, b"l": 1, b"c": 3}


def _content_streams(pdf_bytes):
    """The page content streams of a PDF as Chromium writes it: each stream Flate-compressed, a page's holding cm. A stream
    zlib cannot inflate (an image, a font) is not a content stream, so it is left out. A Form XObject is not followed
    from the page that draws it (Do): one whose stream holds cm is read as a stream of its own, without that page's
    transform or clip."""
    found = []
    for start in PDF_STREAM.finditer(pdf_bytes):
        end = pdf_bytes.find(b"endstream", start.end())
        try:
            stream = zlib.decompressobj().decompress(pdf_bytes[start.end():end])
        except zlib.error:
            continue
        if b" cm" in stream:
            found.append(stream)
    return found


def _times(m, a, b, c, d, e, f):
    """The matrix [a b c d e f] followed by the current transform m, as cm sets it."""
    return [a * m[0] + b * m[2], a * m[1] + b * m[3], c * m[0] + d * m[2], c * m[1] + d * m[3],
            e * m[0] + f * m[2] + m[4], e * m[1] + f * m[3] + m[5]]


def _box(points):
    """The box round points: [left, bottom, right, top]."""
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    return [min(xs), min(ys), max(xs), max(ys)]


def _clipped(clip, box):
    """The clip in force once box is clipped to as well: their overlap; box itself when there was no clip."""
    return box if clip is None else [max(clip[0], box[0]), max(clip[1], box[1]), min(clip[2], box[2]), min(clip[3], box[3])]


def _painted_paths(stream):
    """Each path the stream paints: { op, w_pt, h_pt, points, box, clip }, its size and box ([left, bottom, right, top])
    in page points through the transforms in force, the count of points it was built from, and the box of the clip in
    force as it is painted (None for none). A clip path (W or W* before its paint or n) counts as its box, which is
    exact for the rectangles Chromium clips with; it takes effect after that paint, as PDF says. Text, from BT to ET, is
    skipped; a paint with no points (a clip ended by n, say) gives nothing."""
    ctm, saved, path, numbers, paths, in_text = [1, 0, 0, 1, 0, 0], [], [], [], [], False
    clip, clipping = None, False
    at = lambda x, y: (ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5])
    for token in PDF_TOKEN.findall(stream):
        if in_text:
            in_text = token != b"ET"
            continue
        try:
            numbers.append(float(token))
            continue
        except ValueError:
            pass
        if token == b"BT":
            in_text = True
        elif token == b"q":
            saved.append((ctm[:], clip))
        elif token == b"Q":
            ctm, clip = saved.pop()
        elif token == b"cm":
            ctm = _times(ctm, *numbers[-6:])
        elif token == b"re":
            x, y, w, h = numbers[-4:]
            path += [at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h)]
        elif token in PDF_PATH_POINTS:
            pairs = numbers[-2 * PDF_PATH_POINTS[token]:]
            path += [at(pairs[i], pairs[i + 1]) for i in range(0, len(pairs), 2)]
        elif token in (b"W", b"W*"):
            clipping = True
        elif token in PDF_PAINTS or token == b"n":
            if path:
                box = _box(path)
                if token != b"n":
                    paths.append({"op": token.decode(), "w_pt": round(box[2] - box[0], 3), "h_pt": round(box[3] - box[1], 3),
                                  "points": len(path), "box": box, "clip": clip})
                if clipping:
                    clip = _clipped(clip, box)
            path, clipping = [], False
        numbers = []
    return paths


def pdf_text(pdf_bytes):
    return subprocess.check_output(["pdftotext", "-layout", "-", "-"], input=pdf_bytes).decode("utf-8")


def pdf_paths(pdf_bytes):
    """The paths a PDF's pages paint, per content stream (one a page): lists of { op, w_pt, h_pt, points, box, clip }, with
    op the PDF paint operator (S stroke, f fill, ...) and box and clip in page points, as _painted_paths gives them. Form
    XObjects are not followed (see _content_streams). Pure Python: the test venv has no PDF library."""
    return [_painted_paths(stream) for stream in _content_streams(pdf_bytes)]


def pdf_page_count(pdf_bytes):
    """The PDF's pages: its /Type /Page objects, not the /Pages tree."""
    return len(re.findall(rb"/Type\s*/Page(?![A-Za-z])", pdf_bytes))


class Run:
    """One section's browser, the copy of the app it tests, its current page and its record of checks."""

    expect = staticmethod(expect)  # Playwright's auto-retrying assertions; a failed one raises and ends the section

    def __init__(self, browser, app_dir, viewport, record, app_url):
        self.browser = browser
        self.app_dir = app_dir  # the temp copy of the shipped files
        self.app_url = app_url
        self.viewport = viewport
        self.phone_layout = viewport["width"] <= PHONE_MAX_WIDTH
        self.record = record
        self.contexts = []
        self.expected_console = []  # lines expect_console named that have not been logged yet
        self.context = self.new_context()
        self.page = None  # set by open_app

    # ------------------------------------------------------------ pages

    def new_context(self, **options):
        """A browser context at the run's viewport (unless options say otherwise) whose console errors, warnings
        and uncaught page errors go into the record. Closed by run.py when the section ends."""
        context = self.browser.new_context(**{"viewport": self.viewport, **options})
        self.watch(context)
        self.contexts.append(context)
        return context

    def watch(self, context):
        """Records console errors and warnings, and uncaught errors, from every page of `context`."""
        context.on("console", lambda m: m.type in ("error", "warning") and self._console(f"{m.type}: {m.text}"))
        context.on("weberror", lambda e: self._console(f"pageerror: {e.error}"))

    def expect_console(self, line):
        """The next console line exactly equal to `line` is one the section causes on purpose: it goes into the
        record's expected_console instead of console. If it never comes, close() records it as unmet_console and
        the section fails."""
        self.expected_console.append(line)

    def _console(self, line):
        if line in self.expected_console:
            self.expected_console.remove(line)
            self.record.setdefault("expected_console", []).append(line)
            print(f"CONSOLE (expected) {line}")
            return
        self.record["console"].append(line)
        print(f"CONSOLE {line}")

    def open_app(self, context=None, url=None, *, ready=BOOTED):
        """Opens the app (default: the locally served copy in the run's context) in a new page, waits for it to boot,
        and makes it the page the other methods use. Returns the page."""
        self.page = (context or self.context).new_page()
        self.page.goto(url or self.app_url)
        self.page.wait_for_function(ready)
        return self.page

    def save_and_reopen(self):
        """Keep the browser's storage but start a new page, returning the original save status."""
        saved = self.js("() => Q.store.saveNow()")
        self.page.close()
        self.open_app()
        return saved

    def isolated_groups(self, *groups):
        """Run each group in a separate browser context while keeping one section report."""
        for index, group in enumerate(groups):
            if index:
                self.context = self.new_context()
            group(self)

    # ------------------------------------------------------------ checks and reading the page

    def check(self, name, ok, **details):
        self.record["checks"][name] = {"pass": bool(ok), **details}
        print(f"{'PASS' if ok else 'FAIL'} {name}")

    def js(self, script, arg=None):
        return self.page.evaluate(script, arg)

    def wait_until(self, js_condition, timeout_ms=5000, *, arg=None):
        """Waits until `js_condition` (a JS function, given `arg`) returns a truthy value. Returns False, and notes
        the condition in the record, when it times out; the section then fails (run.py), and the checks after it still
        run and report their own details."""
        try:
            self.page.wait_for_function(js_condition, arg=arg, timeout=timeout_ms)
            return True
        except PlaywrightTimeoutError:
            self.record["timed_out_waits"].append({"condition": js_condition, "arg": arg, "timeout_ms": timeout_ms})
            print(f"WAIT timed out after {timeout_ms} ms: {js_condition.splitlines()[0]}")
            return False

    def toast(self):
        return self.js("() => document.querySelector('#toast').textContent")

    def notice(self):
        """The text of the notice at the top of the canvas, or '' when none shows."""
        return self.js("""() => { const n = document.querySelector('#notice');
            return n && !n.classList.contains('empty') ? document.querySelector('#notice-text').textContent : ''; }""")

    def state(self):
        return self.js("""() => { const s = Q.store.state; return {
            shapes: s.shapes.map((sh) => sh.id), sizes: s.shapes.map((sh) => Q.geo.bounds(sh.points).w),
            pieces: s.pieces.length, fabrics: s.fabrics.length, quilt: [s.quilt.width, s.quilt.height],
            canUndo: Q.store.canUndo(), libraryItems: document.querySelectorAll('#shape-library .shape-item').length }; }""")

    # ------------------------------------------------------------ acting as a quilter

    def reach(self, selector):
        """In the phone layout, opens the way to the control as a quilter would (its sheet, or the More menu) and
        returns what to click: the control, its More-menu item, or None for a side tab, whose sheet is its pane. On a
        wider page it returns the control and does nothing."""
        if not self.phone_layout:
            return selector
        route = self.js(ROUTE, selector)
        if not route:
            return selector
        if "menu" in route:
            self.page.click("#btn-more")
            return f'#more-menu [data-proxy="{route["menu"]}"]'
        if self.js(OPEN_SHEET) != route["sheet"]:
            self.page.click(f'.mobile-nav [data-sheet={route["sheet"]}]')
            self.wait_until(SHEET_SETTLED, arg=route["sheet"])
        return None if route.get("isTab") else selector

    def click(self, selector, **options):
        target = self.reach(selector)
        if target:
            self.page.click(target, **options)

    def close_sheet(self):
        """Taps the open sheet's tab bar button, which closes it, as a quilter does to see the whole canvas."""
        sheet = self.js(OPEN_SHEET)
        if sheet:
            self.page.click(f".mobile-nav [data-sheet={sheet}]")
            self.wait_until(SHEET_SETTLED, arg="")

    def library_button(self, index, act):
        self.reach("#shape-library")
        item = self.page.locator("#shape-library .shape-item").nth(index)
        item.hover()  # the Edit and Delete buttons show on hover
        return item.locator(f"[data-act={act}]")

    def attempt(self, prefix, check, exceptions=(PlaywrightError,), after=None):
        """Runs one check function; if it raises an expected exception, records a failed check and continues."""
        try:
            check(self)
        except exceptions as exc:
            self.check(f"{prefix}: {check.__name__} raised", False, error=str(exc).splitlines()[0])
        finally:
            if after:
                after(self)

    def check_sequence(self, checks, *, after=None):
        """Run ordered checks on one page. Report browser errors per check so later checks still run."""
        self.open_app()
        for check in checks:
            self.attempt(self.record["section"], check, after=after)

    def open_dialog_button(self, trigger, wait_js, *, already_open_js=None):
        """Clicks a toolbar button (reaching it on phone) unless already open, then waits for wait_js."""
        if not (already_open_js and self.js(already_open_js)):
            self.click(trigger)
        self.wait_until(wait_js)

    def close(self):
        """Closes every context new_context made, then records any expected console line that never came."""
        for context in self.contexts:
            context.close()
        if self.expected_console:
            self.record["unmet_console"] = list(self.expected_console)
            for line in self.expected_console:
                print(f"FAIL expected console line never came: {line}")
