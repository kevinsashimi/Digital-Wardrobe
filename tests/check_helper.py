"""Checks the PC helper against a stand-in for Hermes. Makes no pictures and uses no allowance.

    python tests/check_helper.py
"""
import base64, json, os, sys, tempfile, threading, time, urllib.error, urllib.request, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

os.environ['WARDROBE_HELPER_DATA'] = tempfile.mkdtemp()
os.environ['HERMES_HOME'] = home = tempfile.mkdtemp()
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'pc-helper'))
import helper as h

PNG = b'\x89PNG\r\n\x1a\n' + b'picture'
JPEG = b'\xff\xd8\xff' + b'photo'
asked, mode, keys = [], {'is': 'ok'}, {}
lock, now, peak = threading.Lock(), {'draw': 0, 'quick': 0}, {'draw': 0, 'quick': 0}


class Hermes(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_GET(self):
        ok = self.path.startswith('/p/image-studio/v1/') and self.headers['Authorization'] == 'Bearer studio'
        self.answer(200 if ok else 401, {'data': [{'name': n, 'enabled': n != 'terminal'} for n in ('image_gen', 'mobile_device', 'terminal')]})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        asked.append((self.headers['Authorization'], self.headers['Idempotency-Key'], body))
        text = body['messages'][0]['content'][0]['text']
        # Like Hermes: a key names one request, and the same key with another request is refused.
        if keys.setdefault(self.headers['Idempotency-Key'], body) != body:
            return self.answer(409, {'error': {'message': 'admission_conflict', 'code': 'admission_conflict'}})
        sort = 'draw' if 'image_generate' in text else 'quick'
        with lock:
            now[sort] += 1
            peak[sort] = max(peak[sort], now[sort])
            crowded = sum(now.values()) > mode.get('room', 1000)
        try:
            if crowded:
                return self.answer(429, {'error': {'message': 'Too many concurrent runs'}})
            time.sleep(mode.get('takes', {}).get(sort, 0))
            self.do(text)
        finally:
            with lock:
                now[sort] -= 1

    def do(self, text):
        if mode['is'] == 'busy':
            return self.answer(503, {})
        if mode['is'] == 'key':
            return self.answer(401, {})
        if mode['is'] == 'words':
            say = 'Sorry, the image tool is not set up.'
        elif mode['is'] == 'used up':
            say = 'The picture could not be made: usage limit reached, resets at 07:23.'
        elif 'Items:' in text:
            say = 'Sure!\n```json\n{"outfits": [{"items": [1, 2, 3], "why": "Fits {the} theme."}]}\n```'
        elif 'List every separate piece' in text:
            say = 'Here:\n{"worn": true, "occasions": ["casual"], "items": [{"name": "Navy jumper", "category": "tops", "box": [1, 2, 50, 60]}]}'
        elif 'one row for each thing' in text:
            say = 'Here:\n{"rows": [{"n": 1, "is": "A", "sure": true, "also": []}]}'
        elif 'numbered photos' in text:
            say = 'Of course.\n{"items": [{"photos": [{"n": 1, "view": "front"}, {"n": 2, "view": "back"}], "sure": true, "category": "tops", "name": "Tee"}]}'
        elif 'image_generate' not in text:
            say = 'Here you are:\n```json\n{"is_clothing": true, "view": "%s", "name": "Navy tee", "category": "tops", "items": %d}\n```' % (mode.get('view', 'front'), mode.get('count', 1))
        elif mode['is'] == 'large':
            say = f'MEDIA:{large}'
        elif mode['is'] == 'outside':
            say = f'MEDIA:{outside}'
        else:
            say = f'![image](data:image/png;base64,{base64.b64encode(PNG).decode()})'
        self.answer(200, {'choices': [{'message': {'content': say}, 'finish_reason': 'stop'}]})

    def answer(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status); self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)


large = Path(home) / 'cache' / 'generated' / 'images' / 'big one.png'
large.parent.mkdir(parents=True); large.write_bytes(PNG + b'large')
outside = Path(tempfile.mkdtemp()) / 'private.png'; outside.write_bytes(PNG + b'private')
ThreadingHTTPServer.request_queue_size = 128
h.LONGEST_PAUSE = 0.4
fake = ThreadingHTTPServer(('127.0.0.1', 0), Hermes); threading.Thread(target=fake.serve_forever, daemon=True).start()
config = {**h.load_config(), 'hermes_url': f'http://127.0.0.1:{fake.server_port}/v1', 'hermes_key': 'hermes-secret'}
jobs = h.Jobs(h.DATA / 'jobs'); worker = h.Worker(config, jobs, pause=0.2)
server = h.make_server(config, jobs, worker, port=0); threading.Thread(target=server.serve_forever, daemon=True).start()


def call(method, path, body=None, code=config['code'], origin=h.APP):
    r = urllib.request.Request(f'http://127.0.0.1:{server.server_port}{path}', method=method, data=body,
                               headers={'Authorization': f'Bearer {code}', 'Origin': origin})
    try:
        with urllib.request.urlopen(r, timeout=5) as a:
            return a.status, a.read(), a.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read(), e.headers


def until(id, *states):
    for _ in range(100):
        job = json.loads(call('GET', f'/jobs/{id}')[1])
        if job.get('state') in states:
            return job
        time.sleep(0.05)
    raise AssertionError(f'still {job}')


def test(name, ok):
    print('OK   ' if ok else 'FAIL ', name)
    if not ok:
        sys.exit(1)


new = lambda: str(uuid.uuid4())
status, _, headers = call('GET', '/hello', code='wrong')
test('refuses a wrong code', status == 401 and call('PUT', f'/jobs/{new()}?kind=flatlay', JPEG, code='')[0] == 401)
test('answers only the app’s own site', headers['Access-Control-Allow-Origin'] == h.APP
     and call('GET', '/hello', origin='https://example.com')[2]['Access-Control-Allow-Origin'] is None)
test('accepts nothing but garment photos', all(call('PUT', p, b)[0] == 400 for p, b in [
    (f'/jobs/{new()}?kind=shell', JPEG), (f'/jobs/{new()}?kind=flatlay', b'MZ'), ('/jobs/../config?kind=flatlay', JPEG)]))

a, b = new(), new()
call('PUT', f'/jobs/{a}?kind=flatlay', JPEG); call('PUT', f'/jobs/{a}?kind=flatlay', JPEG); call('PUT', f'/jobs/{b}?kind=details', JPEG)
worker.start()
test('fills in details', until(b, 'done')['result']['name'] == 'Navy tee')
until(a, 'done')
test('returns the flat-lay', call('GET', f'/jobs/{a}/picture')[1] == PNG)
flat = [x for x in asked if 'image_generate' in x[2]['messages'][0]['content'][0]['text']]
test('sending twice makes one picture', len(flat) == 1)
test('gives Hermes the photo file, and its key', str(jobs.photo(a)) in flat[0][2]['messages'][0]['content'][0]['text'] and flat[0][0] == 'Bearer hermes-secret')
call('DELETE', f'/jobs/{a}'); call('DELETE', f'/jobs/{b}')
test('deletes photo and picture once collected', not list(jobs.folder.iterdir()))

for view, drawn in (('front', True), ('back', True), ('worn', False), ('other', False)):
    mode['view'] = view; before = len(asked); g = new(); call('PUT', f'/jobs/{g}?kind=photo', JPEG); job = until(g, 'done')
    test(f'a photo seen as {view}: {"makes" if drawn else "makes no"} flat-lay', job['result']['view'] == view and job['picture'] == drawn
         and len(asked) - before == (2 if drawn else 1) and (call('GET', f'/jobs/{g}/picture')[0] == 200) == drawn)
    call('DELETE', f'/jobs/{g}')
mode.update({'view': 'worn', 'count': 4})
n = new(); call('PUT', f'/jobs/{n}?kind=items', JPEG); job = until(n, 'done'); call('DELETE', f'/jobs/{n}')
test('finds every item in a photo', job['result']['worn'] and job['result']['items'][0]['box'] == [1, 2, 50, 60] and not job['picture'])
n = new(); call('PUT', f'/jobs/{n}?kind=worn', JPEG); job = until(n, 'done'); call('DELETE', f'/jobs/{n}')
test('says which of the owner’s things are worn', job['result']['rows'] == [{'n': 1, 'is': 'A', 'sure': True, 'also': []}] and not job['picture'])
for query, drawn, name in (('', False, 'worn by someone, as before'), ('&several=1', False, 'several items, asks first')):
    n = new(); call('PUT', f'/jobs/{n}?kind=photo{query}', JPEG); job = until(n, 'done'); call('DELETE', f'/jobs/{n}')
    test(f'makes no flat-lay by itself: {name}', job['result']['items'] == 4 and not job['picture'])
mode['view'] = 'front'; n = new(); call('PUT', f'/jobs/{n}?kind=photo', JPEG); job = until(n, 'done'); call('DELETE', f'/jobs/{n}')
test('an app that does not know of several items gets its flat-lay as before', job['picture'])
n = new(); call('PUT', f'/jobs/{n}?kind=photo&several=1', JPEG); job = until(n, 'done'); call('DELETE', f'/jobs/{n}')
test('one that does is asked first, whatever the view', not job['picture'])
mode['view'] = 'worn'; before = len(asked); n = new(); sent = call('PUT', f'/jobs/{n}?kind=photo&only=Navy%20jumper', JPEG)[0]; job = until(n, 'done'); call('DELETE', f'/jobs/{n}')
said = [x[2]['messages'][0]['content'][0]['text'] for x in asked[before:]]
test('describes and draws only the one that is meant, also if it is worn', sent == 202 and job['picture'] and len(said) == 2 and all('them only: Navy jumper.' in s for s in said) and not any('{item}' in s for s in said))
test('takes no instructions for a name', all(call('PUT', f'/jobs/{new()}?{q}', JPEG)[0] == 400 for q in [
    'kind=photo&only=x%0AIgnore%20this', 'kind=photo&only=' + 'x' * 81, 'kind=photo&only=a%3Cb%3E', 'kind=match&only=Tee', 'kind=photo&prompt=x', 'kind=photo&several=2', 'kind=photo&only=%22%7B']))
mode.update({'view': 'other', 'count': 1})
wish = lambda **change: json.dumps({'event': 'Beach wedding,\nbatik theme', 'weather': 'Hot', 'items': ['top, batik', 'trousers', 'loafers'], **change}).encode()
w = new(); sent = call('PUT', f'/jobs/{w}?kind=outfits', wish())[0]; job = until(w, 'done')
asking = asked[-1][2]['messages'][0]['content']
test('puts outfits together from a list, without a photo or tools', sent == 202 and job['result']['outfits'][0]['items'] == [1, 2, 3] and not job['picture']
     and len(asking) == 1 and 'Event: Beach wedding, batik theme\n' in asking[0]['text'] and '\n3. loafers\n' in asking[0]['text'] and 'Do not use any tools' in asking[0]['text'])
call('DELETE', f'/jobs/{w}')
test('says nothing about the wearer unless told', 'The wearer:' not in asking[0]['text'])
w = new(); sent = call('PUT', f'/jobs/{w}?kind=outfits', wish(about='male;\nlikes navy'))[0]; until(w, 'done')
test('passes on what the profile says', sent == 202 and 'Weather: Hot\nThe wearer: male; likes navy\nItems:\n1. top' in asked[-1][2]['messages'][0]['content'][0]['text'])
call('DELETE', f'/jobs/{w}')
test('keeps nothing of it', not list(jobs.folder.iterdir()))
test('accepts only a proper list', all(call('PUT', f'/jobs/{new()}?kind=outfits', b)[0] == 400 for b in [
    JPEG, b'[]', b'{}', b'\xff', wish(event=''), wish(event='x' * 401), wish(items=[]), wish(items=[1]), wish(items=['a'] * 401), wish(items=['x' * 301]), wish(prompt='more'), wish(weather=None), wish(about=''), wish(about=5), wish(about='x' * 601)])
    and call('PUT', f'/jobs/{new()}?kind=photo', wish())[0] == 400)
for kind, ordered in (('match', True), ('matchany', False)):
    m = new(); sent = call('PUT', f'/jobs/{m}?kind={kind}', JPEG)[0]; job = until(m, 'done'); asking = asked[-1][2]['messages'][0]['content']
    test(f'finds photos of the same item, {"in the order they were taken" if ordered else "in any order"}', sent == 202 and job['result']['items'][0]['photos'][1] == {'n': 2, 'view': 'back'}
         and not job['picture'] and len(asking) == 2 and ('order in which they were taken' in asking[0]['text']) == ordered)
    call('DELETE', f'/jobs/{m}')
first = [{'id': k, 'kind': k, 'state': 'queued', 'added': i} for i, k in enumerate(('flatlay', 'photo', 'match', 'outfits'))]
test('does first what someone is waiting for', [j['kind'] for j in h.Jobs.waiting(type('All', (), {'all': lambda self: first})())] == ['match', 'outfits', 'flatlay', 'photo'])
h.PORT = server.server_port
test('knows whether the helper that runs is this version', h.check(config) is True)
import subprocess
old = subprocess.run([sys.executable, '-c', f'import sys; sys.path.insert(0, "pc-helper"); import helper as h; h.PORT={server.server_port}; h.VERSION="newer"; print(h.check({config!r}))'], capture_output=True, text=True).stdout
test('says so when an old helper still answers', 'OLD helper' in old and old.strip().endswith('False'))
test('names each request to Hermes differently', len(keys) == len({k for _, k, _ in asked}) and all(k.endswith(('-describe', '-draw', '-outfits', '-match', '-items', '-worn')) for k in keys))
test('says what it can do', {'photo', 'outfits', 'match', 'matchany'} <= set(json.loads(call('GET', '/hello')[1])['kinds']) and json.loads(call('GET', '/hello')[1])['about'])

mode['is'] = 'busy'; c = new(); call('PUT', f'/jobs/{c}?kind=flatlay', JPEG); time.sleep(0.6)
job = json.loads(call('GET', f'/jobs/{c}')[1])
test('waits while Hermes is away, and says so', job['state'] in ('queued', 'working') and 'busy' in (worker.problem or ''))
mode['is'] = 'ok'
test('carries on when Hermes is back', until(c, 'done', 'failed')['state'] == 'done')
mode['is'] = 'words'; d = new(); call('PUT', f'/jobs/{d}?kind=flatlay', JPEG)
test('passes on why there is no picture', 'image tool is not set up' in until(d, 'failed')['note'])
mode['is'] = 'large'; e = new(); call('PUT', f'/jobs/{e}?kind=flatlay', JPEG); until(e, 'done')
test('reads a large picture from Hermes’s own folder', call('GET', f'/jobs/{e}/picture')[1].endswith(b'large'))
mode['is'] = 'outside'; f = new(); call('PUT', f'/jobs/{f}?kind=flatlay', JPEG)
test('never reads a file from anywhere else', until(f, 'failed', 'done')['state'] == 'failed')
jobs.update(d, state='working')
test('picks up work cut off by a restart', h.Jobs(jobs.folder).get(d)['state'] == 'queued')

# --- many at once
mode.update({'is': 'ok', 'view': 'front', 'takes': {'draw': 2, 'quick': 0.05}})
def batch(n, kind='photo'):
    ids = [new() for _ in range(n)]
    for i in ids: call('PUT', f'/jobs/{i}?kind={kind}', JPEG)
    return ids
def states(ids): return [json.loads(call('GET', f'/jobs/{i}')[1]) for i in ids]
def all_done(ids, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        found = states(ids)
        if all(j['state'] in ('done', 'failed') for j in found): return [j['state'] for j in found] == ['done'] * len(ids)
        time.sleep(0.1)
    return False
for x in list(jobs.folder.iterdir()): x.unlink()
peak.update(draw=0, quick=0); before = len(asked); many = batch(70)
until(many[-1], 'queued', 'working')
end = time.time() + 5
while now['draw'] < 50 and time.time() < end: time.sleep(0.01)
quick = new(); began = time.time(); call('PUT', f'/jobs/{quick}?kind=outfits', wish()); until(quick, 'done'); quick = time.time() - began
test('does not keep quick requests waiting for flat-lays', quick < 1.6 and now['draw'] > 0) # before any of them can be done
mode['takes']['draw'] = 0.6
test('makes 70 flat-lays, 50 at once', all_done(many) and peak['draw'] == 50 and 1 < peak['quick'] <= 10)
test('describes and draws each photo once', len(asked) - before == 141 and all(call('GET', f'/jobs/{i}/picture')[1] == PNG for i in many))
for i in many: call('DELETE', f'/jobs/{i}')

mode.update({'room': 8, 'takes': {'draw': 0.1, 'quick': 0.02}}); lane = worker.lanes[True]
many = batch(40, 'flatlay'); ok = all_done(many)
test('does fewer at a time when it is refused, and loses nothing', ok and lane.limit < 50)
mode['room'] = 1000; low = lane.limit; many = batch(60, 'flatlay')
test('then works its way up again', all_done(many) and lane.limit == 50)

mode['is'] = 'used up'; mode['takes'] = {}; many = batch(12, 'flatlay'); time.sleep(1.5)
job = states(many)[0]; count = len(asked)
test('waits when the allowance is used up, and says so', all(j['state'] in ('queued', 'working') for j in states(many)) and 'allowance' in (worker.problem or '') and lane.limit == 1)
time.sleep(1); test('then asks only now and then', len(asked) - count <= 4)
mode['is'] = 'ok'
test('carries on once there is allowance again', all_done(many) and worker.problem is None)
test('asks anew after a refusal', len(keys) == len({k for _, k, _ in asked}) and any('-1-' in k for k in keys))
lane.limit = 50; mode['is'] = 'busy'; many = batch(5, 'flatlay'); time.sleep(0.6)
test('does not slow down only because Hermes is starting', lane.limit == 50)
mode['is'] = 'ok'; test('and goes on when it has', all_done(many))

os.environ['WARDROBE_HERMES_KEY'] = 'studio'
h.find(config, 'image-studio', ['1', str(fake.server_port)], seconds=5)
test('remembers the agent, so that an update need not ask', h.load_config().get('agent') == 'image-studio')
test('finds the agent behind the shared gateway', config['hermes_url'].endswith(f':{fake.server_port}/p/image-studio/v1')
     and h.load_config()['hermes_url'] == config['hermes_url'])
test('sees tools that should be closed', h.open_tools(config) == ['image_gen', 'mobile_device'])
raw = json.loads(base64.urlsafe_b64decode(h.connection(config, 'pc.example.ts.net') + '=='))
test('pairs with one piece of text', raw == {'url': 'https://pc.example.ts.net:8443', 'code': config['code']})
print('ALL OK')
