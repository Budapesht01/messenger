"""A loopback-only process and disposable database shared by ROOM test suites."""
from contextlib import ExitStack
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile
import time
from urllib.request import build_opener, ProxyHandler

ROOT = Path(__file__).resolve().parents[1]
A, B, C = 'qaamber', 'qablue', 'qacoral'

# All three users are mutual friends, so friendship alone cannot pass the test.
FIXTURE = r"""
const db = require('mongoose'), bcrypt = require('bcrypt'), sharp = require('sharp');
(async () => {
    const uri = process.env.MONGODB_URI;
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/mesht_test_[0-9a-f]+$/.test(uri)) throw Error('loopback required');
    await db.connect(uri);
    const names = ['qaamber', 'qablue', 'qacoral'];
    const password = await bcrypt.hash(process.env.QA_PASSWORD, 6);
    await db.connection.collection('users').insertMany(names.map(username => ({
        username, email:username+'@example.invalid', password, emailVerified:true, tokenVersion:0,
        friends:names.filter(other=>other!==username), friendRequests:[]
    })));
    const photo = async width => (await sharp({create:{width,height:16,channels:3,background:'#973740'}})
        .withExif({IFD0:{Artist:'private-fixture'}}).jpeg().toBuffer()).toString('base64');
    console.log(JSON.stringify([await photo(16), await photo(641)]));
    await db.disconnect();
})().catch(err=>{console.error(err); process.exit(1)});
"""


def port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


def start(stack, name, args, folder, env, ready):
    logfile = folder / (name + '.log')
    log = stack.enter_context(logfile.open('wb'))
    proc = subprocess.Popen(args, cwd=folder, env=env, stdout=log, stderr=log)

    def stop():
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()

    stack.callback(stop)
    for _ in range(160):
        if proc.poll() is not None:
            break
        try:
            if ready():
                return
        except OSError:
            pass
        time.sleep(.1)
    raise RuntimeError(name + ' did not start\n' + logfile.read_text()[-1500:])


def isolated(run):
    with ExitStack() as stack:
        tmp = Path(stack.enter_context(tempfile.TemporaryDirectory(prefix='mesht-room-api-')))
        (tmp / 'db').mkdir()
        mongo_port, app_port = port(), port()
        assert mongo_port != app_port
        base = f'http://127.0.0.1:{app_port}'
        env = {
            'PATH': os.environ['PATH'], 'HOME': str(tmp), 'TMPDIR': str(tmp),
            'NODE_ENV': 'test', 'PORT': str(app_port), 'SITE_URL': base,
            'MONGODB_URI': f'mongodb://127.0.0.1:{mongo_port}/mesht_test_{secrets.token_hex(8)}',
            'JWT_SECRET': secrets.token_urlsafe(36), 'QA_PASSWORD': secrets.token_urlsafe(22)
        }
        start(stack, 'mongo', [os.getenv('MONGOD_BIN', 'mongod'), '--dbpath', str(tmp / 'db'),
                               '--port', str(mongo_port), '--bind_ip', '127.0.0.1', '--nounixsocket'],
              tmp, env, lambda: 'Waiting for connections' in (tmp / 'mongo.log').read_text())
        photos = json.loads(subprocess.check_output(['node', '-e', FIXTURE], cwd=ROOT, env=env))
        opener = build_opener(ProxyHandler({}))
        start(stack, 'mesht', ['node', '--require', str(ROOT / 'test/fixtures/isolated-mail.cjs'),
                               str(ROOT / 'server.js')], tmp, env,
              lambda: opener.open(base + '/healthz', timeout=.5).status == 200)
        run(base, env['QA_PASSWORD'], photos)
        subprocess.run(['node', '-e', r"""
            const db = require('mongoose');
            (async () => {
                const uri = process.env.MONGODB_URI;
                if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/mesht_test_[0-9a-f]+$/.test(uri)) throw Error('loopback required');
                await db.connect(uri);
                for (const name of ['rooms', 'messages']) {
                    if (await db.connection.collection(name).countDocuments()) throw Error('Unexpected data in ' + name);
                }
                await db.disconnect();
            })().catch(err=>{console.error(err); process.exit(1)});
        """], cwd=ROOT, env=env, check=True)
        print('PASS zero residual rooms and no chat messages')
