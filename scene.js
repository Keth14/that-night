'use strict';
// The place you stand: sky, Milky Way, Moon, stars, mountains, pines and a still lake.
// Directions are horizon coordinates: x north, y west, z up.
const Scene = (() => { try {
  const cv = document.createElement('canvas'); cv.width = 720; cv.height = 1280;
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true });
  if (!gl) return null;

  const LAND = `
    precision highp float;
    float hash(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
    float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);
      return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
    // height of the far shore (mountains, then pines) in radians above the water line
    float ridge(float az){
      vec3 c=vec3(cos(az),sin(az),0.0);
      return 0.012+0.085*pow(noise(c*3.0),2.0)+0.022*noise(c*11.0)+0.006*noise(c*40.0);
    }
    float pines(float az,float alt){
      float x=az/6.2831853*300.0, i=floor(x), hit=0.0;
      for(int k=-1;k<=1;k++){
        float n=mod(i+float(k),300.0), r=hash(vec3(n,3.0,7.0));
        float grove=smoothstep(0.42,0.7,noise(vec3(cos(n*0.02094)*4.0,sin(n*0.02094)*4.0,5.0)));
        float h=grove*(0.03+0.07*r);
        float u=alt/max(h,0.0001);
        float w=(1.0-u)*(0.95+0.45*abs(fract(u*7.0+r)-0.5));
        if(u<1.0 && h>0.004 && abs(x-(i+float(k)+0.5+(r-0.5)*0.5))<w) hit=1.0;
      }
      return hit;
    }`;

  const quadV = 'attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}';
  const quadF = LAND + `
    uniform vec2 res; uniform vec3 fwd,rgt,up,moon,sun; uniform float F,time,dusk; uniform mat3 gal;
    float fbm(vec3 p){float a=0.5,s=0.0;for(int i=0;i<4;i++){s+=a*noise(p);p*=2.03;a*=0.5;}return s;}
    vec3 sky(vec3 d,float detail){
      float h=clamp(d.z,0.0,1.0);
      vec3 col=mix(vec3(0.055,0.105,0.21),vec3(0.006,0.012,0.040),pow(h,0.45));
      col+=vec3(0.10,0.07,0.09)*pow(1.0-h,9.0);
      col=mix(col,mix(vec3(0.45,0.28,0.25),vec3(0.10,0.18,0.38),pow(h,0.4)),dusk);
      vec3 g=gal*d;
      float b=asin(clamp(g.z,-1.0,1.0)), core=pow(max(0.0,g.x*0.5+0.5),3.0);
      float band=exp(-b*b/(0.018+0.045*core));
      if(band>0.01){
        float cloud=fbm(g*7.0), fine=fbm(g*26.0);
        float dust=smoothstep(0.42,0.72,fbm(g*13.0+4.0))*exp(-b*b/0.006);
        float m=band*(0.25+1.5*cloud*cloud)*(0.55+0.9*fine)*(0.55+1.3*core);
        m*=1.0-0.78*dust;
        col+=mix(vec3(0.20,0.25,0.42),vec3(0.46,0.36,0.30),core*core)*m*0.62*(1.0-dusk)*smoothstep(0.0,0.12,d.z);
      }
      // moon: a lit ball, so the phase and tilt come out of the sun's position
      float c=dot(d,moon);
      if(moon.z>-0.01){
        col+=vec3(0.55,0.57,0.68)*(pow(max(c,0.0),900.0)*0.35+pow(max(c,0.0),60.0)*0.07);
        const float R=0.022;
        if(c>cos(R) && detail>0.5){
          vec3 q=(d-moon*c)/sin(R);
          vec3 n=normalize(q-moon*sqrt(max(0.0,1.0-dot(q,q))));
          float lit=smoothstep(-0.05,0.25,dot(n,sun));
          float sea=0.75+0.35*fbm(n*4.0);
          col=mix(col+vec3(0.03,0.035,0.05),vec3(1.0,0.97,0.90)*sea*1.1,lit);
        }
      }
      return col;
    }
    vec3 world(vec3 d,float detail){
      float alt=asin(clamp(d.z,-1.0,1.0)), az=atan(-d.y,d.x);
      vec3 col=sky(d,detail);
      float r=ridge(az);
      if(alt<r) col=mix(vec3(0.014,0.022,0.047),vec3(0.035,0.055,0.11),smoothstep(0.0,r,alt));
      if(pines(az,alt)>0.5) col=vec3(0.004,0.007,0.014);
      return col;
    }
    void main(){
      vec2 p=gl_FragCoord.xy-res*0.5;
      vec3 d=normalize(fwd*F+rgt*p.x+up*p.y);
      vec3 col;
      if(d.z>=0.0) col=world(d,1.0);
      else{
        float depth=-d.z;
        float az=atan(-d.y,d.x), dist=1.0/(depth+0.02);
        vec2 w=vec2(d.x,d.y)*dist;
        float n1=noise(vec3(w*vec2(2.2,2.2),time*0.45)), n2=noise(vec3(w*7.0,time*0.8));
        vec3 m=vec3(d.x,d.y,depth);
        m.z+=((n1-0.5)*0.05+(n2-0.5)*0.018)*smoothstep(0.0,0.12,depth);
        m.x+=(n2-0.5)*0.008; m.z=abs(m.z);
        col=world(normalize(m),0.0)*vec3(0.55,0.66,0.82);
        col+=vec3(0.03,0.05,0.09)*smoothstep(0.62,0.9,n1)*depth;
        if(moon.z>0.0){ // the moon lays a broken path of light across the water
          float da=atan(sin(az-atan(-moon.y,moon.x)),cos(az-atan(-moon.y,moon.x)));
          float dh=asin(clamp(depth,0.0,1.0))-asin(clamp(moon.z,0.0,1.0));
          float ripples=noise(vec3(da*90.0,depth*260.0-time*1.6,time*0.7));
          vec2 e=vec2(da/0.028,dh/0.11);
          col+=vec3(0.95,0.92,0.84)*exp(-dot(e,e))*smoothstep(0.42,0.75,ripples);
        }
        float shore=0.43+0.035*noise(vec3(cos(az)*6.0,sin(az)*6.0,2.0))+0.012*noise(vec3(az*60.0,1.0,1.0));
        float alt=asin(clamp(d.z,-1.0,1.0));
        if(alt<-shore) col=vec3(0.005,0.008,0.016)+vec3(0.012,0.018,0.03)*smoothstep(-shore-0.02,-shore,alt);
      }
      col+=(hash(vec3(gl_FragCoord.xy,1.0))-0.5)/190.0;
      gl_FragColor=vec4(col,1.0);
    }`;

  const starV = LAND + `
    attribute vec3 pos; attribute vec3 tint; attribute float size;
    uniform vec2 res; uniform vec3 fwd,rgt,up; uniform float F,time,mirror,scale,dusk; varying vec4 col;
    void main(){
      vec3 d=pos; float alt=asin(clamp(d.z,-1.0,1.0)), az=atan(-d.y,d.x);
      bool hidden = d.z<0.0 || alt<ridge(az) || pines(az,alt)>0.5;
      if(mirror>0.5) d.z=-d.z;
      float z=dot(d,fwd);
      vec2 s=vec2(dot(d,rgt),dot(d,up))/z*F/(res*0.5);
      float a=1.0-dusk*0.85;
      if(mirror>0.5){
        s.x+=sin(time*2.0+s.y*90.0+pos.x*40.0)*0.006;
        a*=0.42*step(-d.z,0.43)*smoothstep(0.0,0.05,-d.z);
        a*=step(asin(clamp(-d.z,-1.0,1.0)),0.42);
      }
      a*=0.86+0.14*sin(time*3.0+pos.x*311.0+pos.y*173.0);
      a*=smoothstep(0.0,0.09,pos.z);
      gl_Position = (z<0.15||hidden) ? vec4(2.0,2.0,0.0,1.0) : vec4(s,0.0,1.0);
      gl_PointSize=size*scale*(mirror>0.5?1.25:1.0);
      col=vec4(tint,a);
    }`;
  const starF = `precision mediump float; varying vec4 col;
    void main(){ vec2 q=gl_PointCoord*2.0-1.0; float r=dot(q,q); if(r>1.0) discard;
      float core=exp(-r*16.0), halo=exp(-r*4.0)*0.32;
      gl_FragColor=vec4((col.rgb*(core+halo)+vec3(core*0.55))*col.a,1.0); }`;

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const loc = {}; const at = n => n in loc ? loc[n] : (loc[n] = gl.getUniformLocation(p, n));
    return { p, at };
  }
  let quad, stars, quadBuf, starBuf, count = 0, world = null;
  function build() {
    quad = program(quadV, quadF); stars = program(starV, starF);
    quadBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    starBuf = gl.createBuffer();
    if (world) load(world);
  }
  // w = { points: Float32Array [x,y,z, r,g,b, size], moon, sun, gal, dusk }
  function load(w) {
    world = w; count = w.points.length / 7;
    gl.bindBuffer(gl.ARRAY_BUFFER, starBuf); gl.bufferData(gl.ARRAY_BUFFER, w.points, gl.STATIC_DRAW);
  }
  cv.addEventListener('webglcontextlost', e => e.preventDefault());
  cv.addEventListener('webglcontextrestored', build);
  build();

  function draw(cam, time) {
    if (!world) return;
    const F = cv.height / 2 / Math.tan(cam.fov / 2);
    const common = u => {
      gl.uniform2f(u.at('res'), cv.width, cv.height); gl.uniform3fv(u.at('fwd'), cam.fwd); gl.uniform3fv(u.at('rgt'), cam.rgt); gl.uniform3fv(u.at('up'), cam.up);
      gl.uniform1f(u.at('F'), F); gl.uniform1f(u.at('time'), time % 600); gl.uniform1f(u.at('dusk'), world.dusk);
    };
    gl.viewport(0, 0, cv.width, cv.height); gl.disable(gl.BLEND);
    gl.useProgram(quad.p); common(quad);
    gl.uniform3fv(quad.at('moon'), world.moon); gl.uniform3fv(quad.at('sun'), world.sun); gl.uniformMatrix3fv(quad.at('gal'), false, world.gal);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    const p = gl.getAttribLocation(quad.p, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(p);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(stars.p); common(stars); gl.uniform1f(stars.at('scale'), cv.height / 1280);
    gl.bindBuffer(gl.ARRAY_BUFFER, starBuf);
    const attrs = [['pos', 3, 0], ['tint', 3, 12], ['size', 1, 24]].map(([n, k, off]) => { const a = gl.getAttribLocation(stars.p, n); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, k, gl.FLOAT, false, 28, off); return a; });
    for (const mirror of [0, 1]) { gl.uniform1f(stars.at('mirror'), mirror); gl.drawArrays(gl.POINTS, 0, count); }
    attrs.forEach(a => gl.disableVertexAttribArray(a));
  }
  return { canvas: cv, load, draw };
} catch (err) { console.error(err); window.sceneError = String(err.message || err).slice(0, 160); return null; } })();
