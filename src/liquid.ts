/**
 * A liquid edge on top of a section: a strip of WebGL ink in the section's own colour that ripples,
 * and churns harder the faster you scroll. Renders only while it is on screen.
 */
const FS = `precision mediump float;
uniform vec2 R; uniform float T, V; uniform vec3 C;
float h(float n){return fract(sin(n)*43758.5453);}
float noise(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h(i),h(i+1.),f);}
void main(){
  vec2 uv=gl_FragCoord.xy/R; float x=uv.x*R.x/R.y;
  float amp=.10+V*.32;
  float s=.30
    +amp*(noise(x*2.2+T*.6)-.5)*1.6
    +amp*.6*(noise(x*5.1-T*.9)-.5)
    +.05*sin(x*3.+T*1.3);
  // ink drips rising from the surface
  float k=floor(x*3.); float dx=fract(x*3.)-.5; float on=step(.55,h(k*7.13));
  float drip=on*max(0.,.35*(.5+.5*sin(T*.8+h(k)*6.28))-abs(dx)*2.2)*(0.6+V);
  s+=drip;
  float e=1.5/R.y;
  float a=1.-smoothstep(s-e,s+e,uv.y);
  gl_FragColor=vec4(C*a,a);
}`;
const VS = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

export function liquidEdge(section: HTMLElement, color: [number, number, number], vel: () => number, reduced: boolean) {
  const cv = document.createElement("canvas");
  cv.className = "liquid"; cv.setAttribute("aria-hidden", "true");
  section.prepend(cv);
  const gl = cv.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) { cv.remove(); return; }
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram()!;
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uR = gl.getUniformLocation(pr, "R"), uT = gl.getUniformLocation(pr, "T"), uV = gl.getUniformLocation(pr, "V");
  gl.uniform3f(gl.getUniformLocation(pr, "C"), color[0] / 255, color[1] / 255, color[2] / 255);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const size = () => { const d = Math.min(devicePixelRatio || 1, 1.5); cv.width = Math.round(cv.clientWidth * d); cv.height = Math.round(cv.clientHeight * d); gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(uR, cv.width, cv.height); };
  size(); new ResizeObserver(size).observe(cv);

  let on = false, v = 0, t = 0, last = performance.now();
  new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on) { last = performance.now(); requestAnimationFrame(frame); } }).observe(cv);
  const draw = () => { gl.uniform1f(uT, t); gl.uniform1f(uV, v); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  function frame(now: number) {
    if (!on) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    v += (Math.min(1, Math.abs(vel()) / 60) - v) * Math.min(1, dt * 4);
    t += dt * (1 + v * 2.5);
    draw();
    if (!reduced) requestAnimationFrame(frame);
  }
  draw();
}
