"""Run with MONGOD_BIN=/path/to/mongod python test/room-api-smoke.py.

Starts a loopback-only server and a disposable MongoDB. Requires no browser, network
access, account, or externally supplied connection string.
"""
import base64
from concurrent.futures import ThreadPoolExecutor
import json
from urllib.error import HTTPError
from urllib.request import build_opener, ProxyHandler, Request

from room_fixture import A, B, C, isolated

OK = (200, 201)
DENIED = (400, 403, 404, 409)
ROOM = '/api/room/'
JPEG = 'data:image/jpeg;base64,'


def run(base, password, photos):
    tokens = {}

    def request(user, path, body=None, expected=OK, method=None):
        headers = {'Content-Type': 'application/json'}
        if user:
            headers['Authorization'] = 'Bearer ' + tokens[user]
        data = json.dumps(body).encode() if body is not None else None
        req = Request(base + path, data=data, headers=headers, method=method)
        try:
            response = build_opener(ProxyHandler({})).open(req, timeout=5)
        except HTTPError as exc:
            response = exc
        with response:
            payload = response.read()
            assert response.status in expected, (user, path, response.status, payload[:140])
            if response.status in OK and path.startswith('/api/room'):
                assert 'no-store' in response.headers.get('Cache-Control', '')
            return response.status, json.loads(payload)

    def state(user, peer):
        return request(user, ROOM + peer)[1]

    def change(user, peer, action, previous=None, expected=OK, **fields):
        body = {'action': action, **fields}
        if previous is not None:
            body.update(roomId=previous['roomId'], version=previous['version'])
        return request(user, ROOM + peer, body, expected)[1]

    def race(user, peer, body):
        with ThreadPoolExecutor(max_workers=2) as pool:
            jobs = [pool.submit(request, user, ROOM + peer, body, OK + (409,)) for _ in range(2)]
            results = [job.result() for job in jobs]
        accepted = [result for code, result in results if code in OK]
        assert len(accepted) == 1, 'Expected exactly one accepted operation'
        return accepted[0]

    for name in (A, B, C):
        tokens[name] = request(None, '/api/login', {
            'email': name + '@example.invalid', 'password': password
        })[1]['token']
    request(None, ROOM + A, expected=(401,))
    request(A, ROOM + A, expected=DENIED)
    assert state(A, B)['status'] == 'none'
    pending = race(A, B, {'action': 'invite'})
    assert pending['status'] == 'outgoing'
    assert state(B, A)['status'] == 'incoming'
    assert request(B, '/api/room')[1]['invites'] == [A]
    assert request(C, '/api/room')[1]['invites'] == []
    change(A, B, 'accept', pending, DENIED)
    change(B, A, 'add', pending, DENIED, kind='gift', x=0, y=0)
    change(C, A, 'accept', pending, DENIED)
    room = change(B, A, 'accept', pending)
    assert room['status'] == 'active' and room['items'] == [] and room['peerHere'] is False
    assert request(B, '/api/room')[1]['invites'] == []
    print('PASS authentication, invite race, explicit consent and private inbox')

    note = 'QA private <img src=x onerror=alert(1)> & "текст"'
    saved = race(A, B, dict(action='add', roomId=room['roomId'], version=room['version'],
                            kind='note', text=note, x=2, y=2))
    assert len(saved['items']) == 1 and saved['version'] == room['version'] + 1
    item = saved['items'][0]
    assert item['text'] == note and item['author'] == A
    assert state(B, A)['items'] == saved['items']
    for peer in (A, B):
        outsider = request(C, ROOM + peer + '?roomId=' + room['roomId'])[1]
        assert outsider['status'] == 'none' and outsider['items'] == []
        assert room['roomId'] not in json.dumps(outsider)
    for action, fields in [('move', dict(id=item['id'], x=3, y=3)), ('remove', dict(id=item['id'])),
                           ('revoke', {}), ('add', dict(kind='lamp', x=0, y=0))]:
        error = change(C, B, action, saved, DENIED, **fields)
        assert note not in json.dumps(error, ensure_ascii=False)
    change(B, A, 'move', room, (409,), id=item['id'], x=1, y=4)
    change(B, A, 'add', saved, DENIED, kind='lamp', x=2, y=2)
    moved = change(B, A, 'move', saved, id=item['id'], x=1, y=4)
    assert state(A, B)['items'][0]['x'] == 1 and moved['items'][0]['y'] == 4
    print('PASS atomic writes, stale version, occupancy and third-party isolation')

    for invalid in [dict(kind='note', text='x'*281), dict(kind='moment', text=' '),
                    dict(kind='record', text={'$gt': ''}), dict(kind='gift', text='\u202e'),
                    dict(kind='chair', x=5), dict(kind='plant', y=1.5), dict(kind='html')]:
        change(A, B, 'add', moved, (400,), **{'x': 0, 'y': 0, **invalid})
    for invalid in ['https://example.invalid/photo.jpg', JPEG + '/9j///8Z',
                    JPEG + photos[1], JPEG + 'A' * 81924]:
        change(A, B, 'add', moved, (400,), kind='photo', x=0, y=0, photo=invalid)
    assert state(A, B)['version'] == moved['version']
    assert b'private-fixture' in base64.b64decode(photos[0])
    gallery = moved
    for x in range(4):
        gallery = change(B, A, 'add', gallery, kind='photo', x=x, y=0, photo=JPEG + photos[0])
    change(B, A, 'add', gallery, (400,), kind='photo', x=4, y=0, photo=JPEG + photos[0])
    preview = state(A, B)['items'][-1]['photo']
    assert preview.startswith(JPEG) and b'private-fixture' not in base64.b64decode(preview[len(JPEG):])
    assert state(C, A)['items'] == []
    after_remove = change(B, A, 'remove', gallery, id=item['id'])
    assert len(after_remove['items']) == 4 and all(i['kind'] == 'photo' for i in after_remove['items'])
    print('PASS invalid input, bounded JPEG previews, EXIF removal and photo cap')

    # Revoke must succeed even if someone else changed the room meanwhile.
    assert change(A, B, 'revoke', moved)['status'] == 'none'
    assert state(B, A)['items'] == []
    pending = change(B, A, 'invite')
    change(A, B, 'revoke', pending)  # decline
    change(A, B, 'accept', pending, (409,))
    pending = change(A, B, 'invite')
    assert pending['roomId'] != room['roomId']
    change(B, A, 'accept', room, (409,))
    fresh = change(B, A, 'accept', pending)
    assert fresh['items'] == []
    change(A, B, 'revoke', room, (409,))
    change(A, B, 'add', room, (409,), kind='gift', x=0, y=0)
    assert state(B, A)['status'] == 'active'
    print('PASS revoke, decline, clean recreation and replay rejection')

    request(A, '/api/friend/remove', {'username': B})
    request(B, ROOM + A, expected=(403,))
    request(A, '/api/friend-request', {'to': B})
    request(B, '/api/friend-request/accept', {'from': A})
    assert state(A, B)['status'] == 'none'
    invitation = change(B, A, 'invite')
    fresh = change(A, B, 'accept', invitation)
    change(A, B, 'add', fresh, kind='moment', x=0, y=0, text='after friendship')
    request(B, '/api/me', method='DELETE')
    request(A, ROOM + B, expected=(403,))
    request(B, ROOM + A, expected=(403,))
    print('PASS friend removal, renewed consent and account deletion')

    for _ in range(8):
        invitation = change(C, A, 'invite')
        change(C, A, 'revoke', invitation)
    change(C, A, 'invite', expected=(429,))
    print('PASS invitation throttle and cancellation')


if __name__ == '__main__':
    isolated(run)
