import * as THREE from 'three';
import { CLOUD_LAYER, cloudUniforms } from './clouds.ts';
import { makeMaterial } from './globals.ts';

/** Draws the sky itself behind everything: air, sun, moon and stars. */
export function makeSkyDome(): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const material = makeMaterial({
    name: 'sky',
    uniforms: { ...cloudUniforms, uInvView: { value: new THREE.Matrix4() } },
    vertex: /* glsl */ `uniform mat4 uInvView; out vec3 vDir;
      void main(){ gl_Position=vec4(position.xy,1.,1.); vec4 q=uInvView*vec4(position.xy,1.,1.); vDir=q.xyz/q.w-uCamPos; }`,
    fragment: /* glsl */ `in vec3 vDir; layout(location=0) out vec4 o; ${CLOUD_LAYER}
      vec3 stars(vec3 d){
        /* The sky turns once a day about a pole in the north. */
        vec3 pole=normalize(vec3(0.,.829,-.559)); float a=atan(uSunDir.x,-uSunDir.y);
        d=d*cos(a)+cross(pole,d)*sin(a)+pole*dot(pole,d)*(1.-cos(a));
        vec3 c=vec3(0.);
        for(int k=0;k<2;k++){ float s=k==0?64.:170.; vec3 q=d*s,i=floor(q); vec3 h=hash33(i+float(k)*37.); vec3 f=(i+.2+.6*h)/s; float m=hash12(i.xy+i.z*13.7+float(k)*5.);
          float dist=length(d-normalize(f))*s; float lum=pow(m,k==0?95.:34.)*(k==0?9.:1.5); if(abs(length(f)-1.)>.5/s) lum=0.;
          float tw=.75+.25*sin(uTime*(2.+5.*h.x)+h.y*40.); c+=lum*tw*exp(-dist*dist*(k==0?90.:46.))*mix(vec3(1.,.78,.6),vec3(.66,.8,1.),h.z); }
        /* The milky way: a soft band with dark lanes. */
        vec3 g=normalize(vec3(.47,.35,.81)); float b=dot(d,g); vec3 u=normalize(cross(g,vec3(0.,1.,0.))),w=cross(g,u); vec2 mp=vec2(atan(dot(d,u),dot(d,w))*3.,b*7.);
        float n=vfbm(mp*1.7+3.),l=vfbm(mp*3.1+20.); float band=exp(-b*b*26.)*(.35+1.1*n*n)*smoothstep(.25,.62,l+abs(b)*1.2);
        c+=band*vec3(.10,.115,.17)*.9; c+=band*pow(hash12(floor(d.xy*900.)+floor(d.z*900.)),40.)*.5;
        return c*.055; }
      void main(){ vec3 d=normalize(vDir); vec3 up=normalize(vec3(d.x,max(d.y,.002),d.z)); vec3 c=textureLod(uSkyLut,skyUv(up),0.).rgb;
        vec4 cl=cloudLayer(d); float open=smoothstep(-.01,.12,d.y);
        if(uNight>.02) c+=stars(d)*uNight*open*cl.a;
        float s=dot(d,uSunDir); float disc=smoothstep(.99996,.999982,s); vec3 q=d-uSunDir*s; float limb=sqrt(max(0.,1.-dot(q,q)/.00008));
        c+=uSunColor*disc*(60.+90.*limb)*cl.a*smoothstep(.08,.6,cl.a)*smoothstep(-.004,.0,d.y);
        /* The moon is a small lit ball, so its phase is always right. */
        const float R=.0165; float m=dot(d,uMoonDir); if(m>.99&&d.y>-.01){ vec3 x=normalize(cross(uMoonDir,vec3(0.,1.,0.))),y=cross(x,uMoonDir); vec2 e=vec2(dot(d,x),dot(d,y))/R; float r2=dot(e,e);
          if(r2<1.){ vec3 n=x*e.x+y*e.y-uMoonDir*sqrt(1.-r2); float lit=smoothstep(-.03,.18,dot(n,uSunDir)); float sea=vfbm(e*2.1+7.); float cr=vfbm(e*7.+3.); float al=mix(.45,1.,smoothstep(.36,.6,sea))*(.8+.35*cr);
            float edge=smoothstep(1.,.9,r2); vec3 mc=vec3(1.,.97,.9)*al*(lit*.62+.006); c=mix(c,c*.6+mc*mix(vec3(1.),uMoonColor*9.,.5),edge*cl.a); }
          c+=uMoonColor*.5*pow(max(0.,m),2600.)*cl.a*uNight; }
        c=c*cl.a+cl.rgb; o=vec4(c,1.); }`,
    params: { depthWrite: false, depthFunc: THREE.LessEqualDepth },
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  mesh.onBeforeRender = (_r, _s, camera) => {
    const m = material.uniforms.uInvView!.value as THREE.Matrix4;
    m.multiplyMatrices(camera.matrixWorld, (camera as THREE.PerspectiveCamera).projectionMatrixInverse);
  };
  return mesh;
}
