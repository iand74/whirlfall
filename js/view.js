import * as T from '../vendor/three.js';
import { layout, TYPES, PERFECT, OVER } from './sim.js';
const V3 = T.Vector3, C = h => new T.Color(h), lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const SKIES = [
  { top: '#2b1a5e', hor: '#ff9a62', lo: '#3a1c63', hi: '#f0718a', tile: '#3b4fb8', rim: '#8fd8ff', sun: '#ffd9a0' },
  { top: '#06323f', hor: '#d8f59a', lo: '#063a48', hi: '#3cc4a6', tile: '#176b77', rim: '#d6ff8a', sun: '#fff3b8' },
  { top: '#1a0b33', hor: '#ff4f7d', lo: '#2a0d3f', hi: '#b52f86', tile: '#7a2b8c', rim: '#ffb35c', sun: '#ffb09a' },
  { top: '#0a1c4a', hor: '#a9d4ff', lo: '#12306e', hi: '#7fb3f2', tile: '#2f6bb5', rim: '#ffffff', sun: '#ffffff' },
  { top: '#240707', hor: '#ffb52e', lo: '#3b0d12', hi: '#e2542b', tile: '#7d2a2a', rim: '#ffe36b', sun: '#ffdd88' },
];
const NOISE = `
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}`;
const MAXT = 130, NP = 1400, TR = 16;

export class View {
  constructor(canvas) {
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    this.s = new T.Scene(); this.cam = new T.PerspectiveCamera(38, 1, .5, 400);
    this.now = 0; this.shake = 0; this.tops = new Map(); this.orbs = new Map(); this.tiles = []; this.q = 2; this.slow = 0; this.frames = 0;
    this.focus = new V3(); this.dist = 26; this.pitch = .5; this.yaw = 0; this.title = 1;
    this.sun = new T.DirectionalLight('#fff', 2.6); this.sun.position.set(-8, 15, 5); this.sun.castShadow = true;
    const sc = this.sun.shadow; sc.mapSize.set(1024, 1024); Object.assign(sc.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 }); sc.bias = -.002; sc.normalBias = .03;
    this.hemi = new T.HemisphereLight('#fff', '#446', .7); this.s.add(this.sun, this.hemi);
    this.mkSky(); this.mkTiles(); this.mkParts(); this.mkFx(); this.mkShards(); this.resize();
  }
  mkSky() {
    const u = this.su = { t: { value: 0 }, top: { value: C('#000') }, hor: { value: C('#000') }, lo: { value: C('#000') }, hi: { value: C('#000') }, sun: { value: C('#000') }, flash: { value: 0 } };
    this.sky = new T.Mesh(new T.SphereGeometry(180, 32, 20), new T.ShaderMaterial({
      uniforms: u, side: T.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 d;uniform float t,flash;uniform vec3 top,hor,lo,hi,sun;${NOISE}
      void main(){vec3 n=normalize(d);vec3 sd=normalize(vec3(-.45,.16,-1.));vec3 c;
      float s=max(dot(n,sd),0.);
      if(n.y>0.){c=mix(hor,top,pow(clamp(n.y*1.7,0.,1.),.55));float st=step(.9985,h2(floor(n.xz/(n.y+.3)*160.)));c+=st*smoothstep(.25,.7,n.y)*.8;c+=sun*(pow(s,9.)*.35+smoothstep(.9975,.9985,s)*2.);}
      else{vec2 p=n.xz/(-n.y+.045)*1.7;float w=fbm(p*.9+t*.02);float f=fbm(p+w*1.7+vec2(t*.035,t*.012));float g=fbm(p+w*1.7+vec2(t*.035+.12,t*.012+.16));
        c=mix(lo,hi,smoothstep(.25,.78,f));c+=sun*clamp((f-g)*2.2,0.,.5);c=mix(c,hor,exp(n.y*9.)*.85);c+=sun*pow(s,6.)*.25;c*=.82;c+=hi*flash*smoothstep(.4,.8,f);}
      gl_FragColor=vec4(c,1.);}` }));
    this.sky.renderOrder = -10; this.s.add(this.sky);
  }
  setSky(i) {
    const p = this.pal = SKIES[i % SKIES.length]; for (const k of ['top', 'hor', 'lo', 'hi', 'sun']) this.su[k].value.set(p[k]);
    this.sun.color.set(p.sun); this.hemi.color.set(p.hor); this.hemi.groundColor.set(p.hi); this.tu.rim.value.set(p.rim); this.tileMat.color.set(p.tile);
    const es = new T.Scene(), sk = this.sky.clone(); es.add(sk); const g = this.pm || (this.pm = new T.PMREMGenerator(this.r)); const old = this.env; this.env = g.fromScene(es, .02); this.s.environment = this.env.texture; this.s.environmentIntensity = .9; old && old.dispose();
  }
  mkTiles() {
    const g = new T.CylinderGeometry(.965, .7, .6, 6); g.translate(0, -.3, 0);
    this.ti = new T.InstancedBufferAttribute(new Float32Array(MAXT * 4), 4); this.ti.setUsage(T.DynamicDrawUsage); g.setAttribute('aS', this.ti);
    this.tu = { rim: { value: C('#fff') }, tt: { value: 0 } };
    const m = this.tileMat = new T.MeshStandardMaterial({ color: '#46f', roughness: .24, metalness: .25, flatShading: true });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.tu);
      s.vertexShader = 'attribute vec4 aS;varying vec4 vS;varying vec3 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=aS;vP=position;');
      s.fragmentShader = `varying vec4 vS;varying vec3 vP;uniform vec3 rim;uniform float tt;${NOISE}
      vec2 vor(vec2 p){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec2 o=vec2(h2(i+g),h2(i+g+31.7));float d=length(g+o-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return vec2(a,b);}
      ` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float topf=smoothstep(-.02,-.005,vP.y);float hd=max(abs(vP.x),max(abs(vP.x*.5+vP.z*.866),abs(vP.x*.5-vP.z*.866)));
      diffuseColor.rgb*=.75+.5*fract(vS.w*7.13);diffuseColor.rgb=mix(diffuseColor.rgb*.45,diffuseColor.rgb,topf);
      float cr=0.;if(vS.x>.01){vec2 v=vor(vP.xz*2.1+vS.w*17.);cr=smoothstep(.13,.02,v.y-v.x)*topf*smoothstep(1.02-vS.x*1.1,1.12-vS.x*1.1,vn(vP.xz*1.6+vS.w*9.)*.6+.4);}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance+=rim*topf*(smoothstep(.735,.81,hd)*.55+smoothstep(.35,.83,hd)*.05);
      totalEmissiveRadiance+=vec3(1.,.36,.08)*cr*(1.+vS.y*2.5);
      totalEmissiveRadiance+=vec3(1.,.25,.06)*vS.y*(.35+.35*sin(tt*26.+vS.w*6.))*(topf*.7+.3);
      totalEmissiveRadiance+=rim*vS.z*topf*(.25+smoothstep(.3,.83,hd));`);
    };
    this.tm = new T.InstancedMesh(g, m, MAXT); this.tm.instanceMatrix.setUsage(T.DynamicDrawUsage); this.tm.frustumCulled = false; this.tm.castShadow = false; this.tm.receiveShadow = true; this.s.add(this.tm);
  }
  arena(shape, R, fresh = true) {
    this.tiles = layout(shape, R).map((k, i) => ({ x: k.x, z: k.z, c: '3', y: fresh ? -14 - k.ring * 3 - Math.random() * 3 : 0, vy: 0, fl: 0, seed: (i * .6180339) % 1, rx: 0, rz: 0, dmg: 0, hot: 0, up: fresh, dl: k.ring * .05 + Math.random() * .12 }));
    this.tm.count = this.tiles.length; this.R = R; this.rw = R * 1.6 + .9;
    for (const [, o] of this.orbs) this.s.remove(o); this.orbs.clear(); for (const [, t] of this.tops) this.drop(t); this.tops.clear();
  }
  mkParts() {
    const g = new T.BufferGeometry(); this.pp = new Float32Array(NP * 3); this.pc = new Float32Array(NP * 4); this.pv = new Float32Array(NP * 3); this.pl = new Float32Array(NP * 3); this.pi = 0;
    g.setAttribute('position', new T.BufferAttribute(this.pp, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('aC', new T.BufferAttribute(this.pc, 4).setUsage(T.DynamicDrawUsage));
    this.pu = { px: { value: 1 } };
    this.pts = new T.Points(g, new T.ShaderMaterial({ uniforms: this.pu, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: 'attribute vec4 aC;varying vec3 c;uniform float px;void main(){c=aC.rgb;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=aC.a*px/-m.z;}',
      fragmentShader: 'varying vec3 c;void main(){float d=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-d),1.6);gl_FragColor=vec4(c*a*1.8,1.);}' }));
    this.pts.frustumCulled = false; this.s.add(this.pts); this.tmpc = C('#fff');
  }
  part(x, y, z, vx, vy, vz, life, size, col, grav = 14) {
    const i = this.pi = (this.pi + 1) % NP; this.pp.set([x, y, z], i * 3); this.pv.set([vx, vy, vz], i * 3); this.pl.set([life, life, grav], i * 3); this.tmpc.set(col); this.pc.set([this.tmpc.r, this.tmpc.g, this.tmpc.b, size], i * 4); (this.ps || (this.ps = new Float32Array(NP)))[i] = size;
  }
  burst(x, y, z, n, sp, col, o = {}) { if (this.q === 0) n = n / 2 | 0; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = sp * (.3 + Math.random() * .9), u = Math.random(); this.part(x, y, z, Math.cos(a) * s + (o.vx || 0), u * sp * (o.up ?? .7), Math.sin(a) * s + (o.vz || 0), (o.life || .55) * (.6 + Math.random() * .8), (o.size || .32) * (.5 + Math.random()), Math.random() < .3 ? '#ffffff' : col, o.g ?? 14); } }
  mkFx() {
    this.rings = Array.from({ length: 14 }, () => { const m = new T.Mesh(this.rg || (this.rg = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), new T.ShaderMaterial({ uniforms: { c: { value: C('#fff') }, a: { value: 0 }, w: { value: .1 } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: 'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;uniform vec3 c;uniform float a,w;void main(){float d=length(v);float r=smoothstep(1.-w*2.5,1.-w,d)*smoothstep(1.,1.-w,d);gl_FragColor=vec4(c*r*a*2.,1.);}' })); m.visible = false; this.s.add(m); return m; }); this.ri = 0;
  }
  ring(x, y, z, r, life, col, w = .12) { const m = this.rings[this.ri = (this.ri + 1) % 14]; m.visible = true; m.position.set(x, y, z); m.material.uniforms.c.value.set(col); m.material.uniforms.w.value = w; m.u = { r, life, t: 0 }; }
  mkShards() {
    const g = new T.OctahedronGeometry(1), m = new T.MeshStandardMaterial({ color: '#a99be6', roughness: .5, metalness: .3, flatShading: true }); this.shm = m;
    this.sh = new T.InstancedMesh(g, m, 26); this.shd = Array.from({ length: 26 }, (_, i) => { const a = i / 26 * 6.283 + Math.random() * .3, r = 13 + Math.random() * 17; return { x: Math.cos(a) * r, z: Math.sin(a) * r - 4, y: -7 - Math.random() * 14, s: .6 + Math.random() * 2.2, p: Math.random() * 6 }; }); this.sh.frustumCulled = false; this.s.add(this.sh);
  }
  mkTop(p) {
    const ty = TYPES[p.type] || TYPES.ace, g = new T.Group(), spin = new T.Group(), body = new T.Group(), col = C(p.color); g.add(body); body.add(spin);
    const V = (x, y) => new T.Vector2(x, y);
    const metal = new T.MeshStandardMaterial({ color: '#dfe3ee', metalness: .95, roughness: .22 }), paint = new T.MeshStandardMaterial({ color: col, metalness: .45, roughness: .28 }), glow = new T.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.5, roughness: .3 });
    const add = (geo, mat, y = 0) => { const m = new T.Mesh(geo, mat); m.position.y = y; m.castShadow = true; spin.add(m); return m; };
    add(new T.LatheGeometry([V(0, 0), V(.07, .04), V(.13, .2), V(.5, .42), V(.72, .52)], 24), metal);
    add(new T.LatheGeometry([V(.72, .5), V(.94, .56), V(.98, .64), V(.92, .73), V(.62, .8), V(.42, .86)], 28), paint);
    add(new T.LatheGeometry([V(.42, .85), V(.3, .95), V(.13, 1.02), V(.1, 1.22), V(.14, 1.3), V(0, 1.36)], 20), metal);
    const gl = add(new T.TorusGeometry(.6, .055, 8, 30), glow, .82); gl.rotation.x = Math.PI / 2;
    const n = { ace: 3, drifter: 2, dart: 4, bruiser: 6, bomber: 5, colossus: 8 }[p.type || 'ace'];
    for (let i = 0; i < n; i++) { // blades make the spin visible
      const b = add(new T.BoxGeometry(p.type === 'dart' ? .34 : .26, .13, p.type === 'bruiser' || p.type === 'colossus' ? .34 : .2), i % 2 && n > 3 ? metal : paint, .63), a = i / n * 6.283; b.position.x = Math.cos(a) * .95; b.position.z = Math.sin(a) * .95; b.rotation.y = -a + .35;
      const f = add(new T.BoxGeometry(.3, .05, .1), glow, .82); f.position.x = Math.cos(a) * .77; f.position.z = Math.sin(a) * .77; f.rotation.y = -a; f.rotation.z = -.2;
    }
    if (p.type === 'bomber') { const b = add(new T.SphereGeometry(.42, 16, 12), new T.MeshStandardMaterial({ color: '#200', emissive: '#ff4a10', emissiveIntensity: 2 }), 1.0); this.bom = b; }
    // floor marker: owner ring, charge dial, aim arrow, brace shield
    const mu = { c: { value: col }, ch: { value: 0 }, pf: { value: 0 }, me: { value: p.me ? 1 : 0 }, br: { value: 0 }, t: { value: 0 }, ov: { value: 0 } };
    const mk = new T.Mesh(this.rg, new T.ShaderMaterial({ uniforms: mu, transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: 'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;uniform vec3 c;uniform float ch,pf,me,br,t,ov;void main(){float d=length(v);float an=atan(v.x,v.y)/6.2832+.5;vec3 o=vec3(0.);
      float r1=smoothstep(.03,.0,abs(d-.6));o+=c*r1*(.35+me*.9);o+=c*smoothstep(.62,.0,d)*(.12+.16*me);
      float dial=smoothstep(.055,.03,abs(d-.76));o+=(mix(c,vec3(1.),.25))*dial*step(an,ch)*step(.001,ch)*1.2;o+=vec3(1.,.82,.25)*pf*(dial*3.+smoothstep(.3,0.,abs(d-.76))*.7);o+=vec3(1.,.2,.1)*ov*dial*(1.+sin(t*40.));
      o+=vec3(.75,.95,1.)*br*(smoothstep(.12,0.,abs(d-.7))*2.2+smoothstep(.9,.4,d)*.35);gl_FragColor=vec4(o,1.);}` })); mk.position.y = .04; mk.renderOrder = 3;
    const au = { c: { value: col }, l: { value: 1 }, a: { value: 0 }, t: { value: 0 }, pf: { value: 0 } }, ag = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -.5);
    const ar = new T.Mesh(ag, new T.ShaderMaterial({ uniforms: au, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;uniform vec3 c;uniform float l,a,t,pf;void main(){float y=v.y*l;float x=abs(v.x-.5)*2.;float ch=fract(y*1.1+x*.45-t*2.6);float m=smoothstep(.0,.15,ch)*smoothstep(.62,.45,ch)*smoothstep(.62,.5,x);float f=smoothstep(0.,.1,v.y)*smoothstep(1.,.8,v.y);gl_FragColor=vec4(mix(c,vec3(1.,.85,.3),pf)*m*f*a*1.5,1.);}` })); ar.position.y = .05; ar.renderOrder = 3; ar.visible = false;
    // ribbon trail
    const tg = new T.BufferGeometry(), tp = new Float32Array(TR * 6), ta = new Float32Array(TR * 2), ix = []; for (let i = 0; i < TR; i++) { ta[i * 2] = ta[i * 2 + 1] = 1 - i / (TR - 1); if (i < TR - 1) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    tg.setAttribute('position', new T.BufferAttribute(tp, 3).setUsage(T.DynamicDrawUsage)); tg.setAttribute('k', new T.BufferAttribute(ta, 1)); tg.setIndex(ix);
    const tu = { c: { value: col.clone() }, a: { value: 0 } }, tr = new T.Mesh(tg, new T.ShaderMaterial({ uniforms: tu, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, vertexShader: 'attribute float k;varying float q;void main(){q=k;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float q;uniform vec3 c;uniform float a;void main(){gl_FragColor=vec4(c*q*q*a,1.);}' })); tr.frustumCulled = false;
    let tag = null; if (p.name) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.font = '700 34px Unbounded, sans-serif'; x.textAlign = 'center'; x.fillStyle = '#fff'; x.shadowColor = '#000'; x.shadowBlur = 8; x.fillText(p.name, 128, 44, 240); tag = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), transparent: true, depthTest: false })); tag.scale.set(3, .75, 1); tag.renderOrder = 9; this.s.add(tag); }
    this.s.add(g, mk, ar, tr);
    return { g, spin, body, mk, mu, ar, au, tr, tu, tp, tag, hist: [], r: ty.r, R: ty.r, col: p.color, a: Math.random() * 6, w: 22, tx: 0, tz: 0, lx: 0, lz: 0, wob: 0, chT: .7 * ty.ch, type: p.type };
  }
  drop(o) { for (const m of [o.g, o.mk, o.ar, o.tr, o.tag]) if (m) { this.s.remove(m); m.traverse(k => { if (k.geometry && k.geometry !== this.rg) k.geometry.dispose(); if (k.material) { k.material.map && k.material.map.dispose(); k.material.dispose(); } }); } }
  setTops(list) { for (const [id, o] of this.tops) if (!list.some(p => p.id === id)) { this.drop(o); this.tops.delete(id); } for (const p of list) if (!this.tops.has(p.id)) this.tops.set(p.id, this.mkTop(p)); }
  orbMesh(k) {
    const c = { titan: '#ffc23d', nova: '#ff5fd0', mend: '#6dffb0' }[k], g = new T.Group(), m = new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.1, roughness: .2, flatShading: true });
    g.add(new T.Mesh({ titan: () => new T.BoxGeometry(.6, .6, .6), nova: () => new T.OctahedronGeometry(.48), mend: () => new T.CylinderGeometry(.46, .46, .26, 6) }[k](), m)); const r = new T.Mesh(new T.TorusGeometry(.62, .03, 6, 32), m); g.add(r); g.c = c; return g;
  }
  event(e) {
    const col = id => (this.tops.get(id) || {}).col || '#fff', y = .5;
    if (e.e === 'hit') { const f = Math.min(1.6, e.f / 14); this.burst(e.x, y, e.z, 8 + f * 34 | 0, 4 + f * 9, e.p ? '#ffd24a' : '#ffb870', { size: .22 + f * .18, up: .8 }); this.ring(e.x, .3, e.z, 1 + f * 2.6, .28, e.p ? '#ffd24a' : col(e.a), .1); this.shake = Math.max(this.shake, f * .5); for (const id of [e.a, e.b]) { const t = this.tops.get(id); if (t) t.wob = Math.max(t.wob, f); } }
    else if (e.e === 'pa') { this.burst(e.x, y, e.z, 46, 12, '#bff0ff', { size: .36 }); this.ring(e.x, .3, e.z, 4.5, .45, '#bff0ff', .08); this.shake = Math.max(this.shake, .6); const t = this.tops.get(e.on); if (t) t.wob = 1.8; }
    else if (e.e === 'go') { this.ring(e.x, .06, e.z, .9 + e.c * 1.4, .3, e.p ? '#ffd24a' : col(e.id), .16); if (e.p) this.burst(e.x, .4, e.z, 22, 5, '#ffd24a', { size: .3 }); const t = this.tops.get(e.id); if (t) t.blz = e.p ? .9 : 0; }
    else if (e.e === 'br') this.ring(e.x, .08, e.z, 1.7, .25, '#bff0ff', .2);
    else if (e.e === 'nv') { this.ring(e.x, .15, e.z, 6.5, .5, '#ff5fd0', .07); this.ring(e.x, .3, e.z, 4.5, .4, '#ffffff', .05); this.burst(e.x, .5, e.z, 50, 13, '#ff5fd0'); this.shake = Math.max(this.shake, .5); }
    else if (e.e === 'bm') { this.burst(e.x, .6, e.z, 80, 13, '#ff6a1a', { size: .6, life: .8, up: 1.1 }); this.ring(e.x, .3, e.z, 5, .5, '#ff6a1a', .16); this.shake = 1; this.flash = .8; }
    else if (e.e === 'ck') this.burst(e.x, .1, e.z, 10, 3, '#ff7a2a', { size: .24, up: 1.2 });
    else if (e.e === 'tg') this.burst(e.x, -.2, e.z, 8, 2.5, this.pal.rim, { size: .26, up: .3 });
    else if (e.e === 'ko') { this.shake = Math.max(this.shake, .35); }
    else if (e.e === 'sp') { this.burst(e.x, -13, e.z, 50, 8, '#fff', { size: 1.1, life: 1.1, up: 2.4, g: 9 }); this.ring(e.x, -13, e.z, 9, .9, this.pal.hor, .1); this.flash = 1; }
    else if (e.e === 'ld') { this.ring(e.x, .08, e.z, 2.6, .35, '#fff', .14); this.burst(e.x, .1, e.z, 16, 5, this.pal.rim, { up: .3 }); }
    else if (e.e === 'og') { const c = { titan: '#ffc23d', nova: '#ff5fd0', mend: '#6dffb0' }[e.k]; this.burst(e.x, .5, e.z, 30, 6, c, { up: 1.4 }); this.ring(e.x, .1, e.z, 3, .4, c); }
    else if (e.e === 'os') this.ring(e.x, .1, e.z, 1.8, .5, '#fff', .2);
  }
  resize() {
    const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, [1, 1.5, 2][this.q]); this.r.setPixelRatio(pr); this.r.setSize(w, h, false); this.cam.aspect = w / h;
    this.pu.px.value = h * pr / (2 * Math.tan(this.cam.fov * Math.PI / 360)) * 1.4; this.cam.updateProjectionMatrix(); this.comp && this.comp.dispose(); this.bloom && this.bloom.dispose();
    const rt = new T.WebGLRenderTarget(w * pr, h * pr, { type: T.HalfFloatType, samples: this.q ? 4 : 0 }); this.comp = new T.EffectComposer(this.r, rt); this.comp.setPixelRatio(1); this.comp.setSize(w * pr | 0, h * pr | 0);
    this.comp.addPass(new T.RenderPass(this.s, this.cam)); this.bloom = new T.UnrealBloomPass(new T.Vector2(w / 2, h / 2), .5, .55, .82); if (this.q) this.comp.addPass(this.bloom); this.comp.addPass(new T.OutputPass());
    this.sun.castShadow = this.q > 0;
  }
  // st: {tops:[{id,x,y,z,vx,vz,held,hold,ax,az,brace,titan,fall,out,ghost,stun,blaze}], tiles:'333x..', orbs, me:[ids]}
  draw(st, dt, rdt = dt) {
    this.now += dt; const now = this.now, D = this.dm || (this.dm = { m: new T.Matrix4(), q: new T.Quaternion(), e: new T.Euler(), p: new V3(), s: new V3() });
    this.tu.tt.value = now; this.su.t.value = now; this.flash = (this.flash || 0) * Math.exp(-dt * 4); this.su.flash.value = this.flash;
    // tiles
    const ar = this.ti.array; this.tiles.forEach((k, i) => {
      const c = st.tiles ? st.tiles[i] : '3';
      if (c === 'x') { if (k.c !== 'x') { k.vy = -1; k.wx = Math.random() * 4 - 2; k.wz = Math.random() * 4 - 2; k.up = false; } k.vy -= 16 * dt; k.y += k.vy * dt; k.rx += k.wx * dt; k.rz += k.wz * dt; }
      else if (k.c === 'x') { k.up = true; k.dl = 0; k.y = -5; k.hot = 1; k.rx = k.rz = 0; }
      if (c !== k.c && c !== 'x' && +c === 3) k.gl = 1; k.c = c;
      if (k.up) { if ((k.dl -= dt) <= 0) { k.y += (0 - k.y) * (1 - Math.exp(-dt * 7)); if (k.y > -.02) { k.y = 0; k.up = false; k.gl = 1; } } }
      else if (c !== 'x') { let dip = 0; for (const t of st.tops) if (!t.fall && !t.out && t.y < .2) { const d = Math.hypot(t.x - k.x, t.z - k.z); if (d < 1.5) dip = Math.max(dip, .12 * (1 - d / 1.5)); } k.y += (-dip - k.y) * Math.min(1, dt * 14); }
      const sh = c === 's' ? .05 : 0, dm = c === 's' ? 1 : c === 'x' ? 1 : (3 - +c) / 3 * .9; k.dmg += (dm - k.dmg) * Math.min(1, dt * 10); k.hot += ((c === 's' ? 1 : 0) - k.hot) * Math.min(1, dt * 8); k.gl = (k.gl || 0) * Math.exp(-dt * 4);
      D.p.set(k.x + (Math.random() - .5) * sh, k.y + (Math.random() - .5) * sh, k.z + (Math.random() - .5) * sh); D.q.setFromEuler(D.e.set(k.rx, 0, k.rz)); const s = k.y < -20 && c === 'x' ? 0 : 1; D.m.compose(D.p, D.q, D.s.set(s, s, s)); this.tm.setMatrixAt(i, D.m);
      ar[i * 4] = k.dmg; ar[i * 4 + 1] = k.hot; ar[i * 4 + 2] = k.gl; ar[i * 4 + 3] = k.seed;
    }); this.tm.instanceMatrix.needsUpdate = true; this.ti.needsUpdate = true;
    // tops
    let n = 0, mx = 0, mz = 0; const seen = [];
    for (const t of st.tops) {
      const o = this.tops.get(t.id); if (!o) continue; const vis = !t.out && !(t.ghost && Math.floor(now * 12) % 2); o.g.visible = vis;
      if (t.out) { o.mk.visible = o.ar.visible = o.tr.visible = false; o.hist.length = 0; if (o.tag) o.tag.visible = false; continue; }
      o.R += (o.r * (t.titan ? 1.35 : 1) - o.R) * Math.min(1, dt * 10); const C = t.chT || o.chT, ch = t.held ? Math.min(1, t.hold / C) : 0;
      o.w += ((t.fall ? 8 : 20 + ch * 30) - o.w) * Math.min(1, dt * 6); o.a += o.w * dt; o.wob *= Math.exp(-dt * 2.6); if (t.stun) o.wob = Math.max(o.wob, .9);
      const tl = .035, wa = now * 13 + o.a * .05, wb = .05 + o.wob * .3; o.tx = lerp(o.tx, t.vz * tl, Math.min(1, dt * 9)); o.tz = lerp(o.tz, -t.vx * tl, Math.min(1, dt * 9));
      const jit = ch >= 1 ? .03 : 0; o.g.position.set(t.x + (Math.random() - .5) * jit, t.y - (t.fall ? 0 : .02), t.z + (Math.random() - .5) * jit); o.g.scale.setScalar(o.R);
      if (t.fall) { o.body.rotation.x += dt * 5; o.body.rotation.z += dt * 3; } else o.body.rotation.set(clamp(o.tx, -.6, .6) + Math.cos(wa) * wb, 0, clamp(o.tz, -.6, .6) + Math.sin(wa) * wb);
      o.spin.rotation.y = -o.a;
      const on = !t.fall && t.y < 1.5; o.mk.visible = on && vis; o.mk.position.set(t.x, .04, t.z); o.mk.scale.setScalar(o.R * 1.75); o.blz = t.blaze ? .3 : Math.max(0, (o.blz || 0) - dt);
      const pf = t.held && t.hold >= C && t.hold <= C + PERFECT ? 1 : 0; o.mu.ch.value = ch; o.mu.pf.value = pf; o.mu.br.value = lerp(o.mu.br.value, t.brace ? 1 : 0, Math.min(1, dt * 20)); o.mu.t.value = now; o.mu.ov.value = t.held && t.hold > OVER - .7 ? 1 : 0;
      o.ar.visible = on && t.held && vis; if (o.ar.visible) { const me = st.me && st.me.includes(t.id), l = o.R + (me ? 1.4 + ch * 6.4 : .8 + ch * 1.8); o.ar.position.set(t.x, .05, t.z); o.ar.rotation.y = Math.atan2(-t.ax, -t.az); o.ar.scale.set(o.R * 1.7, 1, l); o.au.l.value = l; o.au.t.value = now; o.au.a.value = me ? 1 : .55; o.au.pf.value = pf; }
      // trail
      const sp = Math.hypot(t.vx, t.vz); o.hist.unshift([t.x, t.y + .42 * o.R, t.z]); if (o.hist.length > TR) o.hist.pop(); o.tr.visible = o.hist.length > 2 && vis; o.tu.a.value = clamp((sp - 3) / 9, 0, 1) * (o.blz > 0 ? 1.5 : .75); o.tu.c.value.set(o.blz > 0 ? '#ffc93d' : o.col);
      const L = 1 / (sp || 1), px = -t.vz * L * o.R * .8, pz = t.vx * L * o.R * .8; for (let i = 0; i < TR; i++) { const h = o.hist[Math.min(i, o.hist.length - 1)], w = 1 - i / TR; o.tp.set([h[0] + px * w, h[1], h[2] + pz * w, h[0] - px * w, h[1], h[2] - pz * w], i * 6); } o.tr.geometry.attributes.position.needsUpdate = true;
      if (o.tag) { o.tag.visible = !t.fall; o.tag.position.set(t.x, t.y + o.R * 1.6 + .7, t.z); }
      if (t.fall && Math.random() < dt * 50) this.part(t.x, t.y, t.z, 0, 1, 0, .6, .5, o.col, 0);
      if (o.blz > 0 && Math.random() < dt * 60) this.part(t.x, .4, t.z, 0, 1.5, 0, .4, .4, '#ffc93d', 0);
      if (!t.fall) { seen.push(t); n++; mx += t.x; mz += t.z; }
    }
    // orbs
    const ids = new Set(st.orbs.map(o => o.id)); for (const [id, m] of this.orbs) if (!ids.has(id)) { this.s.remove(m); this.orbs.delete(id); }
    for (const o of st.orbs) { let m = this.orbs.get(o.id); if (!m) { m = this.orbMesh(o.k); m.position.set(o.x, .8, o.z); this.orbs.set(o.id, m); this.s.add(m); } m.position.y = .85 + Math.sin(now * 3) * .12; m.children[0].rotation.set(now * 1.3, now * 1.7, 0); m.children[1].rotation.set(now * 2, now, 0); }
    // particles
    for (let i = 0; i < NP; i++) { if (this.pl[i * 3] <= 0) { this.pc[i * 4 + 3] = 0; continue; } const l = this.pl[i * 3] -= dt; this.pv[i * 3 + 1] -= this.pl[i * 3 + 2] * dt; for (let k = 0; k < 3; k++) this.pp[i * 3 + k] += this.pv[i * 3 + k] * dt; this.pc[i * 4 + 3] = this.ps[i] * Math.max(0, l / this.pl[i * 3 + 1]); }
    this.pts.geometry.attributes.position.needsUpdate = this.pts.geometry.attributes.aC.needsUpdate = true;
    for (const m of this.rings) if (m.visible) { const u = m.u; u.t += dt; const k = u.t / u.life; if (k >= 1) m.visible = false; else { m.scale.setScalar(.2 + u.r * (1 - (1 - k) ** 3)); m.material.uniforms.a.value = (1 - k) ** 1.5; } }
    this.shd.forEach((s, i) => { D.p.set(s.x, s.y + Math.sin(now * .4 + s.p) * .6, s.z); D.q.setFromEuler(D.e.set(.2 * Math.sin(now * .2 + s.p), now * .1 + s.p, .3)); D.m.compose(D.p, D.q, D.s.set(s.s, s.s * 2.1, s.s)); this.sh.setMatrixAt(i, D.m); }); this.sh.instanceMatrix.needsUpdate = true;
    this.camera(st, seen, rdt); this.comp.render(rdt); this.tune(rdt);
  }
  camera(st, seen, dt) {
    const asp = this.cam.aspect, k = 1 - Math.exp(-dt * 2.6), port = asp < .8;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const t of seen) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); z0 = Math.min(z0, t.z); z1 = Math.max(z1, t.z); }
    const rw = this.rw || 8; let hx = rw, hz = rw, cx = 0, cz = 0;
    if (seen.length && !this.title && !this.wide) { cx = (x0 + x1) / 2; cz = (z0 + z1) / 2; const m = 2.7; hx = clamp((x1 - x0) / 2 + m, 4.6, rw + .8); hz = clamp((z1 - z0) / 2 + m, 4.6, rw + .8); }
    const pit = this.title ? .42 : port ? 1.1 : .98, tv = Math.tan(this.cam.fov * Math.PI / 360), hd = this.hud || 0, need = Math.max(hx / (tv * asp), hz * Math.sin(pit) / (tv * (.92 - hd)) + hz * Math.cos(pit)) + (port ? 0 : .5);
    const want = this.title ? Math.max(19, 11 / asp) : need;
    this.dist += (want - this.dist) * k; this.pitch += (pit - this.pitch) * k; this.focus.x += (cx - this.focus.x) * k; this.focus.z += (cz - this.focus.z) * k; const ty = this.title ? (port ? 3.2 : 0) : 0, tx = this.title && !port ? -6.5 : 0; this.focus.y += (ty * -1 - this.focus.y) * k; this.ox = (this.ox || 0) + (tx - (this.ox || 0)) * k;
    this.shake *= Math.exp(-dt * 6); const j = this.shake * .55, yaw = this.title ? Math.sin(this.now * .12) * .3 : 0; this.yaw += (yaw - this.yaw) * k;
    const c = Math.cos(this.pitch), s = Math.sin(this.pitch), f = this.focus; this.cam.position.set(f.x + this.ox + Math.sin(this.yaw) * c * this.dist + (Math.random() - .5) * j, f.y + s * this.dist + (Math.random() - .5) * j, f.z + Math.cos(this.yaw) * c * this.dist); this.cam.lookAt(f.x + this.ox + (Math.random() - .5) * j * .4, f.y, f.z); this.sky.position.copy(this.cam.position);
  }
  tune(dt) { // drop detail by itself on slow phones
    if (this.lock || dt > .25) return; this.frames++; this.slow = this.slow * .97 + dt * .03; if (this.frames > 90 && this.slow > 1 / 42 && this.q > 0) { this.q--; this.frames = 0; this.slow = 0; this.resize(); }
  }
  screen(x, y, z) { const v = new V3(x, y, z).project(this.cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }
}
