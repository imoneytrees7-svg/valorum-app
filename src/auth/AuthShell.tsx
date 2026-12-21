import {useEffect,useRef} from 'react';
import BrandMark from '../components/BrandMark';

/** Marca das telas de entrada, como no site no ar. */
export function AuthBrand(){
 return <div className="v-auth-brand"><BrandMark/><h1>VALORUM</h1><p>GESTÃO FINANCEIRA E PATRIMONIAL</p></div>;
}

const VERTEX='attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAGMENT=`precision mediump float;uniform vec2 res;uniform vec2 pointer;uniform float time;
void main(){vec2 uv=gl_FragCoord.xy/res;vec2 p=uv*2.-1.;p.x*=res.x/res.y;
float t=time*.12;float a=sin(p.x*1.8+t+sin(p.y*1.6-t))*.35;
float b=cos(p.y*2.1-t+cos(p.x*1.5+t))*.3;
float n=exp(-length(p-vec2(a,b))*.9);float gold=exp(-length(p-vec2(sin(t)*.9,cos(t*.7)*.5))*3.3);
float blue=exp(-length(p+vec2(cos(t*.6)*.8,sin(t)*.8))*1.6);
float touch=exp(-length(uv-pointer)*6.);vec3 col=vec3(.022,.047,.09)+vec3(.025,.07,.15)*n+vec3(.14,.23,.38)*blue*.5+vec3(.36,.23,.07)*gold*.42+vec3(.05,.07,.1)*touch;
gl_FragColor=vec4(col,1.);}`;

/** Fundo animado do site no ar. Sem WebGL ou com movimento reduzido fica só o degradê fixo (CSS). */
export function AuthBackdrop(){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const canvas=ref.current,motion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  if(!canvas||!motion||motion.matches)return;
  const gl=canvas.getContext('webgl',{alpha:false,antialias:false});if(!gl)return;
  const shader=(type:number,source:string)=>{const s=gl.createShader(type)!;gl.shaderSource(s,source);gl.compileShader(s);return s;};
  const vertex=shader(gl.VERTEX_SHADER,VERTEX),fragment=shader(gl.FRAGMENT_SHADER,FRAGMENT),program=gl.createProgram()!;
  gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
  const release=()=>{gl.deleteProgram(program);gl.deleteShader(vertex);gl.deleteShader(fragment);};
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){release();return;}
  gl.useProgram(program);
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const p=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
  const res=gl.getUniformLocation(program,'res'),pointer=gl.getUniformLocation(program,'pointer'),time=gl.getUniformLocation(program,'time');
  let frame=0,x=.5,y=.5;
  const draw=(now:number)=>{
   const ratio=Math.min(window.devicePixelRatio||1,1.5),w=Math.floor(window.innerWidth*ratio),h=Math.floor(window.innerHeight*ratio);
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h);}
   gl.uniform2f(res,w,h);gl.uniform2f(pointer,x,y);gl.uniform1f(time,now/1000);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
   frame=requestAnimationFrame(draw);
  };
  // Para de desenhar com a aba escondida ou quando a pessoa pede menos movimento.
  const restart=()=>{cancelAnimationFrame(frame);if(!document.hidden&&!motion.matches)frame=requestAnimationFrame(draw);};
  const move=(e:PointerEvent)=>{x=e.clientX/window.innerWidth;y=1-e.clientY/window.innerHeight;};
  window.addEventListener('pointermove',move,{passive:true});document.addEventListener('visibilitychange',restart);motion.addEventListener('change',restart);
  restart();
  return()=>{cancelAnimationFrame(frame);window.removeEventListener('pointermove',move);document.removeEventListener('visibilitychange',restart);motion.removeEventListener('change',restart);gl.deleteBuffer(buffer);release();};
 },[]);
 return <div className="v-fluid" aria-hidden="true"><div className="v-fluid-fallback"/><canvas ref={ref}/><div className="v-vignette"/></div>;
}
