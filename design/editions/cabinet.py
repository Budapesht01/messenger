"""Six additional instruments for the older Mesht editions (render.py loads this file)."""
def dark():
    copper=mat('Armature copper','b97945',.82,.29,.12);ochre=mat('Enamel signal red','b74f2f',.28,.27)
    cube('Walnut straight-key plinth',(0,0,.24),(4.08,1.98,.43),wood,.14)
    cube('Ebony contact strip',(0,.0,.48),(3.86,1.73,.11),graph,.12)
    # Instrument pivots, lever, adjustment screw, button with a palpable concave edge.
    for y in [-.39,.39]:
        cube('Pivot pillar',(-.52,y,.80),(.33,.29,.57),brass,.085)
        rod('Pivot screw',(-.51,y-.16,1.01),(-.51,y+.16,1.01),.123,graph)
    rod('Tapered contact lever',(-1.37,0,.84),(1.54,0,1.22),.106,nickel)
    for x in [-1.22,.72]:
        cyl('Contact stud',x,0,.55,.175,.1,copper);cyl('Adjustment screw',x,0,.64,.072,.28,brass)
    form('Bakelite finger knob',[(0,.15),(.10,.18),(.17,.33),(.21,.42),(.27,.44),(.34,.38),(.37,.23)],graph,1.38,0,1.16)
    ring('Rim of button',1.38,0,1.488,.365,graph,.026)
    for xx in [-1.31,-.80]:
        cyl('Signal terminal',xx,.54,.54,.175,.24,copper);cyl('Insulated nut',xx,.54,.78,.13,.14,ink)
    for i,mm in enumerate([brass,ochre]):
        lines('Cloth wire',[(-1.30-i*.02,.54+i*.08,.64 if j==0 else .30+.28*(1-j/37)**4) if j==0 else (-1.30-(.7-i*.11)*sin(j/37*pi),.54+j/37*.87+i*.09,.24+.35*(1-j/37)**4) for j in range(38)],.032,mm)
    label('SIGNAL  /  04',.16,-.59,.543,.15,brass)
def light():
    blue=mat('International blue ink','264ba0',.2,.37);r=mat('Vermilion postal ink','aa3e37',.15,.42);iv=mat('Porcelain stock','ecf1f0',.01,.55,.13);lt=mat('Pale blue fold','a5bace',.13,.45)
    # Raised paper glider folds follow a true tucked dart cross-section.
    rear=(-1.89,-.62,.45);tip=(1.68,.74,1.06)
    def p(u,v,h):
        return(rear[0]+(tip[0]-rear[0])*u-.38*v,rear[1]+(tip[1]-rear[1])*u+v,rear[2]+(tip[2]-rear[2])*u+h)
    for sign in [-1,1]:
        vs=[p(1,0,0),p(.02,sign*1.22,.45),p(0,sign*.15,.22),p(.02,sign*.04,-.05)]
        o=mesh('Aerogramme folded wing',vs,[(0,1,2),(0,2,3)],[iv,lt][sign==1])
        sol=o.modifiers.new('Sheet edge','SOLIDIFY');sol.thickness=.025
        lines('Printed wing stripe',[p(.10,sign*.95,.414),p(.71,sign*.31,.166)],.029,blue)
        lines('Red overprint',[p(.10,sign*.88,.4),p(.69,sign*.31,.154)],.015,r)
    card(.19,-.66,.08,3.55,1.31,-.16,iv,blue,'AIR MAIL')
    p0=transform(.19,-.66,.108,-.16)
    for a in range(12):
        x=-1.52+a*.27
        lines('Postage border',[p0(x,-.57),p0(x+.16,-.46)],.024,r if a%2 else blue)
    # Small perforated stamp block.
    for xx in [0,1]:
        x=.84+xx*.50;sheet('Perforated postage',x,.13,.14,.56,.67,iv,.08)
        cube('Ink postage',(x,.13,.168),(.43,.50,.006),blue,.005,.08);label('M',x,.14,.173,.25,iv,r=.08)
        for k in range(6):
            sphere('Perforated edge',(x-.24+k*.092,-.198,.14),(.034,.033,.011),iv)
def aurora():
    vio=mat('Anodized violet','504376',.68,.29,.12);ch=mat('Optical teal','65c1c2',.46,.21);pl=mat('Optical lilac','ad9ccc',.52,.23);blue=mat('Iridescent cobalt','555a98',.60,.22)
    cube('Optical bench',(0,0,.24),(4.10,1.93,.36),vio,.11)
    cube('Instrument deck',(0,0,.45),(3.88,1.70,.096),graph,.08)
    for xx in [-1.28,-.48,.65,1.39]:
        cyl('Adjustment wheel',xx,.15,.50,.24,.14,nickel)
        cyl('Optical stem',xx,.15,.64,.076,.52,brass)
    # A sequence of collated spectra: rings and clocked diffraction plates.
    for j,(xx,rad,mm) in enumerate([(-1.28,.44,ch),(-.48,.61,pl),(.65,.61,ch),(1.39,.44,pl)]):
        h=1.28;pts=[(xx,.15+rad*cos(i*C/96),h+rad*sin(i*C/96)) for i in range(96)];lines('Optical brass rim',pts,.066,nickel,True)
        v=[(xx-.01,.15+rad*.89*cos(i*C/48),h+rad*.89*sin(i*C/48)) for i in range(48)];o=mesh('Tinted optical filter',v,[tuple(range(48))],mm)
        for k in range(-2,3):
            yy=.12*k;zz=sqrt((rad*.83)**2-yy**2)
            lines('Spectral graduation',[(xx+.013,.15+yy,h-zz),(xx+.013,.15+yy,h+zz)],.009,blue)
    label('OPTICS  /  06',.12,-.61,.505,.15,pl)
def ember():
    cop=mat('Bell copper','9f5d3e',.78,.23,.06,'d98b59',5);ven=mat('Bordeaux bakelite','492420',.19,.25,.12)
    card(-.72,.23,.07,3.34,1.78,-.19,cream,pale,'CORRESPONDANCE');x,y=.32,.05
    form('Service bell stand',[(0,1.12),(.04,1.19),(.17,1.23),(.22,1.21),(.25,1.13),(.31,1.04),(.35,.99)],ven,x,y,.12)
    form('Copper gong',[(0,.91),(.03,.99),(.10,1.02),(.17,1.00),(.22,.96),(.39,.91),(.58,.79),(.75,.61),(.89,.34),(.91,.18)],cop,x,y,.51)
    for zz,rr in [(.29,1.17),(.61,1.015),(.68,.995)]:ring('Turned flute',x,y,zz,rr,brass,.013)
    cyl('Plunger sleeve',x,y,1.405,.137,.16,brass);cyl('Plunger',x,y,1.54,.064,.13,nickel)
    form('Button',[(0,.12),(.027,.176),(.077,.19),(.105,.157)],ven,x,y,1.66)
    label('M',x,y,1.772,.125,brass)
    # Foreground numbered claim check.
    p=transform(-.73,-1.03,.099,-.22);sheet('Claim ticket',-.73,-1.03,.07,1.7,.67,rag,-.22)
    label('№ 08',*p(0,0),.24,ven,r=-.22)
def forest():
    moss=mat('Bottle green ceramic','2e5144',.16,.22,.07,'476854',5);pist=mat('Mint leaf','859669',.09,.49,.11);f=mat('Linen cover','627568',.04,.60,.21)
    # Closed field notebook and extruded gilded edges.
    for z,d,m,w,h in [(.09,.08,f,3.42,2.14),(.24,.23,rag,3.33,2.06),(.40,.07,f,3.43,2.14)]:cube('Botanist notebook',(-.40,-.12,z),(w,h,d),m,.05,-.12)
    p=transform(-.40,-.12,.443,-.12);outline(p,2.96,1.68,brass,.014)
    label('HERBARIUM',*p(-.36,-.44,.006),.19,cream,r=-.12)
    x,y=.64,.19
    form('Stoneware vessel',[(0,.35),(.06,.43),(.16,.47),(.43,.46),(.58,.38),(.70,.205),(.84,.192),(.88,.22),(.94,.20),(.94,.15),(.87,.147)],moss,x,y,.46)
    for d,ww,mm in [(-.93,.19,pist),(.1,.20,leafM),(.70,.165,pist)]:
        end=(x+d*.94,y+.18+.38*d,2.65+.31*cos(d*3));start=(x,y,1.28)
        bx=lambda t:(start[0]+(end[0]-start[0])*t+.06*sin(pi*t),start[1]+(end[1]-start[1])*t,start[2]+(end[2]-start[2])*t)
        lines('Sage sprig',[bx(i/24) for i in range(25)],.020,leafM)
        for j in range(2,8):
            t=j/9
            for sign in [-1,1]:
                v=bx(t);w=(.60-j*.04)*sign
                leaf_shape('Ovate sage leaf',v,(v[0]+w,v[1]+.17*sign,v[2]+.16),ww*(1-.5*t),mm,.045)
def rose():
    linen=mat('Rose silk','be777c',.19,.45,.16,'e0a19d',8);burg=mat('Madder silk','87434d',.25,.35,.13);warm=mat('Satin pearl','e8c1ad',.27,.38)
    # Concertina fan: alternating mountain and valley folds over carved ribs.
    cx,cy=-.06,-.85;n=24
    def fan(a,rad,h):return(cx+rad*sin(a),cy+rad*cos(a),.22+.13*rad+h)
    for i in range(n):
        a=-1.12+i*2.24/n;b=-1.12+(i+1)*2.24/n
        ha=.04 if i%2 else .21;hb=.04 if (i+1)%2 else .21
        for r0,r1,mm in [(.80,1.83,linen),(1.83,1.89,brass),(1.89,2.23,burg),(2.23,2.27,warm)]:
            v=[fan(a,r0,ha),fan(a,r1,ha),fan(b,r1,hb),fan(b,r0,hb)]
            mesh('Pleated silk and foil',v,[(0,1,2,3)],mm)
        if i%2==0:
            rod('Mother of pearl rib',fan(a,.07,.07),fan(a,1.81,ha+.005),.033,warm)
        if i%2==1:
            for j in range(2):
                k=a+(b-a)*(.35+j*.36);q=fan(k,1.64,.15)
                sphere('Foil dot',q,(.020,.020,.023),brass)
    for a in [-1.12,1.12]:rod('Carved guard stick',fan(a,.02,.1),fan(a,2.29,.17),.064,wood)
    cyl('Rivet',cx,cy,.33,.13,.11,brass);cyl('Rivet heart',cx,cy,.44,.061,.018,burg)
    for j in range(5):lines('Silk cord',[(cx-.16-.66*t,cy-.12-.45*sin(pi*t)+t*.03+j*.018,.245-.077*t) for t in [k/30 for k in range(31)]],.016,burg)
    x,y=cx-.87,cy-.19
    for j in range(15):
        a=j*C/15
        lines('Silk tassel',[(x,y+j*.001,.18),(x-.22,y+.07*sin(a),.14+.025*cos(a)),(x-.52,y+.13*sin(a),.10+.037*cos(a))],.015,linen)
    rod('Tassel cap',(x,y,.18),(x-.13,y,.17),.075,brass)
