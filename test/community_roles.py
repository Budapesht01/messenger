"""Role/compatibility acceptance test for Mesht 1.7. No external recipients or URLs.
Usage: MONGOD_BIN=/path/to/mongod python test/community_roles.py
Runs against the selected checkout in an ephemeral throwaway loopback fixture only.
"""
import json
import sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import build_opener, ProxyHandler, Request

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'test'))
from room_fixture import A, B, C, isolated
opener = build_opener(ProxyHandler({}))


def run(base, password, _):
    assert base.startswith('http://127.0.0.1:')
    tokens, checks = {}, []
    def req(user, method, path, body=None, ok=(200,201), private=False):
        headers = {'Content-Type':'application/json'}
        if user: headers['Authorization'] = 'Bearer ' + tokens[user]
        request = Request(base + path, method=method, headers=headers,
                          data=json.dumps(body).encode() if body is not None else None)
        try:
            response = opener.open(request,timeout=6)
        except HTTPError as e:
            response = e
        with response:
            status = response.status
            assert status in ok, (method,path,user,status,ok)
            if private: assert 'no-store' in response.headers.get('Cache-Control',''), path
            payload = json.load(response)
            checks.append((method,path,status))
            return payload
    for name in (A,B,C):
        tokens[name]=req(None,'POST','/api/login',{'email':name+'@example.invalid','password':password})['token']
    path = '/api/groups'
    for body in ({'name':' '},{'name':'a'*81},{'name':'Test','members':'one'},{'name':'Test','type':'closed'}):
        req(A,'POST',path,body,(400,))
    g=req(A,'POST',path,{'name':'Studio QA','description':'temporary fixture','type':'private','members':[B]})['group']
    gp=path+'/'+g['_id']; agenda=gp+'/agenda'; cards=[{'text':'Май & июнь','done':False}]
    assert g['owner']==A and set(g['members'])=={A,B}
    req(None,'GET',agenda,ok=(401,))
    assert req(B,'GET',agenda,private=True)['canEdit'] is False
    assert req(A,'GET',agenda,private=True)['canEdit'] is True
    assert 'cards' not in req(C,'GET',agenda,ok=(404,),private=True)
    req(C,'GET',gp+'/profile',ok=(404,),private=True)
    assert g['_id'] not in {x['_id'] for x in req(C,'GET',path)}
    req(B,'PUT',agenda,{'revision':0,'cards':cards},(403,))
    req(C,'PUT',agenda,{'revision':0,'cards':cards},(404,))
    req(B,'PATCH',gp,{'name':'No change'},(403,))
    for bad in ([{'text':' ','done':False}],cards*6,[{'text':'x'*141,'done':False}]):
        req(A,'PUT',agenda,{'revision':0,'cards':bad},(400,))
    req(A,'PUT',agenda,{'revision':0,'cards':cards})
    req(A,'PUT',agenda,{'revision':0,'cards':[]},(409,))
    state=req(B,'GET',agenda,private=True)
    assert state['revision']==1 and [{k:v for k,v in c.items() if k in ('text','done')} for c in state['cards']]==cards
    req(B,'POST',gp+'/leave',{})
    req(B,'GET',agenda,ok=(404,),private=True)
    req(B,'GET',gp+'/profile',ok=(404,),private=True)
    req(B,'GET',gp+'/messages',ok=(403,404))
    req(B,'POST',gp+'/join',{},(403,404))
    assert req(A,'GET',agenda)['revision']==1
    print('PASS private group: owner/editor, ordinary reader, outsider, revision conflict, bounded fields and former-member access',flush=True)
    pub=req(A,'POST',path,{'name':'Public [idea]','type':'public','avatar':'🍊','bannerPlate':'B03'})['group']
    pp=path+'/'+pub['_id']
    assert pub['bannerPlate']=='B03'
    for listed in (req(C,'GET',path+'/public?q=%5B'),req(C,'GET','/api/search?q=%5B')['groups']):
        assert len(listed)==1 and listed[0]['memberCount']==1 and not listed[0]['joined']
        assert not set(listed[0]).intersection(('members','inviteCode','agendaCards','agendaRevision'))
    req(C,'GET',pp+'/messages',ok=(403,404))
    req(C,'POST',pp+'/join',{})
    req(C,'POST',pp+'/invite',{'username':B},(403,))
    req(C,'GET',pp+'/messages')
    req(A,'DELETE',pp)
    req(A,'POST',path+'/join',{'inviteCode':{}},(404,))
    req(A,'POST',path,{'name':'Bogus','bannerPlate':'B11X'},(400,))
    req(A,'PATCH',gp,{'avatar':'/api/marks/v1/user/0-0-0.svg'},(400,))
    req(A,'PATCH',gp,{'bannerColor':'url(https://example.invalid/)'},(400,))
    assert req(A,'GET',agenda)['cards']==cards
    channels='/api/channels'
    for body in ({'name':' '},{'name':'qa','sections':['a']*7},{'name':'qa','sections':['Ice','ice']},
                 {'name':'qa','sections':['long'*7]}):
        req(A,'POST',channels,body,(400,))
    ch=req(A,'POST',channels,{'name':'QA press','sections':['A & B','Winter']}); cp=channels+'/'+ch['_id']
    assert ch['owner']==A and ch['sections']==['A & B','Winter']
    req(B,'POST',cp+'/subscribe',{})
    for who in [B,C]:
        req(who,'PATCH',cp,{'name':'No change'},(403,))
        req(who,'POST',cp+'/posts',{'text':'Only editor publishes','section':'Winter'},(403,))
        req(who,'DELETE',cp+'/posts/clear',ok=(403,))
        req(who,'DELETE',cp,ok=(403,))
        req(who,'GET',cp+'/stats',ok=(403,))
    req(A,'POST',cp+'/posts',{'text':'unlisted rubric','section':'Summer'},(400,))
    post=req(A,'POST',cp+'/posts',{'text':'Opening note','section':'Winter'})
    for who in (B,C): req(who,'DELETE','/api/posts/'+post['_id'],ok=(403,))
    before=req(B,'GET',cp+'/posts?section=Winter&page=1')
    assert [p['_id'] for p in before['items']]==[post['_id']]
    req(A,'PATCH',cp,{'sections':['A & B','Spring']})
    after=req(B,'GET',cp+'/posts?page=1')
    assert any(p['_id']==post['_id'] and p['section']=='Winter' and p['text']=='Opening note' for p in after['items'])
    assert req(B,'GET',cp+'/posts?section=Spring&page=1')['items']==[]
    req(A,'PATCH',gp,{'bannerPlate':'B21'},(400,))
    req(A,'PATCH',cp,{'bannerPlate':'B21'},(400,))
    req(A,'PATCH',gp,{'avatar':'not-an-emblem'},(400,))
    req(A,'PATCH',cp,{'avatar':'not-an-emblem'},(400,))
    req(A,'DELETE',cp)
    req(A,'DELETE',gp)
    print(f'PASS channel ownership, rubric limits, old publication preserved, selector consistency; {len(checks)} HTTP assertions',flush=True)

if __name__=='__main__': isolated(run)
