/**
 * The air, after Hillaire's "A Scalable and Production Ready Sky and Atmosphere
 * Rendering Technique" (2020). Lengths are in kilometres here and nowhere else.
 */
export const AIR = /* glsl */ `
#define PI 3.14159265359
const float RG=6360., RT=6460.;
const vec3 RAY_S=vec3(5.802,13.558,33.1)*1e-3;
const float MIE_S=3.996e-3, MIE_A=.444e-3;
const vec3 OZO_A=vec3(.650,1.881,.085)*1e-3;
void airAt(float h,float haze,out vec3 ray,out float mie,out vec3 ext){
  float r=exp(-h/8.), m=exp(-h/1.2)*haze, o=max(0.,1.-abs(h-25.)/15.);
  ray=RAY_S*r; mie=MIE_S*m; ext=ray+mie+MIE_A*m+OZO_A*o; }
float hitSphere(vec3 o,vec3 d,float r){ float b=dot(o,d),c=dot(o,o)-r*r,q=b*b-c; if(q<0.)return -1.; q=sqrt(q); if(-b-q>0.)return -b-q; return -b+q>0.?-b+q:-1.; }
vec2 transUv(float r,float mu){ float H=sqrt(RT*RT-RG*RG),rho=sqrt(max(0.,r*r-RG*RG));
  float disc=r*r*(mu*mu-1.)+RT*RT; float d=max(0.,-r*mu+sqrt(max(0.,disc))); float a=RT-r,b=rho+H; return vec2((d-a)/(b-a),rho/H); }
void transInv(vec2 uv,out float r,out float mu){ float H=sqrt(RT*RT-RG*RG),rho=H*uv.y; r=sqrt(rho*rho+RG*RG);
  float a=RT-r,b=rho+H,d=a+uv.x*(b-a); mu=d==0.?1.:clamp((H*H-rho*rho-d*d)/(2.*r*d),-1.,1.); }
float phaseRay(float c){ return 3./(16.*PI)*(1.+c*c); }
float phaseMie(float c){ const float g=.8; float k=3./(8.*PI)*(1.-g*g)/(2.+g*g); return k*(1.+c*c)/pow(1.+g*g-2.*g*c,1.5); }
/* The view table packs more rows near the horizon, where the colour changes fastest. */
vec2 skyUv(vec3 d){ float l=asin(clamp(d.y,-1.,1.)); float v=.5+.5*sign(l)*sqrt(abs(l)/(.5*PI)); return vec2(atan(d.z,d.x+1e-7)/(2.*PI)+.5,v); }
vec3 skyDir(vec2 uv){ float c=uv.y*2.-1.; float l=sign(c)*c*c*.5*PI; float a=(uv.x-.5)*2.*PI; return vec3(cos(l)*cos(a),sin(l),cos(l)*sin(a)); }
vec2 panoUv(vec3 d){ return vec2(atan(d.z,d.x+1e-7)/(2.*PI)+.5,asin(clamp(d.y,-1.,1.))/PI+.5); }
vec3 panoDir(vec2 uv){ float l=(uv.y-.5)*PI,a=(uv.x-.5)*2.*PI; return vec3(cos(l)*cos(a),sin(l),cos(l)*sin(a)); }
`;
