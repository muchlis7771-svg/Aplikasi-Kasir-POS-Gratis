# Ubah blok @media(min-width:N)/(max-width:N) supaya juga bekerja saat halaman di-"zoom" oleh device.js
# (HP/tablet yang membuka "situs desktop"): aturan asli hanya berlaku bila html bukan .zm, salinannya
# berlaku bila html.zm dan lebar efektif cocok (kelas ge-N / le-N dipasang device.js).
import re,sys
def find_blocks(css):
    i=0; out=[]
    while True:
        m=re.compile(r'@media\s*\(\s*(min|max)-width\s*:\s*(\d+)px\s*\)\s*\{').search(css,i)
        if not m: break
        depth=1; j=m.end()
        while depth and j<len(css):
            c=css[j]
            if c=='{': depth+=1
            elif c=='}': depth-=1
            j+=1
        out.append((m.start(),m.end(),j,m.group(1),int(m.group(2)))); i=j
    return out
def split_rules(body):
    rules=[]; i=0; depth=0; start=0
    while i<len(body):
        c=body[i]
        if c=='{': depth+=1
        elif c=='}':
            depth-=1
            if depth==0: rules.append(body[start:i+1].strip()); start=i+1
        i+=1
    tail=body[start:].strip()
    return rules,tail
def pre(sel,cond):
    sel=sel.strip()
    if sel.startswith('html'):
        m=re.match(r'html((?:\[[^\]]*\]|:not\([^)]*\)|\.[\w-]+)*)',sel); return 'html'+m.group(1)+':where('+cond+')'+sel[m.end():]
    if sel.startswith(':root'):
        m=re.match(r':root((?:\[[^\]]*\]|:not\((?:[^()]|\([^)]*\))*\))*)',sel); return ':root'+m.group(1)+':where('+cond+')'+sel[m.end():]
    return ':where(html'+cond+') '+sel
def split_sel(s):
    parts=[]; d=0; cur=''
    for ch in s:
        if ch in '([': d+=1
        if ch in ')]': d-=1
        if ch==',' and d==0: parts.append(cur); cur=''
        else: cur+=ch
    parts.append(cur); return parts
def tx_rule(r,cond):
    if r.startswith('@') or '{' not in r: return None
    sel,body=r.split('{',1)
    if sel.strip().startswith(('from','to')) or re.match(r'^\s*\d+%',sel): return None
    return ','.join(pre(x,cond) for x in split_sel(sel))+'{'+body
def transform(css):
    if '/*zm-done*/' in css: return css,set()
    bps=set(); res=''; last=0
    for (s,b,e,kind,n) in find_blocks(css):
        body=css[b:e-1]; rules,tail=split_rules(body)
        if tail or any(r.startswith('@') for r in rules): res+=css[last:e]; last=e; continue
        bps.add(n)
        orig=[tx_rule(r,':not(.zm)') for r in rules]; cls=('.zm.ge-%d' if kind=='min' else '.zm.le-%d')%n
        dup=[tx_rule(r,cls) for r in rules]
        if None in orig: res+=css[last:e]; last=e; continue
        res+=css[last:s]+css[s:b]+''.join(orig)+'}'+''.join(dup); last=e
    res+=css[last:]
    return '/*zm-done*/'+res,bps
if __name__=='__main__':
    allb=set()
    for f in sys.argv[1:]:
        t=open(f).read()
        if f.endswith('.html'):
            a=t.index('<style>')+7; b=t.index('</style>'); css,bp=transform(t[a:b]); t=t[:a]+css+t[b:]
        else: t,bp=transform(t)
        open(f,'w').write(t); allb|=bp; print(f,sorted(bp))
    print('ALL',sorted(allb))
