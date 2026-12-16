'use client';

import { useEffect, useRef } from 'react';

const VERTEX = `
attribute vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
`;

const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 u_size;
uniform float u_time;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
float folds(vec2 p) {
  return 0.57*noise(p) + 0.28*noise(p*2.08) + 0.15*noise(p*4.13);
}
void main() {
  vec2 uv = gl_FragCoord.xy / u_size;
  float aspect = u_size.x / u_size.y;
  float x = uv.x * clamp(aspect, 1.1, 5.2);
  float y = uv.y;
  float sway = folds(vec2(x*3.1 + 16.0, y*2.2-u_time*0.68));
  float rise = folds(vec2(x*6.0 + (sway-0.5)*2.1*y, y*2.1-u_time*0.83));
  float heat = rise*0.96 + sway*0.34 + 0.045 - y*1.05;
  float contour = smoothstep(0.18, 0.38, heat);
  float body = contour * (1.0-smoothstep(0.23,0.99,y));
  float glow = (0.25 + sway*0.49) * exp(-y*6.2);
  float hot = smoothstep(0.43,0.77,heat) * exp(-y*3.8);
  vec3 color = mix(vec3(0.50,0.016,0.012), vec3(1.0,0.22,0.044), hot);
  float alpha = min(0.93, body*0.70 + glow*0.32);
  gl_FragColor = vec4(color, alpha);
}
`;

/** Decorative fireplace. The parent supplies positioning and a static glow. */
export function EndFire({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      premultipliedAlpha: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (!gl) return;
    let animation = 0;
    let lastFrame: number | undefined;
    let time = 0;
    let dispose: (() => void) | undefined;

    function start() {
      if (!canvas || !gl) return;
      const program = gl.createProgram();
      const position = gl.createBuffer();
      const vertex = gl.createShader(gl.VERTEX_SHADER);
      const fragment = gl.createShader(gl.FRAGMENT_SHADER);
      dispose = () => {
        gl.deleteProgram(program);
        gl.deleteBuffer(position);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
      };
      if (!program || !position || !vertex || !fragment) return;
      gl.shaderSource(vertex, VERTEX);
      gl.shaderSource(fragment, FRAGMENT);
      gl.compileShader(vertex);
      gl.compileShader(fragment);
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, position);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(program, 'a_position');
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      const size = gl.getUniformLocation(program, 'u_size');
      const clock = gl.getUniformLocation(program, 'u_time');

      const paint = (stamp: number) => {
        if (lastFrame !== undefined && stamp - lastFrame < 33) return;
        if (lastFrame !== undefined) time += Math.min(120, stamp - lastFrame) / 1000;
        lastFrame = stamp;
        const ratio = Math.min(0.7, 720 / Math.max(1, canvas.clientWidth), 210 / Math.max(1, canvas.clientHeight));
        const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
        const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        gl.viewport(0, 0, width, height);
        gl.uniform2f(size, width, height);
        gl.uniform1f(clock, time);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        canvas.style.opacity = '1';
      };

      const frame = (stamp: number) => {
        paint(stamp);
        animation = requestAnimationFrame(frame);
      };
      const refresh = () => {
        cancelAnimationFrame(animation);
        lastFrame = undefined;
        if (document.hidden) return;
        if (motion.matches) {
          canvas.style.opacity = '0';
          return;
        }
        animation = requestAnimationFrame(frame);
      };
      refresh();
      document.addEventListener('visibilitychange', refresh);
      motion.addEventListener('change', refresh);
      const release = dispose;
      dispose = () => {
        cancelAnimationFrame(animation);
        document.removeEventListener('visibilitychange', refresh);
        motion.removeEventListener('change', refresh);
        release();
      };
    }

    const lost = (event: Event) => {
      event.preventDefault();
      canvas.style.opacity = '0';
      dispose?.();
      dispose = undefined;
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', start);
    start();
    return () => {
      dispose?.();
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', start);
    };
  }, []);

  return <canvas aria-hidden="true" className={className} ref={ref} style={{ opacity: 0, pointerEvents: 'none' }} />;
}

export default EndFire;
