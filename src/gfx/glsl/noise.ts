/** Noise for shaders. The `t` versions repeat every `p` cells, for baked textures. */
export const NOISE = /* glsl */ `
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 hash22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec3 hash32(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
vec3 hash33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
float hash13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float vfbm3(vec3 p){ return (vnoise3(p)*.53+vnoise3(p*2.07+7.1)*.27+vnoise3(p*4.3+3.7)*.13+vnoise3(p*8.9)*.07); }
float vfbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s/.9375; }
float tgrad(vec2 i,vec2 f,vec2 p,float s){ float a=6.2831853*hash12(mod(i,p)+s*17.13); return dot(vec2(cos(a),sin(a)),f); }
float tnoise(vec2 x,vec2 p,float s){ vec2 i=floor(x),f=fract(x),u=f*f*f*(f*(f*6.-15.)+10.);
  return 1.5*mix(mix(tgrad(i,f,p,s),tgrad(i+vec2(1,0),f-vec2(1,0),p,s),u.x),
             mix(tgrad(i+vec2(0,1),f-vec2(0,1),p,s),tgrad(i+vec2(1,1),f-vec2(1,1),p,s),u.x),u.y); }
float tnoise(vec2 x,float p,float s){ return tnoise(x,vec2(p),s); }
float tfbm(vec2 x,float p,float s,int o){ float r=0.,a=.5,n=0.; for(int i=0;i<o;i++){ r+=a*tnoise(x,p,s+float(i)); n+=a; x*=2.; p*=2.; a*=.55; } return r/n; }
float tridge(vec2 x,float p,float s,int o){ float r=0.,a=.5,n=0.; for(int i=0;i<o;i++){ float v=1.-abs(tnoise(x,p,s+float(i))); r+=a*v*v; n+=a; x*=2.; p*=2.; a*=.5; } return r/n; }
/* Broken stone: every cell is a flat face, tipped its own way. x: height, y: id. */
vec2 tfacet(vec2 x,vec2 p,float s){ vec2 i=floor(x),f=fract(x); float best=9.; vec2 r=vec2(0.);
  for(int b=-1;b<=1;b++)for(int a=-1;a<=1;a++){ vec2 g=vec2(a,b),c=mod(i+g,p),o=hash22(c+s*7.7); vec2 d=f-g-o; float l=dot(d,d); if(l<best){ best=l; float id=hash12(c+s*3.1+.5); vec2 t=hash22(c+s*1.9+9.)*2.-1.; r=vec2(id*.55+dot(d,t)*.62,id); } } return r; }
/* x: nearest point, y: second nearest, z: id of the nearest */
vec3 tworley(vec2 x,float p,float s){ vec2 i=floor(x),f=fract(x); vec3 r=vec3(9.,9.,0.);
  for(int b=-1;b<=1;b++)for(int a=-1;a<=1;a++){ vec2 g=vec2(a,b); vec2 c=mod(i+g,p); vec2 o=hash22(c+s*7.7); float d=length(g+o-f);
    if(d<r.x){ r.y=r.x; r.x=d; r.z=hash12(c+s*3.1+.5);} else if(d<r.y) r.y=d; } return r; }
`;
