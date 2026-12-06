import json,sys,urllib.request,urllib.parse,gzip,struct,concurrent.futures as cf,posixpath,collections
base=sys.argv[1]; maxjson=int(sys.argv[2]) if len(sys.argv)>2 else 400
def get(url,head=False,rng=None):
    req=urllib.request.Request(url,method='HEAD' if head else 'GET',headers={'Accept-Encoding':'gzip','User-Agent':'research-client'})
    if rng: req.add_header('Range',rng)
    with urllib.request.urlopen(req,timeout=60) as r:
        if head: return r.headers
        d=r.read()
        if r.headers.get('Content-Encoding')=='gzip': d=gzip.decompress(d)
        return d,r.headers
root=base.rsplit('/',1)[0]
jsons=[]; glbs=[]; refines=collections.Counter(); maxdepth=[0]; njson=[0]
def walk(n,dirurl,d,out):
    if 'refine' in n: refines[n['refine']]+=1
    maxdepth[0]=max(maxdepth[0],d)
    c=n.get('content')
    if c:
        u=c.get('uri') or c.get('url'); full=urllib.parse.urljoin(dirurl+'/',u)
        (jsons if u.endswith('.json') else glbs).append((full,d))
    for ch in n.get('children',[]): walk(ch,dirurl,d+1,out)
errs=[]
def load(url,d):
    try: data,_=get(url)
    except Exception as e:
        errs.append((url,str(e))); return None
    t=json.loads(data); walk(t['root'],url.rsplit('/',1)[0],d,None); return t
load(base,0)
done=set()
with cf.ThreadPoolExecutor(8) as ex:
    while True:
        todo=[(u,d) for u,d in jsons if u not in done][:maxjson-len(done)]
        if not todo: break
        for u,d in todo: done.add(u)
        list(ex.map(lambda x: load(*x),todo))
        if len(done)>=maxjson: print('JSON LIMIT HIT'); break
print('errors',len(errs),errs[:3]); print('external json',len(done),'glb',len(glbs),'maxdepth',maxdepth[0],'refine',dict(refines))
print('sample glbs',[g[0][len(root):] for g in glbs[:3]])
# sizes of a sample of glbs
import random; random.seed(1)
samp=random.sample(glbs,min(40,len(glbs)))
def size(u):
    try: return int(get(u,head=True).get('Content-Length') or 0)
    except Exception as e: return -1
with cf.ThreadPoolExecutor(16) as ex: sz=list(ex.map(lambda g:size(g[0]),samp))
ok=[s for s in sz if s>0]
if ok: print('sample mean glb bytes',sum(ok)//len(ok),'est total MB',sum(ok)/len(ok)*len(glbs)/1e6)
# parse one deepest and one shallow glb
random.seed(2)
for g in [min(glbs,key=lambda x:x[1])]+random.sample(glbs,3):
    try: data,h=get(g[0])
    except Exception as e: print('ERR',g[0],e); continue
    assert data[:4]==b'glTF',data[:20]
    jl=struct.unpack('<I',data[12:16])[0]; j=json.loads(data[20:20+jl])
    print('GLB',g[0][len(root):],'bytes',len(data),'depth',g[1])
    print('  extUsed',j.get('extensionsUsed'),'extReq',j.get('extensionsRequired'))
    for m in j['meshes']:
        for p in m['primitives']:
            print('  prim mode',p.get('mode'),'attrs',list(p['attributes'].keys()),'ext',json.dumps(p.get('extensions'))[:600])
            pos=p['attributes'].get('POSITION')
            if pos is not None: print('  count',j['accessors'][pos]['count'])
    bv=j['bufferViews'][0]; binoff=20+jl+8
    raw=data[binoff+bv.get('byteOffset',0):binoff+bv.get('byteOffset',0)+bv['byteLength']]
    try: raw=gzip.decompress(raw)
    except Exception: pass
    mg,ver,npts,shd,fb,fl,res=struct.unpack('<IIIBBBB',raw[:16])
    print('  SPZ magic',hex(mg),'ver',ver,'points',npts,'shDegree',shd,'fracBits',fb,'flags',fl)
    if 'asset' in j: print('  asset',j['asset'])
    print('  top ext', json.dumps(j.get('extensions'))[:300])
