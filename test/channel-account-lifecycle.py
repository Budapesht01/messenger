"""One disposable local database; no external mail, account, channel or writes."""
import json
from urllib.request import build_opener, ProxyHandler, Request
from urllib.error import HTTPError
import room_fixture as fx
A,B,C=fx.A,fx.B,fx.C
# Synthetic verified registration tickets emulate ONLY the offline mail step.
fx.FIXTURE=fx.FIXTURE.replace('await db.disconnect();', """
    await db.connection.collection('pendingverifications').insertMany(
        ['again1','again2','historic'].map(k=>({email:k+'@example.invalid',code:'314159',expires:new Date(Date.now()+300000)})));
    await db.connection.collection('channels').insertMany([
        {name:'Legacy publisher',owner:'qaamber',subscribers:['qaamber'],sections:[]},
        {name:'Historic orphan',owner:'qariver',subscribers:['qariver'],sections:[]}
    ]);
    await db.disconnect();
""")
start=fx.start
def local_start(stack,name,args,folder,env,ready):
    if name=='mesht':
        env={**env,'ADMIN_USERNAME':C,'ADMIN_EMAIL':C+'@example.invalid'}
    return start(stack,name,args,folder,env,ready)
fx.start=local_start
def run(base,password,_):
    assert base.startswith('http://127.0.0.1:')
    op=build_opener(ProxyHandler({}));tokens={};count=0
    def req(user,method,path,body=None,expect=(200,201)):
        nonlocal count
        h={'Content-Type':'application/json'}
        if user:h['Authorization']='Bearer '+tokens[user]
        r=Request(base+'/api/'+path,data=None if body is None else json.dumps(body).encode(),headers=h,method=method)
        try: answer=op.open(r,timeout=6)
        except HTTPError as e: answer=e
        with answer:
            assert answer.status in expect,(path,answer.status,expect)
            count+=1
            return json.load(answer)
    def register(user,email):
        tokens[user]=req(None,'POST','register/verify',{'username':user,'email':email+'@example.invalid','code':'314159','password':password})['token']
    for u in (A,B,C):tokens[u]=req(None,'POST','login',{'email':u+'@example.invalid','password':password})['token']
    legacy=req(A,'GET','channels')[0]
    req(A,'POST','channels/'+legacy['_id']+'/posts',{'text':'Existing owner can publish.'})
    foreign=req(C,'POST','channels',{'name':'Reader edition'})['_id']
    survivor=req(C,'POST','groups',{'name':'Private circle','members':[A,B]})['group']['_id']
    for user,email in [(A,'again1'),(B,'again2')]:
        assert req(user,'GET','groups/'+survivor+'/agenda')['canEdit'] is False
        ch=req(user,'POST','channels',{'name':'Publication '+email});assert 'ownerId' not in ch
        path='channels/'+ch['_id'];p=req(user,'POST',path+'/posts',{'text':'Keep this issue.'})['_id']
        req(user,'POST','channels/'+foreign+'/subscribe',{'subscribed':True})
        req(C,'POST',path+'/subscribe',{'subscribed':True})
        if user==A:req(user,'DELETE','me')
        else:req(C,'DELETE','admin/users/'+user)
        req(user,'GET','me',expect=(403,))
        assert req(C,'GET',path+'/posts?page=1')['items'][0]['_id']==p
        archived=next(i for i in req(C,'GET','channels') if i['_id']==ch['_id'])
        assert archived['owner'] is None and archived['subscriberCount']==1
        register(user,email)
        assert req(user,'GET','channels')==[]
        req(user,'GET','groups/'+survivor+'/agenda',expect=(404,))
        assert req(user,'GET','groups')==[]
        req(user,'POST',path+'/posts',{'text':'Only a new edition may be created.'},(403,))
        req(user,'PATCH',path,{'name':'Unchanged'},(403,))
        req(user,'DELETE','posts/'+p,expect=(403,))
        req(user,'GET',path+'/stats',expect=(403,))
        assert req(user,'GET',path+'/posts?page=1')['items'][0]['text']=='Keep this issue.'
        new=req(user,'POST','channels',{'name':'New edition'})
        req(user,'POST','channels/'+new['_id']+'/posts',{'text':'Fresh rights.'})
    register('qariver','historic');assert req('qariver','GET','channels')==[]
    orphan=req('qariver','GET','search?q=Historic')['channels'][0]
    assert orphan['owner'] is None and not orphan['subscribed']
    req('qariver','PATCH','channels/'+orphan['_id'],{'name':'No reassignment'},(403,))
    print(f'PASS voluntary deletion + admin removal + same-name re-registration + historical orphan; retained posts, cleared subscriptions, private memberships revoked, no inherited edit rights. {count} HTTP assertions')
fx.isolated(run)
