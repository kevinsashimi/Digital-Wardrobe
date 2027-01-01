"""Lets the wardrobe app on your phone use the Hermes image agent on this PC.

    python helper.py run       wait for photos (setup.ps1 starts this with Windows)
    python helper.py check     is everything reachable? makes no picture
    python helper.py pair      show the link that connects a phone or iPad
    python helper.py newcode   change the connection code, which disconnects every device

It accepts only requests to describe a garment, to make its flat-lay, to find out which photos show the
same item or which items a photo shows, and to put outfits together for an event, always with the prompts in shared/prompts.json. The key to Hermes stays on this PC. Photos,
pictures and descriptions of events are deleted once the app has collected the answer, or after a week.
Needs nothing but Python.
"""
import base64, hashlib, hmac, json, logging, logging.handlers, os, re, secrets, subprocess, sys, threading, time
import urllib.error, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROMPTS = json.loads((HERE.parent / 'shared' / 'prompts.json').read_text(encoding='utf-8'))
DATA = Path(os.environ.get('WARDROBE_HELPER_DATA') or
            Path(os.environ.get('LOCALAPPDATA') or Path.home() / '.local' / 'share') / 'Wardrobe-Helper')
APP = 'https://kevinsashimi.github.io'
PORT = 8770                    # on this PC only; Tailscale passes requests on to it
PUBLIC_PORT = 8443             # the finance app already uses 443
MAX_PHOTO = 8_000_000
MAX_WISH, MAX_ITEMS = 200_000, 400
KEEP_SECONDS = 7 * 24 * 3600
# photo: describe it, and if it shows the front or back of a garment, make the flat-lay too
# Tells this version from an older one that was never stopped
VERSION = hashlib.sha256(Path(__file__).read_bytes() + (HERE.parent / 'shared' / 'prompts.json').read_bytes()).hexdigest()[:12]
# outfits: put outfits together from a list of items. It comes with a wish (see read_wish) in place of a photo
# match: which photos of a numbered overview show the same item. matchany: the same, when their order says nothing
# items: find every separate thing in a photo that shows several
# worn: which of the owner's things someone wears, from a picture that shows both side by side
KINDS = ('details', 'flatlay', 'photo', 'outfits', 'match', 'matchany', 'items', 'worn')
AT_ONCE = ('outfits', 'match', 'matchany', 'worn')     # someone is waiting for these
# Raise this, here and in src/pc.ts, when the lists in describe() grow
LISTS = 4
# At once: quick ones, and flat-lays. Hermes must allow both together (gateway.api_server.max_concurrent_runs).
# config.json may say otherwise, as quick_at_once and draw_at_once.
QUICK_AT_ONCE, DRAW_AT_ONCE = 10, 50
LONGEST_PAUSE = 600
# What one thing in a photo may be called: a few words, and nothing that could pass for more
NAME = re.compile(r"^[\w][\w '’&.,/()-]{0,79}$")
JOB = re.compile(r'^/jobs/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(/picture)?$')
TAILSCALE = r'C:\Program Files\Tailscale\tailscale.exe'
log = logging.getLogger('helper')


# --- settings -----------------------------------------------------------------------------------

def load_config():
    path = DATA / 'config.json'
    saved = json.loads(path.read_text(encoding='utf-8-sig')) if path.exists() else {}
    config = {'hermes_url': 'http://127.0.0.1:8642/v1', 'hermes_key': '', 'code': '', 'origins': [APP], **saved}
    if not config['code']:
        config['code'] = secrets.token_urlsafe(32)
        save_config(config)
    return config


def save_config(config):
    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / 'config.json').write_text(json.dumps(config, indent=2), encoding='utf-8')


# --- jobs, one file each, so nothing is lost when the PC restarts ----------------------------------

class Jobs:
    def __init__(self, folder):
        self.folder, self.lock, self.wake = Path(folder), threading.RLock(), threading.Event()
        self.folder.mkdir(parents=True, exist_ok=True)
        for job in self.all():
            if job['state'] == 'working':          # cut off by a restart
                self.update(job['id'], state='queued')

    def _file(self, id, kind):
        return self.folder / f'{id}.{kind}'

    def get(self, id):
        with self.lock:
            try:
                return json.loads(self._file(id, 'json').read_text(encoding='utf-8'))
            except (FileNotFoundError, ValueError):
                return None

    def all(self):
        with self.lock:
            return [j for p in self.folder.glob('*.json') if (j := self.get(p.stem))]

    def _write(self, job):
        temp = self._file(job['id'], 'tmp')
        temp.write_text(json.dumps(job), encoding='utf-8')
        os.replace(temp, self._file(job['id'], 'json'))

    def add(self, id, kind, photo, only='', several=False):
        """Sending the same job twice changes nothing, so a phone can safely repeat itself."""
        with self.lock:
            if self.get(id):
                return
            self.photo(id).write_bytes(photo)
            self._write({'id': id, 'kind': kind, 'state': 'queued', 'added': time.time(), 'tries': 0, 'only': only, 'several': several})
        self.wake.set()

    def update(self, id, **change):
        with self.lock:
            job = self.get(id)
            if job:                                # it may have been deleted meanwhile
                self._write({**job, **change})

    def photo(self, id):
        return self._file(id, 'jpg')

    def picture(self, id):
        return self._file(id, 'picture')

    def delete(self, id):
        with self.lock:
            for kind in ('json', 'jpg', 'picture', 'tmp'):
                self._file(id, kind).unlink(missing_ok=True)

    def waiting(self):
        return sorted((j for j in self.all() if j['state'] == 'queued'), key=lambda j: (j['kind'] not in AT_ONCE, j['added']))

    def clear_old(self):
        for job in self.all():
            if time.time() - job['added'] > KEEP_SECONDS:
                self.delete(job['id'])


def is_drawing(job):
    """A photo is described first, and drawn after that."""
    return job['kind'] == 'flatlay' or (job['kind'] == 'photo' and bool(job.get('result')))


# --- Hermes ---------------------------------------------------------------------------------------

class Away(Exception):
    """Hermes cannot be used right now. The job waits."""


class TooMuch(Away):
    """Hermes or ChatGPT refused for now, because of how much was asked. The job waits, and fewer run at once."""


class Failed(Exception):
    """This photo did not work. The owner is told why."""


def hermes(config, path, body=None, timeout=20, job=None, step=''):
    headers = {'Authorization': f"Bearer {config['hermes_key']}", 'Content-Type': 'application/json'}
    if job:
        # One key for each request. A photo can need two, and Hermes refuses a key it knows from another request.
        headers['Idempotency-Key'] = f"wardrobe-{job['id']}-{job.get('turn', 0)}-{job['tries']}-{step}"
    request = urllib.request.Request(config['hermes_url'].rstrip('/') + path, headers=headers,
                                     data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        detail = e.read(2000).decode('utf-8', 'replace')
        if e.code in (401, 403):
            raise Away('Hermes did not accept the key on the PC. Run setup.ps1 again.')
        if e.code in (402, 429) or (e.code >= 500 and LIMIT.search(detail)):
            raise TooMuch(REFUSED)
        if e.code >= 500:
            raise Away(f'Hermes is busy or has a problem ({e.code}).')
        raise Failed(f'Hermes refused the request ({e.code}): {detail[:200]}')
    except TimeoutError:
        raise Failed('Hermes took too long.')
    except (urllib.error.URLError, OSError, ValueError) as e:
        if isinstance(getattr(e, 'reason', None), TimeoutError):
            raise Failed('Hermes took too long.')
        raise Away('Hermes is not running on the PC.')


LIMIT = re.compile(r'rate.?limit|usage.?limit|too many requests|quota|limit (?:was |is |has been )?(?:reached|exceeded)|\b429\b', re.I)
REFUSED = 'ChatGPT is busy, or its allowance is used up for now.'


def failed(text, said=''):
    """What to raise when an answer is of no use."""
    return TooMuch(REFUSED) if LIMIT.search(said) else Failed(text)


def ask(config, job, step, text, photo=None, timeout=900):
    content = [{'type': 'text', 'text': text}]
    if photo:
        content.append({'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + base64.b64encode(photo).decode()}})
    body = {'model': 'hermes-agent', 'stream': False, 'messages': [{'role': 'user', 'content': content}]}
    answer = hermes(config, '/chat/completions', body, timeout=timeout, job=job, step=step)
    try:
        choice = answer['choices'][0]
        content = choice['message']['content'] or ''
    except (KeyError, IndexError, TypeError):
        raise Failed('Hermes sent an answer the helper does not understand.')
    if choice.get('finish_reason') in ('error', 'cancelled'):
        raise failed(f'Hermes stopped: {content[:200]}', str(content))
    return content if isinstance(content, str) else json.dumps(content)


def about(job, prompt):
    """Says which of several things in the photo is meant."""
    return '\n\n' + PROMPTS[prompt].replace('{item}', job['only']) if job.get('only') else ''


def describe(config, job, photo):
    text = PROMPTS['details'] + about(job, 'only') + '\n\nDo not use any tools. Reply with one JSON object and nothing else, for example:\n' + \
        '{"is_clothing": true, "view": "front|back|worn|other", "name": "Navy striped tee", "category": "tops|bottoms|onepieces|outerwear|shoes|bags|accessories", "type": "tshirt", ' \
        '"colours": [{"colour": "black|white|cream|grey|beige|brown|navy|blue|lightblue|green|olive|yellow|orange|red|burgundy|pink|purple|metallic", "share": 90}], ' \
        '"pattern": "plain|stripes|checks|dots|floral|camouflage|colourblock|textured|graphic|other", "material": "cotton|linen|wool|silk|denim|leather|suede|synthetic|other", "warmth": 1, "occasions": ["casual|work|smart|formal|sport|outdoor|beach|home"], "rain": false, "items": 1}\n' \
        'Where values are separated by |, pick from them.'
    text += f'\n\nThis is a new request ({job["id"]}). Ignore any earlier photo.'
    said = ask(config, job, 'describe', text, photo)
    found = find_json(said, 'category')
    if not found:
        raise failed('Hermes could not describe this photo.', said)
    return found


def find_json(content, key):
    """The first JSON object with this key, whatever is written around it."""
    for start in (m.start() for m in re.finditer(r'\{', content)):
        try:
            found, _ = json.JSONDecoder().raw_decode(content[start:])
        except ValueError:
            continue
        if isinstance(found, dict) and key in found:
            return found
    return None


def read_wish(data):
    """{"event": "...", "weather": "...", "items": ["...", ...]}, with "about" for the wearer if wanted. None if it is anything else."""
    try:
        wish = json.loads(data.decode('utf-8'))
        event, weather, items = wish['event'], wish['weather'], wish['items']
    except (ValueError, KeyError, TypeError, RecursionError):
        return None
    line = lambda text, most: isinstance(text, str) and 0 < len(text.strip()) and len(text) <= most
    about = wish.get('about')
    if set(wish) - {'about'} != {'event', 'weather', 'items'} or ('about' in wish and not line(about, 600)) or not line(event, 400) or not line(weather, 200) or not isinstance(items, list):
        return None
    if not 0 < len(items) <= MAX_ITEMS or not all(line(i, 300) for i in items):
        return None
    flat = lambda text: ' '.join(text.split())
    return {'event': flat(event), 'weather': flat(weather), 'items': [flat(i) for i in items], 'about': flat(about or '')}


def dress(config, job, wish):
    text = PROMPTS['outfits'] + f'\n\nEvent: {wish["event"]}\nWeather: {wish["weather"]}\n'
    text += (f'The wearer: {wish["about"]}\n' if wish['about'] else '') + 'Items:\n'
    text += '\n'.join(f'{n}. {item}' for n, item in enumerate(wish['items'], 1))
    text += '\n\nDo not use any tools. Reply with one JSON object and nothing else, for example:\n' \
            '{"outfits": [{"items": [3, 12, 20], "why": "..."}]}'
    text += f'\n\nThis is a new request ({job["id"]}). Ignore any earlier photo or list.'
    said = ask(config, job, 'outfits', text, timeout=300)
    found = find_json(said, 'outfits')
    if not found:
        raise failed('Hermes could not put an outfit together.', said)
    return found


def match(config, job, photo):
    text = PROMPTS['match'] + ('\n' + PROMPTS['matchInOrder'] if job['kind'] == 'match' else '')
    text += '\n\nDo not use any tools. Reply with one JSON object and nothing else, for example:\n' \
            '{"items": [{"photos": [{"n": 1, "view": "front"}, {"n": 2, "view": "back"}], "sure": true, "category": "tops", "colour": "white", "name": "White Oxford shirt"}, ' \
            '{"photos": [{"n": 3, "view": "front"}], "sure": true, "category": "shoes", "colour": "brown", "name": "Brown loafers"}]}'
    text += f'\n\nThis is a new request ({job["id"]}). Ignore any earlier photo.'
    said = ask(config, job, 'match', text, photo, timeout=300)
    found = find_json(said, 'items')
    if not found:
        raise failed('Hermes could not compare the photos.', said)
    return found


def find_items(config, job, photo):
    text = PROMPTS['items'] + '\n\nDo not use any tools. Reply with one JSON object and nothing else, for example:\n' \
        '{"worn": true, "occasions": ["casual"], "items": [{"name": "Navy striped jumper", "category": "tops", "type": "sweater", "colour": "navy", "pattern": "stripes", "box": [24, 3, 70, 42], "on": null}]}'
    text += f'\n\nThis is a new request ({job["id"]}). Ignore any earlier photo.'
    said = ask(config, job, 'items', text, photo, timeout=300)
    found = find_json(said, 'items')
    if not found or not isinstance(found['items'], list):
        raise failed('Hermes could not tell the items in this photo apart.', said)
    return found


def recognise(config, job, photo):
    text = PROMPTS['worn'] + '\n\nDo not use any tools. Reply with one JSON object and nothing else, for example:\n' \
        '{"rows": [{"n": 1, "is": "B", "sure": false, "also": ["D"]}, {"n": 2, "is": null, "sure": true, "also": []}]}'
    text += f'\n\nThis is a new request ({job["id"]}). Ignore any earlier photo.'
    said = ask(config, job, 'worn', text, photo, timeout=300)
    found = find_json(said, 'rows')
    if not found or not isinstance(found['rows'], list):
        raise failed('Hermes could not compare this photo with the wardrobe.', said)
    return found


PICTURE = re.compile(r'data:image/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)')
MEDIA = re.compile(r'MEDIA:\s*[`"\']?([^\n`"\']+?\.(?:png|jpe?g|webp))', re.I)


def draw(config, job, photo, path):
    # Hermes keeps a copy of what is attached, and names it. The agent should not have to choose between two places.
    text = (f'Make one picture with the image_generate tool, so that it edits the photo attached here. As image_url, pass '
            f'the path that follows "Image attached at:". Only if there is no such line, pass image_url="{path}", '
            f'which is the same photo. Use aspect_ratio="portrait" and exactly this prompt:\n\n{PROMPTS["flatlay"]}{about(job, "drawOnly")}\n\n'
            'Never draw the item without passing the photo. Make only one picture. '
            'Then reply with exactly one line: MEDIA: followed by the full path of the finished picture. '
            'If it did not work, reply with one short sentence saying why.')
    content = ask(config, job, 'draw', text, photo)
    inline = PICTURE.search(content)
    if inline:
        return check_picture(base64.b64decode(inline.group(1)))
    # Hermes embeds pictures up to 5 MB. A larger one is read from its own picture folder, and from nowhere else.
    named = MEDIA.search(content)
    if named:
        file = Path(named.group(1).strip()).expanduser()
        try:
            file = file.resolve(strict=True)
            if any(file.is_relative_to(root) for root in picture_folders()) and file.stat().st_size < 30_000_000:
                return check_picture(file.read_bytes())
        except OSError:
            pass
    raise failed(f'Hermes made no picture. It said: {content.strip()[:200] or "nothing"}', content)


def picture_folders():
    homes = [Path(h) for h in (os.environ.get('HERMES_HOME'), Path(os.environ.get('LOCALAPPDATA', Path.home())) / 'hermes',
                               Path.home() / '.hermes') if h]
    homes += [p for h in homes if (h / 'profiles').is_dir() for p in (h / 'profiles').iterdir()]
    return [(h / 'cache').resolve() for h in homes]


def check_picture(data):
    if not (data[:8] == b'\x89PNG\r\n\x1a\n' or data[:3] == b'\xff\xd8\xff' or (data[:4] == b'RIFF' and data[8:12] == b'WEBP')):
        raise Failed('Hermes sent something that is not a picture.')
    return data


class Lane:
    """How many jobs of one sort may run at once. Fewer after ChatGPT or Hermes said it is too much, then more again."""

    def __init__(self, most, pause):
        self.most, self.limit, self.running = most, most, 0
        self.first_pause, self.pause, self.until, self.cut = pause, pause, 0, 0

    def refused(self, began, too_much):
        if began < self.cut:                       # one of many refused together, which count once
            return
        self.cut = time.time()
        if too_much:
            self.limit = max(1, self.limit // 2)
        self.until = self.cut + self.pause
        self.pause = min(self.pause * 2, LONGEST_PAUSE) if too_much else self.first_pause

    def worked(self, began):
        if began >= self.cut:
            self.limit, self.pause = min(self.most, self.limit + 1), self.first_pause


class Worker(threading.Thread):
    """Hands out the jobs for as long as the helper runs, many at once."""

    def __init__(self, config, jobs, pause=30):
        super().__init__(daemon=True)
        self.config, self.jobs, self.problem = config, jobs, None
        self.lock, self.busy = threading.RLock(), set()
        self.lanes = {False: Lane(config.get('quick_at_once', QUICK_AT_ONCE), pause),
                      True: Lane(config.get('draw_at_once', DRAW_AT_ONCE), pause)}

    def run(self):
        cleared = 0
        while True:
            if time.time() - cleared > 3600:
                self.jobs.clear_old()
                cleared = time.time()
            self.jobs.wake.clear()
            self.jobs.wake.wait(self.start_more())

    def start_more(self):
        """Starts what there is room for. Answers how many seconds to wait if nothing else happens."""
        waiting, pause = self.jobs.waiting(), 3600
        with self.lock:
            for drawing, lane in self.lanes.items():
                left = lane.until - time.time()
                if left > 0:
                    pause = min(pause, left)
                    continue
                for job in waiting:
                    if lane.running >= lane.limit:
                        break
                    if is_drawing(job) == drawing and job['id'] not in self.busy:
                        self.busy.add(job['id'])
                        lane.running += 1
                        threading.Thread(target=self.one, args=(job['id'], lane), daemon=True).start()
        return pause

    def one(self, id, lane):
        began = time.time()
        try:
            job = self.jobs.get(id)                # it may have been deleted, or done, meanwhile
            if job and job['state'] == 'queued':
                self.do(job)
                with self.lock:
                    lane.worked(began)
                    self.problem = None
        except Away as e:
            with self.lock:
                if began >= lane.cut:
                    log.info('waiting: %s', e)
                self.problem = str(e)
                lane.refused(began, isinstance(e, TooMuch))
            self.jobs.update(id, state='queued')
        except Failed as e:
            self.jobs.update(id, state='failed', note=str(e))
            log.info('%s failed: %s', job['kind'], e)
        except Exception:
            log.exception('unexpected problem')
            self.jobs.update(id, state='failed', note='The helper on the PC had a problem. Its log has the details.')
        finally:
            with self.lock:
                self.busy.discard(id)
                lane.running -= 1
            self.jobs.wake.set()

    def do(self, job):
        if job['tries'] >= 3:
            raise Failed('This was interrupted three times.')
        job['tries'] += 1
        self.jobs.update(job['id'], state='working', tries=job['tries'])
        began = time.time()
        try:
            path = self.jobs.photo(job['id'])
            try:
                photo = path.read_bytes()
            except FileNotFoundError:              # cancelled just now
                return self.jobs.delete(job['id'])
            if is_drawing(job):
                self.jobs.picture(job['id']).write_bytes(draw(self.config, job, photo, path))
                self.jobs.update(job['id'], state='done', picture=True)
            else:
                result = (dress(self.config, job, read_wish(photo)) if job['kind'] == 'outfits' else
                          match(self.config, job, photo) if job['kind'] in ('match', 'matchany') else
                          find_items(self.config, job, photo) if job['kind'] == 'items' else
                          recognise(self.config, job, photo) if job['kind'] == 'worn' else
                          describe(self.config, job, photo))
                # The app can use this already. A flat-lay then waits for its turn, so that all photos are described first.
                wanted = job['kind'] == 'photo' and result.get('is_clothing') is not False and (bool(job.get('only')) or result.get('view') in ('front', 'back'))
                # Then the owner is asked first which of them are theirs.
                if job.get('several') and isinstance(result.get('items'), int) and result['items'] > 1:
                    wanted = False
                self.jobs.update(job['id'], result=result, picture=False, **({'state': 'queued', 'tries': 0} if wanted else {'state': 'done'}))
        except Away as e:
            # Not this photo's fault. What ChatGPT refused is asked as a new request, or Hermes repeats its answer.
            self.jobs.update(job['id'], tries=job['tries'] - 1, turn=job.get('turn', 0) + isinstance(e, TooMuch))
            raise
        if not self.jobs.get(job['id']):
            self.jobs.delete(job['id'])                              # cancelled while it was being made
        log.info('%s %s in %d s', job['kind'], 'done' if is_drawing(job) or job['kind'] != 'photo' else 'described', time.time() - began)


# --- the only thing the phone can reach -------------------------------------------------------------

def make_server(config, jobs, worker, port=PORT):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'
        server_version, sys_version = 'WardrobeHelper', ''
        timeout = 60

        def log_message(self, *args):
            pass

        def reply(self, status, body=None, kind='application/json'):
            data = body if isinstance(body, bytes) else json.dumps(body or {}).encode()
            self.send_response(status)
            origin = self.headers.get('Origin')
            if origin in config['origins']:
                self.send_header('Access-Control-Allow-Origin', origin)
                self.send_header('Access-Control-Allow-Methods', 'GET, PUT, DELETE')
                self.send_header('Access-Control-Allow-Headers', 'authorization, content-type')
                self.send_header('Access-Control-Allow-Private-Network', 'true')
                self.send_header('Access-Control-Max-Age', '600')
            self.send_header('Vary', 'Origin')
            self.send_header('Content-Type', kind)
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            if self.close_connection:
                self.send_header('Connection', 'close')
            self.end_headers()
            self.wfile.write(data)

        def allowed(self):
            given = self.headers.get('Authorization', '')
            if hmac.compare_digest(given.encode(), f"Bearer {config['code']}".encode()):
                return True
            self.close_connection = True           # any photo that came with it is not read
            self.reply(401, {'error': 'wrong code'})
            return False

        def do_OPTIONS(self):
            self.reply(204, b'')

        def do_GET(self):
            if not self.allowed():
                return
            if self.path == '/hello':
                return self.reply(200, {'ok': True, 'problem': worker.problem, 'kinds': KINDS, 'lists': LISTS, 'about': True, 'version': VERSION})
            found = JOB.match(self.path)
            job = found and jobs.get(found.group(1))
            if not job:
                return self.reply(404, {'error': 'unknown'})
            if found.group(2):
                try:
                    return self.reply(200, jobs.picture(job['id']).read_bytes(), 'application/octet-stream')
                except FileNotFoundError:
                    return self.reply(404, {'error': 'no picture'})
            self.reply(200, {'state': job['state'], 'note': job.get('note'), 'result': job.get('result'),
                             'picture': job.get('picture', False),
                             'problem': worker.problem if job['state'] == 'queued' else None})

        def do_PUT(self):
            if not self.allowed():
                return
            path, _, query = self.path.partition('?')
            found = JOB.match(path)
            asked = dict(urllib.parse.parse_qsl(query, keep_blank_values=True))
            kind, only, several = asked.pop('kind', ''), asked.pop('only', ''), asked.pop('several', '')
            try:
                size = int(self.headers.get('Content-Length', ''))
            except ValueError:
                size = -1
            if asked or several not in ('', '1') or (only and not (kind in ('details', 'flatlay', 'photo') and NAME.match(only))):
                size = -1
            if not found or found.group(2) or kind not in KINDS or not 0 < size <= (MAX_WISH if kind == 'outfits' else MAX_PHOTO):
                self.close_connection = True
                return self.reply(400, {'error': 'not a request the helper accepts'})
            photo = self.rfile.read(size)
            if len(photo) != size or not (read_wish(photo) if kind == 'outfits' else photo[:3] == b'\xff\xd8\xff'):
                self.close_connection = True
                return self.reply(400, {'error': 'not a JPEG photo or a list of items'})
            jobs.add(found.group(1), kind, photo, only, several == '1')
            self.reply(202, {'state': jobs.get(found.group(1))['state']})

        def do_DELETE(self):
            if not self.allowed():
                return
            found = JOB.match(self.path)
            if found and not found.group(2):
                jobs.delete(found.group(1))
            self.reply(200)

    return Server(('127.0.0.1', port), Handler)


class Server(ThreadingHTTPServer):
    # On Windows "reuse" would let a second helper start beside an old one, which then keeps answering.
    allow_reuse_address = os.name != 'nt'
    request_queue_size = 64                        # the app sends several photos at once


# --- commands ---------------------------------------------------------------------------------------

def tailscale_name():
    exe = TAILSCALE if os.path.exists(TAILSCALE) else 'tailscale'
    try:
        out = subprocess.run([exe, 'status', '--json'], capture_output=True, text=True, encoding='utf-8', timeout=15).stdout
        return (json.loads(out).get('Self') or {}).get('DNSName', '').rstrip('.') or None
    except (OSError, ValueError, subprocess.SubprocessError):
        return None


def connection(config, host):
    """What the app needs to know, as one piece of text."""
    raw = json.dumps({'url': f'https://{host}:{PUBLIC_PORT}', 'code': config['code']}, separators=(',', ':'))
    return base64.urlsafe_b64encode(raw.encode()).decode().rstrip('=')


def pair(config, version='test'):
    host = tailscale_name()
    if not host:
        sys.exit('Tailscale is not running on this PC. Start it and sign in, then try again.')
    code = connection(config, host)
    link = f'{APP}/Digital-Wardrobe/{version}/#/pair/{code}'
    print('\nTreat this like a key: do not post it or commit it.\n')
    print('Link for a phone:\n' + link + '\n')
    print('Connection code, to paste into the app under Settings:\n' + code + '\n')
    try:
        import segno
    except ImportError:
        return
    print('Or scan this with the phone:')
    segno.make(link, error='l').terminal(compact=True)


def find(config, agent, ports, seconds=int(os.environ.get("WARDROBE_FIND_SECONDS", 60))):
    """Finds where Hermes serves the agent, and remembers it. Hermes takes a while to start."""
    config['hermes_key'] = os.environ['WARDROBE_HERMES_KEY']
    until = time.time() + seconds
    while True:
        for port in dict.fromkeys(ports):
            for path in ([] if agent == 'default' else [f'/p/{agent}']) + ['']:
                config['hermes_url'] = f'http://127.0.0.1:{port}{path}/v1'
                try:
                    hermes(config, '/models', timeout=5)
                except (Away, Failed):
                    continue
                config['agent'] = agent              # so that setup need not ask again
                save_config(config)
                print('   Hermes answers.')
                return
        if time.time() > until:
            sys.exit(1)
        time.sleep(2)


def open_tools(config):
    found = hermes(config, '/toolsets')
    return sorted(str(t.get('name')) for t in (found if isinstance(found, list) else found.get('data', [])) if t.get('enabled'))


def check(config):
    """Answers whether the helper that is running is this version."""
    current = False
    try:
        hermes(config, '/models')
        print('Hermes:     answers at', config['hermes_url'])
        tools = open_tools(config)
        print('Tools:     ', 'only pictures, as intended' if tools == ['image_gen'] else
              'the image tool is OFF, so it cannot make flat-lays' if 'image_gen' not in tools else
              'WARNING, also open: ' + ', '.join(t for t in tools if t != 'image_gen'))
    except (Away, Failed) as e:
        print('Hermes:    ', e, f"({config['hermes_url']})")
    try:
        request = urllib.request.Request(f'http://127.0.0.1:{PORT}/hello', headers={'Authorization': f"Bearer {config['code']}"})
        with urllib.request.urlopen(request, timeout=5) as answer:
            current = json.loads(answer.read()).get('version') == VERSION
        print('Helper:    ', 'running, newest version' if current else
              'an OLD helper is still running and answers instead of the new one. Restart this PC to stop it.')
    except OSError:
        print('Helper:     not running')
    print('Tailscale: ', tailscale_name() or 'not running')
    return current


def run(config):
    DATA.mkdir(parents=True, exist_ok=True)
    handler = logging.handlers.RotatingFileHandler(DATA / 'helper.log', maxBytes=300_000, backupCount=2, encoding='utf-8')
    handler.setFormatter(logging.Formatter('%(asctime)s %(message)s'))
    log.addHandler(handler)
    log.setLevel(logging.INFO)
    if sys.stdout is None:                         # started without a window
        sys.stdout = sys.stderr = open(os.devnull, 'w')
    jobs = Jobs(DATA / 'jobs')
    worker = Worker(config, jobs)
    for left in range(20, -1, -1):
        try:
            server = make_server(config, jobs, worker)
            break
        except OSError:                            # the one before it may still be closing
            if not left:
                log.info('not started: another program, perhaps an older helper, uses port %s', PORT)
                sys.exit(1)
            time.sleep(1)
    worker.start()
    log.info('started')
    print(f'Waiting for photos on 127.0.0.1:{PORT}. Press Ctrl+C to stop.', flush=True)
    server.serve_forever()


if __name__ == '__main__':
    command = sys.argv[1] if len(sys.argv) > 1 else 'run'
    settings = load_config()
    if command == 'run':
        run(settings)
    elif command == 'check':
        sys.exit(0 if check(settings) else 1)
    elif command == 'find':                        # used by setup.ps1
        find(settings, sys.argv[2], sys.argv[3:])
    elif command == 'extras':                      # used by setup.ps1
        print('\n'.join(t for t in open_tools(settings) if t != 'image_gen'))
    elif command == 'pair':
        pair(settings, *(sys.argv[2:3]))
    elif command == 'newcode':
        settings['code'] = secrets.token_urlsafe(32)
        save_config(settings)
        print('Changed. Restart the helper (setup.ps1 does), then pair each device again.')
    else:
        sys.exit(__doc__)
