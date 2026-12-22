"""Old channels/posts are installed BEFORE the app starts in a throwaway loopback database.
Check no-section legacy docs, cursor/filter isolation, removal and comment cleanup."""
import os, json
from urllib.parse import quote
from urllib.request import build_opener, ProxyHandler, Request
from unittest.mock import patch
import room_fixture

seed=r"""
const channelId=new db.Types.ObjectId();
await db.connection.collection('channels').insertOne({_id:channelId,name:'Старое издание',avatar:'📻',owner:'qaamber',subscribers:['qaamber','qablue'],createdAt:new Date('2024-01-01')});
await db.connection.collection('posts').insertMany(Array.from({length:108},(_,i)=>({channelId,text:'Страница '+i,...(i%2===1?{section:'Хроника'}:{}),likes:[],reactions:[],createdAt:new Date(Date.UTC(2024,0,1,1,i,0))})));
"""
def verify(base,pw,_):
    assert base.startswith('http://127.0.0.1:')
    op=build_opener(ProxyHandler({}))
    def req(token,method,path,body=None):
        headers={'Content-Type':'application/json'}
        if token:headers['Authorization']='Bearer '+token
        with op.open(Request(base+path,method=method,headers=headers,data=json.dumps(body).encode() if body is not None else None)) as res:
            return json.load(res)
    def login(user):return req('','POST','/api/login',{'email':user+'@example.invalid','password':pw})['token']
    owner,reader=login('qaamber'),login('qablue')
    card=req(owner,'GET','/api/channels')[0];assert card['name']=='Старое издание' and card['avatar']=='📻'
    cp='/api/channels/'+card['_id']
    req(owner,'PATCH',cp,{'sections':['Хроника','Снимки']})
    def scroll(section=None):
        path=cp+'/posts?page=1'+('&section='+quote(section) if section else '')
        cur,ids=None,[]
        while True:
            d=req(reader,'GET',path+('&before='+quote(cur) if cur else ''));rows=d['items']
            assert len(rows)<=50
            assert not section or all(p.get('section')==section for p in rows)
            ids=[p['_id'] for p in rows]+ids;cur=d['nextBefore']
            if not cur:break
        assert len(set(ids))==len(ids)
        return ids
    all_ids=scroll();release_ids=scroll('Хроника')
    assert len(all_ids)==108 and len(release_ids)==54 and set(release_ids)<=set(all_ids) and scroll('Снимки')==[]
    new=req(owner,'POST',cp+'/posts',{'text':'Новый выпуск','section':'Снимки'})
    req(reader,'POST','/api/posts/'+new['_id']+'/comments',{'text':'Отзыв'})
    assert len(req(owner,'GET','/api/posts/'+new['_id']+'/comments'))==1
    req(owner,'DELETE',cp)
    assert req(reader,'GET','/api/posts/'+new['_id']+'/comments')==[]
    assert req(reader,'GET',cp+'/posts?page=1')['items']==[]
    print('PASS 108 physical legacy/modern rows; 54 filtered and 108 complete across cursor pages, empty collection; channel/comment cleanup.',flush=True)
if __name__=='__main__':
    with patch.object(room_fixture,'FIXTURE',room_fixture.FIXTURE.replace('await db.disconnect();',seed+'\nawait db.disconnect();')):
        room_fixture.isolated(verify)
